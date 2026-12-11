// Проверка нарезки для озвучки (src/lib/speech-parts.js, docs/voice/01-spec.md раздел 2.1).
// Запуск: node scripts/speech-parts-test.mjs
import { speechParts, speechBlocks, FIRST_MAX, PART_MAX, nextLimit, softLimit } from '../src/lib/speech-parts.js';

let bad = 0;
const fail = (what, info) => {
	console.log(`  ✗ ${what}${info ? ': ' + info : ''}`);
	bad++;
};

/** Общие правила для любого текста. */
function check(name, text) {
	const parts = speechParts(text);
	const src = text.replace(/\s+/g, ' ').trim();
	const errs = [];
	if (parts.join(' ') !== src) errs.push('склеенные куски не равны тексту (потеря, лишнее или разрезанное слово)');
	const oneWord = (p) => !p.includes(' '); // слово не режем: слишком длинное — отдельным куском
	if (parts[0] && parts[0].length > FIRST_MAX && !oneWord(parts[0])) errs.push(`первый кусок ${parts[0].length} > ${FIRST_MAX}`);
	let limit = FIRST_MAX;
	for (let i = 1; i < parts.length; i++) {
		limit = nextLimit(limit, parts[i - 1].length, i === 1);
		const max = softLimit(limit);
		if (parts[i].length > max && !oneWord(parts[i])) errs.push(`кусок ${i + 1}: ${parts[i].length} > ${max}`);
		if (parts[i].length > PART_MAX && !oneWord(parts[i])) errs.push(`кусок ${i + 1} длиннее ${PART_MAX}`);
	}
	if (parts.some((p) => !p.trim())) errs.push('пустой кусок');
	if (errs.length) fail(name, errs.join('; '));
	else console.log(`  ✓ ${name}: ${parts.map((p) => p.length).join(' → ')}`);
	return parts;
}

const reply450 =
	'Отлично, что вы заметили это сами! Когда мысль «а вдруг» приходит, у неё нет силы, пока мы её не кормим. Вы вчера отложили три триггера, и вечером ни к одному не захотелось возвращаться. Это и есть опыт: беспокойство можно перенести, и ничего страшного не случается. Давайте сегодня попробуем чуть сложнее: заметить момент, когда цепочка только начинается, и сказать себе «подумаю вечером». Как вам кажется, где это будет труднее всего?';
const long900 = reply450 + ' ' + reply450.replace('Отлично, что', 'Хорошо, что');

check('ответ ~450 знаков', reply450);
check('ответ ~900 знаков', long900);
const shortMany =
	'Хорошо, что вы это заметили. Бывает, что мысль цепляется сразу. Но это просто шум в голове, не сигнал к действию. Вы уже пробовали отложить её на вечер, и тревога спала. Давайте сегодня посмотрим, как это сработает на похожем триггере.';
const sm = check('ответ ~240 из коротких предложений', shortMany);
if (sm.length > 2) fail('короткий ответ не дробится на много обрывков', `${sm.length} кусков`);
const one = check('короткий ответ из одного предложения', 'Хорошо, до вечера!');
if (one.length !== 1) fail('короткий ответ — один кусок', String(one.length));
const tiny = check('короткое первое предложение', 'Отлично! ' + reply450);
if (tiny[0].length < 25) fail('к короткому первому предложению добавлено начало следующего', JSON.stringify(tiny[0]));
const noDots = 'Когда мысль приходит и вы начинаете её крутить, проверять, спорить с ней, искать подтверждения в интернете и у близких, ' + 'возвращаться к ней снова и снова, '.repeat(12) + 'она только крепнет';
const nd = check('длинное предложение без точек', noDots);
if (nd[0].length > FIRST_MAX) fail('длинное предложение режется для первого куска');
check('одно очень длинное слово', 'Слово ' + 'а'.repeat(400) + ' конец.');
check('многоточия', 'Ну что ж… Бывает и так… Иногда мысль уходит сама… А иногда нет. ' + reply450);
check('прямая речь в кавычках', 'Скажите себе: «Подумаю об этом вечером.» Потом вернитесь к делу. «А вдруг?» — это просто мысль! ' + reply450);
const nums = check('числа с точкой и сокращения', 'GAD-7 снизилась с 12.5 до 8 баллов, т. е. на треть. Это заметно, т. к. неделя была трудной. ' + reply450);
if (nums[0].includes('т.') && !nums[0].includes('на треть')) fail('сокращение «т. е.» не рвёт предложение');
check('переносы строк и двойные пробелы', 'Первая строка.\n\nВторая  строка с   пробелами.\nТретья!');
if (speechParts('').length !== 0 || speechParts('   ').length !== 0) fail('пустой текст — без кусков');
else console.log('  ✓ пустой текст — без кусков');

const bl = speechBlocks([
	{ kind: 'heading', text: 'Зачем этот этап', heading: 'Зачем этот этап' },
	{ kind: 'text', text: 'Первый абзац с объяснением.', heading: 'Зачем этот этап' },
	{ kind: 'item', num: 1, text: 'Первое. Откройте эксперименты.', display: '1. Откройте эксперименты.', heading: 'Зачем этот этап' },
	{ kind: 'item', num: 2, text: 'Второе. Запустите таймер.', display: '2. Запустите таймер.', heading: 'Зачем этот этап' },
	{ kind: 'heading', text: 'Что сделать', heading: 'Что сделать' }
]);
if (bl.length !== 5 || bl[0].pauseBeforeMs !== 0 || bl[1].pauseBeforeMs !== 450 || bl[2].display !== '1. Откройте эксперименты.' || bl[3].pauseBeforeMs !== 380 || bl[4].pauseBeforeMs !== 650) {
	fail('структурированные блоки с паузами', JSON.stringify(bl));
} else console.log('  ✓ структурированные блоки с паузами и заголовками');

console.log(bad ? `ИТОГ: ошибок ${bad}` : 'ИТОГ: всё прошло');
process.exit(bad ? 1 : 0);
