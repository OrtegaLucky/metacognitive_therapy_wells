// Экран «Сейчас» (docs/ux/03-structure.md, раздел 4; макет — docs/ux/04-design.md, разделы 7–9):
// кольцо дня, одно главное дело, «Отложить», вопрос дня, список дня (свёрнут), «Ещё отметить».
// После перерыва в 2 дня и больше — сначала экран «С возвращением» (/welcome), один раз за день.
import { redirect } from '@sveltejs/kit';
import { getStage } from '$lib/server/content.js';
import { getProfile, daysSince, stageStartedAt, stageDays } from '$lib/server/stages.js';
import { getDaily } from '$lib/server/daily.js';
import { dayItems, mainCard } from '$lib/server/now.js';
import { stageTasks } from '$lib/server/guide.js';
import { daySummary, practiceStats, daysSinceLastPractice, todayKey } from '$lib/server/feed.js';
import { getScenario } from '$lib/server/scenario.js';

export function load({ url }) {
	const p = getProfile();
	const n = p.current_stage;
	const gap = daysSinceLastPractice();
	if (gap !== null && gap >= 2 && !url.searchParams.has('stay') && !getScenario(`welcome:${todayKey()}`)) redirect(303, '/welcome');

	const stage = getStage(n);
	const enabled = stage?.journal_kinds_enabled ?? [];
	const items = dayItems(n);
	const ring = items.filter((i) => i.ring);
	const s = daySummary();
	const stats = practiceStats(14);
	const morning = getDaily('morning');
	const extra = [];
	if (enabled.includes('type2')) extra.push({ label: 'беспокойство о беспокойстве', href: '/diary?new=type2&back=/' });
	if (enabled.includes('problem')) extra.push({ label: 'решение или беспокойство', href: '/problem' });
	extra.push({ label: 'свободная запись', href: '/diary?new=free&back=/' });

	return {
		n,
		title: stage?.title ?? '',
		days: stageDays(n) + 1,
		items,
		ring: { done: ring.filter((i) => i.done).length, total: ring.length },
		card: mainCard(n, items),
		finishReady: (() => {
			const t = stageTasks(n);
			return t.hasRule && t.practiceOk && !t.ok;
		})(),
		trigger: enabled.includes('trigger'),
		worryTime: items.find((i) => i.key === 'worry')?.time ?? '',
		postponed: s.postponed,
		question: morning?.saved_at ? String(morning.summary?.question ?? '') : '',
		// Вопрос дня в форме «да/нет» — под только что отмеченным триггером (в старых итогах его нет — берём сам вопрос)
		check: morning?.saved_at ? String(morning.summary?.check || morning.summary?.question || '') : '',
		practice: { done: stats.done, total: stats.total },
		extra,
		logged: url.searchParams.has('logged'),
		loggedId: parseInt(url.searchParams.get('logged') ?? '', 10) || 0,
		checked: url.searchParams.has('checked'),
		restarted: url.searchParams.has('restarted')
	};
}
