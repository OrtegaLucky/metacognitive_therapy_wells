// Настройки → Напоминания: у каждого занятия своё расписание
import { fail } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getDb } from '$lib/server/db.js';
import { getProfile } from '$lib/server/stages.js';
import { ACTIVITIES, EVERY, TIME, toMin, loadSchedules, saveSchedule, describe } from '$lib/server/reminders.js';

export function load() {
	const sch = loadSchedules(getDb());
	const p = getProfile();
	return {
		stage: p.current_stage,
		chatSet: !!p.telegram_chat_id,
		botReady: !!env.TELEGRAM_BOT_TOKEN,
		every: EVERY,
		list: Object.entries(ACTIVITIES).map(([id, a]) => ({ id, ...a, s: sch[id], summary: describe(sch[id]) }))
	};
}

export const actions = {
	save: async ({ request }) => {
		const fd = await request.formData();
		const id = String(fd.get('activity') ?? '');
		if (!ACTIVITIES[id]) return fail(400, { error: 'Неизвестное напоминание.' });
		const t = (n) => String(fd.get(n) ?? '').trim();
		const mode = t('mode') === 'repeat' ? 'repeat' : 'times';
		const times = [...new Set(['time1', 'time2', 'time3'].map(t).filter(Boolean))].sort();
		if (times.some((x) => !TIME.test(x))) return fail(400, { id, error: 'Время — в формате ЧЧ:ММ.' });
		const every = Number(t('every_min'));
		const from = t('from_time');
		const to = t('to_time');
		const days = [0, 1, 2, 3, 4, 5, 6].map((i) => (fd.get('d' + i) ? '1' : '0')).join('');
		const enabled = !!fd.get('enabled');
		if (enabled && mode === 'times' && !times.length) return fail(400, { id, error: 'Укажите хотя бы одно время.' });
		if (mode === 'repeat') {
			if (!EVERY.includes(every)) return fail(400, { id, error: 'Выберите, как часто напоминать.' });
			if (!TIME.test(from) || !TIME.test(to) || toMin(from) >= toMin(to)) return fail(400, { id, error: '«С» должно быть раньше, чем «до».' });
		}
		if (enabled && days === '0000000') return fail(400, { id, error: 'Выберите хотя бы один день недели.' });
		const old = loadSchedules(getDb())[id];
		saveSchedule(getDb(), id, {
			enabled,
			mode,
			times: mode === 'times' ? times : old.times,
			every_min: mode === 'repeat' ? every : old.every_min,
			from_time: mode === 'repeat' ? from : old.from_time,
			to_time: mode === 'repeat' ? to : old.to_time,
			days,
			skip_if_done: !!fd.get('skip_if_done') && !!ACTIVITIES[id].skip
		});
		return { id, saved: true };
	}
};
