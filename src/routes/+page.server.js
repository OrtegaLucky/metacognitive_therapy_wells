// Экран «Сегодня»: ведёт по этапу — «Следующий шаг» сверху (guide.js), отметка триггера, дела на сегодня.
// В первый день этапа — приветствие: о чём этап и что нового. Подробные условия — на экране «Мой этап».
import { getDb } from '$lib/server/db.js';
import { getStage } from '$lib/server/content.js';
import { getProfile, checkUnlock, daysSince, stageStartedAt } from '$lib/server/stages.js';
import { daysSinceReview } from '$lib/server/review.js';
import { EXPERIMENT_KINDS } from '$lib/experiments.js';
import { loadRules, firstTime } from '$lib/server/reminders.js';
import { nextStep } from '$lib/server/guide.js';
import { getDaily, todayTopic } from '$lib/server/daily.js';

export function load({ url }) {
	const db = getDb();
	const profile = getProfile();
	const n = profile.current_stage;
	const stage = getStage(n);
	const dayStart = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' }) + 'T00:00:00+03:00').toISOString();
	const today = Object.fromEntries(
		db.prepare('SELECT kind, count(*) AS c FROM journal_entries WHERE created_at >= ? GROUP BY kind').all(dayStart).map((r) => [r.kind, r.c])
	);
	const enabled = stage?.journal_kinds_enabled ?? ['free'];
	const t = (v) => (v ? `в ${v}` : '');
	const rules = loadRules(db);

	// Дела на сегодня: что ещё не сделано — сверху, сделанное — внизу с галочкой
	const todo = [];
	if (enabled.includes('att'))
		todo.push({ label: 'Упражнение внимания', sub: today.att ? 'сделано' : [t(firstTime(rules, 'att')), '10–12 минут'].filter(Boolean).join(', '), href: '/exercises', done: !!today.att });
	for (const e of db.prepare('SELECT id, kind FROM experiments WHERE completed_at IS NULL AND created_at >= ? ORDER BY created_at').all(profile.started_at))
		todo.push({ label: `Эксперимент: ${EXPERIMENT_KINDS[e.kind]?.label ?? e.kind}`, sub: 'записать, как прошёл день', href: '/experiments', done: false });
	const stageExp = (stage?.experiments_enabled ?? []).filter((k) => k !== 'custom');
	const openExp = todo.some((x) => x.href === '/experiments');
	const unlock = checkUnlock(n);
	if (!openExp && stageExp.length && !unlock.ok)
		todo.push({ label: 'Начать эксперимент этапа', sub: stageExp.map((k) => EXPERIMENT_KINDS[k]?.label ?? k).join(' или '), href: '/experiments', done: false });
	if (enabled.includes('problem'))
		todo.push({ label: 'Решение или беспокойство?', sub: today.problem ? `сегодня: ${today.problem}` : 'когда накатит тревожная мысль', href: '/problem', done: false });
	if (enabled.includes('worry_window'))
		todo.push({ label: 'Вечернее окно', sub: today.worry_window ? 'сделано' : [t(firstTime(rules, 'worry_window')), '15 минут'].filter(Boolean).join(', '), href: '/window', done: !!today.worry_window });
	const since = daysSinceReview(n);
	if (n >= 2 && n <= 10 && since >= 7)
		todo.push({ label: 'Промежуточный разбор', sub: `прошло дней с прошлого разбора: ${since}`, href: '/review?kind=interim', done: false });
	// Утро и вечер с моделью: утро — первым, итог дня — последним
	const morning = getDaily('morning');
	const evening = getDaily('evening');
	todo.unshift({ label: 'Утреннее дейли', sub: morning?.saved_at ? 'сделано' : '5–10 минут: тема дня и вопрос на день', href: '/daily?kind=morning', done: !!morning?.saved_at });
	todo.push({ label: 'Итог дня', sub: evening?.saved_at ? 'сделано' : '2–3 минуты, после вечернего окна', href: '/daily?kind=evening', done: !!evening?.saved_at });
	todo.sort((a, b) => a.done - b.done);

	// Что появилось на этом этапе (по сравнению с прошлым) — метка «новое»
	const prev = getStage(n - 1);
	const prevKinds = prev?.journal_kinds_enabled ?? [];
	const prevExp = prev?.experiments_enabled ?? [];
	const isNew = (href) =>
		n > 1 &&
		((href === '/exercises' && !prevKinds.includes('att')) ||
			(href === '/problem' && !prevKinds.includes('problem')) ||
			(href === '/window' && !prevKinds.includes('worry_window')) ||
			(href === '/experiments' && stageExp.some((k) => !prevExp.includes(k))));
	for (const x of todo) x.isNew = isNew(x.href);
	const days = daysSince(stageStartedAt(n)) + 1;

	return {
		n,
		title: stage?.title ?? '',
		goal: stage?.goal ?? '',
		days,
		// Первый день этапа — приветствие
		welcome: days === 1,
		newTrigger: n > 1 && enabled.includes('trigger') && !prevKinds.includes('trigger'),
		enabled,
		todo,
		next: nextStep(n),
		plan: morning?.saved_at ? morning.summary : null,
		topicTitle: morning?.saved_at ? (todayTopic()?.title ?? '') : '',
		logged: url.searchParams.has('logged'),
		restarted: url.searchParams.has('restarted'),
		today,
		lastReview: n >= 11 ? since : null
	};
}
