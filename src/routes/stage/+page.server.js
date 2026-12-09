// Экран «Мой этап»: о чём этап, задания (условия перехода), разбор, переход. Маршрут курса и история — в «Вся цепочка».
import { daysSinceReview } from '$lib/server/review.js';
import { fail, redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db.js';
import { getStage, getStageHtml, getStages, stageSpeech as speechParts } from '$lib/server/content.js';
import { getProfile, checkUnlock, advanceStage, stageStartedAt, daysSince, LAST_STAGE, stageDays } from '$lib/server/stages.js';
import { stageBlocks } from '$lib/program.js';

export function load() {
	const db = getDb();
	const profile = getProfile();
	const n = profile.current_stage;
	const started = stageStartedAt(n);
	const expDone = Object.fromEntries(
		db.prepare('SELECT kind, count(*) AS c FROM experiments WHERE stage = ? AND completed_at IS NOT NULL AND created_at >= ? GROUP BY kind').all(n, started).map((r) => [r.kind, r.c])
	);
	const review = db.prepare("SELECT user_summary, saved_at FROM stage_reviews WHERE stage = ? AND kind = 'stage' AND saved_at >= ? ORDER BY id DESC LIMIT 1").get(n, started);
	return {
		profile,
		stage: getStage(n),
		html: getStageHtml(n),
		speech: speechParts(n),
		days: stageDays(n),
		blocks: stageBlocks(n, getStages()),
		expDone,
		review: review && { ...JSON.parse(review.user_summary || '{}'), saved_at: review.saved_at },
		unlock: checkUnlock(n),
		sinceLast: daysSinceReview(n),
		isLast: n >= LAST_STAGE
	};
}

export const actions = {
	advance: () => {
		const cur = getProfile().current_stage;
		if (cur >= LAST_STAGE) return fail(400, { error: 'Это последний этап.' });
		if (!checkUnlock(cur).ok) return fail(400, { error: 'Условия перехода ещё не выполнены.' });
		advanceStage(false);
		redirect(303, '/');
	},
	force: async ({ request }) => {
		const fd = await request.formData();
		if (fd.get('confirm') !== 'yes') return fail(400, { error: 'Поставьте галочку, чтобы перейти вручную.' });
		if (getProfile().current_stage >= LAST_STAGE) return fail(400, { error: 'Это последний этап.' });
		advanceStage(true);
		redirect(303, '/');
	}
};
