// Текст → то, что голос Silero может произнести (/api/tts). На экране текст остаётся как был.
// Silero падает на звёздочках (считает их своей разметкой «**слово**») и молча пропускает латиницу.

/** Сокращения курса — как их произносить */
const ABBR = [
	[/\bCAS\b/g, 'КАС'],
	[/\bMCT\b/g, 'эм-ка-тэ'],
	[/\bATT\b/g, 'а-тэ-тэ'],
	[/\bGAD-?(\d)/g, 'ГАД $1'],
	[/\bS-REF\b/g, 'эс-реф'],
	[/\bOK\b/gi, 'окей']
];

const LAT = { a: 'а', b: 'б', c: 'к', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'дж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'кс', y: 'й', z: 'з' };

/** Остальная латиница — буквами кириллицы по звучанию, чтобы слово не пропало */
const translit = (w) => [...w].map((ch) => {
	const r = LAT[ch.toLowerCase()] ?? ch;
	return ch === ch.toLowerCase() ? r : r.toUpperCase();
}).join('');

export function speakable(text) {
	let s = String(text ?? '');
	for (const [re, to] of ABBR) s = s.replace(re, to);
	return s
		.replace(/[*_`#~|<>[\]{}]/g, ' ') // разметка: Silero принимает «**» за свою
		.replace(/[a-z]+/gi, translit)
		.replace(/[ \t]{2,}/g, ' ')
		.trim();
}
