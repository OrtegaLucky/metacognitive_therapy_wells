// Вся цепочка практики: /practice — текущая, /practice?run=N — прошлая
import { error } from '@sveltejs/kit';
import { currentRun, getRun, listRuns, runChain } from '$lib/server/practice.js';
import { getProfile, daysSince } from '$lib/server/stages.js';
import { getStages } from '$lib/server/content.js';

export function load({ url }) {
	const cur = currentRun();
	const id = Number(url.searchParams.get('run')) || cur.id;
	const run = id === cur.id ? cur : getRun(id);
	if (!run) error(404, 'Такой практики нет');
	const runs = listRuns();
	return {
		run: { ...run, number: runs.length - runs.findIndex((r) => r.id === run.id), current: run.id === cur.id },
		stage: run.id === cur.id ? getProfile().current_stage : run.final_stage,
		days: daysSince(run.started_at) - (run.ended_at ? daysSince(run.ended_at) : 0) + 1,
		chain: runChain(run),
		route: getStages().map((s) => ({ number: s.number, title: s.title })),
		runs: runs.map((r, i) => ({ id: r.id, number: runs.length - i, started_at: r.started_at, ended_at: r.ended_at, final_stage: r.final_stage }))
	};
}
