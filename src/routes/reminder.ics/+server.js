// Файл для календаря: ежедневное напоминание о времени для беспокойства (и об упражнении, если задано время).
// На iPhone открывается «Календарь» с предложением добавить события — без серверов и ботов.
import { getDb } from '$lib/server/db.js';
import { loadRules, firstTime } from '$lib/server/reminders.js';

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function event(uid, date, time, minutes, summary, link) {
	const [, h, m] = time.match(TIME);
	return [
		'BEGIN:VEVENT',
		`UID:${uid}@mct`,
		`DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
		`DTSTART;TZID=Europe/Moscow:${date}T${h}${m}00`,
		`DURATION:PT${minutes}M`,
		'RRULE:FREQ=DAILY',
		`SUMMARY:${summary}`,
		`URL:${link}`,
		`DESCRIPTION:${link}`,
		'BEGIN:VALARM',
		'ACTION:DISPLAY',
		`DESCRIPTION:${summary}`,
		'TRIGGER:PT0M',
		'END:VALARM',
		'END:VEVENT'
	];
}

export function GET({ url }) {
	const rules = loadRules(getDb());
	const att = firstTime(rules, 'att');
	const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' }).replace(/-/g, '');
	const worry = firstTime(rules, 'worry_window') ?? '18:00';
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//mct//reminders//RU',
		'CALSCALE:GREGORIAN',
		'BEGIN:VTIMEZONE',
		'TZID:Europe/Moscow',
		'BEGIN:STANDARD',
		'DTSTART:19700101T000000',
		'TZOFFSETFROM:+0300',
		'TZOFFSETTO:+0300',
		'TZNAME:MSK',
		'END:STANDARD',
		'END:VTIMEZONE',
		...event('worry-window', date, worry, 15, 'Время для беспокойства', url.origin + '/window')
	];
	if (att) {
		lines.push(...event('exercise', date, att, 5, 'Упражнение на внимание', url.origin + '/exercises'));
	}
	lines.push('END:VCALENDAR');
	return new Response(lines.join('\r\n') + '\r\n', {
		headers: {
			'content-type': 'text/calendar; charset=utf-8',
			'content-disposition': 'attachment; filename="mct-reminders.ics"'
		}
	});
}
