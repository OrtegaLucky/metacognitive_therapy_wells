// Что сейчас звучит (docs/ux/04-design.md, раздел 3: голос всегда с лицом и субтитрами).
// Заполняет createVoice (speak.js); показывает SpeechOverlay в общей рамке — на любом экране.
// Экраны со своим лицом (утро и итог дня) передают в createVoice show: false и рисуют сами.
export const speech = $state({
	active: false, // звучит ли сейчас
	paused: false, // поставлено на паузу
	full: true, // полноэкранный режим прослушивания (false — компактная шторка для экранов с таймером)
	title: '', // название материала («Этап 3», «С возвращением»)
	heading: '', // текущий подзаголовок раздела
	kind: 'text', // 'heading' | 'item' | 'text'
	index: 0, // номер текущего куска
	count: 0, // сколько всего кусков
	text: '', // текущий кусок текста
	start: 0, // performance.now() начала куска
	duration: 0, // длительность куска, мс
	level: 0, // громкость 0..1 — для рта
	shapes: null, // формы рта (lipsync.js)
	stop: null, // остановить звук
	togglePause: null // поставить на паузу / продолжить
});

export const SPEECH_RATES = [0.75, 0.85, 0.9, 1, 1.15, 1.25];
export const fmtRate = (r) => String(r).replace('.', ',') + '×';

function readStoredRate() {
	try {
		const v = Number(localStorage.getItem('talk.rate'));
		return SPEECH_RATES.includes(v) ? v : 1;
	} catch {
		return 1;
	}
}

export const speechSettings = $state({ rate: readStoredRate() });

let activeRateHandler = null;
export function registerActiveRateHandler(fn) {
	activeRateHandler = fn;
}

/** Сохраняет скорость речи и сразу применяет её, если аватар говорит прямо сейчас. */
export function setSpeechRate(rate) {
	const r = SPEECH_RATES.includes(rate) ? rate : 1;
	if (speechSettings.rate === r) return;
	speechSettings.rate = r;
	try {
		localStorage.setItem('talk.rate', String(r));
	} catch {
		/* без запоминания */
	}
	activeRateHandler?.(r);
}

/** Сколько символов текущего куска уже сказано (оценка по времени: точных отметок слов наш голос не даёт). */
export function spokenChars(s = speech, nowMs = performance.now()) {
	if (!s.duration) return 0;
	return Math.round(Math.min(1, Math.max(0, (nowMs - s.start) / s.duration)) * s.text.length);
}
