// Единая лента событий и сводки по дням (docs/ux/03-structure.md, раздел 8).
// Таблицы не меняем: события собираются из записей, разговоров, шкал, разборов, экспериментов и переходов этапов.
// Событие: { at, day, stage, type: practice | talk | measure | milestone, kind, id, p, counts }
//   counts — засчитывается ли день как день практики.
import { getDb } from './db.js';
import { runStart } from './stages.js';

const MSK = 3 * 3600_000;
/** Дата по Москве (YYYY-MM-DD) для момента ISO. */
export const dayOf = (iso) => new Date(Date.parse(iso) + MSK).toISOString().slice(0, 10);
export const todayKey = () => dayOf(new Date().toISOString());
export const dayStartIso = (day) => new Date(day + 'T00:00:00+03:00').toISOString();
export const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400_000).toISOString().slice(0, 10);
/** Минуты от начала суток по Москве. */
export const mskMinutes = (d = new Date()) => {
	const m = new Date(d.getTime() + MSK);
	return m.getUTCHours() * 60 + m.getUTCMinutes();
};
export const hm = (s) => {
	const m = /^(\d{1,2}):(\d{2})$/.exec(s ?? '');
	return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const parse = (s) => {
	try {
		return JSON.parse(s ?? '{}') ?? {};
	} catch {
		return {};
	}
};

/** Шаг эксперимента 1..3: подготовка → проведение → разбор и вывод. */
export function experimentStep(x) {
	if (x.completed_at) return 3;
	const isDaily = x.kind === 'stop_reassurance' || x.kind === 'day_with_without' || x.kind === 'worry_mismatch';
	if (!isDaily && (x.what_happened?.trim() || x.gpt_questions)) return 3;
	return 2;
}

/** Все события текущей практики с момента since (ISO), по времени. */
export function events(since = runStart()) {
	const db = getDb();
	const out = [];
	for (const e of db.prepare('SELECT id, created_at, stage, kind, payload FROM journal_entries WHERE created_at >= ?').all(since))
		out.push({ at: e.created_at, day: dayOf(e.created_at), stage: e.stage, type: 'practice', kind: e.kind, id: e.id, p: parse(e.payload), counts: true });
	for (const d of db.prepare('SELECT id, kind, day, stage, saved_at, summary FROM daily_checkins WHERE saved_at IS NOT NULL AND saved_at >= ?').all(since))
		out.push({ at: d.saved_at, day: d.day, stage: d.stage, type: 'talk', kind: d.kind, id: d.id, p: parse(d.summary), counts: true });
	for (const s of db.prepare("SELECT id, taken_at, total FROM scales WHERE kind = 'gad7' AND taken_at >= ?").all(since))
		out.push({ at: s.taken_at, day: dayOf(s.taken_at), type: 'measure', kind: 'gad7', id: s.id, p: { total: s.total }, counts: false });
	for (const r of db.prepare('SELECT id, stage, kind, saved_at FROM stage_reviews WHERE saved_at IS NOT NULL AND saved_at >= ?').all(since))
		out.push({ at: r.saved_at, day: dayOf(r.saved_at), stage: r.stage, type: 'talk', kind: r.kind === 'interim' ? 'interim' : 'review', id: r.id, p: {}, counts: true });
	for (const x of db.prepare('SELECT * FROM experiments WHERE created_at >= ?').all(since)) {
		out.push({ at: x.created_at, day: dayOf(x.created_at), stage: x.stage, type: 'practice', kind: 'experiment', id: x.id, p: { kind: x.kind, step: 1 }, counts: true });
		if (x.completed_at)
			out.push({ at: x.completed_at, day: dayOf(x.completed_at), stage: x.stage, type: 'practice', kind: 'experiment_done', id: x.id, p: { kind: x.kind, before: x.belief_before_percent, after: x.belief_after_percent }, counts: true });
	}
	for (const h of db.prepare('SELECT id, stage, started_at FROM stage_history WHERE started_at > ?').all(since))
		out.push({ at: h.started_at, day: dayOf(h.started_at), stage: h.stage, type: 'milestone', kind: 'stage', id: h.id, p: { stage: h.stage }, counts: false });
	return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** Дни практики: множество дат, в которые было хоть что-то из практики. */
export function practiceDays(since = runStart()) {
	return new Set(events(since).filter((e) => e.counts).map((e) => e.day));
}

/** «N из M дней в практике» за последние n дней (но не раньше начала практики). */
export function practiceStats(n = 14) {
	const today = todayKey();
	const start = dayOf(runStart());
	const from = addDays(today, -(n - 1)) > start ? addDays(today, -(n - 1)) : start;
	const days = practiceDays(dayStartIso(from));
	const list = [];
	for (let d = from; d <= today; d = addDays(d, 1)) list.push({ day: d, on: days.has(d) });
	return { done: list.filter((x) => x.on).length, total: list.length, list, allDays: practiceDays().size };
}

/** Сводка одного дня (для итога дня, ленты, «Сейчас»). */
export function daySummary(day = todayKey()) {
	const ev = events(dayStartIso(day)).filter((e) => e.day === day);
	const trig = ev.filter((e) => e.kind === 'trigger');
	const win = ev.filter((e) => e.kind === 'worry_window').at(-1);
	const att = ev.filter((e) => e.kind === 'att');
	return {
		day,
		postponed: trig.filter((e) => e.p.postponed !== false).length,
		notPostponed: trig.filter((e) => e.p.postponed === false).length,
		triggers: trig.map((e) => ({ at: e.at, note: e.p.note ?? '', postponed: e.p.postponed !== false })),
		// Время для беспокойства: null — не было; 0 — не понадобилось; N — минут
		worryMinutes: win ? (win.p.wanted_to_worry ? Number(win.p.minutes_used) || 15 : 0) : null,
		attMinutes: att.reduce((s, e) => s + (Number(e.p.minutes) || 0), 0),
		att: att.length > 0,
		morning: ev.some((e) => e.kind === 'morning'),
		evening: ev.some((e) => e.kind === 'evening'),
		experimentsDone: ev.filter((e) => e.kind === 'experiment_done').length,
		other: ev.filter((e) => ['type2', 'free', 'problem'].includes(e.kind)).length,
		events: ev
	};
}

/** Строка итога дня для ленты: «4 отложено · беспокойства 0 мин · упражнение 12 мин». */
export function dayLine(s) {
	const parts = [];
	if (s.postponed || s.notPostponed) parts.push(`отложено ${s.postponed}`);
	if (s.worryMinutes !== null) parts.push(`беспокойства ${s.worryMinutes} мин`);
	if (s.att) parts.push(`упражнение ${s.attMinutes} мин`);
	if (s.experimentsDone) parts.push(s.experimentsDone === 1 ? 'эксперимент ✓' : `экспериментов ${s.experimentsDone} ✓`);
	if (s.morning) parts.push('утро');
	if (s.evening) parts.push('итог дня');
	if (s.other) parts.push(`записей ${s.other}`);
	return parts.join(' · ');
}

/** Лента по дням: последние limit дней, где что-то было (новые сверху). */
export function feedDays(limit = 30) {
	const byDay = new Map();
	for (const e of events()) {
		if (!byDay.has(e.day)) byDay.set(e.day, []);
		byDay.get(e.day).push(e);
	}
	return [...byDay.keys()]
		.sort()
		.reverse()
		.slice(0, limit)
		.map((day) => {
			const s = daySummary(day);
			return { day, line: dayLine(s), summary: { ...s, events: undefined }, events: byDay.get(day).reverse() };
		});
}

/** Неделя времени для беспокойства: 7 последних дней — 'empty' | 'used' | null. */
export function worryWeek(day = todayKey()) {
	const out = [];
	for (let i = 6; i >= 0; i--) {
		const d = addDays(day, -i);
		const m = daySummary(d).worryMinutes;
		out.push({ day: d, state: m === null ? null : m === 0 ? 'empty' : 'used' });
	}
	return out;
}

/** О чём чаще беспокоился: темы из записей «Отложить» с момента since. */
export function worryTopics(since, limit = 5) {
	const counts = new Map();
	for (const e of events(since)) {
		if (e.kind !== 'trigger') continue;
		const t = String(e.p.note ?? '').trim().replace(/\s+/g, ' ');
		if (!t) continue;
		const key = t.toLowerCase();
		const cur = counts.get(key) ?? { text: t, n: 0 };
		cur.n++;
		counts.set(key, cur);
	}
	return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, limit);
}

/** Сдвиги за период: отложено, пустые окна, упражнения. */
export function shifts(since) {
	const ev = events(since);
	const wins = ev.filter((e) => e.kind === 'worry_window');
	return {
		postponed: ev.filter((e) => e.kind === 'trigger' && e.p.postponed !== false).length,
		worryEmpty: wins.filter((e) => !e.p.wanted_to_worry).length,
		worryTotal: wins.length,
		att: ev.filter((e) => e.kind === 'att').length,
		experimentsDone: ev.filter((e) => e.kind === 'experiment_done').length
	};
}

/** Сколько полных дней без единой отметки практики до сегодняшнего дня. */
export function daysSinceLastPractice() {
	const days = [...practiceDays()].sort();
	const last = days.at(-1);
	if (!last) return null;
	return Math.round((Date.parse(todayKey() + 'T12:00:00Z') - Date.parse(last + 'T12:00:00Z')) / 86400_000);
}
