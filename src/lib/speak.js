// Голос и сигнал для упражнений, времени для беспокойства и разговоров.
// unlock() вызывать прямо в обработчике нажатия — иначе iPhone не даст звук.
// Длинный текст — speakAll(): «растущие куски» (speech-parts.js) по цепочке, docs/voice/01-spec.md.
import { unlockAudio, ensureRunning } from '$lib/audio.js';
import { createLipsync } from '$lib/lipsync.js';
import { speech } from '$lib/speech.svelte.js';
import { speechParts, joinParagraphs } from '$lib/speech-parts.js';

export { speechParts, joinParagraphs };

/**
 * onLevel(level 0..1, shapes) — на каждом кадре речи (для аватара); после фразы — onLevel(0, null).
 * shapes — формы рта по звуку { aa, ee, ih, oh, ou } (lipsync.js).
 * show — показывать лицо и субтитры поверх экрана (SpeechOverlay); false — экран рисует лицо сам.
 * onStart(text, durationMs, part) — кусок начал звучать (для своих субтитров);
 *   part — { index, count, offset, full }: номер куска, сколько всего, где он начинается в полном тексте full.
 * keep — не прятать лицо между фразами (упражнения: слово за словом); убрать — release() или stop().
 */
const MAX_CACHE = 30;

export function createVoice({ onLevel: own, show = true, onStart, keep = false } = {}) {
	let hideTimer = 0;
	const onLevel = (v, sh) => {
		own?.(v, sh);
		if (show) {
			speech.level = speech.level * 0.4 + v * 0.6;
			speech.shapes = sh;
		}
	};
	let unlocked = null;
	let stopped = false;
	let runId = 0;
	let aborter = null;
	let levelRaf = 0;
	let activeAn = null;
	let stopWait = null;
	const activeSources = new Set();
	const timers = new Set();
	const cache = new Map();

	function clearTimers() {
		for (const tm of timers) clearTimeout(tm);
		timers.clear();
	}

	function stopMeter() {
		if (levelRaf) {
			cancelAnimationFrame(levelRaf);
			levelRaf = 0;
		}
		if (activeAn) {
			try {
				activeAn.disconnect();
			} catch {
				/* уже отключён */
			}
			activeAn = null;
		}
		onLevel(0, null);
	}

	/** Остановить текущую речь и все висящие заказы, не выставляя флаг stopped. */
	function halt() {
		runId++;
		aborter?.abort();
		aborter = null;
		clearTimers();
		for (const src of activeSources) {
			src.onended = null;
			try {
				src.stop();
			} catch {
				/* уже остановлен */
			}
		}
		activeSources.clear();
		stopMeter();
		stopWait?.();
		stopWait = null;
	}

	function startMeter(c) {
		const an = c.createAnalyser();
		an.fftSize = 1024;
		an.connect(c.destination);
		activeAn = an;
		const s = new Float32Array(an.fftSize);
		const mouth = createLipsync(an);
		const loop = () => {
			an.getFloatTimeDomainData(s);
			let sum = 0;
			for (const v of s) sum += v * v;
			const level = Math.min(1, Math.sqrt(sum / s.length) * 6);
			onLevel(level, mouth(level));
			levelRaf = requestAnimationFrame(loop);
		};
		loop();
		return an;
	}

	function load(text, speaker, signal) {
		const key = speaker + '|' + text;
		if (cache.has(key)) {
			const p = cache.get(key);
			cache.delete(key);
			cache.set(key, p);
			return p;
		}
		if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
		const p = fetch('/api/tts', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ text: text.slice(0, 1000), speaker }),
			signal
		}).then(async (res) => {
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? res.status);
			return res.arrayBuffer();
		});
		p.catch(() => cache.delete(key));
		cache.set(key, p);
		return p;
	}

	async function ctx() {
		if (!unlocked) return null;
		return ensureRunning(unlocked.resumed);
	}

	/** Раскодировать звук (null — звук не включён или остановлено). */
	async function decode(bytes, myRun) {
		const c = await ctx();
		if (!c || stopped || (myRun != null && myRun !== runId)) return null;
		return c.decodeAudioData(bytes.slice(0));
	}

	function announcePart(text, durationMs, part, myRun) {
		if (stopped || myRun !== runId) return;
		onStart?.(text, durationMs, part);
		if (show) {
			clearTimeout(hideTimer);
			Object.assign(speech, { active: true, text, start: performance.now(), duration: durationMs, stop: () => api.stop() });
		}
	}

	/** Проиграть один готовый звук (для коротких фраз say); промис завершается, когда фраза договорена. */
	async function playSingle(buf, text, myRun) {
		const c = await ctx();
		if (!c || stopped || myRun !== runId || !buf) return;
		const an = startMeter(c);
		announcePart(text, buf.duration * 1000, undefined, myRun);
		const waitAbort = new Promise((r) => (stopWait = r));
		try {
			await Promise.race([
				waitAbort,
				new Promise((resolve) => {
					const src = c.createBufferSource();
					src.buffer = buf;
					src.connect(an);
					activeSources.add(src);
					src.onended = () => {
						activeSources.delete(src);
						resolve();
					};
					src.start();
				})
			]);
		} finally {
			if (myRun === runId) {
				stopWait = null;
				stopMeter();
				if (show && !keep && !stopped) hideTimer = setTimeout(() => (speech.active = false), 700);
			}
		}
	}

	const api = {
		unlock() {
			stopped = false;
			unlocked = unlockAudio();
		},
		preload(text, speaker) {
			load(text, speaker).catch(() => {});
		},
		/** Произносит короткую фразу одним куском; промис завершается, когда фраза договорена. */
		async say(text, speaker) {
			if (stopped) return;
			halt();
			const myRun = runId;
			const ac = new AbortController();
			aborter = ac;
			try {
				const buf = await decode(await load(text, speaker, ac.signal), myRun);
				if (!stopped && myRun === runId && buf) await playSingle(buf, text, myRun);
			} catch (e) {
				if (myRun === runId && !stopped && e?.name !== 'AbortError') throw e;
			} finally {
				if (myRun === runId) aborter = null;
			}
		},
		/**
		 * Произносит текст целиком: «растущие куски», следующий кусок заказывается, как только готов текущий,
		 * заранее раскодируется и планируется встык по таймеру Web Audio (без пауз на стыках и мигания рта).
		 * Кусок не озвучился — один повтор, затем ошибка. Стоп/новый запуск обрывает висящие запросы.
		 */
		async speakAll(text, speaker) {
			const parts = speechParts(text);
			const full = parts.join(' ');
			if (stopped || !parts.length) return { full };
			halt();
			const myRun = runId;
			const ac = new AbortController();
			aborter = ac;
			const offsets = [];
			let at = 0;
			for (const p of parts) {
				offsets.push(at);
				at += p.length + 1;
			}
			const bufs = [];
			const order = (i) => {
				if (i >= parts.length || stopped || myRun !== runId || bufs[i]) return;
				const bytes = load(parts[i], speaker, ac.signal).catch((e) =>
					myRun === runId && !stopped ? load(parts[i], speaker, ac.signal) : Promise.reject(e)
				);
				bytes.then(
					() => order(i + 1),
					() => {}
				);
				bufs[i] = bytes.then((b) => (myRun === runId && !stopped ? decode(b, myRun) : null));
				bufs[i].catch(() => {});
			};
			order(0);

			const waitAbort = new Promise((r) => (stopWait = r));
			let an = null;
			let nextTime = 0;
			let lastEnded = null;
			try {
				for (let i = 0; i < parts.length; i++) {
					if (stopped || myRun !== runId) break;
					order(i); // цепочка могла оборваться на ошибке — дозаказываем
					const buf = await bufs[i];
					if (stopped || myRun !== runId || !buf) break;
					const c = await ctx();
					if (!c || stopped || myRun !== runId) break;
					if (!an) an = startMeter(c);
					const now = c.currentTime;
					const startAt = nextTime > now + 0.005 ? nextTime : now;
					const src = c.createBufferSource();
					src.buffer = buf;
					src.connect(an);
					activeSources.add(src);
					lastEnded = new Promise((resolve) => {
						src.onended = () => {
							activeSources.delete(src);
							resolve();
						};
					});
					const partMeta = { index: i, count: parts.length, offset: offsets[i], full };
					const delayMs = Math.max(0, (startAt - now) * 1000);
					if (delayMs < 15) announcePart(parts[i], buf.duration * 1000, partMeta, myRun);
					else {
						const tm = setTimeout(() => {
							timers.delete(tm);
							announcePart(parts[i], buf.duration * 1000, partMeta, myRun);
						}, delayMs);
						timers.add(tm);
					}
					src.start(startAt);
					nextTime = startAt + buf.duration;
				}
				if (lastEnded && !stopped && myRun === runId) await Promise.race([lastEnded, waitAbort]);
			} catch (e) {
				if (myRun === runId && !stopped && e?.name !== 'AbortError') throw e;
			} finally {
				if (myRun === runId) {
					clearTimers();
					stopWait = null;
					aborter = null;
					stopMeter();
					if (show && !keep && !stopped) hideTimer = setTimeout(() => (speech.active = false), 700);
				}
			}
			return { full };
		},
		/** Мягкий двойной сигнал (без сервера). */
		async chime() {
			const c = await ctx();
			if (!c) return;
			[0, 0.35].forEach((delay, i) => {
				const t = c.currentTime + delay;
				const osc = c.createOscillator();
				const gain = c.createGain();
				osc.frequency.value = i ? 660 : 880;
				gain.gain.setValueAtTime(0.0001, t);
				gain.gain.exponentialRampToValueAtTime(0.25, t + 0.03);
				gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
				osc.connect(gain).connect(c.destination);
				osc.start(t);
				osc.stop(t + 1);
			});
		},
		/** Убрать лицо, не останавливая голос навсегда (для keep — после последней фразы). */
		release() {
			if (show) {
				clearTimeout(hideTimer);
				speech.active = false;
			}
		},
		stop() {
			stopped = true;
			halt();
			if (show) {
				clearTimeout(hideTimer);
				speech.active = false;
			}
		}
	};
	return api;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function readSpeaker() {
	try {
		return localStorage.getItem('talk.speaker') || 'xenia';
	} catch {
		return 'xenia';
	}
}
