-- Переделка интерфейса (docs/ux): заметки «Неудобно», шаг начатых сценариев, тема «Графит» по умолчанию
CREATE TABLE friction_notes (
	id INTEGER PRIMARY KEY,
	created_at TEXT NOT NULL,
	path TEXT NOT NULL,
	text TEXT NOT NULL
);

-- Где остановились в сценарии (итог этапа и т. п.): key — например 'finish:3', data — JSON
CREATE TABLE scenario_state (
	key TEXT PRIMARY KEY,
	data TEXT NOT NULL DEFAULT '{}',
	updated_at TEXT NOT NULL
);

UPDATE profile SET theme = 'graphite';
