// Понятие дня для дейли: одно понятие метода в день, по ступеням «лесенки сторон»
// (content/mechanics.json → steps, order; выбор — src/lib/server/ladder.js).
// Утро — «узнать, найти у себя, механизм, отличить» и вопрос на день («опыт»), вечер — «связать, объяснить другу».
// История — из итогов утра и вечера (summary.topic: mechanic, steps, takeaway, words) в daily_checkins.
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '$lib/server/db.js';
import { pickConcept, progressOf, conceptOrder, isDone } from '$lib/server/ladder.js';

const parse = (s, d = null) => {
	try {
		return s ? JSON.parse(s) : d;
	} catch {
		return d;
	}
};
const cut = (s, n = 200) => (s ?? '').toString().replace(/\s+/g, ' ').trim().slice(0, n);
const dm = (day) => day.slice(8, 10) + '.' + day.slice(5, 7);

/** Каталог понятий, ступеней и порядка (правка файла видна сразу, без перезапуска). */
export function catalog() {
	return JSON.parse(fs.readFileSync(path.resolve('content/mechanics.json'), 'utf8'));
}

export const mechanicTitle = (id, cat = catalog()) => cat.mechanics.find((m) => m.id === id)?.title ?? '';
export const angleLabel = (id, cat = catalog()) => cat.angles?.find((a) => a.id === id)?.label ?? '';
export const stepLabel = (id, cat = catalog()) => cat.steps?.find((s) => s.id === id)?.label ?? id;

/** Что обсуждали по дням (старые сначала): понятие, ступени утра и вечера, выводы и слова человека, вопрос дня и ответ. */
export function topicHistory(since) {
	const rows = getDb()
		.prepare("SELECT kind, day, summary FROM daily_checkins WHERE saved_at IS NOT NULL AND started_at >= ? ORDER BY day, kind DESC")
		.all(since);
	const byDay = new Map();
	for (const r of rows) {
		const s = parse(r.summary, {});
		const d = byDay.get(r.day) ?? { day: r.day };
		const t = s.topic && typeof s.topic === 'object' ? s.topic : null;
		// Утро идёт первым (kind DESC); вечер задаёт понятие, только если утра не было
		if (t?.mechanic && !d.mechanic) d.mechanic = t.mechanic;
		if (t?.mechanic && t.mechanic === d.mechanic) {
			if (Array.isArray(t.steps)) d.steps = [...new Set([...(d.steps ?? []), ...t.steps])];
			if (r.kind === 'morning') Object.assign(d, { angle: t.angle, takeaway: t.takeaway, words: t.words });
			else if (t.takeaway) d.evening = t.takeaway;
		}
		if (r.kind === 'morning' && s.question) d.question = s.question;
		if (r.kind === 'evening' && s.question_answer) d.answer = s.question_answer;
		byDay.set(r.day, d);
	}
	return [...byDay.values()].filter((d) => d.mechanic);
}

/** Понятие на сегодня: { mechanic, mode, done } — одно и то же весь день (зависит только от истории до сегодня). */
export const pickTopic = (stage, history, today, cat = catalog()) => pickConcept(stage, history, today, cat);

/**
 * Текст для модели: понятие дня с паспортом, ступени на это утро или вечер, что уже обсуждали — словами человека.
 * kind — 'morning' | 'evening'. Вечером — понятие сегодняшнего утра (если утром взяли другое — его).
 */
export function topicData(stage, since, today, kind = 'morning') {
	const cat = catalog();
	const history = topicHistory(since);
	const past = history.filter((h) => h.day < today);
	const todayRow = history.find((h) => h.day === today);
	let pick = pickConcept(stage, history, today, cat);
	if (!pick) return { pick: null, text: '' };
	if (kind === 'evening' && todayRow?.mechanic && todayRow.mechanic !== pick.mechanic)
		pick = { mechanic: todayRow.mechanic, mode: 'ladder', done: progressOf(past, todayRow.mechanic).steps };
	const m = cat.mechanics.find((x) => x.id === pick.mechanic);
	const order = conceptOrder(cat, stage);
	const avail = new Set(order);
	const isId = (id) => cat.mechanics.some((x) => x.id === id);
	const title = (id) => mechanicTitle(id, cat);
	const seen = new Set(past.map((h) => h.mechanic));

	// Ступени: что пройдено раньше и сегодня утром; что осталось — на утро и на вечер
	const doneToday = kind === 'evening' && todayRow?.mechanic === m.id ? (todayRow.steps ?? []) : [];
	const done = new Set([...pick.done, ...doneToday]);
	const step = (id) => cat.steps.find((s) => s.id === id);
	let plan;
	if (pick.mode === 'repeat') plan = { morning: ['explain', 'mine', 'try'], evening: ['link'] };
	else {
		const left = cat.steps.map((s) => s.id).filter((id) => id !== 'try' && !done.has(id));
		const morning = left.filter((id) => step(id).when === 'morning');
		const evening = left.filter((id) => step(id).when === 'evening');
		// Утренние уже пройдены (второй день понятия) — утром берём одну вечернюю
		if (!morning.length && evening.length) morning.push(evening.shift());
		plan = { morning: [...morning, 'try'], evening };
	}
	const now = kind === 'morning' ? plan.morning : kind === 'evening' ? plan.evening.filter((id) => !doneToday.includes(id)) : [];

	const card = [
		`Понятие дня — одно на весь день, утром и вечером: «${m.title}» [${m.id}]. ` +
			(pick.mode === 'repeat'
				? 'Режим: повтор — все ступени уже пройдены, освежаем коротко.'
				: `Режим: лесенка — ${done.size ? `уже пройдено: ${[...done].map((id) => stepLabel(id, cat)).join(', ')}` : 'проходим с начала'}.`),
		`- Имя и расшифровка: ${m.name}`,
		`- Суть: ${m.points}`,
		`- Образы (бери один; если у человека уже есть свой образ — лучше его): ${m.images.join('; ')}`
	];
	const cs = (m.contrast ?? []).filter((c) => !isId(c.with) || avail.has(c.with)).map((c) => `${isId(c.with) ? `«${title(c.with)}»` : c.with} — ${c.diff}`);
	if (cs.length) card.push(`- С чем путают: ${cs.join('; ')}`);
	card.push(`- Частая ловушка: ${m.traps}`, `- Что можно заметить днём: ${m.try}`);
	const ls = (m.links ?? []).filter((l) => avail.has(l.to)).map((l) => `«${title(l.to)}»${seen.has(l.to) ? ' (уже обсуждали)' : ' (ещё не обсуждали)'} — ${l.how}`);
	if (ls.length) card.push(`- Связи с другими понятиями: ${ls.join('; ')}`);
	const out = [card.join('\n')];

	const line = (id) => `- ${stepLabel(id, cat)} [${id}]: ${step(id).how}`;
	if (now.length)
		out.push(
			`Ступени на ${kind === 'morning' ? 'это утро' : 'этот вечер'} (по порядку, по одной за раз):\n` +
				now.map(line).join('\n') +
				(kind === 'morning' && plan.evening.length ? `\nВечером будут: ${plan.evening.map((id) => stepLabel(id, cat)).join(', ')}.` : '')
		);
	else out.push(kind === 'evening' ? 'Ступени понятия на сегодня пройдены — вечером можно не возвращаться к нему.' : '');

	// Словарик человека: его выводы, образы и слова по пройденным понятиям
	const words = order
		.filter((id) => seen.has(id))
		.map((id) => {
			const days = past.filter((h) => h.mechanic === id);
			const said = days.flatMap((h) => [h.takeaway, h.evening]).filter(Boolean).slice(-2).map((x) => cut(x, 220));
			const own = [...new Set(days.map((h) => h.words).filter(Boolean))].join('; ');
			const p = progressOf(past, id);
			return (
				`- «${title(id)}» [${id}], последний раз ${dm(p.last)}` +
				(said.length ? `; выводы человека: ${said.join(' / ')}` : '') +
				(own ? `; его образы и слова: ${cut(own, 300)}` : '')
			);
		});
	out.push(words.length ? 'Что уже обсуждали — словами человека (опирайся на них):\n' + words.join('\n') : 'Понятий ещё не обсуждали — это первое.');

	const status = order.map((id, i) => {
		const p = progressOf(past, id);
		const st = id === m.id ? 'сегодня' : isDone(p) ? 'пройдено' : p.days ? 'начато' : 'впереди';
		return `${i + 1}. «${title(id)}» — ${st}`;
	});
	out.push(`Порядок понятий этапа (одно в день): ${status.join('; ')}.`);
	const others = order.filter((id) => id !== m.id).map((id) => `${id} — ${title(id)}`);
	if (others.length) out.push(`Другие понятия (если человек сам захочет о них): ${others.join('; ')}.`);
	return { pick, text: out.filter(Boolean).join('\n\n') };
}
