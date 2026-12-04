// Тема дня для утреннего дейли: механики метода (content/mechanics.json) по очереди и с разных сторон.
// Как в чартах: механики текущего этапа звучат чаще, прошлых — реже; давно не звучавшая поднимается выше.
// История — из итогов утра (summary.topic, summary.question) и вечера (summary.question_answer) в daily_checkins.
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '$lib/server/db.js';

const parse = (s, d = null) => {
	try {
		return s ? JSON.parse(s) : d;
	} catch {
		return d;
	}
};
const cut = (s, n = 200) => (s ?? '').toString().replace(/\s+/g, ' ').trim().slice(0, n);
const dm = (day) => day.slice(8, 10) + '.' + day.slice(5, 7);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400_000);

/** Каталог механик и «углов» (правка файла видна сразу, без перезапуска). */
export function catalog() {
	return JSON.parse(fs.readFileSync(path.resolve('content/mechanics.json'), 'utf8'));
}

export const mechanicTitle = (id, cat = catalog()) => cat.mechanics.find((m) => m.id === id)?.title ?? '';
export const angleLabel = (id, cat = catalog()) => cat.angles.find((a) => a.id === id)?.label ?? '';

/** Что обсуждали утром (и что ответили вечером) с начала практики, по дням, старые сначала. */
export function topicHistory(since) {
	const rows = getDb()
		.prepare("SELECT kind, day, summary FROM daily_checkins WHERE saved_at IS NOT NULL AND started_at >= ? ORDER BY day, kind DESC")
		.all(since);
	const byDay = new Map();
	for (const r of rows) {
		const s = parse(r.summary, {});
		const d = byDay.get(r.day) ?? { day: r.day };
		if (r.kind === 'morning' && s.topic?.mechanic) Object.assign(d, { mechanic: s.topic.mechanic, angle: s.topic.angle, takeaway: s.topic.takeaway, question: s.question });
		if (r.kind === 'evening' && s.question_answer) d.answer = s.question_answer;
		byDay.set(r.day, d);
	}
	return [...byDay.values()].filter((d) => d.mechanic);
}

/** Тема на сегодня: { mechanic, angle } — одна и та же весь день (зависит только от истории до сегодня). */
export function pickTopic(stage, history, today, cat = catalog()) {
	const past = history.filter((h) => h.day < today);
	const cands = cat.mechanics.filter((m) => m.from <= stage);
	if (!cands.length) return null;
	const last = past.at(-1)?.mechanic;
	const scored = cands.map((m, i) => {
		const mine = past.filter((h) => h.mechanic === m.id);
		const gap = mine.length ? daysBetween(mine.at(-1).day, today) : 30;
		// Новая на этом этапе — чаще всех, главная на этапе — часто, прошлые — реже
		const weight = m.from === stage ? 4 : m.core.includes(stage) ? 3 : 1;
		return { m, i, n: mine.length, score: weight * gap - (m.id === last && cands.length > 1 ? 1000 : 0) };
	});
	scored.sort((a, b) => b.score - a.score || a.n - b.n || a.i - b.i);
	const m = scored[0].m;
	// Угол: ещё не звучавший для этой механики, иначе — самый давний
	const used = past.filter((h) => h.mechanic === m.id).map((h) => h.angle);
	const fresh = cat.angles.find((a) => !used.includes(a.id));
	const angle = fresh ?? cat.angles.slice().sort((a, b) => used.lastIndexOf(a.id) - used.lastIndexOf(b.id))[0];
	return { mechanic: m.id, angle: angle.id };
}

/** Текст для модели: тема дня с подсказками и что уже обсуждали. */
export function topicData(stage, since, today) {
	const cat = catalog();
	const history = topicHistory(since);
	const pick = pickTopic(stage, history, today, cat);
	if (!pick) return { pick: null, text: '' };
	const m = cat.mechanics.find((x) => x.id === pick.mechanic);
	const out = [
		`Тема дня (подобрана по истории): «${m.title}» [${m.id}], угол: ${angleLabel(pick.angle, cat)} [${pick.angle}].\n` +
			`- Суть: ${m.points}\n- Частая путаница: ${m.traps}\n- Что можно заметить днём: ${m.try}`
	];
	const past = history.filter((h) => h.day < today);
	if (past.length) {
		out.push(
			'Что уже обсуждали (старые сначала):\n' +
				past
					.slice(-10)
					.map(
						(h) =>
							`- ${dm(h.day)}: «${mechanicTitle(h.mechanic, cat)}» (${angleLabel(h.angle, cat) || h.angle})` +
							(h.takeaway ? `; вывод человека: ${cut(h.takeaway)}` : '') +
							(h.question ? `; вопрос на день: ${cut(h.question, 150)}` : '') +
							(h.answer ? `; вечером заметил: ${cut(h.answer)}` : '')
					)
					.join('\n')
		);
		const counts = cat.mechanics
			.filter((x) => x.from <= stage)
			.map((x) => `${x.title} — ${past.filter((h) => h.mechanic === x.id).length}`)
			.join('; ');
		out.push(`Сколько раз звучала каждая механика: ${counts}.`);
	} else out.push('Тем ещё не обсуждали — это первая.');
	const others = cat.mechanics.filter((x) => x.from <= stage && x.id !== m.id).map((x) => `${x.id} — ${x.title}`);
	if (others.length) out.push(`Другие механики (если человек сам захочет о них): ${others.join('; ')}.`);
	return { pick, text: out.join('\n\n') };
}
