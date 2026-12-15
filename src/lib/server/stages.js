// Текущий этап и проверка условий перехода (SPEC 5, 4.8)
import { getDb, now } from './db.js';
import { getStage } from './content.js';
import { BELIEF_TYPES, JOURNAL_KINDS, EXERCISES } from '$lib/labels.js';

export const LAST_STAGE = 11;

export function getProfile() {
	return getDb().prepare('SELECT * FROM profile WHERE id = 1').get();
}

/** Начало текущей практики (после перезапуска — дата перезапуска). */
export const runStart = () => getProfile().started_at;

export function stageStartedAt(stage) {
	const row = getDb().prepare('SELECT started_at FROM stage_history WHERE stage = ? AND started_at >= ? ORDER BY id DESC LIMIT 1').get(stage, runStart());
	return row?.started_at ?? getProfile().started_at;
}

export const daysSince = (iso) => Math.floor((Date.now() - Date.parse(iso)) / 86400_000);

const mskDayOf = (ms) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400_000);
const addDay = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400_000).toISOString().slice(0, 10);

/** Полных календарных дней на этапе (по Москве): в день начала — 0, назавтра — 1. «День N этапа» на экранах = stageDays + 1. */
export function stageDays(stage) {
	return dayDiff(mskDayOf(Date.parse(stageStartedAt(stage))), mskDayOf(Date.now()));
}

/** Средняя последняя оценка активных убеждений типа (или null, если оценок нет). */
export function avgBelief(type) {
	const rows = getDb()
		.prepare(
			`SELECT (SELECT percent FROM belief_ratings r WHERE r.belief_id = b.id ORDER BY rated_at DESC, id DESC LIMIT 1) AS p
			 FROM beliefs b WHERE b.type = ? AND b.archived_at IS NULL`
		)
		.all(type)
		.filter((r) => r.p !== null);
	if (!rows.length) return null;
	return Math.round(rows.reduce((s, r) => s + r.p, 0) / rows.length);
}

const filled = (...v) => v.every((x) => typeof x === 'string' && x.trim());

/**
 * Проверяет unlock_rule этапа.
 * Возвращает { hasRule, ok, items: [{ label, done, link? }] }.
 */
export function checkUnlock(stageNumber) {
	const rule = getStage(stageNumber)?.unlock_rule;
	if (!rule) return { hasRule: false, ok: false, items: [] };

	const db = getDb();
	const items = [];
	const started = stageStartedAt(stageNumber);

	if (rule.requires_formulation) {
		const f = db.prepare('SELECT * FROM formulation WHERE id = 1').get();
		const done = [f.trigger_examples, f.worry_chain, f.type2_worry].every((v) => v && v.trim());
		items.push({ key: 'formulation', label: 'Схема беспокойства заполнена: триггеры, цепочка беспокойства, беспокойство о беспокойстве', done, link: '/formulation' });
	}

	if (rule.min_beliefs_per_type) {
		const need = rule.min_beliefs_per_type;
		for (const t of BELIEF_TYPES) {
			const c = db.prepare('SELECT count(*) AS c FROM beliefs WHERE type = ? AND archived_at IS NULL').get(t.id).c;
			items.push({ key: 'beliefs', name: t.label, label: `Убеждения «${t.label}»: ${c} из ${need}`, done: c >= need, link: '/beliefs' });
		}
	}

	if (rule.min_scales) {
		for (const [kind, need] of Object.entries(rule.min_scales)) {
			const c = db.prepare('SELECT count(*) AS c FROM scales WHERE kind = ? AND taken_at >= ?').get(kind, runStart()).c;
			items.push({ key: 'scale', label: `Шкала ${kind.toUpperCase()} пройдена: ${c} из ${need}`, done: c >= need, link: '/scales' });
		}
	}

	if (rule.min_days) {
		const d = stageDays(stageNumber);
		const left = rule.min_days - d;
		const on = addDay(mskDayOf(Date.parse(started)), rule.min_days);
		const onDm = `${on.slice(8, 10)}.${on.slice(5, 7)}`;
		items.push({
			key: 'days',
			left,
			on,
			label: `Дней на этапе: ${Math.min(d, rule.min_days)} из ${rule.min_days}` + (left > 0 ? ` (осталось ${left}, выполнится ${onDm})` : ` — выполнено ${onDm}`),
			done: left <= 0
		});
	}

	if (rule.min_entries) {
		for (const [kind, need] of Object.entries(rule.min_entries)) {
			const c = db.prepare('SELECT count(*) AS c FROM journal_entries WHERE kind = ? AND stage = ? AND created_at >= ?').get(kind, stageNumber, started).c;
			const left = need - c;
			items.push({
				key: 'entries',
				kind,
				progress: `${c} из ${need}`,
				label: `Записи «${JOURNAL_KINDS[kind] ?? kind}» на этом этапе: ${c} из ${need}` + (left > 0 ? ` (осталось ${left})` : ''),
				done: left <= 0
			});
		}
	}

	if (rule.requires_exercise) {
		const ex = rule.requires_exercise;
		const label = EXERCISES[ex]?.label ?? ex;
		const rows = db.prepare("SELECT payload FROM journal_entries WHERE kind = 'att' AND created_at >= ?").all(runStart());
		const done = rows.some((r) => {
			try {
				return JSON.parse(r.payload || '{}').exercise === ex;
			} catch {
				return false;
			}
		});
		items.push({ key: 'exercise', label: `Опыт «${label}» пройден`, done, link: '/exercises' });
	}

	if (rule.min_experiments) {
		const c = db.prepare('SELECT count(*) AS c FROM experiments WHERE stage = ? AND completed_at IS NOT NULL AND created_at >= ?').get(stageNumber, started).c;
		items.push({ key: 'experiments', progress: `${c} из ${rule.min_experiments}`, label: `Завершённых экспериментов: ${c} из ${rule.min_experiments}`, done: c >= rule.min_experiments, link: '/experiments' });
	}

	if (rule.belief_threshold) {
		const { type, max } = rule.belief_threshold;
		const name = BELIEF_TYPES.find((t) => t.id === type)?.label ?? type;
		const count = db.prepare('SELECT count(*) AS c FROM beliefs WHERE type = ? AND archived_at IS NULL').get(type).c;
		const avg = avgBelief(type);
		items.push(
			count === 0
				? { key: 'threshold', label: `Убеждений «${name}» у вас нет — это условие не нужно`, done: true }
				: {
						key: 'threshold',
						name,
						avg,
						max,
						label: `Средняя оценка убеждений «${name}»: ${avg === null ? 'нет оценок' : avg + '%'} (нужно ниже ${max}%)`,
						done: avg !== null && avg < max,
						link: '/beliefs'
					}
		);
	}

	if (rule.requires_plan) {
		const p = db.prepare('SELECT * FROM plan WHERE id = 1').get();
		items.push({ key: 'plan', label: 'План на случай триггера заполнен', done: !!p && filled(p.triggers, p.steps), link: '/plan' });
	}

	if (rule.requires_new_way) {
		const p = db.prepare('SELECT * FROM plan WHERE id = 1').get();
		items.push({ key: 'new_way', label: 'Итог «старый способ → новый способ» написан', done: !!p && filled(p.old_way, p.new_way), link: '/plan' });
	}

	// Фиксация результата этапа: переоценка убеждений, GAD-7, разбор с моделью
	if (rule.requires_rerating) {
		const total = db.prepare('SELECT count(*) AS c FROM beliefs WHERE archived_at IS NULL').get().c;
		const rated = db
			.prepare(
				`SELECT count(*) AS c FROM beliefs b WHERE b.archived_at IS NULL
				 AND EXISTS (SELECT 1 FROM belief_ratings r WHERE r.belief_id = b.id AND r.rated_at >= ?)`
			)
			.get(started).c;
		items.push({ key: 'rerating', progress: `${rated} из ${total}`, label: `Убеждения переоценены на этом этапе: ${rated} из ${total}`, done: rated >= total, link: '/beliefs' });
	}

	if (rule.requires_gad7) {
		const c = db.prepare("SELECT count(*) AS c FROM scales WHERE kind = 'gad7' AND taken_at >= ?").get(started).c;
		const last = db.prepare("SELECT taken_at FROM scales WHERE kind = 'gad7' AND taken_at >= ? ORDER BY taken_at DESC LIMIT 1").get(runStart())?.taken_at;
		const recent = !!last && daysSince(last) < 14;
		items.push({ key: 'gad7', label: c > 0 ? 'GAD-7 пройдена на этом этапе' : recent ? 'GAD-7 пройдена меньше 2 недель назад' : 'GAD-7 пройдена на этом этапе', done: c > 0 || recent, link: '/scales' });
	}

	if (rule.requires_review) {
		const c = db.prepare("SELECT count(*) AS c FROM stage_reviews WHERE stage = ? AND kind = 'stage' AND saved_at >= ?").get(stageNumber, started).c;
		items.push({ key: 'review', label: 'Разбор этапа с моделью и ваш итог сохранены', done: c > 0, link: '/review' });
	}

	return { hasRule: true, ok: items.every((i) => i.done), items };
}

/** Переход на следующий этап. manual = принудительно, без проверки условий. */
export function advanceStage(manual) {
	const db = getDb();
	db.transaction(() => {
		const cur = getProfile().current_stage;
		const next = Math.min(cur + 1, LAST_STAGE);
		if (next === cur) return;
		db.prepare('UPDATE profile SET current_stage = ? WHERE id = 1').run(next);
		db.prepare('INSERT INTO stage_history (stage, started_at, manual) VALUES (?, ?, ?)').run(next, now(), manual ? 1 : 0);
	})();
}
