// Напоминания в Telegram (SPEC 8). Запускается таймером mct-remind.timer каждую минуту.
// 1) Забирает нажатия кнопок под прошлыми сообщениями: «Через 15 минут» и «Остановить на сегодня».
// 2) По правилам (Настройки → Напоминания) шлёт то, чему пришло время (окно 10 минут), и отложенное на 15 минут.
//    Совпавшие — одним сообщением.
// Базу только читает (её держит приложение); отметки об отправке и остановках — в reminders-sent.json рядом с базой.
// Запуск вручную: node --env-file=/opt/mct/.env scripts/remind.js [--dry-run]
import Database from 'better-sqlite3-multiple-ciphers';
import fs from 'node:fs';
import path from 'node:path';
import { sendTelegram, getUpdates, answerCallback, editText, reminderText } from '../src/lib/server/telegram.js';
import { ACTIVITIES, dueSlot, dayInfo } from '../src/lib/reminder-rules.js';
import { loadRules } from '../src/lib/server/reminders.js';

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
const info = dayInfo(msk);
const dayStart = new Date(`${day}T00:00:00+03:00`).toISOString();
const threeDays = new Date(Date.now() - 3 * 86400_000).toISOString();

const db = new Database(dbFile, { readonly: true, fileMustExist: true });
db.pragma("cipher='sqlcipher'");
db.pragma('legacy=4');
db.pragma(`key='${key}'`);
const p = db.prepare('SELECT current_stage, started_at, telegram_chat_id FROM profile WHERE id = 1').get();
const rules = loadRules(db);
const today = Object.fromEntries(
	db.prepare('SELECT kind, count(*) AS c FROM journal_entries WHERE created_at >= ? GROUP BY kind').all(dayStart).map((r) => [r.kind, r.c])
);
const recentReview = db.prepare('SELECT count(*) AS c FROM stage_reviews WHERE saved_at >= ?').get(threeDays).c > 0;
const recentGad = db.prepare("SELECT count(*) AS c FROM scales WHERE kind = 'gad7' AND taken_at >= ?").get(threeDays).c > 0;
const openExperiments = db.prepare('SELECT count(*) AS c FROM experiments WHERE completed_at IS NULL AND created_at >= ?').get(p?.started_at ?? '').c;
let dailyDone = {};
let question = ''; // вопрос дня из утреннего дейли — повторяем его в напоминании о триггерах
try {
	dailyDone = Object.fromEntries(db.prepare('SELECT kind, count(*) AS c FROM daily_checkins WHERE day = ? AND saved_at IS NOT NULL GROUP BY kind').all(day).map((r) => [r.kind, r.c > 0]));
	const m = db.prepare("SELECT summary FROM daily_checkins WHERE kind = 'morning' AND day = ? AND saved_at IS NOT NULL ORDER BY id DESC LIMIT 1").get(day);
	question = String(JSON.parse(m?.summary ?? '{}')?.question ?? '').trim().slice(0, 300);
} catch {
	/* таблицы ещё нет: приложение не открывало базу после обновления */
}
// Этап готов к итогу (момент помечает приложение в scenario_state, см. src/lib/server/now.js)
let finishReady = null;
try {
	const f = JSON.parse(db.prepare('SELECT data FROM scenario_state WHERE key = ?').get(`finish:${p?.current_stage ?? 1}`)?.data ?? '{}');
	if (f.ready_at && !(f.step >= 1)) finishReady = f;
} catch {
	/* таблицы ещё нет */
}
db.close();

let state = {};
try {
	state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
} catch {
	/* файла ещё нет */
}
if (state.day !== day) state = { day, sent: {}, stopped: {}, snoozed: {}, offset: state.offset ?? 0, finishInvited: state.finishInvited }; // новый день — всё заново
state.sent ??= {};
state.stopped ??= {};
state.snoozed ??= {}; // 'r<номер правила>' → минута суток, когда напомнить снова
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const save = () => !DRY && fs.writeFileSync(stateFile, JSON.stringify(state), { mode: 0o600 });

let failed = false;
const chat = String(p?.telegram_chat_id ?? '');

// 1. Нажатия «Остановить на сегодня»: stop:r<номер правила> (и старые кнопки stop:<занятие> — останавливают всё занятие)
if (!DRY && token && chat) {
	try {
		const updates = await getUpdates(token, state.offset ?? 0);
		for (const u of updates) {
			state.offset = u.update_id + 1;
			const q = u.callback_query;
			// «Через 15 минут»: snz:<номера правил через точку>
			const z = /^snz:([\d.]+)$/.exec(q?.data ?? '');
			if (q && z && String(q.message?.chat?.id) === chat) {
				const at = nowMin + 15;
				if (at >= 24 * 60) {
					await answerCallback(token, q.id, 'Сегодня уже поздно — до завтра').catch(() => {});
					continue;
				}
				for (const id of z[1].split('.').filter(Boolean)) state.snoozed[`r${id}`] = at;
				await answerCallback(token, q.id, `Напомню в ${hhmm(at)}`).catch(() => {});
				await editText(token, chat, q.message.message_id, `${q.message.text}\n\n⏰ Напомню в ${hhmm(at)}`).catch(() => {});
				console.log(`[remind] отложено на 15 минут: ${z[1]}`);
				continue;
			}
			const m = /^stop:(\w+)$/.exec(q?.data ?? '');
			if (!q || !m || String(q.message?.chat?.id) !== chat) continue;
			const rule = /^r\d+$/.test(m[1]) ? rules.find((r) => `r${r.id}` === m[1]) : null;
			const what = rule ? ACTIVITIES[rule.activity]?.label : ACTIVITIES[m[1]]?.label;
			if (!what) continue;
			state.stopped[m[1]] = true;
			await answerCallback(token, q.id, 'Сегодня больше не напомню').catch(() => {});
			await editText(token, chat, q.message.message_id, `${q.message.text}\n\n✓ Остановлено на сегодня: ${what.toLowerCase()}`).catch(() => {});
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
const done = { att: !!today.att, worry_window: !!today.worry_window, review: recentReview, gad7: recentGad, morning: !!dailyDone.morning, evening: !!dailyDone.evening };
const due = [];
for (const r of rules) {
	if (!r.enabled || stage < ACTIVITIES[r.activity].from) continue;
	if (state.stopped[`r${r.id}`] || state.stopped[r.activity]) continue;
	// Отложенное «через 15 минут»: пришло время — напоминаем (если занятие ещё не сделано)
	const z = state.snoozed[`r${r.id}`];
	if (z != null && nowMin >= z) {
		delete state.snoozed[`r${r.id}`];
		if (!done[r.activity] && !due.some((d) => d.r.activity === r.activity)) due.push({ r, slot: `z${z}` });
		continue;
	}
	if (r.skip_if_done && done[r.activity]) continue;
	if (r.activity === 'experiment' && !openExperiments) continue; // нечего отмечать
	const slot = dueSlot(r, nowMin, info);
	if (slot == null || state.sent[`r${r.id}@${slot}`]) continue;
	if (due.some((d) => d.r.activity === r.activity)) continue; // два правила одного занятия совпали — хватит одного
	due.push({ r, slot });
}

if (due.length) {
	const kind = (a) => (a === 'review' ? (stage >= 11 ? 'weekly' : 'interim') : a);
	const text = due.map(({ r }) => reminderText(kind(r.activity), origin, { triggersToday: today.trigger ?? 0, question })).join('\n\n');
	const link = due.length === 1 ? text.split('\n').at(-1) : '';
	const buttons = [
		...(link.startsWith('https://') ? [{ text: 'Открыть', url: link }] : []),
		{ text: 'Через 15 минут', data: `snz:${due.map(({ r }) => r.id).join('.')}` },
		...due.map(({ r }) => ({
			text: due.length > 1 ? `Хватит на сегодня: ${ACTIVITIES[r.activity].short}` : 'Остановить на сегодня',
			data: `stop:r${r.id}`
		}))
	];
	const names = due.map((d) => `${d.r.activity}#${d.r.id}`).join(', ');
	if (DRY) console.log(`[remind] (пробно) отправил бы: ${names}`);
	else {
		try {
			await sendTelegram(token, chat, text, buttons, { html: true });
			for (const { r, slot } of due) state.sent[`r${r.id}@${slot}`] = true;
			save();
			console.log(`[remind] отправлено: ${names}`);
		} catch (e) {
			failed = true;
			console.error(`[remind] ${names}: ${e.message}`);
		}
	}
}
// 3. Приглашение на итог этапа — один раз за этап, днём, если итог ещё не начат
if (finishReady && state.finishInvited !== stage && nowMin >= 10 * 60 && nowMin < 21 * 60 && token && chat) {
	if (DRY) console.log('[remind] (пробно) отправил бы приглашение на итог этапа');
	else {
		try {
			await sendTelegram(token, chat, reminderText('finish', origin), [{ text: 'Открыть', url: `${origin}/finish` }]);
			state.finishInvited = stage;
			save();
			console.log(`[remind] приглашение на итог этапа ${stage}`);
		} catch (e) {
			failed = true;
			console.error(`[remind] итог этапа: ${e.message}`);
		}
	}
}
process.exit(failed ? 1 : 0);
