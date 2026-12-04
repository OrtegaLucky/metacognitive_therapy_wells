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
	const parts = [];
	for (const para of plain.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, '. ').replace(/\.\.+/g, '.').trim()).filter(Boolean)) {
		if (parts.length && (parts.at(-1) + ' ' + para).length <= 900) parts[parts.length - 1] += ' ' + para;
		else for (let i = 0; i < para.length; i += 900) parts.push(para.slice(i, i + 900));
	}
	return parts;
}
