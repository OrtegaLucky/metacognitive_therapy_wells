// Напоминания в Telegram (SPEC 8). Запускается таймером mct-remind.timer каждую минуту.
// 1) Забирает нажатия «Остановить на сегодня» под прошлыми сообщениями.
// 2) По расписаниям (Настройки → Напоминания) шлёт то, чему пришло время (окно 10 минут). Совпавшие — одним сообщением.
// Базу только читает (её держит приложение); отметки об отправке и остановках — в reminders-sent.json рядом с базой.
// Запуск вручную: node --env-file=/opt/mct/.env scripts/remind.js [--dry-run]
import Database from 'better-sqlite3-multiple-ciphers';
import fs from 'node:fs';
import path from 'node:path';
import { sendTelegram, getUpdates, answerCallback, editText, reminderText } from '../src/lib/server/telegram.js';
import { ACTIVITIES, loadSchedules, dueSlot } from '../src/lib/server/reminders.js';

const DRY = process.argv.includes('--dry-run');
const key = process.env.DB_KEY ?? '';
if (!/^[0-9a-f]{64}$/.test(key)) {
	console.error('[remind] DB_KEY не задан');
	process.exit(1);
}
const token = process.env.TELEGRAM_BOT_TOKEN;
const origin = process.env.ORIGIN || 'https://it.onlab.su';
const dbFile = path.resolve(process.env.DB_PATH || 'data/app.db');
const stateFile = path.join(path.dirname(dbFile), 'reminders-sent.json');

const msk = new Date(Date.now() + 3 * 3600_000); // Москва: UTC+3 без перехода на летнее время
const day = msk.toISOString().slice(0, 10);
const nowMin = msk.getUTCHours() * 60 + msk.getUTCMinutes();
const weekday = (msk.getUTCDay() + 6) % 7; // 0 = пн
const dayStart = new Date(`${day}T00:00:00+03:00`).toISOString();

const db = new Database(dbFile, { readonly: true, fileMustExist: true });
db.pragma("cipher='sqlcipher'");
db.pragma('legacy=4');
db.pragma(`key='${key}'`);
const p = db.prepare('SELECT current_stage, telegram_chat_id FROM profile WHERE id = 1').get();
const schedules = loadSchedules(db);
const today = Object.fromEntries(
	db.prepare('SELECT kind, count(*) AS c FROM journal_entries WHERE created_at >= ? GROUP BY kind').all(dayStart).map((r) => [r.kind, r.c])
);
const lastReview = db.prepare('SELECT max(saved_at) AS t FROM stage_reviews WHERE saved_at IS NOT NULL').get()?.t;
const openExperiments = db.prepare('SELECT count(*) AS c FROM experiments WHERE completed_at IS NULL').get().c;
db.close();

let state = {};
try {
	state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
} catch {
	/* файла ещё нет */
}
if (state.day !== day) state = { day, sent: {}, stopped: {}, offset: state.offset ?? 0 }; // новый день — всё заново
state.sent ??= {};
state.stopped ??= {};
const save = () => !DRY && fs.writeFileSync(stateFile, JSON.stringify(state), { mode: 0o600 });

let failed = false;
const chat = String(p?.telegram_chat_id ?? '');

// 1. Нажатия «Остановить на сегодня»
if (!DRY && token && chat) {
	try {
		const updates = await getUpdates(token, state.offset ?? 0);
		for (const u of updates) {
			state.offset = u.update_id + 1;
			const q = u.callback_query;
			const m = /^stop:(\w+)$/.exec(q?.data ?? '');
			if (!q || !m || String(q.message?.chat?.id) !== chat || !ACTIVITIES[m[1]]) continue;
			state.stopped[m[1]] = day;
			await answerCallback(token, q.id, 'Сегодня больше не напомню').catch(() => {});
			const text = `${q.message.text}\n\n✓ Остановлено на сегодня: ${ACTIVITIES[m[1]].label.toLowerCase()}`;
			await editText(token, chat, q.message.message_id, text).catch(() => {});
			console.log(`[remind] остановлено на сегодня: ${m[1]}`);
		}
		save();
	} catch (e) {
		failed = true;
		console.error(`[remind] кнопки: ${e.message}`);
	}
}

// 2. Что пора напомнить
const stage = p?.current_stage ?? 1;
const done = {
	att: !!today.att,
	worry_window: !!today.worry_window,
	review: !!lastReview && Date.now() - new Date(lastReview).getTime() < 3 * 86400_000
};
const due = [];
for (const [a, s] of Object.entries(schedules)) {
	if (!s.enabled || stage < ACTIVITIES[a].from || s.days[weekday] !== '1') continue;
	if (state.stopped[a] === day) continue;
	if (s.skip_if_done && done[a]) continue;
	if (a === 'experiment' && !openExperiments) continue; // нечего отмечать
	const slot = dueSlot(s, nowMin);
	if (slot == null || state.sent[`${a}@${slot}`]) continue;
	due.push({ a, slot });
}

if (due.length) {
	const kind = (a) => (a === 'review' ? (stage >= 11 ? 'weekly' : 'interim') : a);
	const text = due.map(({ a }) => reminderText(kind(a), origin, { triggersToday: today.trigger ?? 0 })).join('\n\n');
	const buttons = due.map(({ a }) => ({ text: due.length > 1 ? `Хватит на сегодня: ${ACTIVITIES[a].short}` : 'Остановить на сегодня', data: `stop:${a}` }));
	if (DRY) console.log(`[remind] (пробно) отправил бы: ${due.map((d) => d.a).join(', ')}`);
	else {
		try {
			await sendTelegram(token, chat, text, buttons);
			for (const { a, slot } of due) state.sent[`${a}@${slot}`] = true;
			save();
			console.log(`[remind] отправлено: ${due.map((d) => d.a).join(', ')}`);
		} catch (e) {
			failed = true;
			console.error(`[remind] ${due.map((d) => d.a).join(', ')}: ${e.message}`);
		}
	}
}
process.exit(failed ? 1 : 0);
