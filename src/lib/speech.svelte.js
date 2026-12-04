// Что сейчас звучит (docs/ux/04-design.md, раздел 3: голос всегда с лицом и субтитрами).
// Заполняет createVoice (speak.js); показывает SpeechOverlay в общей рамке — на любом экране.
// Экраны со своим лицом (утро и итог дня) передают в createVoice show: false и рисуют сами.
export const speech = $state({
	active: false, // звучит ли сейчас
	text: '', // текущий кусок текста
	start: 0, // performance.now() начала куска
	duration: 0, // длительность куска, мс
	level: 0, // громкость 0..1 — для рта
	shapes: null, // формы рта (lipsync.js)
	stop: null // остановить звук
});

/** Сколько символов текущего куска уже сказано (оценка по времени: точных отметок слов наш голос не даёт). */
export function spokenChars(s = speech, nowMs = performance.now()) {
	if (!s.duration) return 0;
	return Math.round(Math.min(1, Math.max(0, (nowMs - s.start) / s.duration)) * s.text.length);
}
