// Расписания напоминаний (SPEC 8): у каждого занятия своё — время или «повторять каждые N минут с … до …», дни недели.
// Без $lib и $env: модуль используют и приложение, и scripts/remind.js. База передаётся параметром.

export const EVERY = [15, 30, 60, 90, 120, 180];
export const DAY_NAMES = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

/** Занятия. from — с какого этапа напоминаем; skip — подпись галочки «не напоминать, если уже сделано». */
export const ACTIVITIES = {
	trigger: { label: 'Заметить триггеры', hint: 'Короткое «Был триггер? Отложите и отметьте» в течение дня.', short: 'триггеры', from: 2, skip: null },
	att: { label: 'Упражнение внимания', hint: 'Ссылка на упражнения.', short: 'упражнение', from: 2, skip: 'Не напоминать, если сегодня упражнение уже сделано' },
	worry_window: { label: 'Вечернее окно', hint: 'Ссылка на 15-минутное окно для беспокойства.', short: 'окно', from: 2, skip: 'Не напоминать, если сегодня окно уже было' },
	experiment: { label: 'Эксперимент: итог дня', hint: 'Отметить, как прошёл день эксперимента.', short: 'эксперимент', from: 3, skip: null },
	review: {
		label: 'Разбор',
		hint: 'На этапах 2–10 — промежуточный разбор, на 11-м — недельная проверка.',
		short: 'разбор',
		from: 2,
		skip: 'Не напоминать, если разбор был за последние 3 дня'
	}
};

const base = { enabled: true, mode: 'times', times: [], every_min: 60, from_time: '07:00', to_time: '20:00', days: '1111111', skip_if_done: false };
export const DEFAULTS = {
	trigger: { ...base, mode: 'repeat', days: '1111100' },
	att: { ...base, times: ['12:10'] },
	worry_window: { ...base, times: ['18:00'] },
	experiment: { ...base, enabled: false, times: ['21:00'] },
	review: { ...base, times: ['19:00'], days: '0000001' }
};

export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const toMin = (t) => (TIME.test(t ?? '') ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);

function parseTimes(s) {
	try {
		const v = JSON.parse(s ?? '[]');
		return Array.isArray(v) ? v.filter((t) => TIME.test(t)) : [];
	} catch {
		return [];
	}
}

/** Все расписания: сохранённые поверх значений по умолчанию. */
export function loadSchedules(db) {
	const rows = Object.fromEntries(db.prepare('SELECT * FROM reminder_schedules').all().map((r) => [r.activity, r]));
	const out = {};
	for (const [a, d] of Object.entries(DEFAULTS)) {
		const r = rows[a];
		out[a] = r
			? {
					enabled: !!r.enabled,
					mode: r.mode === 'repeat' ? 'repeat' : 'times',
					times: parseTimes(r.times),
					every_min: EVERY.includes(r.every_min) ? r.every_min : d.every_min,
					from_time: TIME.test(r.from_time ?? '') ? r.from_time : d.from_time,
					to_time: TIME.test(r.to_time ?? '') ? r.to_time : d.to_time,
					days: /^[01]{7}$/.test(r.days ?? '') ? r.days : d.days,
					skip_if_done: !!r.skip_if_done
				}
			: { ...d, times: [...d.times] };
	}
	return out;
}

export function saveSchedule(db, activity, s) {
	db.prepare(
		`INSERT INTO reminder_schedules (activity, enabled, mode, times, every_min, from_time, to_time, days, skip_if_done)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(activity) DO UPDATE SET enabled = excluded.enabled, mode = excluded.mode, times = excluded.times,
		   every_min = excluded.every_min, from_time = excluded.from_time, to_time = excluded.to_time,
		   days = excluded.days, skip_if_done = excluded.skip_if_done`
	).run(activity, s.enabled ? 1 : 0, s.mode, JSON.stringify(s.times), s.every_min, s.from_time, s.to_time, s.days, s.skip_if_done ? 1 : 0);
}

/** Минуты суток, когда занятие напоминает. */
export function slots(s) {
	if (s.mode === 'times') return s.times.map(toMin).filter((m) => m != null).sort((a, b) => a - b);
	const out = [];
	const from = toMin(s.from_time);
	const to = toMin(s.to_time);
	if (from == null || to == null || !s.every_min) return out;
	for (let m = from; m <= to; m += s.every_min) out.push(m);
	return out;
}

/** Последний наступивший слот, если с него прошло меньше win минут (чтобы после перерыва не слать пачкой). */
export function dueSlot(s, nowMin, win = 10) {
	const past = slots(s).filter((m) => m <= nowMin && nowMin < m + win);
	return past.length ? past[past.length - 1] : null;
}

/** Первое время занятия «в определённое время» — для экрана и календаря. */
export const firstTime = (s) => (s?.enabled && s.mode === 'times' ? (s.times[0] ?? null) : null);

/** Кратко по-русски: «каждый час, 07:00–20:00, пн–пт». */
export function describe(s) {
	if (!s.enabled) return 'выключено';
	const every = { 15: 'каждые 15 минут', 30: 'каждые 30 минут', 60: 'каждый час', 90: 'каждые полтора часа', 120: 'каждые 2 часа', 180: 'каждые 3 часа' };
	const when = s.mode === 'repeat' ? `${every[s.every_min]}, ${s.from_time}–${s.to_time}` : s.times.join(', ') || 'время не задано';
	const days =
		s.days === '1111111' ? 'каждый день' : s.days === '1111100' ? 'пн–пт' : s.days === '0000011' ? 'сб, вс' : DAY_NAMES.filter((_, i) => s.days[i] === '1').join(', ') || 'дни не выбраны';
	return `${when}, ${days}`;
}
