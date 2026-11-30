-- Практика (цепочка): от старта до финиша или до перезапуска. Всё, что сделано, относится к практике по времени:
-- запись попадает в ту практику, в промежуток [started_at, ended_at) которой она создана.
-- snapshot — схема и план на момент завершения (при перезапуске их очищаем для новой практики).
CREATE TABLE practice_runs (
	id INTEGER PRIMARY KEY,
	started_at TEXT NOT NULL,
	ended_at TEXT,
	final_stage INTEGER,
	snapshot TEXT
);
INSERT INTO practice_runs (started_at) SELECT started_at FROM profile WHERE id = 1;
