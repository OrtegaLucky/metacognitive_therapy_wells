// Адреса служб голоса (Silero TTS и faster-whisper STT) и тихий фоновый прогрев для systemd.socket (SPEC 12.3)
import { env } from '$env/dynamic/private';

export const ttsBase = () => env.TTS_URL || 'http://127.0.0.1:3011';
export const sttBase = () => env.STT_URL || 'http://127.0.0.1:3012';

const lastPing = { tts: 0, stt: 0 };
const DEBOUNCE_MS = 60_000;

function ping(key, url) {
	const now = Date.now();
	if (now - lastPing[key] < DEBOUNCE_MS) return;
	lastPing[key] = now;
	// Не ждём ответа, чтобы не тормозить открытие экрана: при systemd.socket этого достаточно, чтобы разбудить службу заранее
	fetch(url + '/health', { signal: AbortSignal.timeout(30_000) }).catch(() => {});
}

/** Фоново будит TTS и/или STT при открытии голосовых экранов (не чаще раза в минуту на службу). */
export function warmupVoice({ tts = false, stt = false } = {}) {
	if (tts) ping('tts', ttsBase());
	if (stt) ping('stt', sttBase());
}
