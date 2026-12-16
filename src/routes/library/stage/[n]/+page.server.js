// Этап в Библиотеке: о чём он, послушать (лицо + субтитры) и прочитать полностью.
import { error } from '@sveltejs/kit';
import { getStage, getStageHtml, stageSpeech } from '$lib/server/content.js';
import { getProfile } from '$lib/server/stages.js';
import { warmupVoice } from '$lib/server/tts.js';

export function load({ params }) {
	warmupVoice({ tts: true });
	const n = parseInt(params.n, 10);
	const stage = getStage(n);
	if (!stage) error(404, 'Такого этапа нет');
	return {
		n,
		current: getProfile().current_stage,
		stage: { title: stage.title, goal: stage.goal ?? '', outcome: stage.outcome ?? '', duration: stage.duration ?? '' },
		html: getStageHtml(n),
		speech: stageSpeech(n)
	};
}
