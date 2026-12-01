import { getProfile } from '$lib/server/stages.js';
import { getStages } from '$lib/server/content.js';
import { experimentStages } from '$lib/program.js';
import { nextStep } from '$lib/server/guide.js';

export function load({ locals }) {
	if (!locals.authed) return { authed: false };
	// С какого этапа открываются эксперименты (кроме «своего»)
	const first = Object.entries(experimentStages(getStages()))
		.filter(([k]) => k !== 'custom')
		.map(([, n]) => n);
	const stage = getProfile().current_stage;
	// next — следующий шаг этапа для подсказки «Дальше по этапу» внизу экранов
	return { authed: true, stage, expFrom: first.length ? Math.min(...first) : 3, next: nextStep(stage) };
}
