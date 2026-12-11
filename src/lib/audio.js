// Звук для аватара через Web Audio с поправками для iPhone (Safari):
// 1) бесшумный режим глушит Web Audio — просим тип сессии «playback», как у плеера;
// 2) iOS «усыпляет» или прерывает звук страницы (блокировка экрана, другое приложение) —
//    прямо в обработчике нажатия пересоздаём «interrupted» контекст и запускаем короткую тишину;
// 3) все ожидания ctx.resume()/ctx.close() ограничены таймаутом, чтобы Safari никогда не «вешал» таймер.

let ctx = null;

const withTimeout = (promise, ms = 1500) =>
	Promise.race([
		Promise.resolve(promise).catch(() => {}),
		new Promise((r) => setTimeout(r, ms))
	]);

export function audioState() {
	return ctx?.state ?? 'нет';
}

/** Вызывать синхронно в обработчике нажатия, до любых await. */
export function unlockAudio(onState) {
	try {
		if (navigator.audioSession) navigator.audioSession.type = 'playback';
	} catch {
		/* старый Safari — без этой настройки */
	}
	if (ctx && ctx.state === 'interrupted') {
		const dead = ctx;
		ctx = null;
		dead.close().catch(() => {});
	}
	if (!ctx || ctx.state === 'closed') {
		ctx = new AudioContext();
		ctx.onstatechange = () => onState?.(ctx?.state ?? 'нет');
	}
	try {
		const s = ctx.createBufferSource();
		s.buffer = ctx.createBuffer(1, 1, 22050);
		s.connect(ctx.destination);
		s.start(0);
	} catch {
		/* не удалось запустить тишину */
	}
	const resumed = withTimeout(ctx.resume(), 1500);
	onState?.(ctx.state);
	return { ctx, resumed };
}

/** Перед воспроизведением: убедиться, что звук работает. Возвращает контекст или null. */
export async function ensureRunning(resumed, onState) {
	await withTimeout(resumed, 1500);
	if (!ctx || ctx.state === 'closed') return null;
	if (ctx.state !== 'running') await withTimeout(ctx.resume(), 1500);
	if (ctx.state !== 'running') {
		// iOS иногда держит старый контекст в состоянии interrupted — пробуем новый (с таймаутом)
		const dead = ctx;
		ctx = new AudioContext();
		ctx.onstatechange = () => onState?.(ctx?.state ?? 'нет');
		dead.close().catch(() => {});
		await withTimeout(ctx.resume(), 1500);
	}
	onState?.(ctx.state);
	return ctx.state === 'running' ? ctx : null;
}

/** Перед записью с микрофона: в режиме «playback» iPhone запись не даёт. После записи unlockAudio вернёт «playback». */
export function micSession() {
	try {
		if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
	} catch {
		/* старый Safari — без этой настройки */
	}
}
