// Настройки → Напоминания: список правил по занятиям и пошаговый редактор правила
import { fail, redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getDb } from '$lib/server/db.js';
import { getProfile } from '$lib/server/stages.js';
import { ACTIVITIES, blankRule, describe } from '$lib/reminder-rules.js';
import { loadRules, getRule, saveRule, setEnabled, deleteRule } from '$lib/server/reminders.js';

export function load({ url }) {
	const db = getDb();
	const p = getProfile();
	const rules = loadRules(db).map((r) => ({ ...r, summary: describe(r) }));
	const editId = Number(url.searchParams.get('edit')) || null;
	const isNew = url.searchParams.has('new');
	const editing = editId ? getRule(db, editId) : isNew ? blankRule(ACTIVITIES[url.searchParams.get('new')] ? url.searchParams.get('new') : 'trigger') : null;
	return {
		stage: p.current_stage,
		chatSet: !!p.telegram_chat_id,
		botReady: !!env.TELEGRAM_BOT_TOKEN,
		groups: Object.entries(ACTIVITIES).map(([id, a]) => ({ id, ...a, rules: rules.filter((r) => r.activity === id) })),
		editing
	};
}

const id = (fd) => Number(fd.get('id')) || null;

export const actions = {
	save: async ({ request }) => {
		const fd = await request.formData();
		const t = (n) => String(fd.get(n) ?? '').trim();
		const raw = {
			id: id(fd),
			activity: t('activity'),
			period: t('period'),
			enabled: true,
			every_min: Number(t('every_min')),
			from_time: t('from_time'),
			to_time: t('to_time'),
			times: fd.getAll('time').map((x) => String(x).trim()),
			days: [0, 1, 2, 3, 4, 5, 6].map((i) => (fd.get('d' + i) ? '1' : '0')).join(''),
			month_day: Number(t('month_day')),
			skip_if_done: !!fd.get('skip_if_done')
		};
		if (raw.id) raw.enabled = getRule(getDb(), raw.id)?.enabled ?? true;
		const res = saveRule(getDb(), raw);
		if (res.error) return fail(400, { error: res.error });
		redirect(303, `/settings/reminders?saved=${res.id}`);
	},
	toggle: async ({ request }) => {
		const fd = await request.formData();
		const r = getRule(getDb(), id(fd));
		if (r) setEnabled(getDb(), r.id, !r.enabled);
		return { toggled: true };
	},
	delete: async ({ request }) => {
		const fd = await request.formData();
		if (id(fd)) deleteRule(getDb(), id(fd));
		return { deleted: true };
	}
};
