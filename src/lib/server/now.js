// Экран «Сейчас»: дела дня и правила, какое дело главное (docs/ux/03-structure.md, раздел 4).
// Порядок главного дела: продолжить начатый итог этапа → дело дня, время которого пришло → итог этапа открыт →
// этап застрял → задание этапа → GAD-7 давно не проходили → «на сегодня всё».
// (Возврат после перерыва — отдельный экран /welcome, на него ведёт главная.)
import { getDb, now as nowIso } from './db.js';
import { getStage } from './content.js';
import { getProfile, daysSince, stageStartedAt, LAST_STAGE, stageDays } from './stages.js';
import { loadRules, firstTime } from './reminders.js';
import { nextStep, stageTasks } from './guide.js';
import { getDaily } from './daily.js';
import { daySummary, mskMinutes, hm, experimentStep } from './feed.js';
import { getScenario, setScenario } from './scenario.js';
import { daysSinceReview } from './review.js';
import { EXPERIMENT_KINDS } from '$lib/experiments.js';

/** Срок этапа в днях: из условий перехода или из текста «7 дней». */
export function stageDuration(n) {
	const st = getStage(n);
	return st?.unlock_rule?.min_days ?? (parseInt(String(st?.duration ?? ''), 10) || 7);
}

/** Дела дня по порядку времени. done — сделано сегодня. */
export function dayItems(n = getProfile().current_stage) {
	const db = getDb();
	const stage = getStage(n);
	const enabled = stage?.journal_kinds_enabled ?? [];
	const rules = loadRules(db);
	const s = daySummary();
	const items = [];
	const morning = getDaily('morning');
	const evening = getDaily('evening');
	items.push({ key: 'morning', icon: 'sunrise', label: 'Утро', time: firstTime(rules, 'morning') || '09:00', minutes: '8–12 мин', href: '/daily?kind=morning', done: !!morning?.saved_at, ring: true });
	if (enabled.includes('att'))
		items.push({ key: 'att', icon: 'headphones', label: 'Упражнение', time: firstTime(rules, 'att') || '12:00', minutes: '2–5 мин', href: '/exercises', done: s.att, ring: true });
	const tasks = stageTasks(n);
	const expTask = tasks.practice.find((i) => i.key === 'experiments');
	const exp = db.prepare('SELECT * FROM experiments WHERE completed_at IS NULL AND created_at >= ? ORDER BY created_at LIMIT 1').get(getProfile().started_at);
	const stageExp = (stage?.experiments_enabled ?? []).filter((k) => k !== 'custom');
	const expSub = stageExp.map((k) => EXPERIMENT_KINDS[k]?.label ?? k).join(' или ');
	if (exp) items.push({ key: 'experiment', icon: 'flask', label: 'Эксперимент', note: `шаг ${experimentStep(exp)} из 3`, href: '/experiments', done: false, ring: false, sub: EXPERIMENT_KINDS[exp.kind]?.label ?? '' });
	else if (expTask && !expTask.done)
		items.push({ key: 'experiment', icon: 'flask', label: 'Эксперимент', note: expTask.progress ?? 'начать', href: '/experiments', done: false, ring: false, sub: expSub });
	else if (expTask && expTask.done)
		items.push({ key: 'experiment', icon: 'flask', label: 'Эксперимент', note: `${expTask.progress} ✓`, href: '/experiments', done: true, ring: false, sub: expSub });
	if (enabled.includes('worry_window'))
		items.push({ key: 'worry', icon: 'moon', label: 'Время для беспокойства', time: firstTime(rules, 'worry_window') || '18:00', minutes: '15 мин', href: '/window', done: s.worryMinutes !== null, ring: true });
	items.push({ key: 'evening', icon: 'notes', label: 'Итог дня', time: firstTime(rules, 'evening') || '21:00', minutes: '5–7 мин', href: '/daily?kind=evening', done: !!evening?.saved_at, ring: true });
	return items;
}

/**
 * Практика этапа выполнена — отмечаем, с какого момента можно подводить итог (scenario_state finish:<n>.ready_at).
 * По этой отметке scripts/remind.js шлёт приглашение в Telegram. Для любого этапа; вызывают «Сейчас» и таймер в hooks.server.js.
 */
export function markFinishReady(n = getProfile().current_stage, tasks = stageTasks(n)) {
	const fin = getScenario(`finish:${n}`);
	if (tasks.hasRule && tasks.practiceOk && !tasks.finishOk && !fin?.ready_at) setScenario(`finish:${n}`, { step: 0, ...fin, ready_at: nowIso() });
}

/** Главное дело на экране «Сейчас». */
export function mainCard(n = getProfile().current_stage, items = dayItems(n)) {
	const now = mskMinutes();
	const tasks = stageTasks(n);
	markFinishReady(n, tasks);
	const fin = getScenario(`finish:${n}`);

	// 1. Начатый итог этапа
	if (tasks.hasRule && tasks.practiceOk && !tasks.finishOk && fin?.step > 0)
		return { key: 'finish', kicker: 'Итог этапа', title: `Продолжить: шаг ${Math.min(fin.step + 1, 4)} из 4`, icon: 'list-check', button: 'Продолжить', href: '/finish' };

	// 2. Дело дня, время которого пришло
	const get = (k) => items.find((i) => i.key === k);
	const due = [];
	const m = get('morning');
	if (m && !m.done && now < 12 * 60) due.push(m);
	const a = get('att');
	if (a && !a.done && now >= (hm(a.time) ?? 720)) due.push(a);
	const w = get('worry');
	if (w && !w.done && now >= (hm(w.time) ?? 1080)) due.push(w);
	const e = get('evening');
	if (e && !e.done && (now >= 20 * 60 || (w && w.done))) due.push(e);
	if (due.length) {
		const it = due[0];
		const kicker = ['Сейчас', it.time && now >= (hm(it.time) ?? 0) ? it.time : '', it.minutes].filter(Boolean).join(' · ');
		return { key: it.key, kicker, title: it.label, icon: it.icon, button: it.key === 'att' ? 'Начать' : it.key === 'worry' ? 'Открыть' : 'Начать', href: it.href };
	}

	// 3. Итог этапа открыт (или итог пройден, но осталась вера выше порога)
	if (tasks.hasRule && tasks.practiceOk && !tasks.finishOk)
		return { key: 'finish', kicker: 'Этап готов к итогу', title: `Итог этапа ${n}`, text: '4 шага по 3–7 минут, можно по частям', icon: 'list-check', button: 'Начать итог', href: '/finish' };
	if (tasks.hasRule && tasks.ok && n < LAST_STAGE)
		return { key: 'advance', kicker: `Этап ${n} пройден`, title: `Перейти на этап ${n + 1}`, icon: 'circle-check', button: 'Подвести и перейти', href: '/finish' };
	if (tasks.hasRule && tasks.practiceOk && tasks.finishOk && tasks.threshold && !tasks.threshold.done)
		return {
			key: 'threshold',
			kicker: 'Закрепление этапа',
			title: `Вера в «${tasks.threshold.name}» ещё ${tasks.threshold.avg ?? '?'}%`,
			text: `Цель этапа — ниже ${tasks.threshold.max}%. Проведите ещё эксперимент и переоцените — или перейдите вручную на «Мой этап».`,
			icon: 'flask',
			button: 'К экспериментам',
			href: '/experiments',
			alt: { label: 'Открыть «Мой этап»', href: '/stage' }
		};

	// 4. Этап застрял: заметно дольше срока, практика не выполнена, разбора давно не было
	const onStage = stageDays(n) + 1;
	if (tasks.hasRule && !tasks.practiceOk && onStage > stageDuration(n) + 3 && daysSinceReview(n) >= 7)
		return { key: 'stuck', kicker: `День ${onStage} этапа`, title: 'Посмотрим, что мешает', text: 'Короткий разговор: что не получается и как облегчить', icon: 'message-circle', button: 'Поговорить', href: '/review?kind=interim' };

	// 5. Последний этап: итог недели раз в 7 дней
	if (n >= LAST_STAGE && daysSinceReview(n) >= 7)
		return { key: 'weekly', kicker: 'Раз в неделю', title: 'Итог недели', icon: 'list-check', button: 'Начать', href: '/review' };

	// 6. Задание этапа без времени
	const step = nextStep(n);
	if (step && !step.advance && step.href && !['gad7', 'review', 'rerating', 'days', 'entries', 'threshold'].includes(step.key))
		return { key: 'stage', kicker: 'Задание этапа', title: step.title, text: step.text, icon: 'map-pin', button: step.button ?? 'Открыть', href: step.href, alt: step.alt };

	// 7. GAD-7 давно не проходили (замеры примерно раз в 2 недели)
	const lastGad = getDb().prepare("SELECT taken_at FROM scales WHERE kind = 'gad7' ORDER BY taken_at DESC LIMIT 1").get()?.taken_at;
	if (n >= 2 && (!lastGad || daysSince(lastGad) >= 14))
		return { key: 'gad7', kicker: '3 минуты', title: 'GAD-7: как тревога сейчас', icon: 'list-check', button: 'Пройти', href: '/scales' };

	// 8. Всё сделано — следующее дело завтра или позже сегодня
	const next = items.find((i) => !i.done && i.ring);
	return next
		? { key: 'later', kicker: next.time ? `Дальше · ${next.time}` : 'Дальше', title: next.label, icon: next.icon, button: 'Открыть', href: next.href, quiet: true }
		: { key: 'rest', kicker: 'На сегодня всё', title: 'Все дела дня сделаны', text: 'Завтра утром продолжим', icon: 'circle-check', quiet: true };
}
