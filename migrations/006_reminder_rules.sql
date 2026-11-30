-- Правила напоминаний: занятие + периодичность (в течение дня / каждый день / неделю / месяц) + её настройки.
-- У занятия может быть несколько правил. Прежние расписания (reminder_schedules) переносим, таблицу не трогаем.
CREATE TABLE reminder_rules (
	id INTEGER PRIMARY KEY,
	activity TEXT NOT NULL,
	period TEXT NOT NULL CHECK (period IN ('intraday', 'daily', 'weekly', 'monthly')),
	enabled INTEGER NOT NULL DEFAULT 1,
	every_min INTEGER NOT NULL DEFAULT 60,
	from_time TEXT NOT NULL DEFAULT '07:00',
	to_time TEXT NOT NULL DEFAULT '20:00',
	times TEXT NOT NULL DEFAULT '[]',
	days TEXT NOT NULL DEFAULT '1111111',
	month_day INTEGER NOT NULL DEFAULT 1, -- 1–28; 0 = последний день месяца
	skip_if_done INTEGER NOT NULL DEFAULT 0
);

INSERT INTO reminder_rules (activity, period, enabled, every_min, from_time, to_time, times, days, skip_if_done)
SELECT activity,
	CASE WHEN mode = 'repeat' THEN 'intraday' WHEN activity = 'review' THEN 'weekly' ELSE 'daily' END,
	enabled, COALESCE(every_min, 60), COALESCE(from_time, '07:00'), COALESCE(to_time, '20:00'), times, days, skip_if_done
FROM reminder_schedules;

INSERT INTO reminder_rules (activity, period, enabled, every_min, from_time, to_time, times, days)
SELECT 'trigger', 'intraday', 1, 60, '07:00', '20:00', '[]', '1111100' WHERE NOT EXISTS (SELECT 1 FROM reminder_rules WHERE activity = 'trigger');
INSERT INTO reminder_rules (activity, period, enabled, times, days)
SELECT 'att', 'daily', 1, '["12:10"]', '1111111' WHERE NOT EXISTS (SELECT 1 FROM reminder_rules WHERE activity = 'att');
INSERT INTO reminder_rules (activity, period, enabled, times, days)
SELECT 'worry_window', 'daily', 1, '["18:00"]', '1111111' WHERE NOT EXISTS (SELECT 1 FROM reminder_rules WHERE activity = 'worry_window');
INSERT INTO reminder_rules (activity, period, enabled, times, days)
SELECT 'review', 'weekly', 1, '["19:00"]', '0000001' WHERE NOT EXISTS (SELECT 1 FROM reminder_rules WHERE activity = 'review');
INSERT INTO reminder_rules (activity, period, enabled, times, days)
SELECT 'experiment', 'daily', 0, '["21:00"]', '1111111' WHERE NOT EXISTS (SELECT 1 FROM reminder_rules WHERE activity = 'experiment');
