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
	let current = null;
	let stopped = false;
	const cache = new Map();

	function load(text, speaker) {
		const key = speaker + '|' + text;
		if (!cache.has(key)) {
			const p = fetch('/api/tts', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ text: text.slice(0, 1000), speaker })
			}).then(async (res) => {
				if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? res.status);
				return res.arrayBuffer();
			});
			p.catch(() => cache.delete(key));
			cache.set(key, p);
		}
		return cache.get(key);
	}

	async function ctx() {
		if (!unlocked) return null;
		return ensureRunning(unlocked.resumed);
	}

	/** Раскодировать звук (null — звук не включён или остановлено). */
	async function decode(bytes) {
		const c = await ctx();
		if (!c || stopped) return null;
		return c.decodeAudioData(bytes.slice(0));
	}

	/** Проиграть готовый звук; промис завершается, когда кусок договорён (или остановлен). */
	async function play(buf, text, part) {
		const c = await ctx();
		if (!c || stopped || !buf) return;
		onStart?.(text, buf.duration * 1000, part);
		if (show) {
			clearTimeout(hideTimer);
			Object.assign(speech, { active: true, text, start: performance.now(), duration: buf.duration * 1000, stop: () => api.stop() });
		}
		await new Promise((resolve) => {
			current = c.createBufferSource();
			current.buffer = buf;
			let raf = 0;
			// Через анализатор: громкость → рот аватара
			const an = c.createAnalyser();
			an.fftSize = 1024;
			current.connect(an);
			an.connect(c.destination);
			const s = new Float32Array(an.fftSize);
			const mouth = createLipsync(an);
			const loop = () => {
				an.getFloatTimeDomainData(s);
				let sum = 0;
				for (const v of s) sum += v * v;
				const level = Math.min(1, Math.sqrt(sum / s.length) * 6);
				onLevel(level, mouth(level));
				raf = requestAnimationFrame(loop);
			};
			loop();
			current.onended = () => {
				cancelAnimationFrame(raf);
				onLevel(0, null);
				// Следующий кусок обычно начинается сразу — прячем лицо с задержкой, чтобы не мигало
				if (show && !keep) hideTimer = setTimeout(() => (speech.active = false), 700);
				resolve();
			};
			current.start();
		});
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
			const buf = await decode(await load(text, speaker));
			if (!stopped) await play(buf, text);
		},
		/**
		 * Произносит текст целиком: «растущие куски» (первый — одно предложение), следующий кусок
		 * заказывается, как только готов текущий (одновременно — не больше одного заказа, порядок соблюдён),
		 * и заранее раскодируется. Кусок не озвучился — один повтор, затем ошибка.
		 * Возвращает { full } — текст, как он звучит (пробелы сведены), для субтитров.
		 */
		async speakAll(text, speaker) {
			const parts = speechParts(text);
			const full = parts.join(' ');
			if (stopped || !parts.length) return { full };
			const offsets = [];
			let at = 0;
			for (const p of parts) {
				offsets.push(at);
				at += p.length + 1;
			}
			const bufs = [];
			const order = (i) => {
				if (i >= parts.length || stopped || bufs[i]) return;
				const bytes = load(parts[i], speaker).catch(() => load(parts[i], speaker)); // один повтор
				bytes.then(
					() => order(i + 1),
					() => {}
				);
				bufs[i] = bytes.then(decode);
				bufs[i].catch(() => {});
			};
			order(0);
			for (let i = 0; i < parts.length; i++) {
				if (stopped) break;
				order(i); // цепочка могла оборваться на ошибке — дозаказываем
				const buf = await bufs[i];
				if (stopped || !buf) break;
				await play(buf, parts[i], { index: i, count: parts.length, offset: offsets[i], full });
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
			if (show) {
				clearTimeout(hideTimer);
				speech.active = false;
			}
			try {
				current?.stop();
			} catch {
				/* уже остановлен */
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
