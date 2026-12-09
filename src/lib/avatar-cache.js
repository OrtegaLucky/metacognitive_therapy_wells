// Лицо (GLB около 14 МБ) без повторных загрузок:
// 1) файл хранится в телефоне — в Cache Storage браузера (приложение с экрана «Домой» его не чистит, в отличие от
//    обычного кэша, который Safari сбрасывает для больших файлов); скачивается один раз;
// 2) разобранная модель держится в памяти, пока приложение открыто: экраны берут её копию (SkeletonUtils.clone —
//    свои кости и мимика, общие геометрия и текстуры), без скачивания и разбора.
// Лицо на сервере поменяли — заметим по etag фоновой проверкой (раз за запуск) и в следующий раз возьмём новое.

const CACHE = 'mct-avatar-v1';
const parsed = new Map(); // src → Promise<gltf>
let checked = false;

/** Тело ответа целиком; onProgress(0..100), если сервер сообщил размер. */
async function readAll(res, onProgress) {
	const total = Number(res.headers.get('content-length')) || 0;
	if (!res.body || !total) return res.arrayBuffer();
	const reader = res.body.getReader();
	const parts = [];
	let got = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		parts.push(value);
		got += value.length;
		onProgress?.(Math.min(99, Math.round((got / total) * 100)));
	}
	const out = new Uint8Array(got);
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out.buffer;
}

const stored = (buf, etag) => new Response(buf, { headers: { 'content-type': 'model/gltf-binary', etag: etag ?? '' } });

/** Фоном, раз за запуск: не поменялось ли лицо на сервере (сервер ответит 304, если нет). */
function revalidate(cache, src, etag) {
	if (checked || !etag) return;
	checked = true;
	fetch(src, { headers: { 'if-none-match': etag }, cache: 'no-store' })
		.then(async (res) => {
			if (res.status === 200) await cache.put(src, stored(await res.arrayBuffer(), res.headers.get('etag')));
		})
		.catch(() => {});
}

/** Байты лица: из хранилища телефона, иначе с сервера (и сразу в хранилище). */
async function bytes(src, onProgress) {
	let cache = null;
	try {
		cache = await caches.open(CACHE);
	} catch {
		/* хранилища нет (не https или приватный режим) — просто скачиваем */
	}
	const hit = await cache?.match(src).catch(() => null);
	if (hit) {
		revalidate(cache, src, hit.headers.get('etag'));
		return hit.arrayBuffer();
	}
	const res = await fetch(src);
	if (!res.ok) throw new Error(`лицо не загрузилось: ${res.status}`);
	const buf = await readAll(res, onProgress);
	checked = true; // только что скачали — проверять незачем
	await cache?.put(src, stored(buf, res.headers.get('etag'))).catch(() => {});
	return buf;
}

/**
 * Готовая модель лица (gltf) — одна на всё время работы приложения.
 * GLTFLoader передаёт экран (three грузится только там, где нужно лицо). Ошибка — следующий вызов попробует заново.
 */
export function loadAvatar(src, GLTFLoader, onProgress) {
	if (!parsed.has(src)) {
		const p = bytes(src, onProgress).then((buf) => new GLTFLoader().parseAsync(buf, ''));
		p.catch(() => parsed.delete(src));
		parsed.set(src, p);
	}
	return parsed.get(src);
}
