// «Мой путь» (docs/ux/03-structure.md, раздел 5): этап сейчас, сдвиги, о чём беспокоился, «Моё», маршрут, лента по дням.
import { getDb } from '$lib/server/db.js';
import { getStage } from '$lib/server/content.js';
import { getProfile, daysSince, stageStartedAt, runStart, stageDays } from '$lib/server/stages.js';
import { stageTasks, transition } from '$lib/server/guide.js';
import { stageDuration } from '$lib/server/now.js';
import { practiceStats, shifts, worryWeek, worryTopics, feedDays, dayStartIso, addDays, todayKey } from '$lib/server/feed.js';
import { JOURNAL_KINDS } from '$lib/labels.js';

const hhmm = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });

/** Одна строка ленты для события. */
function describe(e) {
	switch (e.kind) {
		case 'trigger':
			return e.p.postponed === false ? `Не получилось отложить${e.p.note ? ': ' + e.p.note : ''}` : `Отложил${e.p.note ? ': ' + e.p.note : ''}`;
		case 'worry_window':
			return e.p.wanted_to_worry ? `Время для беспокойства: ${e.p.minutes_used || 15} мин` : 'Время для беспокойства не понадобилось';
		case 'att':
			return `Упражнение${e.p.minutes ? ` · ${e.p.minutes} мин` : ''}`;
		case 'morning':
			return `Утро${e.p.question ? ' · вопрос дня: ' + e.p.question : ''}`;
		case 'evening':
			return 'Итог дня';
		case 'gad7':
			return `GAD-7: ${e.p.total} из 21`;
		case 'review':
			return 'Разбор этапа';
		case 'interim':
			return 'Промежуточный разбор';
		case 'experiment':
			return 'Начат эксперимент';
		case 'experiment_done':
			return `Эксперимент завершён${e.p.before != null && e.p.after != null ? ` · вера ${e.p.before}% → ${e.p.after}%` : ''}`;
		case 'stage':
			return `Начался этап ${e.p.stage}`;
		default:
			return `${JOURNAL_KINDS[e.kind] ?? e.kind}${e.p.note ? ': ' + e.p.note : e.p.worry ? ': ' + e.p.worry : ''}`;
	}
}

export function load() {
	const db = getDb();
	const p = getProfile();
	const n = p.current_stage;
	const stage = getStage(n);
	const t = stageTasks(n);
	const stats = practiceStats(14);
	const all = shifts(runStart());
	const week = worryWeek();

	// Вера: убеждение с самым заметным изменением от первой оценки к последней
	let belief = null;
	for (const b of db.prepare('SELECT id, text FROM beliefs WHERE archived_at IS NULL').all()) {
		const r = db.prepare('SELECT percent FROM belief_ratings WHERE belief_id = ? ORDER BY rated_at, id').all(b.id);
		if (r.length < 1) continue;
		const from = r[0].percent;
		const to = r.at(-1).percent;
		if (!belief || from - to > belief.from - belief.to) belief = { text: b.text, from, to };
	}
	const gad = db.prepare("SELECT total FROM scales WHERE kind = 'gad7' AND taken_at >= ? ORDER BY taken_at").all(runStart()).map((r) => r.total);

	return {
		n,
		title: stage?.title ?? '',
		day: stageDays(n) + 1,
		tr: transition(n),
		duration: stageDuration(n),
		tasks: { hasRule: t.hasRule, practiceDone: t.practiceDone, practiceTotal: t.practice.length, finishDone: t.finishDone, finishTotal: t.finish.length },
		tiles: {
			days: `${stats.done}/${stats.total}`,
			postponed: all.postponed,
			worry: { empty: week.filter((d) => d.state === 'empty').length, total: week.filter((d) => d.state).length },
			belief,
			gad: gad.length ? { from: gad[0], to: gad.at(-1), n: gad.length } : null,
			experiments: all.experimentsDone
		},
		topics: worryTopics(dayStartIso(addDays(todayKey(), -6))),
		planOpen: n >= 9,
		feed: feedDays(7).map((d) => ({ day: d.day, line: d.line, items: d.events.map((e) => ({ at: hhmm(e.at), text: describe(e) })) }))
	};
}
