// Настройки: Telegram chat id, проверка бота; расписания напоминаний — на отдельном экране /settings/reminders
import { fail } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getDb } from '$lib/server/db.js';
import { getProfile } from '$lib/server/stages.js';
import { sendTelegram } from '$lib/server/telegram.js';
import { ACTIVITIES, loadSchedules, describe } from '$lib/server/reminders.js';

export function load() {
	const sch = loadSchedules(getDb());
	return {
		profile: getProfile(),
		botReady: !!env.TELEGRAM_BOT_TOKEN,
		reminders: Object.entries(ACTIVITIES).map(([id, a]) => ({ label: a.label, summary: describe(sch[id]) }))
	};
}

export const actions = {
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
	}
};
