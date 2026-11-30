// Практика (цепочка) — всё, что сделано от старта до финиша или перезапуска (SPEC 12.6).
// Данные к практике относятся по времени: [started_at, ended_at). Перезапуск закрывает текущую и начинает новую с этапа 1.
import { getDb, now } from '$lib/server/db.js';
import { getStage } from '$lib/server/content.js';
import { getProfile } from '$lib/server/stages.js';
import { entryText } from '$lib/server/review.js';
import { BELIEF_LABEL, JOURNAL_KINDS } from '$lib/labels.js';
import { EXPERIMENT_KINDS } from '$lib/experiments.js';

const parse = (s, d = null) => {
	try {
		return s ? JSON.parse(s) : d;
	} catch {
		return d;
	}
};

/** Текущая практика (если таблица пустая — создаём по дате старта из профиля). */
export function currentRun() {
	const db = getDb();
	let run = db.prepare('SELECT * FROM practice_runs WHERE ended_at IS NULL ORDER BY id DESC LIMIT 1').get();
	if (!run) {
		db.prepare('INSERT INTO practice_runs (started_at) VALUES (?)').run(getProfile().started_at);
		run = db.prepare('SELECT * FROM practice_runs WHERE ended_at IS NULL ORDER BY id DESC LIMIT 1').get();
	}
	return run;
}

export function listRuns() {
	currentRun();
	return getDb().prepare('SELECT * FROM practice_runs ORDER BY id DESC').all().map((r) => ({ ...r, snapshot: parse(r.snapshot) }));
}

export const getRun = (id) => {
	const r = getDb().prepare('SELECT * FROM practice_runs WHERE id = ?').get(id);
	return r && { ...r, snapshot: parse(r.snapshot) };
};

/** Вся цепочка практики: события по времени, разложенные по этапам. */
export function runChain(run) {
	const db = getDb();
	const from = run.started_at;
	const to = run.ended_at ?? '9999';
	const ev = [];
	const add = (at, type, text, extra = {}) => ev.push({ at, type, text, ...extra });

	for (const h of db.prepare('SELECT * FROM stage_history WHERE started_at >= ? AND started_at < ? ORDER BY started_at, id').all(from, to))
		add(h.started_at, 'stage', `Этап ${h.stage}: ${getStage(h.stage)?.title ?? ''}${h.manual ? ' (переход вручную)' : ''}`, { stage: h.stage });
	for (const e of db.prepare('SELECT * FROM journal_entries WHERE created_at >= ? AND created_at < ? ORDER BY created_at').all(from, to))
		add(e.created_at, 'journal', `${JOURNAL_KINDS[e.kind] ?? e.kind}${(() => { const t = entryText(e.kind, parse(e.payload, {})); return t ? ': ' + t : ''; })()}`);
	for (const b of db.prepare('SELECT * FROM beliefs WHERE created_at >= ? AND created_at < ? ORDER BY created_at').all(from, to))
		add(b.created_at, 'belief', `Новое убеждение (${BELIEF_LABEL[b.type]}): «${b.text}»`);
	for (const r of db
		.prepare('SELECT r.*, b.text FROM belief_ratings r JOIN beliefs b ON b.id = r.belief_id WHERE r.rated_at >= ? AND r.rated_at < ? ORDER BY r.rated_at')
		.all(from, to))
		add(r.rated_at, 'rating', `Вера в «${r.text}»: ${r.percent}%`);
	for (const x of db.prepare('SELECT * FROM experiments WHERE created_at >= ? AND created_at < ? ORDER BY created_at').all(from, to)) {
		const name = EXPERIMENT_KINDS[x.kind]?.label ?? x.kind;
		add(x.created_at, 'experiment', `Эксперимент начат: ${name}${x.prediction ? ` — прогноз: ${x.prediction}` : ''}`);
		if (x.completed_at && x.completed_at < to) add(x.completed_at, 'experiment', `Эксперимент завершён: ${name}${x.conclusion ? ` — вывод: ${x.conclusion}` : ''}`);
	}
	for (const s of db.prepare("SELECT * FROM scales WHERE kind = 'gad7' AND taken_at >= ? AND taken_at < ? ORDER BY taken_at").all(from, to))
		add(s.taken_at, 'scale', `GAD-7: ${s.total} из 21`);
	for (const r of db.prepare('SELECT * FROM stage_reviews WHERE saved_at >= ? AND saved_at < ? ORDER BY saved_at').all(from, to)) {
		const u = parse(r.user_summary, {});
		add(r.saved_at, 'review', `${r.kind === 'interim' ? 'Промежуточный разбор' : `Итог этапа ${r.stage}`}: ${u.learned ?? ''}`, {
			details: [u.still_hard && `Трудно: ${u.still_hard}`, u.next_focus && `Дальше: ${u.next_focus}`, u.ready_reason && `Мнение модели: ${u.ready_reason}`].filter(Boolean)
		});
	}
	for (const c of db.prepare('SELECT * FROM conversations WHERE saved_at >= ? AND saved_at < ? ORDER BY saved_at').all(from, to))
		add(c.saved_at, 'talk', 'Схема беспокойства составлена в «Разговоре»');

	ev.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
	// Раскладываем по этапам: этап меняется на событии «stage»
	const stages = [];
	let cur = null;
	for (const e of ev) {
		if (e.type === 'stage' || !cur) {
			cur = { stage: e.stage ?? 1, title: e.type === 'stage' ? e.text : `Этап 1: ${getStage(1)?.title ?? ''}`, started_at: e.at, events: [] };
			stages.push(cur);
			if (e.type === 'stage') continue;
		}
		cur.events.push(e);
	}
	const count = (t) => ev.filter((e) => e.type === t).length;
	return {
		stages,
		totals: { journal: count('journal'), experiments: ev.filter((e) => e.type === 'experiment' && e.text.startsWith('Эксперимент завершён')).length, reviews: count('review'), scales: count('scale') }
	};
}

/** Перезапуск: текущая практика закрывается и сохраняется в истории, новая — с этапа 1 и с чистой схемой. */
export function restartPractice() {
	const db = getDb();
	const at = now();
	db.transaction(() => {
		const run = currentRun();
		const p = getProfile();
		const snapshot = {
			formulation: db.prepare('SELECT * FROM formulation WHERE id = 1').get() ?? null,
			plan: db.prepare('SELECT * FROM plan WHERE id = 1').get() ?? null
		};
		db.prepare('UPDATE practice_runs SET ended_at = ?, final_stage = ?, snapshot = ? WHERE id = ?').run(at, p.current_stage, JSON.stringify(snapshot), run.id);
		db.prepare('INSERT INTO practice_runs (started_at) VALUES (?)').run(at);
		db.prepare('UPDATE profile SET current_stage = 1, started_at = ? WHERE id = 1').run(at);
		db.prepare('INSERT INTO stage_history (stage, started_at, manual) VALUES (1, ?, 0)').run(at);
		// Убеждения прошлой практики — в архив (оценки остаются в её истории)
		db.prepare('UPDATE beliefs SET archived_at = ? WHERE archived_at IS NULL').run(at);
		// Схема — заново: все поля, кроме номера строки
		const cols = db.prepare('PRAGMA table_info(formulation)').all().map((c) => c.name).filter((n) => n !== 'id');
		if (cols.length) db.prepare(`UPDATE formulation SET ${cols.map((c) => `${c} = NULL`).join(', ')} WHERE id = 1`).run();
		db.prepare('DELETE FROM plan').run();
		db.prepare('UPDATE conversations SET finished_at = ? WHERE finished_at IS NULL').run(at);
		db.prepare('DELETE FROM stage_reviews WHERE saved_at IS NULL').run();
	})();
}
