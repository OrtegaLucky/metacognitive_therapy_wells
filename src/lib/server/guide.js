// Ведущий режим: какой шаг этапа сделать следующим.
// Берёт условия перехода текущего этапа (checkUnlock) и выбирает первое невыполненное в естественном порядке:
// сначала то, что делается один раз (шкала, схема, убеждения, план), потом ежедневная практика,
// потом срок этапа, а в конце — фиксация результата (GAD-7, разбор, переоценка) и переход.
// Используется главной («Следующий шаг») и подсказкой «Дальше по этапу» внизу остальных экранов.
import { checkUnlock, LAST_STAGE } from './stages.js';
import { getStage } from './content.js';

const ORDER = ['scale', 'formulation', 'beliefs', 'plan', 'new_way', 'exercise', 'experiments', 'entries', 'threshold', 'days', 'gad7', 'review', 'rerating'];

// Ежедневные записи: что сделать и где
const ENTRY = {
	trigger: { title: 'Отмечайте триггеры', text: 'Заметили мысль «а вдруг…» — скажите себе «подумаю вечером» и отметьте в карточке ниже.', button: 'Отметить триггер', href: '/#trigger' },
	att: { title: 'Делайте упражнение внимания', text: 'Пара минут в день: тренирует умение переключать внимание.', button: 'Начать упражнение', href: '/exercises' },
	problem: { title: 'Разбирайте тревожные мысли', text: 'Когда накатит тревожная мысль, проверьте: есть ли конкретный шаг — или это беспокойство, которое можно отложить.', button: 'Решение или беспокойство?', href: '/problem' },
	worry_window: { title: 'Время для беспокойства каждый вечер', text: '15 минут вечером на то, что отложили днём.', button: 'Время для беспокойства', href: '/window' }
};

function describe(it) {
	switch (it.key) {
		case 'scale':
			return { title: 'Пройдите GAD-7', text: '7 вопросов, около 3 минут. По этой шкале потом будет видно, как меняется тревога.', button: 'Пройти GAD-7', href: '/scales' };
		case 'formulation':
			return {
				title: 'Нарисуйте схему своего беспокойства',
				text: 'Проще всего в разговоре: модель задаёт вопросы по одному и сама собирает схему и убеждения, вы проверяете и сохраняете.',
				button: 'Начать разговор о схеме',
				href: '/talk',
				alt: { label: 'или заполнить схему вручную', href: '/formulation' }
			};
		case 'beliefs':
			return {
				title: `Запишите убеждение «${it.name}»`,
				text: 'Своими словами, и оцените, насколько верите в него сейчас, от 0 до 100%.',
				button: 'Открыть убеждения',
				href: '/beliefs'
			};
		case 'plan':
			return { title: 'Напишите свой план на случай триггера', text: 'Коротко, чтобы прочитать за минуту, когда трудно.', button: 'Открыть «Мой план»', href: '/plan' };
		case 'new_way':
			return { title: 'Подведите итог: старый способ → новый способ', text: 'Что вы делали с беспокойством раньше и что делаете теперь.', button: 'Открыть «Мой план»', href: '/plan' };
		case 'exercise':
			return {
				title: it.label,
				text: 'Короткий 2-минутный опыт: сравнить подавление мысли и спокойное наблюдение.',
				button: 'Открыть упражнения',
				href: '/exercises'
			};
		case 'experiments':
			return {
				title: `Проведите эксперимент этапа · ${it.progress}`,
				text: 'Сначала прогноз, потом сам эксперимент, что произошло и ваш вывод.',
				button: 'К экспериментам',
				href: '/experiments',
				ongoing: true
			};
		case 'entries': {
			const e = ENTRY[it.kind] ?? { title: 'Делайте записи этапа', text: '', button: 'Дневник', href: '/diary' };
			return { ...e, title: `${e.title} · ${it.progress}`, ongoing: true };
		}
		case 'threshold':
			return {
				title: `Вера в «${it.name}»: ${it.avg === null ? 'нет оценки' : it.avg + '%'} — нужно ниже ${it.max}%`,
				text: 'Продолжайте эксперименты и упражнения. Когда почувствуете, что вера изменилась, — переоцените.',
				button: 'Переоценить убеждения',
				href: '/beliefs',
				ongoing: true
			};
		case 'days':
			return {
				title: `Этап идёт · осталось дней: ${it.left}`,
				text: 'Каждый день — дела из списка ниже. В конце этапа: GAD-7, разбор с моделью и новые оценки убеждений.',
				ongoing: true
			};
		case 'gad7':
			return { title: 'Пройдите GAD-7 в конце этапа', text: '7 вопросов, около 3 минут — чтобы увидеть, что изменилось за этап.', button: 'Пройти GAD-7', href: '/scales' };
		case 'review':
			return {
				title: 'Разбор этапа с моделью',
				text: 'Как встреча с терапевтом: вопросы по этапу, новые оценки убеждений и вывод, готовы ли идти дальше.',
				button: 'Начать разбор этапа',
				href: '/review'
			};
		case 'rerating':
			return { title: `Переоцените убеждения · ${it.progress}`, text: 'Насколько верите в каждое сейчас, от 0 до 100%.', button: 'Открыть убеждения', href: '/beliefs' };
		default:
			return { title: it.label, button: 'Открыть', href: it.link ?? '/stage' };
	}
}

// Итог этапа (docs/ux/02-journey.md, момент 9): GAD-7, переоценка убеждений, разбор с моделью.
// Порог веры (threshold) проверяется уже ПОСЛЕ переоценки убеждений, чтобы не блокировать сам вход в «Итог этапа».
export const FINISH_KEYS = ['gad7', 'rerating', 'review'];
const PRACTICE_EXCLUDE = [...FINISH_KEYS, 'threshold'];

/**
 * Переход на следующий этап — для «Мой путь», «Сейчас» и модели.
 * { hasRule, ok, practiceOk, next: { n, title }, items: [{ label, done, finish }], todo: { title, text, button, href } }
 */
export function transition(n) {
	const u = checkUnlock(n);
	if (!u.hasRule || n >= LAST_STAGE) return { hasRule: false };
	const practiceOk = u.items.filter((i) => !PRACTICE_EXCLUDE.includes(i.key)).every((i) => i.done);
	const finishOk = u.items.filter((i) => FINISH_KEYS.includes(i.key)).every((i) => i.done);
	const missing = u.items.filter((i) => !i.done).map((i) => i.label.charAt(0).toLowerCase() + i.label.slice(1));
	let todo;
	if (u.ok) todo = { title: `Все условия выполнены — можно переходить на этап ${n + 1}`, button: 'Подвести и перейти', href: '/finish' };
	else if (practiceOk && !finishOk)
		todo = {
			title: 'Практика этапа выполнена — осталось подвести итог',
			text: `Не хватает: ${missing.join('; ')}. Это экран «Итог этапа»: 4 коротких шага по 3–7 минут, можно по частям; в конце — переход.`,
			button: 'Подвести итог этапа',
			href: '/finish'
		};
	else {
		const s = nextStep(n);
		todo = { title: s.title, text: s.text ?? '', button: s.button, href: s.href };
	}
	return {
		hasRule: true,
		ok: u.ok,
		practiceOk,
		next: { n: n + 1, title: getStage(n + 1)?.title ?? '' },
		items: u.items.map((i) => ({ label: i.label, done: i.done, finish: FINISH_KEYS.includes(i.key) })),
		todo
	};
}

/** Задачи этапа n, разделённые на практику, итог и порог веры. */
export function stageTasks(n) {
	const u = checkUnlock(n);
	const practice = u.items.filter((i) => !PRACTICE_EXCLUDE.includes(i.key));
	const finish = u.items.filter((i) => FINISH_KEYS.includes(i.key));
	const threshold = u.items.find((i) => i.key === 'threshold') ?? null;
	return {
		hasRule: u.hasRule,
		ok: u.ok,
		practice,
		finish,
		threshold,
		practiceDone: practice.filter((i) => i.done).length,
		finishDone: finish.filter((i) => i.done).length,
		practiceOk: practice.every((i) => i.done),
		finishOk: finish.every((i) => i.done)
	};
}

/**
 * Следующий шаг этапа n или null (у этапа нет условий — например, «Поддержка»).
 * { key, title, text, button?, href?, alt?, ongoing?, advance?, done, total }
 */
export function nextStep(n) {
	const u = checkUnlock(n);
	if (!u.hasRule || n >= LAST_STAGE) return null;
	const total = u.items.length;
	const done = u.items.filter((i) => i.done).length;
	if (u.ok) {
		const next = getStage(n + 1);
		return {
			key: 'advance',
			advance: true,
			title: `Этап ${n} пройден — можно переходить на этап ${n + 1}`,
			text: next ? `Следующий: «${next.title}». ${next.goal ?? ''}` : '',
			button: `Перейти на этап ${n + 1}`,
			href: '/',
			done,
			total
		};
	}
	const it = u.items.filter((i) => !i.done).sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key))[0];
	return { key: it.key, ...describe(it), done, total };
}
