// Проверка входа и заголовки безопасности для каждого запроса (SPEC 13.1)
import { hasSession } from '$lib/server/auth.js';
import { getProfile } from '$lib/server/stages.js';
import { markFinishReady } from '$lib/server/now.js';
import { building } from '$app/environment';

// Готовность этапа к итогу — и без открытия приложения: срок этапа истекает сам (в полночь по Москве),
// а приглашение в Telegram (scripts/remind.js) ждёт отметку ready_at. Раз в 10 минут, для любого этапа.
function finishTick() {
	try {
		markFinishReady();
	} catch (e) {
		console.error('[finish] отметка готовности:', e?.message);
	}
}
if (!building) {
	finishTick();
	setInterval(finishTick, 10 * 60_000).unref();
}

const THEMES = ['graphite', 'lime', 'sky'];
function theme() {
	try {
		const t = getProfile()?.theme;
		return THEMES.includes(t) ? t : 'graphite';
	} catch {
		return 'graphite'; // база ещё не открыта (например, до первого входа)
	}
}

const isPublic = (path) => path === '/login' || path.startsWith('/api/reminders');

export async function handle({ event, resolve }) {
	const path = event.url.pathname;
	event.locals.authed = hasSession(event.cookies);

	if (!isPublic(path) && !event.locals.authed) {
		return new Response(null, { status: 303, headers: { location: '/login' } });
	}

	const t = theme();
	const response = await resolve(event, { transformPageChunk: ({ html }) => html.replace('%mct.theme%', t) });
	response.headers.set('X-Content-Type-Options', 'nosniff');
	// same-origin, а не no-referrer: при no-referrer браузер шлёт формы с Origin: null,
	// и SvelteKit отклоняет их как присланные с чужого сайта (403)
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
	// Личные страницы не кешируем ни в браузере, ни на прокси
	response.headers.set('Cache-Control', 'no-store');
	return response;
}
