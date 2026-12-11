// Устройство навигации (docs/ux/03-structure.md): три места на нижней панели, сценарии без панели,
// остальные экраны — с шапкой «‹ назад» и названием.

export const TABS = [
	{ href: '/', label: 'Сейчас', icon: 'target' },
	{ href: '/path', label: 'Мой путь', icon: 'route' },
	{ href: '/library', label: 'Библиотека', icon: 'books' }
];

// Сценарии: открываются из «Сейчас» или Telegram, рисуют свою шапку с «✕», панели вкладок нет
const SCENARIOS = ['/daily', '/window', '/finish', '/welcome', '/review', '/talk'];

// Экраны с шапкой: название и куда ведёт «назад». Порядок важен: сначала более длинные адреса.
const PAGES = [
	['/settings/reminders', 'Напоминания', '/settings'],
	['/settings', 'Настройки', '/path'],
	['/stage', 'Мой этап', '/path'],
	['/review', 'Разбор', '/path'],
	['/exercises', 'Упражнение', '/'],
	['/experiments', 'Эксперименты', '/'],
	['/problem', 'Решение или беспокойство', '/'],
	['/beliefs', 'Убеждения', '/path'],
	['/formulation', 'Моя схема', '/path'],
	['/talk', 'Разговор о схеме', '/path'],
	['/scales', 'GAD-7', '/path'],
	['/plan', 'Мой план', '/path'],
	['/diary', 'Лента по дням', '/path'],
	['/practice', 'Маршрут', '/path'],
	['/library/stage', 'Этап', '/library']
];

const under = (path, href) => path === href || path.startsWith(href.endsWith('/') ? href : href + '/');

export const isScenario = (path) => SCENARIOS.some((s) => under(path, s));
export const isTabRoot = (path) => TABS.some((t) => t.href === path);

/** Какая вкладка подсвечена на этом адресе. */
export function activeTab(path) {
	if (path === '/' || ['/exercises', '/experiments', '/problem'].some((h) => under(path, h))) return '/';
	if (under(path, '/library')) return '/library';
	return '/path';
}

/** Название и «назад» для экранов с шапкой. */
export function pageInfo(path) {
	for (const [href, title, back] of PAGES) if (under(path, href)) return { title, back };
	return { title: '', back: '/' };
}
