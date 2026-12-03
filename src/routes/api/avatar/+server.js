// Файл 3D-модели аватара. Только для вошедшего (проверка в hooks.server.js), кэш — только в браузере.
import fs from 'node:fs';
import { error } from '@sveltejs/kit';
import { avatarFile } from '$lib/server/avatar.js';

export function GET({ request }) {
	const file = avatarFile();
	if (!fs.existsSync(file)) error(404, 'Аватар не загружен');
	const st = fs.statSync(file);
	const etag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
	const headers = { etag, 'cache-control': 'private, max-age=86400', 'content-type': 'model/gltf-binary' };
	if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
	return new Response(fs.readFileSync(file), { headers: { ...headers, 'content-length': String(st.size) } });
}
