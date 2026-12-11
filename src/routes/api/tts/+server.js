// Озвучка текста: передаёт запрос в службу Silero на этом же сервере (SPEC 12.3).
// Доступно только после входа (проверка в hooks.server.js).
import { json } from '@sveltejs/kit';
import { ttsBase } from '$lib/server/tts.js';
import { applyStress } from '$lib/server/stress.js';
import { numbersToWords } from '$lib/server/numbers.js';
import { speakable } from '$lib/server/speakable.js';


export async function POST({ request }) {
	let body;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Неверный запрос' }, { status: 400 });
	}
	const text = String(body.text ?? '').trim();
	if (!text || text.length > 1000) return json({ error: 'Текст пустой или длиннее 1000 символов' }, { status: 400 });

	const said = speakable(text);
	if (!/[а-яёa-z0-9]/i.test(said)) return json({ error: 'Нечего озвучивать' }, { status: 400 });

	const rawRate = Number(body.rate);
	const rate = Number.isFinite(rawRate) ? Math.min(1.5, Math.max(0.6, rawRate)) : 1;

	let res;
	try {
		res = await fetch(ttsBase() + '/tts', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ text: applyStress(numbersToWords(said)), speaker: String(body.speaker ?? 'xenia'), rate }),
			signal: AbortSignal.timeout(60_000)
		});
	} catch {
		return json({ error: 'Служба голоса недоступна' }, { status: 503 });
	}
	if (!res.ok) {
		const e = await res.json().catch(() => ({}));
		return json({ error: e.error ?? 'Ошибка службы голоса' }, { status: res.status });
	}
	const headers = {
		'content-type': res.headers.get('content-type') || 'audio/wav',
		'x-synth-ms': res.headers.get('x-synth-ms') ?? '',
		'x-audio-ms': res.headers.get('x-audio-ms') ?? ''
	};
	const len = res.headers.get('content-length');
	if (len) headers['content-length'] = len;
	return new Response(res.body, { headers });
}
