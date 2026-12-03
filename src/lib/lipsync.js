// Формы рта по звуку, без текста и без отметок времени слов (их наш голос не даёт).
// Громкость — насколько открыт рот; спектр — какая примерно гласная:
//   много энергии выше 1,8 кГц (вторая форманта высоко) — «и», «э» (губы растянуты);
//   почти вся энергия ниже 0,9 кГц — «о», «у» (губы округлены);
//   иначе — «а».
// Грубая оценка, но заметно живее, чем рот, который только открывается и закрывается.

const clamp = (v) => Math.min(1, Math.max(0, v));

/** analyser — AnalyserNode, через который идёт речь. Возвращает функцию: (level 0..1) → { aa, ee, ih, oh, ou }. */
export function createLipsync(analyser) {
	const bins = new Float32Array(analyser.frequencyBinCount);
	const hz = analyser.context.sampleRate / analyser.fftSize;
	const band = (from, to) => {
		let s = 0;
		const a = Math.max(1, Math.floor(from / hz));
		const b = Math.min(bins.length - 1, Math.ceil(to / hz));
		for (let i = a; i <= b; i++) s += 10 ** (bins[i] / 20); // дБ → амплитуда
		return s / Math.max(1, b - a + 1);
	};
	return (level) => {
		if (level < 0.04) return { aa: 0, ee: 0, ih: 0, oh: 0, ou: 0 };
		analyser.getFloatFrequencyData(bins);
		const low = band(250, 900);
		const mid = band(900, 1800);
		const high = band(1800, 3200);
		const total = low + mid + high + 1e-9;
		const front = clamp((high / total - 0.18) / 0.25); // «и», «э»
		const back = clamp((low / total - 0.55) / 0.3) * (1 - front); // «о», «у»
		const open = 1 - Math.max(front, back); // «а»
		return {
			aa: level * open,
			ee: level * front * clamp(level * 1.6),
			ih: level * front * (1 - clamp(level * 1.6)),
			oh: level * back * clamp(level * 1.6),
			ou: level * back * (1 - clamp(level * 1.6))
		};
	};
}
