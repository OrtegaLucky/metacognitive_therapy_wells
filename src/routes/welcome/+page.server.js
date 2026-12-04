// «С возвращением» (docs/ux/04-design.md, раздел 15): после перерыва в 2 дня и больше, один раз за день.
// Три карточки — этап, последний разговор, где остановились; накопленные дни; пересказ голосом.
import { getDb } from '$lib/server/db.js';
import { getStage } from '$lib/server/content.js';
import { getProfile, runStart } from '$lib/server/stages.js';
import { nextStep } from '$lib/server/guide.js';
import { mechanicTitle } from '$lib/server/topics.js';
import { practiceStats, experimentStep, todayKey } from '$lib/server/feed.js';
import { EXPERIMENT_KINDS } from '$lib/experiments.js';
import { getScenario, setScenario } from '$lib/server/scenario.js';

const STEP = ['', 'выбран', 'записан прогноз', 'сделан', 'записано, что случилось', 'завершён'];
const dm = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });

function parse(s) {
	try {
		return JSON.parse(s ?? '{}') ?? {};
	} catch {
		return {};
	}
}

export function load() {
	setScenario(`welcome:${todayKey()}`, { shown: true }); // главная больше не ведёт сюда сегодня
	const db = getDb();
	const n = getProfile().current_stage;
	const stage = getStage(n);

	// Последний разговор
	const d = db.prepare('SELECT kind, day, summary FROM daily_checkins WHERE saved_at IS NOT NULL ORDER BY saved_at DESC LIMIT 1').get();
	let talk = null;
	if (d) {
		const s = parse(d.summary);
		const morning = d.kind === 'morning' ? s : parse(db.prepare("SELECT summary FROM daily_checkins WHERE kind = 'morning' AND day = ? AND saved_at IS NOT NULL").get(d.day)?.summary);
		talk = { day: dm(d.day), kind: d.kind === 'morning' ? 'утро' : 'итог дня', topic: morning.topic?.mechanic ? mechanicTitle(morning.topic.mechanic) : '', question: String(morning.question ?? '') };
	}

	// Где остановились: начатый итог этапа → незавершённый эксперимент → следующий шаг этапа
	let where = null;
	const fin = getScenario(`finish:${n}`);
	const x = db.prepare('SELECT * FROM experiments WHERE completed_at IS NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 1').get(runStart());
	if (fin?.step > 0 && fin.step < 4) where = { title: 'Итог этапа', text: `сделано шагов: ${fin.step} из 4`, href: '/finish' };
	else if (x) where = { title: `Эксперимент «${EXPERIMENT_KINDS[x.kind]?.label ?? 'свой'}»`, text: `шаг ${experimentStep(x)} из 5 — ${STEP[experimentStep(x)]}`, href: '/experiments' };
	else {
		const st = nextStep(n);
		if (st?.title) where = { title: st.title, text: st.done != null && st.total ? `сделано условий ${st.done} из ${st.total}` : '', href: st.href ?? '/stage' };
	}

	const days = practiceStats(14).allDays;
	const recap = [
		`С возвращением. Перерывы — часть пути.`,
		`Вы на этапе ${n}: ${stage?.title ?? ''}.${stage?.goal ? ' ' + stage.goal : ''}`,
		talk ? `В последний раз мы говорили ${talk.day}${talk.topic ? `, тема была «${talk.topic}»` : ''}.${talk.question ? ` Вопрос дня: ${talk.question}` : ''}` : '',
		where ? `Вы остановились здесь: ${where.title}${where.text ? ', ' + where.text : ''}.` : '',
		days ? `Всего у вас ${days} дней практики — они никуда не делись.` : '',
		'Можно начать с короткого утреннего разговора или сразу перейти к делам.'
	]
		.filter(Boolean)
		.join(' ');

	return { n, stage: { title: stage?.title ?? '', goal: stage?.goal ?? '' }, talk, where, days, recap };
}
