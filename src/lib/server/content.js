// Тексты этапов из папки content/ (SPEC 4.8). Читаются при каждом запросе,
// поэтому правка .md или stages.json видна сразу, без перезапуска.
import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';

const DIR = path.resolve('content');

export function getStages() {
	return JSON.parse(fs.readFileSync(path.join(DIR, 'stages.json'), 'utf8')).stages;
}

export function getStage(number) {
	return getStages().find((s) => s.number === number) ?? null;
}

/** HTML описания этапа или null, если текст ещё не написан. */
export function getStageHtml(number) {
	const file = path.join(DIR, 'stages', `${String(number).padStart(2, '0')}.md`);
	if (!fs.existsSync(file)) return null;
	return marked.parse(fs.readFileSync(file, 'utf8'));
}

/** Текст этапа для озвучки: без разметки, кусками не длиннее 900 знаков (ограничение службы голоса — 1000). */
export function stageSpeech(number) {
	const file = path.join(DIR, 'stages', `${String(number).padStart(2, '0')}.md`);
	if (!fs.existsSync(file)) return [];
	const plain = fs
		.readFileSync(file, 'utf8')
		.replace(/^#+\s*/gm, '')
		.replace(/^>\s*/gm, '')
		.replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '')
		.replace(/[*_`]/g, '')
		.replace(/→/g, ' — ');
	// Абзацы целиком; строки внутри (пункты списка) — через точку, если в конце строки нет своего знака.
	// Куски для голоса режет speakAll (speech-parts.js) — здесь не режем, чтобы не рвать слова.
	return plain
		.split(/\n\s*\n/)
		.map((para) =>
			para
				.split(/\s*\n\s*/)
				.map((l) => l.trim())
				.filter(Boolean)
				.map((l, i, all) => (i < all.length - 1 && !/[.!?…:;,—–-]$/.test(l) ? l + '.' : l))
				.join(' ')
		)
		.filter(Boolean);
}
