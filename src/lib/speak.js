// Голос и сигнал для упражнений, времени для беспокойства и разговоров.
// unlock() вызывать прямо в обработчике нажатия — иначе iPhone не даст звук.
// Длинный текст — speakAll(): «растущие куски» (speech-parts.js) по цепочке, docs/voice/01-spec.md.
import { unlockAudio, ensureRunning } from '$lib/audio.js';
import { createLipsync } from '$lib/lipsync.js';
import { speech, speechSettings, registerActiveRateHandler } from '$lib/speech.svelte.js';
import { speechParts, speechBlocks, joinParagraphs } from '$lib/speech-parts.js';

export { speechParts, speechBlocks, joinParagraphs };

/**
 * onLevel(level 0..1, shapes) — на каждом кадре речи (для аватара); после фразы — onLevel(0, null).
 * shapes — формы рта по звуку { aa, ee, ih, oh, ou } (lipsync.js).
 * show — показывать лицо и субтитры поверх экрана (SpeechOverlay); false — экран рисует лицо сам.
 * onStart(text, durationMs, part) — кусок начал звучать (для своих субтитров);
 *   part — { index, count, offset, full }: номер куска, сколько всего, где он начинается в полном тексте full.
 * keep — не прятать лицо между фразами (упражнения: слово за словом); убрать — release() или stop().
 */
const MAX_CACHE = 30;

export function createVoice({ onLevel: own, show = true, compact = false, onStart, keep = false } = {}) {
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
	let resumeWait = null;
	let rateRestart = null;
	let pauseHandler = null;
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

	/** Остановить активный звук, таймеры и сетевые заказы (без смены runId — используется и при рестарте скорости). */
	function dropPlayback() {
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
		stopWait?.();
		stopWait = null;
	}

	/** Остановить текущую речь и все висящие заказы, не выставляя флаг stopped. */
	function halt() {
		runId++;
		rateRestart = null;
		pauseHandler = null;
		resumeWait?.();
		resumeWait = null;
		dropPlayback();
		stopMeter();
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

	function load(text, speaker, signal, rate = speechSettings.rate) {
		const key = speaker + '|' + rate + '|' + text;
		if (cache.has(key)) {
			const p = cache.get(key);
			cache.delete(key);
			cache.set(key, p);
			return p;
		}
		if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
		const reqAc = new AbortController();
		const onOuterAbort = () => reqAc.abort();
		if (signal) {
			if (signal.aborted) reqAc.abort();
			else signal.addEventListener('abort', onOuterAbort, { once: true });
		}
		const reqTimeout = setTimeout(() => reqAc.abort(), 30_000);
		const p = fetch('/api/tts', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ text: text.slice(0, 1000), speaker, rate }),
			signal: reqAc.signal
		})
			.then(async (res) => {
				if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? res.status);
				return res.arrayBuffer();
			})
			.finally(() => {
				clearTimeout(reqTimeout);
				signal?.removeEventListener('abort', onOuterAbort);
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

	function announcePart(text, durationMs, part, myRun, skipMs = 0, meta = {}) {
		if (stopped || myRun !== runId) return;
		onStart?.(text, durationMs, part);
		if (show) {
			clearTimeout(hideTimer);
			Object.assign(speech, {
				active: true,
				paused: false,
				full: !compact,
				title: meta.title ?? '',
				heading: meta.heading ?? '',
				kind: meta.kind ?? 'text',
				index: meta.index ?? 0,
				count: meta.count ?? 1,
				text,
				start: performance.now() - skipMs,
				duration: durationMs,
				stop: () => api.stop(),
				togglePause: pauseHandler
			});
		}
	}

	/** Проиграть один готовый звук (для коротких фраз say); промис завершается, когда фраза договорена. */
	async function playSingle(buf, text, myRun) {
		const c = await ctx();
		if (!c || c.state !== 'running' || stopped || myRun !== runId || !buf) return;
		const an = startMeter(c);
		announcePart(text, buf.duration * 1000, undefined, myRun);
		const waitAbort = new Promise((r) => (stopWait = r));
		let guardTimer = 0;
		try {
			await Promise.race([
				waitAbort,
				new Promise((resolve) => {
					const src = c.createBufferSource();
					src.buffer = buf;
					src.connect(an);
					activeSources.add(src);
					const done = () => {
						clearTimeout(guardTimer);
						activeSources.delete(src);
						resolve();
					};
					src.onended = done;
					// Страховка для iOS Safari: если onended не сработает при сворачивании/перебоях звука, не зависаем навечно
					guardTimer = setTimeout(done, Math.ceil((buf.duration + 2.5) * 1000));
					src.start();
				})
			]);
		} finally {
			clearTimeout(guardTimer);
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
		 * Произносит текст целиком (строку или массив структурированных блоков с заголовками/списками и паузами):
		 * «растущие куски», следующий кусок заказывается, как только готов текущий,
		 * заранее раскодируется и планируется встык по таймеру Web Audio (с паузами между разделами и абзацами).
		 * Кусок не озвучился — один повтор, затем ошибка. Стоп/новый запуск обрывает висящие запросы.
		 */
		async speakAll(input, speaker, opts = {}) {
			const items = Array.isArray(input)
				? speechBlocks(input)
				: speechParts(input).map((p) => ({ text: p, display: p, kind: 'text', heading: '', pauseBeforeMs: 0 }));
			const full = items.map((x) => x.display).join(' ');
			if (stopped || !items.length) return { full };
			halt();
			const myRun = runId;
			const offsets = [];
			let at = 0;
			for (const item of items) {
				offsets.push(at);
				at += item.display.length + 1;
			}

			let an = null;
			let startFrom = 0;
			let startRatio = 0; // доля текущего куска (0..1), с которой нужно продолжить после смены скорости
			let playingIndex = 0;
			let playingStartedAt = 0;
			let playingDurMs = 0;
			let playingBaseRatio = 0;
			let restartIdx = -1;
			let restartRatio = 0;
			let paused = false;

			const capturePosition = () => {
				const elapsed = playingDurMs > 0 ? (performance.now() - playingStartedAt) / playingDurMs : 0;
				const ratio = Math.min(1, Math.max(0, playingBaseRatio + elapsed));
				if (ratio >= 0.92 && playingIndex + 1 < items.length) return { idx: playingIndex + 1, ratio: 0 };
				return { idx: playingIndex, ratio };
			};

			const onRateChange = () => {
				if (stopped || myRun !== runId) return;
				if (paused) return; // на паузе позиция уже зафиксирована — новая скорость подхватится при продолжении
				const pos = capturePosition();
				restartIdx = pos.idx;
				restartRatio = pos.ratio;
				dropPlayback();
			};
			const onTogglePause = () => {
				if (stopped || myRun !== runId) return;
				if (!paused) {
					paused = true;
					const pos = capturePosition();
					restartIdx = pos.idx;
					restartRatio = pos.ratio;
					dropPlayback();
					stopMeter();
					an = null;
					if (show) speech.paused = true;
				} else {
					paused = false;
					unlocked = unlockAudio(); // прямо в нажатии — чтобы iPhone не заблокировал звук после паузы
					if (show) speech.paused = false;
					resumeWait?.();
					resumeWait = null;
				}
			};
			rateRestart = onRateChange;
			pauseHandler = onTogglePause;
			registerActiveRateHandler(onRateChange);

			try {
				while (startFrom < items.length && !stopped && myRun === runId) {
					const rate = speechSettings.rate;
					const ac = new AbortController();
					aborter = ac;
					const isLive = () => !stopped && myRun === runId && restartIdx < 0 && !paused;
					const bufs = [];
					const order = (i) => {
						if (i >= items.length || !isLive() || bufs[i]) return;
						const bytes = load(items[i].text, speaker, ac.signal, rate).catch((e) =>
							isLive() ? load(items[i].text, speaker, ac.signal, rate) : Promise.reject(e)
						);
						bytes.then(
							() => order(i + 1),
							() => {}
						);
						bufs[i] = bytes.then((b) => (isLive() ? decode(b, myRun) : null));
						bufs[i].catch(() => {});
					};
					order(startFrom);

					const waitAbort = new Promise((r) => (stopWait = r));
					let nextTime = 0;
					let lastEnded = null;
					try {
						for (let i = startFrom; i < items.length; i++) {
							if (!isLive()) break;
							order(i); // цепочка могла оборваться на ошибке — дозаказываем
							const buf = await bufs[i];
							if (!isLive() || !buf) break;
							const c = await ctx();
							if (!c || !isLive()) break;
							if (!an) an = startMeter(c);
							const now = c.currentTime;
							const pauseSec = i > startFrom ? (items[i].pauseBeforeMs || 0) / 1000 : 0;
							const target = nextTime > 0 ? nextTime + pauseSec : now;
							const startAt = target > now + 0.005 ? target : now;
							// При переключении скорости или продолжении после паузы начинаем с той же доли куска (минус 0,25 с)
							const offsetSec = i === startFrom && startRatio > 0 ? Math.min(Math.max(0, buf.duration - 0.15), Math.max(0, startRatio * buf.duration - 0.25)) : 0;
							const remainSec = Math.max(0.05, buf.duration - offsetSec);
							const skipMs = offsetSec * 1000;
							const baseRatio = buf.duration > 0 ? offsetSec / buf.duration : 0;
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
							const item = items[i];
							const partMeta = { index: i, count: items.length, offset: offsets[i], full, skipMs, kind: item.kind, heading: item.heading };
							const markStart = () => {
								if (!isLive()) return;
								playingIndex = i;
								playingStartedAt = performance.now();
								playingDurMs = buf.duration * 1000;
								playingBaseRatio = baseRatio;
								announcePart(item.display, buf.duration * 1000, partMeta, myRun, skipMs, {
									title: opts.title ?? '',
									heading: item.heading,
									kind: item.kind,
									index: i,
									count: items.length
								});
							};
							const delayMs = Math.max(0, (startAt - now) * 1000);
							if (delayMs < 15) markStart();
							else {
								const tm = setTimeout(() => {
									timers.delete(tm);
									markStart();
								}, delayMs);
								timers.add(tm);
							}
							src.start(startAt, offsetSec);
							nextTime = startAt + remainSec;
						}
						if (lastEnded && isLive()) await Promise.race([lastEnded, waitAbort]);
					} catch (e) {
						if (restartIdx < 0 && !paused && myRun === runId && !stopped && e?.name !== 'AbortError') throw e;
					}
					if (paused && !stopped && myRun === runId) {
						await new Promise((r) => (resumeWait = r));
					}
					if (restartIdx >= 0 && !stopped && myRun === runId) {
						startFrom = restartIdx;
						startRatio = restartRatio;
						restartIdx = -1;
						restartRatio = 0;
					} else break;
				}
			} finally {
				if (rateRestart === onRateChange) {
					rateRestart = null;
					registerActiveRateHandler(null);
				}
				if (pauseHandler === onTogglePause) pauseHandler = null;
				if (myRun === runId) {
					clearTimers();
					stopWait = null;
					resumeWait = null;
					aborter = null;
					stopMeter();
					if (show) {
						speech.paused = false;
						speech.togglePause = null;
						if (!keep && !stopped) hideTimer = setTimeout(() => (speech.active = false), 700);
					}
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
				speech.paused = false;
				speech.togglePause = null;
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
