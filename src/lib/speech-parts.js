// Нарезка текста для озвучки «растущими кусками» (docs/voice/01-spec.md, раздел 2.1).
// Голос синтезируется примерно втрое быстрее, чем звучит, а следующий кусок заказывается, как только готов текущий.
// Поэтому первый кусок короткий (первое предложение), а предел следующих растёт вдвое от сказанного:
// пока звучит всё уже готовое, сервер успевает озвучить следующий кусок.
// Без зависимостей: её же берут speak.js (браузер), проверка и замер (node).

export const FIRST_MIN = 60; // короткое первое предложение дополняем следующим (если влезает в FIRST_MAX)
export const FIRST_TINY = 25; // совсем короткое («Отлично!») — отрезаем начало следующего, если оно длинное
export const FIRST_MAX = 150; // первый кусок не длиннее
export const NEXT_MIN = 220; // следующие куски не мельчим после короткого старта (меньше швов и запросов)
export const PART_MAX = 600; // любой кусок не длиннее (служба голоса сама режет больше 700)
export const SOFT = 1.25; // предложение чуть длиннее предела берём целиком, а не рвём на обрывки

/** Предел следующего куска: минимум NEXT_MIN, вдвое от предыдущего, не меньше прежнего предела, не больше PART_MAX. */
export const nextLimit = (limit, len, first) =>
	Math.min(PART_MAX, first ? Math.max(NEXT_MIN, 2 * len) : Math.max(limit, NEXT_MIN, 2 * len));
/** Сколько можно взять целым предложением при пределе limit. */
export const softLimit = (limit) => Math.min(PART_MAX, Math.floor(limit * SOFT));

const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** Предложения: граница — . ! ? … (можно с закрывающей кавычкой или скобкой) и пробел.
 *  Если следующее начинается со строчной буквы («т. е. мы»), это не конец предложения — склеиваем обратно. */
function sentences(text) {
	const out = [];
	for (const s of text.split(/(?<=[.!?…][»"”')\]]*) /)) {
		if (out.length && /^[a-zа-яё]/.test(s)) out[out.length - 1] += ' ' + s;
		else out.push(s);
	}
	return out;
}

/** Слова, собранные в куски не длиннее limit. Слово не режем никогда: слишком длинное — отдельным куском. */
function byWords(s, limit) {
	const out = [];
	let cur = '';
	for (const w of s.split(' ')) {
		if (cur && cur.length + 1 + w.length > limit) {
			out.push(cur);
			cur = w;
		} else cur = cur ? cur + ' ' + w : w;
	}
	if (cur) out.push(cur);
	return out;
}

/** Длинное предложение → куски не длиннее limit: по запятой, точке с запятой, двоеточию, тире; не вышло — по словам. */
function cut(s, limit) {
	if (s.length <= limit) return [s];
	const out = [];
	let cur = '';
	for (const bit of s.split(/(?<=[,;:]) | (?=[—–] )/)) {
		for (const w of bit.length > limit ? byWords(bit, limit) : [bit]) {
			if (cur && cur.length + 1 + w.length > limit) {
				out.push(cur);
				cur = w;
			} else cur = cur ? cur + ' ' + w : w;
		}
	}
	if (cur) out.push(cur);
	return out;
}

/**
 * Текст → куски для озвучки. Склеенные через пробел, они дают исходный текст (с пробелами, сведёнными к одному).
 * Первый кусок — первое предложение (до 150 знаков), следующие растут: 2× предыдущего, до 600.
 */
export function speechParts(text) {
	const queue = sentences(norm(text));
	if (!queue[0]) return [];
	const parts = [];
	let limit = FIRST_MAX;
	// Взять следующее предложение; длиннее max — отрезать начало до limit, хвост вернуть в очередь
	const take = (limit, max = limit) => {
		let u = queue.shift();
		if (u.length > max) {
			const f = cut(u, limit);
			u = f.shift();
			queue.unshift(...f);
		}
		return u;
	};
	while (queue.length) {
		const first = !parts.length;
		let cur = first ? take(FIRST_MAX) : take(limit, softLimit(limit));
		if (first) {
			// Короткое первое предложение — добираем следующие целые, пока влезают в FIRST_MAX
			while (cur.length < FIRST_MIN && queue.length && cur.length + 1 + queue[0].length <= FIRST_MAX) {
				cur += ' ' + queue.shift();
			}
			// Совсем короткое («Отлично!»), а следующее слишком длинное — отрезаем его начало
			if (cur.length < FIRST_TINY && queue.length) {
				const nx = take(FIRST_MAX - cur.length - 1);
				if (cur.length + 1 + nx.length <= FIRST_MAX) cur += ' ' + nx;
				else queue.unshift(nx); // слишком длинное слово — не склеиваем
			}
		} else {
			while (queue.length && cur.length + 1 + queue[0].length <= limit) cur += ' ' + queue.shift();
		}
		parts.push(cur);
		limit = nextLimit(limit, cur.length, first);
	}
	return parts;
}

/** Абзацы (озвучка этапа) → один текст: абзац без знака в конце получает точку, чтобы не слиться со следующим. */
export const joinParagraphs = (list) =>
	(list ?? [])
		.map((x) => String(typeof x === 'string' ? x : (x?.text ?? '')).trim())
		.filter(Boolean)
		.map((x) => (/[.!?…:;»"')\]]$/.test(x) ? x : x + '.'))
		.join(' ');

/**
 * Структурированные блоки ({ kind: 'heading' | 'item' | 'text', text, display?, heading? }) →
 * плоская очередь кусков для озвучки с естественными паузами между разделами, абзацами и пунктами списка.
 */
export function speechBlocks(blocks) {
	const out = [];
	let prevKind = null;
	for (const raw of blocks ?? []) {
		const b = typeof raw === 'string' ? { kind: 'text', text: raw, heading: '' } : raw;
		const parts = speechParts(b?.text ?? '');
		if (!parts.length) continue;
		const kind = b.kind || 'text';
		const heading = b.heading ?? '';
		// Если задан display (например, «1. Откройте…» при text «Первое. Откройте…»), переносим его префикс на первый кусок
		let firstDisplay = parts[0];
		if (b.display && b.display !== b.text) {
			const cleanText = norm(b.text);
			const cleanDisp = norm(b.display);
			if (parts.length === 1) firstDisplay = cleanDisp;
			else {
				// Заменяем «Первое. » → «1. » или добавляем «— » в начале первого куска
				const tail = parts[0].replace(/^[А-ЯЁа-яё]+\.\s+/, '');
				if (b.num && cleanDisp.startsWith(`${b.num}. `) && parts[0] !== tail) firstDisplay = `${b.num}. ${tail}`;
				else if (cleanDisp.startsWith('— ') && !parts[0].startsWith('— ')) firstDisplay = `— ${parts[0]}`;
			}
		}
		const pauseBeforeMs = !out.length
			? 0
			: kind === 'heading'
				? 650
				: prevKind === 'heading'
					? 450
					: kind === 'item' && prevKind === 'item'
						? 380
						: 450;
		parts.forEach((p, idx) => {
			out.push({
				text: p,
				display: idx === 0 ? firstDisplay : p,
				kind,
				heading,
				pauseBeforeMs: idx === 0 ? pauseBeforeMs : 0
			});
		});
		prevKind = kind;
	}
	return out;
}
