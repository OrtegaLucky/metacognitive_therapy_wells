// Экран «Мой план» (этапы 9–10): план на случай триггера, «старый способ → новый способ» и сводка доказательств из экспериментов (Therapy Blueprint).
import { getDb, now } from '$lib/server/db.js';
import { getProfile, runStart } from '$lib/server/stages.js';
import { COPING } from '$lib/labels.js';
import { EXPERIMENT_KINDS } from '$lib/experiments.js';

/** Подсказки из концептуализации, пока план пустой. */
function defaults(db) {
	const f = db.prepare('SELECT trigger_examples, coping_strategies FROM formulation WHERE id = 1').get() ?? {};
	let coping = [];
	try {
		const c = JSON.parse(f.coping_strategies || '{}');
		coping = [...(c.checked ?? []).map((id) => COPING.find((x) => x.id === id)?.label).filter(Boolean), c.other].filter(Boolean);
	} catch {
		/* старый формат — без подсказки */
	}
	return { triggers: f.trigger_examples ?? '', old_way: coping.map((c) => '— ' + c).join('\n') };
}

export function load() {
	const db = getDb();
	const plan = db.prepare('SELECT * FROM plan WHERE id = 1').get();
	const evidence = db
		.prepare(
			`SELECT e.id, e.kind, e.conclusion, e.belief_before_percent, e.belief_after_percent, e.completed_at, b.text AS belief_text
			 FROM experiments e LEFT JOIN beliefs b ON b.id = e.belief_id
			 WHERE e.completed_at IS NOT NULL AND e.created_at >= ?
			 ORDER BY e.completed_at DESC`
		)
		.all(runStart())
		.map((e) => ({ ...e, kindLabel: EXPERIMENT_KINDS[e.kind]?.label ?? e.kind }));
	return { plan, hints: defaults(db), evidence, stage: getProfile().current_stage };
}

export const actions = {
	default: async ({ request }) => {
		const fd = await request.formData();
		const t = (n) => String(fd.get(n) ?? '').trim().slice(0, 5000) || null;
		getDb()
			.prepare(
				`INSERT INTO plan (id, triggers, steps, warning_signs, old_way, new_way, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET triggers = excluded.triggers, steps = excluded.steps, warning_signs = excluded.warning_signs,
				 old_way = excluded.old_way, new_way = excluded.new_way, updated_at = excluded.updated_at`
			)
			.run(t('triggers'), t('steps'), t('warning_signs'), t('old_way'), t('new_way'), now());
		return { saved: true };
	}
};
