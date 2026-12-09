// Бот Telegram (SPEC 8). Без $env — модуль используют и приложение, и scripts/remind.js.
// Токен в журнал не попадает: в ошибке только код ответа и описание от Telegram.

async function call(token, method, body) {
	if (!token) throw new Error('не задан TELEGRAM_BOT_TOKEN');
	let res;
	try {
		res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(15_000)
		});
	} catch {
		throw new Error('Telegram недоступен с сервера');
	}
	const out = await res.json().catch(() => ({}));
	if (!res.ok || !out.ok) {
		const d = String(out.description ?? '');
		if (res.status === 401) throw new Error('неверный токен бота');
		if (/chat not found|bot can't initiate|blocked/i.test(d)) throw new Error('бот не может вам написать — откройте бота и нажмите «Start»');
		throw new Error(`Telegram ответил ${res.status}: ${d.slice(0, 120)}`);
	}
	return out.result;
}

/** Сообщение; buttons — [{ text, data } | { text, url }] — кнопки под сообщением, каждая в своей строке. */
export async function sendTelegram(token, chatId, text, buttons = [], { html = false } = {}) {
	if (!chatId) throw new Error('не указан Telegram chat id в настройках');
	const body = { chat_id: chatId, text, disable_web_page_preview: true };
	if (html) body.parse_mode = 'HTML'; // тексты reminderText — с <b>, вставки экранированы
	if (buttons.length) body.reply_markup = { inline_keyboard: buttons.map((b) => [b.url ? { text: b.text, url: b.url } : { text: b.text, callback_data: b.data }]) };
	return call(token, 'sendMessage', body);
}

/** Нажатия на кнопки с прошлого раза. offset — номер следующего обновления. */
export const getUpdates = (token, offset) => call(token, 'getUpdates', { offset, timeout: 0, allowed_updates: ['callback_query'] });
export const answerCallback = (token, id, text) => call(token, 'answerCallbackQuery', { callback_query_id: id, text });
export const editText = (token, chatId, messageId, text) =>
	call(token, 'editMessageText', { chat_id: chatId, message_id: messageId, text, disable_web_page_preview: true });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Тексты напоминаний (HTML для Telegram). Ссылка — последней строкой, ведёт сразу на нужный экран. ctx: { triggersToday, question }. */
export function reminderText(kind, origin, ctx = {}) {
	if (kind === 'morning') return `Доброе утро! Утреннее дейли — 5–10 минут: самочувствие, тема дня по методу и вопрос на день.\n${origin}/daily?kind=morning`;
	if (kind === 'evening') return `Итог дня — 3–5 минут: время для беспокойства, триггеры и что вы заметили по вопросу дня.\n${origin}/daily?kind=evening`;
	if (kind === 'trigger')
		return (
			`Был триггер? Скажите себе «подумаю об этом вечером» и отметьте.` +
			(ctx.triggersToday ? `\nСегодня отмечено: ${ctx.triggersToday}.` : '') +
			(ctx.question ? `\n\n🔥 <b>Вопрос дня:</b> ${esc(ctx.question)}\n` : '') +
			`\n${origin}/`
		);
	if (kind === 'worry_window') return `Время для беспокойства. Хочется ли ещё беспокоиться о том, что вы отложили днём?\n${origin}/window`;
	if (kind === 'finish') return `Практика этапа выполнена — можно подвести итог: 4 коротких шага по 3–7 минут, можно по частям.\n${origin}/finish`;
	if (kind === 'att') return `Пара минут на упражнение: понаблюдать за мыслями со стороны.\n${origin}/exercises`;
	if (kind === 'experiment') return `Эксперимент: отметьте, как прошёл день.\n${origin}/experiments`;
	if (kind === 'interim')
		return `Пора на промежуточный разбор: 3–5 вопросов о том, как прошла неделя, и переоценка убеждений.\n${origin}/review?kind=interim`;
	if (kind === 'weekly') return `Время еженедельной проверки: GAD-7, переоценка убеждений и разбор с моделью.\n${origin}/review`;
	return `Напоминание\n${origin}/`;
}
