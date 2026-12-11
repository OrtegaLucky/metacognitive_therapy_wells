// Словарь ударений для озвучки (Silero понимает «+» перед ударной гласной: «зам+ок»).
// Пользователь пишет слово с заглавной ударной гласной («замОк») или с плюсом («зам+ок»).
import { getDb, now } from './db.js';

const VOWELS = 'аеёиоуыэюя';
const LETTER = 'а-яё';

/** «замОк» / «зам+ок» → { word: 'замок', marked: 'зам+ок' } или { error } */
export function parseStress(input) {
	const s = String(input ?? '').trim();
	if (!s) return { error: 'Напишите слово.' };
	if (!new RegExp(`^[${LETTER}+]+$`, 'i').test(s)) return { error: 'Одно слово русскими буквами, без пробелов.' };
	let word, pos;
	if (s.includes('+')) {
		if (s.split('+').length !== 2) return { error: 'Плюс — один, перед ударной гласной.' };
		pos = s.indexOf('+');
		word = s.replace('+', '').toLowerCase();
	} else {
		const caps = [...s].map((ch, i) => (ch !== ch.toLowerCase() ? i : -1)).filter((i) => i >= 0);
		// «Замок» с заглавной первой и ещё одной заглавной — ударение по второй
		const marks = caps.length > 1 && caps[0] === 0 ? caps.slice(1) : caps;
		if (marks.length !== 1) return { error: 'Выделите ударную гласную заглавной буквой: «замОк».' };
		pos = marks[0];
		word = s.toLowerCase();
	}
	if (word.length < 2 || word.length > 40) return { error: 'Слово от 2 до 40 букв.' };
	if (!VOWELS.includes(word[pos] ?? '')) return { error: 'Ударение ставится на гласную.' };
	return { word, marked: word.slice(0, pos) + '+' + word.slice(pos) };
}

let cache = null;

function compile(list) {
	return list.map(({ word, marked }) => {
		const pos = marked.indexOf('+');
		const body = [...word].map((ch) => (ch === 'е' || ch === 'ё' ? '[её]' : ch)).join('');
		return { pos, re: new RegExp(`(?<![${LETTER}+])${body}(?![${LETTER}])`, 'giu') };
	});
}

export const listStress = () => getDb().prepare('SELECT word, marked FROM stress_words ORDER BY word').all();

export function addStress({ word, marked }) {
	getDb()
		.prepare('INSERT INTO stress_words (word, marked, created_at) VALUES (?, ?, ?) ON CONFLICT(word) DO UPDATE SET marked = excluded.marked')
		.run(word, marked, now());
	cache = null;
}

export const removeStress = (word) => {
	const r = getDb().prepare('DELETE FROM stress_words WHERE word = ?').run(String(word ?? ''));
	cache = null;
	return r;
};

/** Расставляет ударения из словаря: «Замок» → «Зам+ок» (регистр сохраняется; е и ё считаются одной буквой) */
export function applyStress(text, list) {
	const rules = list ? compile(list) : (cache ??= compile(listStress()));
	let out = String(text);
	for (const { pos, re } of rules) {
		out = out.replace(re, (m) => (m.includes('+') ? m : m.slice(0, pos) + '+' + m.slice(pos)));
	}
	return out;
}
