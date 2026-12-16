// Утро и итог дня — сценарии с лицом и субтитрами (docs/ux/04-design.md, разделы 9–10, 12).
// ?kind=morning | evening; без него — по времени суток. Разговор ведёт src/lib/server/daily.js.
import { fail } from '@sveltejs/kit';
import { LlmError, DEFAULT_MODEL, modelList } from '$lib/server/llm.js';
import { getDaily, dailyStep, restartDaily, kindOf, todayTopic, DAILY_KINDS, FINISH_TEXT } from '$lib/server/daily.js';
import { hasAvatar3d } from '$lib/server/avatar.js';
import { getProfile, daysSince, stageStartedAt, stageDays } from '$lib/server/stages.js';
import { dayItems } from '$lib/server/now.js';
import { daySummary, practiceStats } from '$lib/server/feed.js';
import { warmupVoice } from '$lib/server/tts.js';

export function load({ url }) {
	warmupVoice({ tts: true, stt: true });
	const kind = kindOf(url.searchParams.get('kind'));
	const other = getDaily(kind === 'morning' ? 'evening' : 'morning');
	const n = getProfile().current_stage;
	const items = dayItems(n);
	const s = daySummary();
	const exp = items.find((i) => i.key === 'experiment');
	const morning = kind === 'evening' ? other : getDaily('morning');
	const stats = practiceStats(14);
	return {
		kind,
		kindLabel: DAILY_KINDS[kind],
		daily: getDaily(kind),
		topic: kind === 'morning' ? todayTopic() : null,
		otherDone: !!other?.saved_at,
		avatar3d: hasAvatar3d(),
		models: modelList(),
		defaultModel: DEFAULT_MODEL,
		finishText: FINISH_TEXT,
		n,
		days: stageDays(n) + 1,
		// Сводка дня для итога дня
		day: {
			ringDone: items.filter((i) => i.ring && i.key !== 'evening' && i.done).length,
			ringTotal: items.filter((i) => i.ring).length,
			postponed: s.postponed,
			worryMinutes: s.worryMinutes,
			att: items.some((i) => i.key === 'att') ? (s.att ? `${s.attMinutes} мин` : 'нет') : null,
			experiment: exp ? exp.note : null,
			question: morning?.saved_at ? String(morning.summary?.question ?? '') : ''
		},
		practice: { done: stats.done, total: stats.total, list: stats.list.map((d) => d.on) }
	};
}

const txt = (fd, n, max = 4000) => String(fd.get(n) ?? '').trim().slice(0, max);
const kindFrom = (fd) => (fd.get('kind') === 'evening' ? 'evening' : 'morning');

export const actions = {
	say: async ({ request }) => {
		const fd = await request.formData();
		const model = txt(fd, 'model', 64);
		if (!modelList().some((m) => m.id === model && m.available)) return fail(400, { error: 'Эта модель недоступна.' });
		let out;
		try {
			out = await dailyStep(fd.get('finish') ? FINISH_TEXT : txt(fd, 'text'), model, kindFrom(fd), txt(fd, 'speaker', 20), fd.get('form') ? fd : null);
		} catch (e) {
			return fail(e instanceof LlmError ? 502 : 400, { error: e.message });
		}
		return { said: true, reply: out.reply, saved: out.saved };
	},
	restart: async ({ request }) => {
		restartDaily(kindFrom(await request.formData()));
		return { restarted: true };
	}
};
