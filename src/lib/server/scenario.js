// Где человек остановился в сценарии (таблица scenario_state, миграция 011).
// key — например 'finish:3' (итог этапа 3) или 'welcome:2026-12-05' (показан экран возврата).
import { getDb, now } from './db.js';

export function getScenario(key) {
	const r = getDb().prepare('SELECT data FROM scenario_state WHERE key = ?').get(key);
	if (!r) return null;
	try {
		return JSON.parse(r.data);
	} catch {
		return null;
	}
}

export function setScenario(key, data) {
	getDb()
		.prepare('INSERT INTO scenario_state (key, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at')
		.run(key, JSON.stringify(data ?? {}), now());
}
