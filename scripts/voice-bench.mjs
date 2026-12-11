// Замер озвучки на сервере (docs/voice/02-plan.md, части 0 и 5): через сколько зазвучит первый звук
// и какие будут паузы между кусками — при старой нарезке (куски до 900 знаков) и при новой («растущие куски»).
// Обращается к службе голоса напрямую; тексты придуманные, не из разговоров.
// Запуск на сервере: node scripts/voice-bench.mjs
// Расчёт: кусок i заказывается, как только готов кусок i−1 (служба делает по одному синтезу за раз);
// звучит, когда готов и когда договорён предыдущий. Сеть до телефона и раскодирование не входят (доли секунды).
import { speechParts } from '../src/lib/speech-parts.js';

const TTS = process.env.TTS_URL || 'http://127.0.0.1:3011';
const SPEAKER = 'xenia';

const T150 = 'Хорошо, что вы сразу заметили эту мысль. Это и есть первый шаг: увидеть триггер и не начинать с ним спорить. Как прошёл день?';
const T450 =
	'Отлично, что вы заметили это сами! Когда мысль «а вдруг» приходит, у неё нет силы, пока мы её не кормим. Вы вчера отложили три триггера, и вечером ни к одному не захотелось возвращаться. Это и есть опыт: беспокойство можно перенести, и ничего страшного не случается. Давайте сегодня попробуем чуть сложнее: заметить момент, когда цепочка только начинается, и сказать себе «подумаю вечером». Как вам кажется, где это будет труднее всего?';
const T900 = T450 + ' ' + T450.replace('Отлично, что', 'Хорошо, что').replace('три триггера', 'два триггера');

/** Старая нарезка (speak.js до docs/voice): куски до 900 знаков по предложениям. */
function oldChunks(text, n = 900) {
	const out = [];
	let cur = '';
	for (const s of (text ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?…])\s+/)) {
		if (!s) continue;
		if (cur && (cur + ' ' + s).length > n) {
			out.push(cur);
			cur = '';
		}
		cur = cur ? cur + ' ' + s : s;
		while (cur.length > n) {
			out.push(cur.slice(0, n));
			cur = cur.slice(n);
		}
	}
	if (cur) out.push(cur);
	return out;
}

async function synth(text) {
	const t0 = performance.now();
	const res = await fetch(TTS + '/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, speaker: SPEAKER }) });
	const bytes = Buffer.from(await res.arrayBuffer());
	if (!res.ok) throw new Error(`служба голоса ответила ${res.status}`);
	const audioMs = Number(res.headers.get('x-audio-ms')) || ((bytes.length - 44) / (24000 * 2)) * 1000;
	return { ms: performance.now() - t0, dur: audioMs, kb: bytes.length / 1024 };
}

async function run(name, parts) {
	const m = [];
	for (const p of parts) m.push(await synth(p)); // по одному, как цепочка
	let ready = 0;
	let end = 0;
	let first = 0;
	const pauses = [];
	m.forEach((x, i) => {
		ready += x.ms;
		const start = i === 0 ? ready : Math.max(ready, end);
		if (i === 0) first = start;
		else pauses.push(start - end);
		end = start + x.dur;
	});
	const s = (v) => (v / 1000).toFixed(2).replace('.', ',');
	const kb = m.reduce((a, x) => a + x.kb, 0).toFixed(0);
	return {
		name,
		parts: parts.map((p) => p.length).join('→'),
		first: s(first),
		pause: s(pauses.length ? Math.max(...pauses) : 0),
		total: s(end),
		kb,
		synth: m.map((x) => s(x.ms)).join('/')
	};
}

await synth('Прогрев.'); // первый вызов после запуска службы медленнее
const rows = [];
for (const [label, t] of [['~150', T150], ['~450', T450], ['~900', T900]]) {
	rows.push({ текст: `${label} (${t.length})`, ...(await run('старая', oldChunks(t))) });
	rows.push({ текст: `${label} (${t.length})`, ...(await run('новая', speechParts(t))) });
}
console.log('нарезка | текст | куски, знаков | КБ | первый звук, с | наибольшая пауза, с | всего, с | синтез кусков, с');
for (const r of rows) console.log(`${r.name} | ${r.текст} | ${r.parts} | ${r.kb} | ${r.first} | ${r.pause} | ${r.total} | ${r.synth}`);
