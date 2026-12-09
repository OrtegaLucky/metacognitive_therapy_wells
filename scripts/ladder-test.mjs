// Проверка «лесенки сторон» (src/lib/server/ladder.js) на каталоге content/mechanics.json.
// Запуск: node scripts/ladder-test.mjs
import fs from 'node:fs';
import { pickConcept, conceptOrder, progressOf } from '../src/lib/server/ladder.js';

const cat = JSON.parse(fs.readFileSync(new URL('../content/mechanics.json', import.meta.url), 'utf8'));
let bad = 0;
const ok = (got, want, what) => {
	const g = JSON.stringify(got);
	const w = JSON.stringify(want);
	if (g === w) console.log(`  ✓ ${what}`);
	else {
		console.log(`  ✗ ${what}: ожидали ${w}, получили ${g}`);
		bad++;
	}
};
const ALL = ['know', 'mine', 'how', 'contrast', 'try', 'link', 'explain'];

// Каталог цел
const ids = cat.mechanics.map((m) => m.id);
ok(cat.steps.map((s) => s.id), ALL, 'семь ступеней по порядку');
ok([...cat.order].sort(), [...ids].sort(), 'порядок содержит все понятия');
ok(cat.mechanics.every((m) => m.name && m.images?.length >= 2 && m.contrast?.length && m.links?.every((l) => ids.includes(l.to))), true, 'у каждого понятия есть имя, образы, путаница и верные связи');

// Порядок на этапах
ok(conceptOrder(cat, 2), ['trigger_worry', 'cas', 'meta_beliefs', 'type2', 'detached_mindfulness', 'postponement', 'att'], 'этап 2: семь понятий по логике метода');
ok(conceptOrder(cat, 3).at(-1), 'uncontrollability', 'этап 3 добавляет неконтролируемость в конец');

// Старые записи (углы, без ступеней) не считаются: начинаем с первого понятия
const old = [
	['2026-12-04', 'detached_mindfulness'], ['2026-12-05', 'postponement'], ['2026-12-06', 'att'],
	['2026-12-07', 'trigger_worry'], ['2026-12-08', 'type2'], ['2026-12-09', 'cas']
].map(([day, mechanic]) => ({ day, mechanic, angle: 'why' }));
ok(pickConcept(2, old, '2026-12-10', cat), { mechanic: 'trigger_worry', mode: 'ladder', done: [] }, 'после старых «углов» лесенка начинается с триггера');

// Полный день: 7 ступеней → назавтра следующее понятие
const full = [...old, { day: '2026-12-10', mechanic: 'trigger_worry', steps: ALL }];
ok(pickConcept(2, full, '2026-12-11', cat).mechanic, 'cas', 'понятие пройдено за день → назавтра КАС');

// Неполный день: продолжаем то же понятие с пройденными ступенями
const part = [...old, { day: '2026-12-10', mechanic: 'trigger_worry', steps: ['know', 'try'] }];
ok(pickConcept(2, part, '2026-12-11', cat), { mechanic: 'trigger_worry', mode: 'ladder', done: ['know', 'try'] }, 'утро не дошли до конца → назавтра то же понятие');

// Два неполных дня — не застреваем
const two = [...part, { day: '2026-12-11', mechanic: 'trigger_worry', steps: [] }];
ok(pickConcept(2, two, '2026-12-12', cat).mechanic, 'cas', 'два дня лесенки → дальше, даже если ступени не все');

// Пять ступеней — пройдено
ok(progressOf([{ day: 'x', mechanic: 'cas', steps: ['know', 'mine'] }, { day: 'y', mechanic: 'cas', steps: ['how', 'contrast', 'try'] }], 'cas').steps.length, 5, 'ступени двух дней складываются');

// Сегодняшний день в выбор не влияет (выбор один на весь день)
ok(pickConcept(2, [...old, { day: '2026-12-10', mechanic: 'trigger_worry', steps: ALL }], '2026-12-10', cat).mechanic, 'trigger_worry', 'сегодняшний итог не меняет понятие дня');

// Все пройдены → повтор, не вчерашнее, главное на этапе
const week = conceptOrder(cat, 2).map((mechanic, i) => ({ day: `2026-12-${String(10 + i).padStart(2, '0')}`, mechanic, steps: ALL }));
const rep = pickConcept(2, week, '2026-12-17', cat);
ok(rep.mode, 'repeat', 'неделя пройдена → режим повтора');
ok(rep.mechanic !== 'att', true, 'повтор — не вчерашнее понятие');
ok(rep.mechanic, 'trigger_worry', 'повтор — самое давнее из главных на этапе');

console.log(bad ? `ИТОГ: ошибок ${bad}` : 'ИТОГ: всё прошло');
process.exit(bad ? 1 : 0);
