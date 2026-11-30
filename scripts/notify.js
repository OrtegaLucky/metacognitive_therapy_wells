// Сообщение в Telegram о сбое служб (OnFailure=mct-alert@%n.service). Базу только читает — нужен chat id.
// Запуск: node --env-file=/opt/mct/.env scripts/notify.js "текст"
import Database from 'better-sqlite3-multiple-ciphers';
import path from 'node:path';
import { sendTelegram } from '../src/lib/server/telegram.js';

const text = process.argv.slice(2).join(' ').trim() || 'Сбой на сервере';
let chat = null;
try {
	const db = new Database(path.resolve(process.env.DB_PATH || 'data/app.db'), { readonly: true, fileMustExist: true });
	db.pragma("cipher='sqlcipher'");
	db.pragma('legacy=4');
	db.pragma(`key='${process.env.DB_KEY ?? ''}'`);
	chat = db.prepare('SELECT telegram_chat_id FROM profile WHERE id = 1').get()?.telegram_chat_id;
	db.close();
} catch (e) {
	console.error(`[notify] база не открылась: ${e.message}`);
}
try {
	await sendTelegram(process.env.TELEGRAM_BOT_TOKEN, chat, `⚠️ ${text}`);
	console.log('[notify] отправлено');
} catch (e) {
	console.error(`[notify] ${e.message}`);
	process.exit(1);
}
