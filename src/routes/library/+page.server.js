// Библиотека (docs/ux/03-structure.md, раздел 6): этапы, механизмы с отметкой «обсуждали N раз», «Как делать».
import { getStages } from '$lib/server/content.js';
import { getProfile, runStart } from '$lib/server/stages.js';
import { catalog, topicHistory } from '$lib/server/topics.js';
import { todayKey } from '$lib/server/feed.js';

function ago(day) {
	if (!day) return '';
	const d = Math.round((Date.parse(todayKey() + 'T12:00:00Z') - Date.parse(day + 'T12:00:00Z')) / 86400_000);
	return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : `${d} дн. назад`;
}

export function load() {
	const n = getProfile().current_stage;
	const cat = catalog();
	const seen = new Map();
	for (const h of topicHistory(runStart())) {
		if (!h.mechanic) continue;
		const cur = seen.get(h.mechanic) ?? { count: 0, last: null };
		cur.count++;
		cur.last = h.day;
		seen.set(h.mechanic, cur);
	}
	const stages = getStages().map((s) => ({ n: s.number, title: s.title, goal: s.goal ?? '' }));
	return {
		n,
		current: stages.find((s) => s.n === n) ?? null,
		stages,
		mechanics: cat.mechanics.map((m) => {
			const s = seen.get(m.id);
			return { id: m.id, title: m.title, from: m.from, points: m.points ?? '', traps: m.traps ?? '', try: m.try ?? '', count: s?.count ?? 0, last: ago(s?.last) };
		})
	};
}
