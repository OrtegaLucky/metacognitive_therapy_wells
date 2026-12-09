// Голос и сигнал для упражнений и времени для беспокойства.
// unlock() вызывать прямо в обработчике нажатия — иначе iPhone не даст звук.
import { unlockAudio, ensureRunning } from '$lib/audio.js';
import { createLipsync } from '$lib/lipsync.js';
import { speech } from '$lib/speech.svelte.js';

/**
 * onLevel(level 0..1, shapes) — на каждом кадре речи (для аватара); после фразы — onLevel(0, null).
 * shapes — формы рта по звуку { aa, ee, ih, oh, ou } (lipsync.js).
 * show — показывать лицо и субтитры поверх экрана (SpeechOverlay); false — экран рисует лицо сам.
 * onStart(text, durationMs) — кусок текста начал звучать (для своих субтитров).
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

	const api = {
		unlock() {
			stopped = false;
			unlocked = unlockAudio();
		},
		preload(text, speaker) {
			load(text, speaker).catch(() => {});
		},
		/** Произносит текст; промис завершается, когда фраза договорена. */
		async say(text, speaker) {
			if (stopped) return;
			const bytes = await load(text, speaker);
			const c = await ctx();
			if (!c || stopped) return;
			const buf = await c.decodeAudioData(bytes.slice(0));
			if (stopped) return;
			onStart?.(text, buf.duration * 1000);
			if (show) {
				clearTimeout(hideTimer);
				Object.assign(speech, { active: true, text, start: performance.now(), duration: buf.duration * 1000, stop: () => api.stop() });
			}
			await new Promise((resolve) => {
				current = c.createBufferSource();
				current.buffer = buf;
				let raf = 0;
				{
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
				}
				current.onended = () => {
					cancelAnimationFrame(raf);
					onLevel(0, null);
					// Следующий кусок обычно начинается сразу — прячем лицо с задержкой, чтобы не мигало
					if (show && !keep) hideTimer = setTimeout(() => (speech.active = false), 700);
					resolve();
				};
				current.start();
			});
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

/** Делит текст на куски до n знаков по границам предложений — для озвучки длинных ответов. */
export function chunks(text, n = 900) {
	const out = [];
	let cur = '';
	for (const s of (text ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?…])\s+/)) {
		if (!s) continue;
		if (cur && (cur + ' ' + s).length > n) {
			out.push(cur);
			cur = '';
		}
		cur = cur ? cur + ' ' + s : s;
		while (cur.length > n) {
			out.push(cur.slice(0, n));
			cur = cur.slice(n);
		}
	}
	if (cur) out.push(cur);
	return out;
}
