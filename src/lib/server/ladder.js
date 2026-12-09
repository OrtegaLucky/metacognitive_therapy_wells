// «Лесенка сторон»: одно понятие в день, по ступеням (content/mechanics.json → steps, order).
// Чистые функции без базы — их проверяет scripts/ladder-test.js.
// history — дни из topicHistory(): { day, mechanic, steps: [] | undefined, ... }, старые сначала.
// steps === undefined — записи до лесенки (старые «углы»): в прогресс не считаются.

/** Понятие пройдено: 5 ступеней из 7 или два дня лесенки (чтобы не застрять, если человек спешит). */
export const DONE_STEPS = 5;
export const DONE_DAYS = 2;

/** Порядок понятий, доступных на этапе: из cat.order, остальные — в конце по этапу. */
export function conceptOrder(cat, stage) {
	const avail = cat.mechanics.filter((m) => m.from <= stage);
	const pos = (id) => {
		const i = (cat.order ?? []).indexOf(id);
		return i < 0 ? 1000 : i;
	};
	return avail.slice().sort((a, b) => pos(a.id) - pos(b.id) || a.from - b.from).map((m) => m.id);
}

/** Прогресс понятия: какие ступени пройдены, сколько дней лесенки было, когда обсуждали последний раз. */
export function progressOf(history, id) {
	const steps = new Set();
	let days = 0;
	let last = null;
	for (const h of history) {
		if (h.mechanic !== id) continue;
		last = h.day;
		if (!Array.isArray(h.steps)) continue;
		days++;
		for (const s of h.steps) steps.add(s);
	}
	return { steps: [...steps], days, last };
}

export const isDone = (p) => p.steps.length >= DONE_STEPS || p.days >= DONE_DAYS;

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400_000);

/**
 * Понятие на день: { mechanic, mode: 'ladder' | 'repeat', done: [ступени до сегодня] } или null.
 * Лесенка — первое по порядку непройденное понятие (недоделанное продолжается назавтра).
 * Все пройдены — повтор: давно не звучавшее, главные на этапе — вдвое чаще.
 */
export function pickConcept(stage, history, today, cat) {
	const past = history.filter((h) => h.day < today);
	const order = conceptOrder(cat, stage);
	if (!order.length) return null;
	for (const id of order) {
		const p = progressOf(past, id);
		if (!isDone(p)) return { mechanic: id, mode: 'ladder', done: p.steps };
	}
	const last = past.at(-1)?.mechanic;
	const scored = order.map((id, i) => {
		const m = cat.mechanics.find((x) => x.id === id);
		const p = progressOf(past, id);
		const gap = p.last ? daysBetween(p.last, today) : 30;
		return { id, i, done: p.steps, score: gap * (m.core.includes(stage) ? 2 : 1) - (id === last && order.length > 1 ? 1000 : 0) };
	});
	scored.sort((a, b) => b.score - a.score || a.i - b.i);
	return { mechanic: scored[0].id, mode: 'repeat', done: scored[0].done };
}
