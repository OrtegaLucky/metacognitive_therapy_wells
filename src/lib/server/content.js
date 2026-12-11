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

const ORDINALS = ['Первое', 'Второе', 'Третье', 'Четвёртое', 'Пятое', 'Шестое', 'Седьмое', 'Восьмое', 'Девятое', 'Десятое'];

const cleanInline = (s) =>
	s
		.replace(/[*_`]/g, '')
		.replace(/→/g, ' — ')
		.replace(/\s+/g, ' ')
		.trim();

/**
 * Структурированный текст этапа для озвучки: сохраняет заголовки, абзацы и пункты списков,
 * чтобы голос делал естественные паузы, а на экране отображался текущий подзаголовок.
 * Возвращает массив блоков: { kind: 'heading' | 'item' | 'text', text, display?, heading }.
 */
export function stageSpeech(number) {
	const file = path.join(DIR, 'stages', `${String(number).padStart(2, '0')}.md`);
	if (!fs.existsSync(file)) return [];
	const blocks = [];
	let heading = '';
	let para = [];

	const flushPara = () => {
		if (!para.length) return;
		const text = cleanInline(para.join(' '));
		if (text) blocks.push({ kind: 'text', text, heading });
		para = [];
	};

	for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
		const line = raw.trim();
		if (!line) {
			flushPara();
			continue;
		}
		const h = line.match(/^#{1,6}\s+(.+)$/);
		if (h) {
			flushPara();
			const text = cleanInline(h[1]);
			if (text) {
				heading = text;
				blocks.push({ kind: 'heading', text, heading });
			}
			continue;
		}
		const ol = line.match(/^(\d+)\.\s+(.+)$/);
		if (ol) {
			flushPara();
			const num = Number(ol[1]);
			const body = cleanInline(ol[2]);
			if (body) {
				const lead = ORDINALS[num - 1] ?? `Пункт ${num}`;
				blocks.push({ kind: 'item', num, text: `${lead}. ${body}`, display: `${num}. ${body}`, heading });
			}
			continue;
		}
		const ul = line.match(/^[-*]\s+(.+)$/);
		if (ul) {
			flushPara();
			const body = cleanInline(ul[1]);
			if (body) blocks.push({ kind: 'item', text: body, display: `— ${body}`, heading });
			continue;
		}
		para.push(line.replace(/^>\s*/, ''));
	}
	flushPara();
	return blocks;
}
