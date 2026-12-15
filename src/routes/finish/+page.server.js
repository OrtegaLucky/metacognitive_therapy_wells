// Итог этапа (docs/ux/04-design.md, раздел 13): 4 шага по частям — что получилось → GAD-7 → переоценка убеждений →
// разбор с моделью; потом экран перехода. Где остановились — в scenario_state 'finish:<n>' ({ step }).
// Шаг, уже выполненный где-то ещё (GAD-7 пройдена недавно, разбор сохранён), пропускается.
import { fail, redirect } from '@sveltejs/kit';
import { getDb, now } from '$lib/server/db.js';
import { getStages, getStage } from '$lib/server/content.js';
import { getProfile, checkUnlock, advanceStage, stageStartedAt, daysSince, LAST_STAGE, stageDays } from '$lib/server/stages.js';
import { stageTasks } from '$lib/server/guide.js';
import { getScenario, setScenario } from '$lib/server/scenario.js';
import { practiceStats, shifts } from '$lib/server/feed.js';
import { GAD7_QUESTIONS, GAD7_OPTIONS } from '$lib/labels.js';

const key = (n) => `finish:${n}`;

function beliefs() {
	const db = getDb();
	return db
		.prepare('SELECT id, text FROM beliefs WHERE archived_at IS NULL ORDER BY id')
		.all()
		.map((b) => {
			const r = db.prepare('SELECT percent FROM belief_ratings WHERE belief_id = ? ORDER BY rated_at, id').all(b.id);
			return { id: b.id, text: b.text, first: r[0]?.percent ?? null, last: r.at(-1)?.percent ?? 50 };
		});
}

export function load() {
	const n = getProfile().current_stage;
	const t = stageTasks(n);
	if (!t.hasRule) redirect(303, '/');
	const fin = getScenario(key(n)) ?? { step: 0 };
	const done = Object.fromEntries(t.finish.map((i) => [i.key, i.done]));
	const need = t.finish.map((i) => i.key); // какие шаги вообще есть у этапа

	// Какой экран показать
	// practice — практика этапа ещё не выполнена; summary — шаг 1; дальше первый невыполненный шаг;
	// threshold — всё пройдено, но вера в убеждение этапа ещё выше порога; ready — всё готово
	let screen;
	if (!t.practiceOk) screen = 'practice';
	else if (fin.step < 1) screen = 'summary';
	else {
		const nextFinish = ['gad7', 'rerating', 'review'].find((k) => need.includes(k) && !done[k]);
		if (nextFinish) screen = nextFinish;
		else if (t.threshold && !t.threshold.done) screen = 'threshold';
		else screen = 'ready';
	}

	const started = stageStartedAt(n);
	const stats = practiceStats(14);
	const sh = shifts(started);
	const stages = getStages().map((s) => ({ n: s.number, title: s.title }));
	return {
		n,
		title: getStage(n)?.title ?? '',
		next: n < LAST_STAGE ? (getStage(n + 1)?.title ?? '') : null,
		days: stageDays(n) + 1,
		screen,
		steps: ['summary', ...['gad7', 'rerating', 'review'].filter((k) => need.includes(k))],
		done,
		practice: t.practice.map((i) => ({ label: i.label, done: i.done, link: i.link })),
		threshold: t.threshold ? { name: t.threshold.name, avg: t.threshold.avg, max: t.threshold.max } : null,
		stats: { done: stats.done, total: stats.total, list: stats.list.map((d) => d.on), postponed: sh.postponed, worryEmpty: sh.worryEmpty, worryTotal: sh.worryTotal, att: sh.att, experiments: sh.experimentsDone },
		beliefs: screen === 'rerating' ? beliefs() : [],
		questions: GAD7_QUESTIONS,
		options: GAD7_OPTIONS,
		stages
	};
}

export const actions = {
	seen: () => {
		const n = getProfile().current_stage;
		setScenario(key(n), { ...(getScenario(key(n)) ?? {}), step: 1 });
		return { ok: true };
	},
	gad: async ({ request }) => {
		const fd = await request.formData();
		const answers = [];
		for (let i = 0; i < 7; i++) {
			const v = parseInt(String(fd.get(`q${i}`) ?? ''), 10);
			if (!(v >= 0 && v <= 3)) return fail(400, { error: 'Ответьте на все 7 вопросов.' });
			answers.push(v);
		}
		const total = answers.reduce((s, v) => s + v, 0);
		getDb().prepare("INSERT INTO scales (kind, taken_at, answers, total) VALUES ('gad7', ?, ?, ?)").run(now(), JSON.stringify(answers), total);
		const n = getProfile().current_stage;
		setScenario(key(n), { ...(getScenario(key(n)) ?? {}), step: 2, gad7: total });
		return { ok: true };
	},
	rate: async ({ request }) => {
		const fd = await request.formData();
		const db = getDb();
		const ins = db.prepare("INSERT INTO belief_ratings (belief_id, rated_at, percent, context) VALUES (?, ?, ?, 'weekly')");
		const ids = new Set(db.prepare('SELECT id FROM beliefs WHERE archived_at IS NULL').all().map((b) => b.id));
		const at = now();
		let c = 0;
		db.transaction(() => {
			for (const [k, v] of fd.entries()) {
				const id = parseInt(k.replace(/^b/, ''), 10);
				const p = parseInt(String(v), 10);
				if (!k.startsWith('b') || !ids.has(id) || !(p >= 0 && p <= 100)) continue;
				ins.run(id, at, p);
				c++;
			}
		})();
		if (!c) return fail(400, { error: 'Оцените хотя бы одно убеждение.' });
		const n = getProfile().current_stage;
		setScenario(key(n), { ...(getScenario(key(n)) ?? {}), step: 3 });
		return { ok: true };
	},
	advance: () => {
		const n = getProfile().current_stage;
		if (n >= LAST_STAGE) return fail(400, { error: 'Это последний этап.' });
		if (!checkUnlock(n).ok) return fail(400, { error: 'Итог этапа ещё не завершён.' });
		advanceStage(false);
		setScenario(key(n), { ...(getScenario(key(n)) ?? {}), step: 4, advancedAt: now() });
		redirect(303, '/?stay');
	}
};
