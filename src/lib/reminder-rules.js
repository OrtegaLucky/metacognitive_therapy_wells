// Правила напоминаний (SPEC 8) — общая часть для браузера, сервера и scripts/remind.js (без $lib, без базы).
// Правило = занятие + периодичность + настройки этой периодичности. У занятия может быть несколько правил.

export const PERIODS = { intraday: 'В течение дня', daily: 'Каждый день', weekly: 'Каждую неделю', monthly: 'Каждый месяц' };
export const EVERY = [15, 30, 60, 90, 120, 180];
export const EVERY_LABEL = { 15: 'каждые 15 минут', 30: 'каждые 30 минут', 60: 'каждый час', 90: 'каждые полтора часа', 120: 'каждые 2 часа', 180: 'каждые 3 часа' };
export const DAY_NAMES = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

/** Занятия. from — с какого этапа напоминаем; skip — подпись галочки «не напоминать, если уже сделано». */
export const ACTIVITIES = {
	morning: { label: 'Утреннее дейли', short: 'дейли', from: 1, skip: 'Не напоминать, если сегодня дейли уже было' },
	trigger: { label: 'Заметить триггеры', short: 'триггеры', from: 2, skip: null },
	att: { label: 'Упражнение внимания', short: 'упражнение', from: 2, skip: 'Не напоминать, если сегодня упражнение уже сделано' },
	worry_window: { label: 'Время для беспокойства', short: 'беспокойство', from: 2, skip: 'Не напоминать, если сегодня время для беспокойства уже было' },
	evening: { label: 'Итог дня', short: 'итог дня', from: 1, skip: 'Не напоминать, если итог дня уже подведён' },
	experiment: { label: 'Эксперимент: итог дня', short: 'эксперимент', from: 3, skip: null },
	review: { label: 'Разбор', short: 'разбор', from: 2, skip: 'Не напоминать, если разбор был за последние 3 дня' },
	gad7: { label: 'Шкала GAD-7', short: 'GAD-7', from: 1, skip: 'Не напоминать, если шкала пройдена за последние 3 дня' }
};

export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const toMin = (t) => (TIME.test(t ?? '') ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);

/** Новое правило с разумными значениями для периодичности. */
export function blankRule(activity = 'trigger', period = 'daily') {
	return {
		id: null,
		activity,
		period,
		enabled: true,
		every_min: 60,
		from_time: '07:00',
		to_time: '20:00',
		times: period === 'intraday' ? [] : ['19:00'],
		days: period === 'intraday' ? '1111100' : period === 'weekly' ? '0000001' : '1111111',
		month_day: 1,
		skip_if_done: false
	};
}

/** Проверка правила из формы. Возвращает { rule } или { error } по-русски. */
export function validate(r) {
	if (!ACTIVITIES[r.activity]) return { error: 'Выберите занятие.' };
	if (!PERIODS[r.period]) return { error: 'Выберите, как часто напоминать.' };
	const times = [...new Set((r.times ?? []).filter(Boolean))].sort();
	if (times.some((t) => !TIME.test(t))) return { error: 'Время — в формате ЧЧ:ММ.' };
	if (!/^[01]{7}$/.test(r.days ?? '')) return { error: 'Дни недели указаны неверно.' };
	const rule = { ...r, times, month_day: Number(r.month_day) || 0, every_min: Number(r.every_min) };
	if (r.period === 'intraday') {
		if (!EVERY.includes(rule.every_min)) return { error: 'Выберите, как часто напоминать.' };
		if (!TIME.test(r.from_time) || !TIME.test(r.to_time) || toMin(r.from_time) >= toMin(r.to_time)) return { error: '«С» должно быть раньше, чем «до».' };
		if (rule.days === '0000000') return { error: 'Выберите хотя бы один день недели.' };
	} else {
		if (!times.length) return { error: 'Укажите время.' };
		if (r.period !== 'monthly' && rule.days === '0000000') return { error: 'Выберите хотя бы один день недели.' };
		if (r.period === 'monthly' && !(rule.month_day >= 0 && rule.month_day <= 28)) return { error: 'Выберите число месяца.' };
	}
	if (!ACTIVITIES[r.activity].skip) rule.skip_if_done = false;
	return { rule };
}

/** Сведения о дне (московское время): день недели 0 = пн, число, последний ли это день месяца. */
export function dayInfo(msk) {
	const y = msk.getUTCFullYear();
	const m = msk.getUTCMonth();
	const d = msk.getUTCDate();
	return { weekday: (msk.getUTCDay() + 6) % 7, monthDay: d, lastDay: new Date(Date.UTC(y, m + 1, 0)).getUTCDate() === d };
}

/** Минуты суток, когда правило напоминает в этот день (пустой список — не в этот день). */
export function slots(r, info) {
	if (r.period === 'monthly') {
		const hit = r.month_day === 0 ? info.lastDay : info.monthDay === r.month_day;
		if (!hit) return [];
	} else if (r.days[info.weekday] !== '1') return [];
	if (r.period !== 'intraday') return r.times.map(toMin).filter((m) => m != null).sort((a, b) => a - b);
	const out = [];
	const from = toMin(r.from_time);
	const to = toMin(r.to_time);
	if (from == null || to == null || !r.every_min) return out;
	for (let m = from; m <= to; m += r.every_min) out.push(m);
	return out;
}

/** Последний наступивший слот, если с него прошло меньше win минут (после перерыва не шлём пачкой). */
export function dueSlot(r, nowMin, info, win = 10) {
	const past = slots(r, info).filter((m) => m <= nowMin && nowMin < m + win);
	return past.length ? past[past.length - 1] : null;
}

function daysText(days) {
	if (days === '1111111') return 'каждый день';
	if (days === '1111100') return 'пн–пт';
	if (days === '0000011') return 'сб, вс';
	return DAY_NAMES.filter((_, i) => days[i] === '1').join(', ') || 'дни не выбраны';
}

/** По-русски одной фразой: «каждый час с 07:00 до 20:00, пн–пт». */
export function describe(r) {
	const times = r.times.length ? r.times.join(', ') : 'время не задано';
	if (r.period === 'intraday') return `${EVERY_LABEL[r.every_min] ?? ''} с ${r.from_time} до ${r.to_time}, ${daysText(r.days)}`;
	if (r.period === 'daily') return r.days === '1111111' ? `каждый день в ${times}` : `в ${times}, ${daysText(r.days)}`;
	if (r.period === 'weekly') return `каждую неделю: ${DAY_NAMES.filter((_, i) => r.days[i] === '1').join(', ') || 'день не выбран'}, в ${times}`;
	return `каждый месяц ${r.month_day === 0 ? 'в последний день' : r.month_day + '-го числа'}, в ${times}`;
}
