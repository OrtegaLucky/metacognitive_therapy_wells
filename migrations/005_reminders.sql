-- Расписания напоминаний: одно на занятие (trigger, att, worry_window, experiment, review).
-- Значения по умолчанию — в src/lib/server/reminders.js; здесь переносим уже заданное время из профиля.
CREATE TABLE reminder_schedules (
	activity TEXT PRIMARY KEY,
	enabled INTEGER NOT NULL DEFAULT 1,
	mode TEXT NOT NULL DEFAULT 'times' CHECK (mode IN ('times', 'repeat')),
	times TEXT NOT NULL DEFAULT '[]',
	every_min INTEGER,
	from_time TEXT,
	to_time TEXT,
	days TEXT NOT NULL DEFAULT '1111111',
	skip_if_done INTEGER NOT NULL DEFAULT 0
);

INSERT INTO reminder_schedules (activity, enabled, mode, times, every_min, from_time, to_time, days)
SELECT 'att', 1, 'times', json_array(reminder_att), 60, '07:00', '20:00', '1111111' FROM profile WHERE id = 1 AND reminder_att IS NOT NULL;

INSERT INTO reminder_schedules (activity, enabled, mode, times, every_min, from_time, to_time, days)
SELECT 'worry_window', 1, 'times', json_array(reminder_worry_window), 60, '07:00', '20:00', '1111111' FROM profile WHERE id = 1 AND reminder_worry_window IS NOT NULL;
