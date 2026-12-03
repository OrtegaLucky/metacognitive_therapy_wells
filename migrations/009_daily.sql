-- Утро и вечер с моделью: утреннее дейли (самочувствие, план, якорь) и итог дня (как прошёл день по процессу).
-- Один разговор каждого вида на день (day — дата по Москве). summary — итог от модели (JSON), saved_at — когда подведён.
CREATE TABLE daily_checkins (
	id INTEGER PRIMARY KEY,
	kind TEXT NOT NULL CHECK (kind IN ('morning', 'evening')),
	day TEXT NOT NULL,
	stage INTEGER NOT NULL,
	started_at TEXT NOT NULL,
	messages TEXT NOT NULL DEFAULT '[]',
	summary TEXT,
	saved_at TEXT
);
CREATE INDEX idx_daily_day ON daily_checkins(day, kind);

-- Напоминания по умолчанию: утро в 09:00, итог дня в 21:00; оба не приходят, если разговор уже был
INSERT INTO reminder_rules (activity, period, enabled, times, days, skip_if_done)
SELECT 'morning', 'daily', 1, '["09:00"]', '1111111', 1 WHERE NOT EXISTS (SELECT 1 FROM reminder_rules WHERE activity = 'morning');
INSERT INTO reminder_rules (activity, period, enabled, times, days, skip_if_done)
SELECT 'evening', 'daily', 1, '["21:00"]', '1111111', 1 WHERE NOT EXISTS (SELECT 1 FROM reminder_rules WHERE activity = 'evening');
