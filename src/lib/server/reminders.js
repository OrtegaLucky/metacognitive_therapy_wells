// Правила напоминаний в базе. Без $lib/$env: модуль используют и приложение, и scripts/remind.js.
import { ACTIVITIES, validate } from '../reminder-rules.js';

const parseTimes = (s) => {
	try {
		const v = JSON.parse(s ?? '[]');
		return Array.isArray(v) ? v : [];
	} catch {
		return [];
	}
};

const fromRow = (r) => ({
	id: r.id,
	activity: r.activity,
	period: r.period,
	enabled: !!r.enabled,
	every_min: r.every_min,
	from_time: r.from_time,
	to_time: r.to_time,
	times: parseTimes(r.times),
	days: r.days,
	month_day: r.month_day,
	skip_if_done: !!r.skip_if_done
});

/** Все правила по порядку занятий, внутри — по номеру. */
export function loadRules(db) {
	const order = Object.keys(ACTIVITIES);
	return db
		.prepare('SELECT * FROM reminder_rules ORDER BY id')
		.all()
		.filter((r) => ACTIVITIES[r.activity])
		.map(fromRow)
		.sort((a, b) => order.indexOf(a.activity) - order.indexOf(b.activity) || a.id - b.id);
}

export const getRule = (db, id) => {
	const r = db.prepare('SELECT * FROM reminder_rules WHERE id = ?').get(id);
	return r ? fromRow(r) : null;
};

/** Сохраняет правило (новое — без id). Возвращает { id } или { error }. */
export function saveRule(db, raw) {
	const { rule, error } = validate(raw);
	if (error) return { error };
	const v = [rule.activity, rule.period, rule.enabled ? 1 : 0, rule.every_min || 60, rule.from_time || '07:00', rule.to_time || '20:00', JSON.stringify(rule.times), rule.days, rule.month_day, rule.skip_if_done ? 1 : 0];
	if (rule.id) {
		db.prepare(
			'UPDATE reminder_rules SET activity = ?, period = ?, enabled = ?, every_min = ?, from_time = ?, to_time = ?, times = ?, days = ?, month_day = ?, skip_if_done = ? WHERE id = ?'
		).run(...v, rule.id);
		return { id: rule.id };
	}
	const id = db
		.prepare('INSERT INTO reminder_rules (activity, period, enabled, every_min, from_time, to_time, times, days, month_day, skip_if_done) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
		.run(...v).lastInsertRowid;
	return { id: Number(id) };
}

export const setEnabled = (db, id, on) => db.prepare('UPDATE reminder_rules SET enabled = ? WHERE id = ?').run(on ? 1 : 0, id);
export const deleteRule = (db, id) => db.prepare('DELETE FROM reminder_rules WHERE id = ?').run(id);

/** Первое время ежедневного правила занятия — для экрана и календаря (или null). */
export function firstTime(rules, activity) {
	const r = rules.find((x) => x.activity === activity && x.enabled && x.period === 'daily' && x.times.length);
	return r ? r.times[0] : null;
}
