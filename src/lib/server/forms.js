// Формы ответа: модель просит не текст, а значения — ползунки оценок убеждений, шкалу 0–10,
// да/нет или выбор из вариантов, число. Модель кладёт в свой ответ поле form
// (см. content/prompts/stage_review.md и daily.md), экран показывает подходящие элементы,
// ответ превращается в обычную реплику человека.
import { getDb } from '$lib/server/db.js';
import { answerFromData } from '$lib/form-answer.js';

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const intOr = (v, d) => (Number.isInteger(Number(v)) && v !== null && v !== '' ? Number(v) : d);

/** Проверяет форму от модели. allowed — какие виды допустимы на этом экране. Неверная форма — null. */
export function cleanForm(f, allowed) {
	if (!f || typeof f !== 'object') return null;
	// «да/нет» — короткая запись выбора из трёх вариантов
	if (f.type === 'yesno') f = { type: 'choice', options: ['Да', 'Нет', 'Не знаю'] };
	if (!allowed.includes(f.type)) return null;
	if (f.type === 'scale') {
		return { type: 'scale', min: 0, max: 10, low: str(f.low, 30) || 'очень плохо', high: str(f.high, 30) || 'отлично' };
	}
	if (f.type === 'choice') {
		const options = [];
		for (const o of Array.isArray(f.options) ? f.options : []) {
			const t = str(o, 60);
			if (t && !options.includes(t)) options.push(t);
		}
		if (options.length < 2) return null;
		return { type: 'choice', options: options.slice(0, 6), multi: f.multi === true };
	}
	if (f.type === 'number') {
		const min = Math.max(0, intOr(f.min, 0));
		const max = Math.min(100000, intOr(f.max, 100));
		if (max <= min) return null;
		return { type: 'number', min, max, unit: str(f.unit, 20) };
	}
	if (f.type === 'ratings') {
		const db = getDb();
		const get = db.prepare('SELECT id, text FROM beliefs WHERE id = ? AND archived_at IS NULL');
		const last = db.prepare('SELECT percent FROM belief_ratings WHERE belief_id = ? ORDER BY rated_at DESC, id DESC LIMIT 1');
		const beliefs = [];
		for (const raw of (Array.isArray(f.beliefs) ? f.beliefs : []).slice(0, 12)) {
			const id = Number(raw?.belief ?? raw);
			if (!Number.isInteger(id) || beliefs.some((b) => b.id === id)) continue;
			const b = get.get(id);
			if (b) beliefs.push({ id, text: cut(b.text, 160), last: last.get(id)?.percent ?? null });
		}
		return beliefs.length ? { type: 'ratings', beliefs } : null;
	}
	return null;
}

/** Ответ по форме из запроса: { text, ratings? } или null, если значений нет. */
export function formAnswer(form, fd) {
	if (form?.type === 'ratings') {
		const ratings = [];
		for (const b of form.beliefs) {
			const raw = fd.get(`r${b.id}`);
			const v = Number(raw);
			if (raw === null || raw === '' || !Number.isFinite(v) || v < 0 || v > 100) continue;
			ratings.push({ id: b.id, text: b.text, percent: Math.round(v) });
		}
		if (!ratings.length) return null;
		return { text: 'Оценки сейчас: ' + ratings.map((r) => `убеждение ${r.id} — ${r.percent}%`).join(', ') + '.', ratings };
	}
	const text = answerFromData(form, fd);
	return text ? { text } : null;
}
