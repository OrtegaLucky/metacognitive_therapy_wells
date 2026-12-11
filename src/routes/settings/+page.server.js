// Настройки: текущая практика (цепочка, перезапуск), напоминания, Telegram chat id, проверка бота
import { fail, redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getDb } from '$lib/server/db.js';
import { getProfile, daysSince } from '$lib/server/stages.js';
import { sendTelegram } from '$lib/server/telegram.js';
import { ACTIVITIES, describe } from '$lib/reminder-rules.js';
import { loadRules } from '$lib/server/reminders.js';
import { currentRun, listRuns, restartPractice } from '$lib/server/practice.js';
import { parseStress, addStress, removeStress, listStress } from '$lib/server/stress.js';
import { DEFAULT_MODEL, modelList } from '$lib/server/llm.js';

export function load() {
	const p = getProfile();
	const run = currentRun();
	const runs = listRuns();
	return {
		profile: p,
		botReady: !!env.TELEGRAM_BOT_TOKEN,
		reminders: loadRules(getDb())
			.filter((r) => r.enabled)
			.map((r) => ({ label: ACTIVITIES[r.activity].label, summary: describe(r) })),
		stress: listStress(),
		models: modelList(),
		defaultModel: DEFAULT_MODEL,
		notes: getDb().prepare('SELECT id, created_at, path, text FROM friction_notes ORDER BY id DESC LIMIT 100').all(),
		practice: { number: runs.length, started_at: run.started_at, days: daysSince(run.started_at) + 1, stage: p.current_stage, past: runs.length - 1 }
	};
}

export const actions = {
	noteDel: async ({ request }) => {
		getDb().prepare('DELETE FROM friction_notes WHERE id = ?').run(Number((await request.formData()).get('id')));
		return { noteRemoved: true };
	},
	stressAdd: async ({ request }) => {
		const p = parseStress((await request.formData()).get('word'));
		if (p.error) return fail(400, { stressError: p.error });
		addStress(p);
		return { stressAdded: p.marked.replace(/\+(.)/, (_, v) => v.toUpperCase()) };
	},
	stressDel: async ({ request }) => {
		removeStress((await request.formData()).get('word'));
		return { stressRemoved: true };
	},
	theme: async ({ request }) => {
		const t = String((await request.formData()).get('theme') ?? '');
		if (!['graphite', 'lime', 'sky'].includes(t)) return fail(400, { error: 'Неизвестная тема.' });
		getDb().prepare('UPDATE profile SET theme = ? WHERE id = 1').run(t);
		return { themeSaved: true };
	},
	save: async ({ request }) => {
		const fd = await request.formData();
		const chat = String(fd.get('telegram_chat_id') ?? '').trim();
		if (chat && !/^-?\d{1,20}$/.test(chat)) return fail(400, { error: 'Telegram chat id — только цифры.' });
		getDb().prepare('UPDATE profile SET telegram_chat_id = ? WHERE id = 1').run(chat || null);
		return { saved: true };
	},
	telegram: async () => {
		try {
			await sendTelegram(env.TELEGRAM_BOT_TOKEN, getProfile().telegram_chat_id, 'Проверка: напоминания будут приходить сюда.');
			return { tgOk: true };
		} catch (e) {
			return fail(400, { tgError: 'Не отправилось: ' + e.message });
		}
	},
	restart: async ({ request }) => {
		const fd = await request.formData();
		if (fd.get('confirm') !== 'yes') return fail(400, { restartError: 'Отметьте, что понимаете, что практика начнётся заново.' });
		restartPractice();
		redirect(303, '/?restarted=1');
	}
};
