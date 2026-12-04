// Заметка «Неудобно» с любого экрана (docs/ux/05-build-plan.md, часть 0). Только после входа (hooks.server.js).
import { json } from '@sveltejs/kit';
import { getDb, now } from '$lib/server/db.js';

export async function POST({ request }) {
	let body;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Неверный запрос' }, { status: 400 });
	}
	const text = String(body.text ?? '').trim().slice(0, 2000);
	const path = String(body.path ?? '').slice(0, 300);
	if (!text) return json({ error: 'Пустая заметка' }, { status: 400 });
	getDb().prepare('INSERT INTO friction_notes (created_at, path, text) VALUES (?, ?, ?)').run(now(), path, text);
	return json({ ok: true });
}
