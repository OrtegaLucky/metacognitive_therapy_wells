// Утро и вечер с моделью: утреннее дейли (самочувствие, тема дня — одна механика метода с новой стороны,
// вопрос на день, план) и итог дня (окно, триггеры, упражнение, что заметил по вопросу дня).
// Тема дня и история обсуждений — src/lib/server/topics.js.
// О содержании тревог не говорим и не успокаиваем — правила в content/prompts/daily.md.
// Итог вечера пишется в дневник: вспомненные задним числом триггеры, окно (если не было отмечено), запись «Итог дня».
import fs from 'node:fs';
import path from 'node:path';
import { getDb, now } from '$lib/server/db.js';
import { getStage } from '$lib/server/content.js';
import { getProfile, stageStartedAt, daysSince, runStart, stageDays } from '$lib/server/stages.js';
import { catalog, topicData, mechanicTitle, angleLabel } from '$lib/server/topics.js';
import { nextStep, transition } from '$lib/server/guide.js';
import { chatJson, speechRules, modelLabel } from '$lib/server/llm.js';
import { entryText } from '$lib/server/review.js';
import { cleanForm, formAnswer } from '$lib/server/forms.js';
import { loadRules, firstTime } from '$lib/server/reminders.js';
import { JOURNAL_KINDS } from '$lib/labels.js';
import { EXPERIMENT_KINDS } from '$lib/experiments.js';

export const DAILY_KINDS = { morning: 'Утреннее дейли', evening: 'Итог дня' };
const MODE = { morning: 'утреннее дейли', evening: 'итог дня' };
const OPENING = {
	morning: '(Пользователь открыл утреннее дейли. Поздоровайтесь, одной фразой отметьте что-то по данным за вчера, если есть что, и спросите о самочувствии.)',
	evening: '(Пользователь открыл итог дня. Поздоровайтесь, одной фразой отметьте что-то по данным за сегодня и задайте первый вопрос.)'
};

/** Тема и вопрос сегодняшнего утра — для главной и экрана: { title, takeaway, question } или null. */
export function todayTopic() {
	const s = todayPlan();
	if (!s) return null;
	const title = s.topic?.mechanic ? mechanicTitle(s.topic.mechanic) : '';
	return title || s.question ? { title, angle: s.topic?.angle ? angleLabel(s.topic.angle) : '', takeaway: s.topic?.takeaway ?? '', question: s.question ?? '' } : null;
}
export const FINISH_TEXT = 'Давайте подведём итог.';

// Время по Москве (UTC+3 без перехода на летнее)
const msk = () => new Date(Date.now() + 3 * 3600_000);
export const mskDay = () => msk().toISOString().slice(0, 10);
const shiftDay = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const dayStart = (day) => new Date(`${day}T00:00:00+03:00`).toISOString();
const dm = (day) => day.slice(8, 10) + '.' + day.slice(5, 7);
const hm = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

/** Вид по адресу; без него — по времени суток: до 15:00 утро, после — вечер. */
export const kindOf = (v) => (v === 'morning' || v === 'evening' ? v : msk().getUTCHours() < 15 ? 'morning' : 'evening');

const cut = (s, n = 300) => (s ?? '').toString().replace(/\s+/g, ' ').trim().slice(0, n);
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const parse = (s, d = null) => {
	try {
		return s ? JSON.parse(s) : d;
	} catch {
		return d;
	}
};
const rowTo = (r) => r && { ...r, messages: parse(r.messages, []), summary: parse(r.summary) };

/** Разговор этого вида за день (завершённый или нет) или null. */
export function getDaily(kind, day = mskDay()) {
	return rowTo(getDb().prepare('SELECT * FROM daily_checkins WHERE kind = ? AND day = ? ORDER BY id DESC LIMIT 1').get(kind, day));
}

/** Итог сегодняшнего утра (план и якорь) или null. */
export function todayPlan() {
	const m = getDaily('morning');
	return m?.saved_at ? m.summary : null;
}

/** Строка о завершённом разговоре — для данных модели (здесь и в разборах). */
export function dailyLine(r) {
	const s = r.summary ?? {};
	if (r.kind === 'morning')
		return (
			`утро ${dm(r.day)}: самочувствие — ${cut(s.mood, 120) || '—'}${s.mood_score != null ? ` (${s.mood_score}/10)` : ''}` +
			(s.topic?.mechanic ? `; тема — «${mechanicTitle(s.topic.mechanic)}»${s.topic.takeaway ? `, вывод: ${cut(s.topic.takeaway, 200)}` : ''}` : '') +
			(s.question ? `; вопрос на день — ${cut(s.question, 200)}` : '') +
			`; план — ${(s.plan ?? []).map((x) => cut(x, 120)).join('; ') || '—'}` +
			(s.anchor ? `; якорь — ${cut(s.anchor, 200)}` : '')
		);
	const worked = s.anchor_worked === true ? 'да' : s.anchor_worked === false ? 'нет' : null;
	return (
		`вечер ${dm(r.day)}: ${cut(s.note, 300) || '—'}` +
		(s.question_answer ? `; по вопросу дня заметил — ${cut(s.question_answer, 300)}` : '') +
		(s.topic?.takeaway ? `; понятие «${mechanicTitle(s.topic.mechanic)}» — ${cut(s.topic.takeaway, 200)}` : '') +
		(worked ? `; якорь сработал — ${worked}` : '') +
		(s.anchor_next ? `; якорь на завтра — ${cut(s.anchor_next, 200)}` : '')
	);
}

/** Всё, что модели нужно знать для разговора, — текстом. */
function dailyData(kind) {
	const db = getDb();
	const p = getProfile();
	const n = p.current_stage;
	const st = getStage(n);
	const today = mskDay();
	const out = [];
	out.push(
		`Сейчас ${WEEKDAYS[msk().getUTCDay()]}, ${dm(today)}, ${hm(now())} по Москве. Этап ${n} из 11: «${st?.title}». Цель этапа: ${st?.goal}. День на этапе: ${stageDays(n) + 1}.`
	);
	const tr = transition(n);
	if (tr.hasRule)
		out.push(
			`Переход на этап ${tr.next.n} «${tr.next.title}» (выполнено условий: ${tr.items.filter((i) => i.done).length} из ${tr.items.length}):\n` +
				tr.items.map((i) => `- ${i.done ? 'выполнено' : 'НЕ выполнено'}: ${i.label}`).join('\n') +
				`\nЧто сделать дальше: ${tr.todo.title}${tr.todo.text ? '. ' + tr.todo.text : ''}`
		);

	const rules = loadRules(db);
	const enabled = st?.journal_kinds_enabled ?? [];
	const at = (a) => (firstTime(rules, a) ? ` (напоминание в ${firstTime(rules, a)})` : '');
	const practice = [];
	if (enabled.includes('trigger')) practice.push('замечать мысли-триггеры «а вдруг…», откладывать беспокойство до вечера и отмечать в приложении');
	if (enabled.includes('att')) practice.push(`упражнение на отстранённость, 2–5 минут${at('att')}`);
	if (enabled.includes('worry_window')) practice.push(`время для беспокойства, 15 минут${at('worry_window')}`);
	if (enabled.includes('problem')) practice.push('«решение или беспокойство?» — когда накатит тревожная мысль');
	out.push(practice.length ? 'Ежедневная практика этапа:\n' + practice.map((x) => '- ' + x).join('\n') : 'Ежедневной практики на этом этапе ещё нет — задания этапа делаются один раз.');

	// Смысл экспериментов текущего этапа — чтобы модель могла опираться на них в утреннем и вечернем разборе
	const stageExps = (st?.experiments_enabled ?? []).map((id) => EXPERIMENT_KINDS[id]).filter(Boolean);
	if (stageExps.length) {
		out.push(
			'Эксперимент этапа и его смысл:\n' +
				stageExps.map((k) => `- «${k.label}»: ${k.purpose}`).join('\n')
		);
	}

	const exps = db
		.prepare(
			`SELECT e.kind, e.prediction, b.text AS belief_text FROM experiments e
			 LEFT JOIN beliefs b ON b.id = e.belief_id
			 WHERE e.completed_at IS NULL AND e.created_at >= ?`
		)
		.all(runStart());
	if (exps.length) {
		out.push(
			'Идут эксперименты:\n' +
				exps
					.map((e) => {
						const info = EXPERIMENT_KINDS[e.kind];
						return `- ${info?.label ?? e.kind}${e.belief_text ? ` (убеждение: «${cut(e.belief_text, 120)}»)` : ''}: прогноз «${cut(e.prediction, 200)}»${info?.purpose ? `. Смысл: ${info.purpose}` : ''}`;
					})
					.join('\n')
		);
	}

	const doneExps = db
		.prepare(
			`SELECT e.kind, e.prediction, e.what_happened, e.conclusion, e.belief_before_percent, e.belief_after_percent, e.completed_at, b.text AS belief_text
			 FROM experiments e LEFT JOIN beliefs b ON b.id = e.belief_id
			 WHERE e.completed_at IS NOT NULL AND e.completed_at >= ?
			 ORDER BY e.completed_at DESC LIMIT 3`
		)
		.all(dayStart(shiftDay(today, -3)));
	if (doneExps.length) {
		out.push(
			'Недавно завершённые эксперименты:\n' +
				doneExps
					.map((e) => {
						const info = EXPERIMENT_KINDS[e.kind];
						const shift = e.belief_before_percent != null && e.belief_after_percent != null ? ` (вера: ${e.belief_before_percent}% → ${e.belief_after_percent}%)` : '';
						return `- ${info?.label ?? e.kind}${e.belief_text ? ` («${cut(e.belief_text, 100)}»)` : ''}: прогноз «${cut(e.prediction, 140)}», на самом деле «${cut(e.what_happened, 180)}», вывод «${cut(e.conclusion, 180)}»${shift}`;
					})
					.join('\n')
		);
	}

	const QA = { yes: 'да', no: 'нет', unsure: 'не знаю' };
	const qcheckText = (p) => (p.qcheck ? ` (сразу после отметки, на вопрос дня: ${QA[p.qcheck.a] ?? '?'})` : '');
	const entries = (day, title) => {
		const rows = db.prepare('SELECT created_at, kind, payload FROM journal_entries WHERE created_at >= ? AND created_at < ? ORDER BY created_at').all(dayStart(day), dayStart(shiftDay(day, 1)));
		if (!rows.length) return `${title}: записей в приложении нет.`;
		return `${title}:\n` + rows.map((e) => `- ${hm(e.created_at)} ${JOURNAL_KINDS[e.kind] ?? e.kind}: ${entryText(e.kind, parse(e.payload, {}))}${qcheckText(parse(e.payload, {}))}`).join('\n');
	};

	// Серии за неделю до сегодняшнего дня
	const days = db
		.prepare(
			`SELECT kind, count(DISTINCT substr(datetime(created_at, '+3 hours'), 1, 10)) AS d FROM journal_entries
			 WHERE created_at >= ? AND created_at < ? AND kind IN ('trigger', 'att', 'worry_window') GROUP BY kind`
		)
		.all(dayStart(shiftDay(today, -7)), dayStart(today));
	const c = Object.fromEntries(days.map((r) => [r.kind, r.d]));
	if (practice.length) out.push(`За последние 7 дней (не считая сегодня): триггеры отмечались в ${c.trigger ?? 0} дн., упражнение — в ${c.att ?? 0} дн., время для беспокойства — в ${c.worry_window ?? 0} дн.`);

	const recent = db
		.prepare('SELECT * FROM daily_checkins WHERE saved_at IS NOT NULL AND day >= ? AND day < ? ORDER BY day, kind DESC')
		.all(shiftDay(today, -3), today)
		.map(rowTo);
	if (recent.length) out.push('Прошлые утро и вечер:\n' + recent.map((r) => '- ' + dailyLine(r)).join('\n'));

	if (kind === 'morning') {
		out.push(entries(shiftDay(today, -1), 'Вчера в приложении'));
		const t = topicData(n, runStart(), today, 'morning');
		if (t.text) out.push(t.text);
	} else {
		const m = getDaily('morning', today);
		out.push(m?.saved_at ? 'Сегодня утром: ' + dailyLine(m) : 'Утреннего дейли сегодня не было.');
		out.push(entries(today, 'Сегодня в приложении'));
		const t = topicData(n, runStart(), today, 'evening');
		if (t.text) out.push(t.text);
	}
	// Примеры для ступени «найти у себя» и для разбора непойманного вопроса дня
	const notes = db
		.prepare("SELECT payload FROM journal_entries WHERE kind = 'trigger' AND created_at >= ? AND created_at < ? ORDER BY created_at DESC LIMIT 6")
		.all(dayStart(shiftDay(today, -7)), dayStart(today))
		.map((e) => parse(e.payload, {}).note)
		.filter(Boolean);
	if (notes.length) out.push('Триггеры прошлых дней (для примеров): ' + notes.map((x) => `«${x}»`).join(', ') + '.');
	return out.join('\n\n');
}

function prompt(kind) {
	return fs.readFileSync(path.resolve('content/prompts/daily.md'), 'utf8').replace('{{MODE}}', MODE[kind]).replace('{{DATA}}', dailyData(kind));
}

/** Понятие дня из итога: код из каталога (не узнали — подобранное на сегодня), пройденные ступени, слова человека. */
function cleanTopic(kind, raw) {
	const cat = catalog();
	const t = raw && typeof raw === 'object' ? raw : {};
	const mechanic = cat.mechanics.some((m) => m.id === t.mechanic) ? t.mechanic : topicData(getProfile().current_stage, runStart(), mskDay(), kind).pick?.mechanic;
	if (!mechanic) return null;
	const ids = (cat.steps ?? []).map((x) => x.id);
	const steps = [...new Set((Array.isArray(t.steps) ? t.steps : []).map(String))].filter((x) => ids.includes(x));
	const topic = { mechanic, steps, takeaway: str(t.takeaway, 400) };
	if (kind === 'morning') topic.words = str(t.words, 300);
	return topic;
}

/** Проверяет итог от модели и оставляет только понятные поля. */
function cleanSummary(kind, s) {
	if (!s || typeof s !== 'object') return null;
	if (kind === 'morning') {
		const score = Number(s.mood_score);
		return {
			mood: str(s.mood, 200),
			mood_score: s.mood_score != null && Number.isInteger(score) && score >= 0 && score <= 10 ? score : null,
			topic: cleanTopic('morning', s.topic),
			question: str(s.question, 300),
			check: str(s.check, 120),
			plan: (Array.isArray(s.plan) ? s.plan : []).map((x) => str(x, 200)).filter(Boolean).slice(0, 5),
			anchor: str(s.anchor, 300)
		};
	}
	const w = s.window && typeof s.window === 'object' ? s.window : null;
	const min = Math.round(Number(w?.minutes));
	return {
		note: str(s.note, 600),
		topic: cleanTopic('evening', s.topic),
		question_answer: str(s.question_answer, 600),
		anchor_worked: s.anchor_worked === true ? true : s.anchor_worked === false ? false : null,
		anchor_next: str(s.anchor_next, 300),
		triggers: (Array.isArray(s.triggers) ? s.triggers : [])
			.filter((t) => t && typeof t === 'object')
			.slice(0, 10)
			.map((t) => ({ note: str(t.note, 200), postponed: t.postponed !== false })),
		window: w ? { wanted: w.wanted === true, minutes: Number.isFinite(min) ? Math.min(Math.max(min, 0), 120) : 0 } : null
	};
}

/** Итог вечера → дневник. Возвращает, что записано (для подписи под ответом). */
function recordEvening(db, s, at, stage) {
	const enabled = getStage(stage)?.journal_kinds_enabled ?? [];
	const ins = db.prepare('INSERT INTO journal_entries (created_at, stage, kind, payload) VALUES (?, ?, ?, ?)');
	const done = [];
	if (enabled.includes('trigger') && s.triggers.length) {
		for (const t of s.triggers) ins.run(at, stage, 'trigger', JSON.stringify({ postponed: t.postponed, note: 'вспомнил вечером' + (t.note ? ': ' + t.note : ''), late: true }));
		done.push(`триггеры, вспомненные вечером: ${s.triggers.length}`);
	}
	const hadWindow = db.prepare("SELECT 1 FROM journal_entries WHERE kind = 'worry_window' AND created_at >= ?").get(dayStart(mskDay()));
	if (enabled.includes('worry_window') && s.window && !hadWindow) {
		ins.run(at, stage, 'worry_window', JSON.stringify({ wanted_to_worry: s.window.wanted, minutes_used: s.window.minutes, note: 'со слов в итоге дня' }));
		done.push('время для беспокойства');
	}
	const sentence = (x) => (x ? x.replace(/[.!\s]+$/, '') + '.' : '');
	const note = [
		'Итог дня: ' + sentence(s.note || '—'),
		s.question_answer && sentence(`По вопросу дня: ${s.question_answer}`),
		/якор/i.test(s.note) ? '' : s.anchor_worked === true ? 'Якорь сработал.' : s.anchor_worked === false ? 'Якорь не сработал.' : '',
		s.anchor_next && sentence(`Якорь на завтра: ${s.anchor_next}`)
	]
		.filter(Boolean)
		.join(' ');
	ins.run(at, stage, 'free', JSON.stringify({ note }));
	done.push('итог дня');
	return done;
}

/** Один ход разговора. Пустой текст — начать. Пишем в базу только после удачного ответа модели. */
export async function dailyStep(text, modelId, kind, speaker = '', formFd = null) {
	const db = getDb();
	const day = mskDay();
	const row = getDaily(kind, day);
	if (row?.saved_at) throw new Error('Этот разговор уже завершён — его можно начать заново.');
	const history = row?.messages ?? [];
	if (formFd) {
		// ответ кнопкой шкалы на форму из последней реплики модели
		const a = formAnswer(history.findLast((m) => m.role === 'assistant')?.form, formFd);
		if (!a) throw new Error('Не вижу ответа — выберите число или скажите словами.');
		text = a.text;
	}
	if (!text && history.length) throw new Error('Пустое сообщение');

	const msgs = [{ role: 'user', content: OPENING[kind] }];
	for (const m of history) msgs.push(m.role === 'assistant' ? { role: 'assistant', content: JSON.stringify({ reply: m.content }) } : { role: 'user', content: m.content });
	if (text) msgs.push({ role: 'user', content: text });

	const { data, ms } = await chatJson(modelId, prompt(kind) + speechRules(speaker), msgs);
	const reply = str(data?.reply, 3000) || '…';
	const summary = data?.done && text ? cleanSummary(kind, data.summary) : null; // итог — только после слов человека

	const next = [...history];
	if (text) next.push({ role: 'user', content: text });
	const form = summary ? null : cleanForm(data?.form, ['scale', 'choice', 'number']);
	const msg = { role: 'assistant', content: reply, model: modelId, modelLabel: modelLabel(modelId), ms, ...(form && { form }) };
	next.push(msg);

	db.transaction(() => {
		const at = now();
		const stage = getProfile().current_stage;
		if (summary && kind === 'evening') msg.recorded = recordEvening(db, summary, at, stage);
		const args = [JSON.stringify(next), summary && JSON.stringify(summary), summary ? at : null];
		if (row) db.prepare('UPDATE daily_checkins SET messages = ?, summary = ?, saved_at = ? WHERE id = ?').run(...args, row.id);
		else db.prepare('INSERT INTO daily_checkins (kind, day, stage, started_at, messages, summary, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(kind, day, stage, at, ...args);
	})();
	return { reply, saved: !!summary };
}

/** Удалить сегодняшний разговор этого вида (записи в дневнике, сделанные итогом, остаются). */
export function restartDaily(kind) {
	getDb().prepare('DELETE FROM daily_checkins WHERE kind = ? AND day = ?').run(kind, mskDay());
}
