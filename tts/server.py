"""Служба синтеза речи Silero (SPEC 12.3). Работает только внутри сервера: 127.0.0.1.

GET  /health -> {"ok": true, "rss_mb": ..., "speakers": [...], "format": "mp3" | "wav"}
POST /tts    {"text": "...", "speaker": "xenia"} -> audio/mpeg (или audio/wav), заголовки X-Synth-Ms, X-Audio-Ms
"""
import io
import json
import os
import re
import resource
import signal
import socket
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xml.sax.saxutils import escape as xml_escape

import torch

try:
    import lameenc
except ImportError:
    lameenc = None

try:
    from ruaccent import RUAccent
except ImportError:
    RUAccent = None

MODEL_PATH = os.environ.get("TTS_MODEL", "/opt/mct/tts-models/v5_6_ru.pt")
ACCENT_DIR = os.environ.get("TTS_ACCENT_DIR", "/opt/mct/tts-models/ruaccent")
HOST = os.environ.get("TTS_HOST", "127.0.0.1")
PORT = int(os.environ.get("TTS_PORT", "3011"))
IDLE_SEC = int(os.environ.get("TTS_IDLE_SEC", "900"))  # 0 — не выгружаться по простою
SAMPLE_RATE = 24000
MAX_TEXT = 1200  # 1000 символов текста + знаки ударения из словаря
MP3_BITRATE = int(os.environ.get("TTS_MP3_BITRATE", "48"))
USE_MP3 = lameenc is not None and os.environ.get("TTS_FORMAT", "mp3").lower() != "wav"

torch.set_num_threads(int(os.environ.get("TTS_THREADS", "2")))
_t = time.time()
model = torch.package.PackageImporter(MODEL_PATH).load_pickle("tts_models", "model")
model.to(torch.device("cpu"))
SPEAKERS = [s for s in model.speakers if s != "random"]
AUDIO_FORMAT = "mp3" if USE_MP3 else "wav"

accentizer = None
if RUAccent is not None and os.path.isdir(ACCENT_DIR) and os.environ.get("TTS_ACCENT", "1") != "0":
    try:
        _ta = time.time()
        _a = RUAccent()
        _a.load(omograph_model_size="turbo3.1", use_dictionary=True, tiny_mode=True, workdir=ACCENT_DIR)
        accentizer = _a
        print(f"[tts] ruaccent (turbo3.1 tiny) загружен за {time.time() - _ta:.1f} с", flush=True)
    except Exception as e:
        print(f"[tts] ruaccent не загрузился ({type(e).__name__}: {e}), работаю без него", flush=True)

ACCENT_MODE = "ruaccent" if accentizer is not None else "silero"
print(f"[tts] модель загружена за {time.time() - _t:.1f} с, формат: {AUDIO_FORMAT}, ударения: {ACCENT_MODE}, голоса: {', '.join(SPEAKERS)}", flush=True)

_lock = threading.Lock()  # модель не рассчитана на параллельные вызовы
_activity_lock = threading.Lock()
_last_active = time.monotonic()
_active_reqs = 0


def _req_enter():
    global _last_active, _active_reqs
    with _activity_lock:
        _active_reqs += 1
        _last_active = time.monotonic()


def _req_leave():
    global _last_active, _active_reqs
    with _activity_lock:
        _active_reqs = max(0, _active_reqs - 1)
        _last_active = time.monotonic()


class SystemdHTTPServer(ThreadingHTTPServer):
    """Поддерживает systemd socket activation (LISTEN_FDS=1), а без него — обычный bind(HOST, PORT)."""
    daemon_threads = True

    def __init__(self, server_address, handler_cls):
        from_systemd = (
            os.environ.get("LISTEN_PID") == str(os.getpid())
            and int(os.environ.get("LISTEN_FDS", "0")) >= 1
        )
        if from_systemd:
            super().__init__(server_address, handler_cls, bind_and_activate=False)
            self.socket = socket.socket(fileno=3)
            self.server_address = self.socket.getsockname()
        else:
            super().__init__(server_address, handler_cls)

    def process_request_thread(self, request, client_address):
        _req_enter()
        try:
            super().process_request_thread(request, client_address)
        finally:
            _req_leave()


def chunks(text, limit=700):
    """Режем длинный текст по предложениям, чтобы модель не падала на больших кусках."""
    parts, cur = [], ""
    for sent in re.split(r"(?<=[.!?…])\s+", text):
        if len(cur) + len(sent) + 1 > limit and cur:
            parts.append(cur)
            cur = sent
        else:
            cur = f"{cur} {sent}".strip()
    if cur:
        parts.append(cur)
    return parts


def encode_wav(pcm):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(pcm)
    return buf.getvalue()


def encode_mp3(pcm):
    enc = lameenc.Encoder()
    enc.set_bit_rate(MP3_BITRATE)
    enc.set_in_sample_rate(SAMPLE_RATE)
    enc.set_channels(1)
    enc.set_quality(5)
    return bytes(enc.encode(pcm) + enc.flush())


_MANUAL_WORD_RE = re.compile(r"[а-яА-ЯёЁ]*\+[а-яА-ЯёЁ]+")


def apply_accent(text):
    """Ставит ударения через RUAccent, сохраняя приоритет ручных '+' из пользовательского словаря."""
    if accentizer is None:
        return text
    manual = {}
    for m in _MANUAL_WORD_RE.finditer(text):
        w = m.group(0)
        manual[w.replace("+", "").lower()] = w
    try:
        out = accentizer.process_all(text)
    except Exception as e:
        print(f"[tts] ошибка ruaccent: {type(e).__name__}", flush=True)
        return text
    if manual:
        for plain, wanted in manual.items():
            pos = wanted.index("+")
            body = "".join(r"\+?[её]" if ch in "её" else r"\+?" + re.escape(ch) for ch in plain)
            pat = re.compile(rf"(?<![а-яё+]){body}(?![а-яё])", re.IGNORECASE)
            out = pat.sub(lambda m: (lambda s: s[:pos] + "+" + s[pos:])(m.group(0).replace("+", "")), out)
    return out


def synth(text, speaker, rate=1.0):
    pause = torch.zeros(int(SAMPLE_RATE * 0.15))
    pieces = []
    use_ssml = abs(rate - 1.0) >= 0.01
    pct = round(rate * 100)
    with _lock:
        for part in chunks(text):
            part = apply_accent(part)
            if use_ssml:
                ssml = f'<speak><prosody rate="{pct}%">{xml_escape(part)}</prosody></speak>'
                audio = model.apply_tts(ssml_text=ssml, speaker=speaker, sample_rate=SAMPLE_RATE, put_accent=True, put_yo=True)
            else:
                audio = model.apply_tts(text=part, speaker=speaker, sample_rate=SAMPLE_RATE, put_accent=True, put_yo=True)
            pieces += [audio, pause]
    pcm = (torch.cat(pieces[:-1]).clamp(-1, 1) * 32767).to(torch.int16).numpy().tobytes()
    audio_ms = round(len(pcm) / (SAMPLE_RATE * 2) * 1000)
    if USE_MP3:
        return encode_mp3(pcm), "audio/mpeg", audio_ms
    return encode_wav(pcm), "audio/wav", audio_ms


def rss_mb():
    return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self._json(200, {"ok": True, "rss_mb": rss_mb(), "speakers": SPEAKERS, "format": AUDIO_FORMAT, "accent": ACCENT_MODE, "idle_sec": IDLE_SEC})
        self._json(404, {"error": "нет такого адреса"})

    def do_POST(self):
        if self.path != "/tts":
            return self._json(404, {"error": "нет такого адреса"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(min(length, 20000)) or b"{}")
            text = str(data.get("text", "")).strip()
            speaker = str(data.get("speaker", "xenia"))
            try:
                rate = float(data.get("rate", 1.0))
            except (TypeError, ValueError):
                rate = 1.0
            if not (0.6 <= rate <= 1.5):
                rate = min(1.5, max(0.6, rate))
        except (ValueError, json.JSONDecodeError):
            return self._json(400, {"error": "неверный запрос"})
        if not text or len(text) > MAX_TEXT:
            return self._json(400, {"error": f"текст пустой или длиннее {MAX_TEXT} символов"})
        if speaker not in SPEAKERS:
            return self._json(400, {"error": "неизвестный голос"})
        t0 = time.time()
        try:
            audio, mime, audio_ms = synth(text, speaker, rate)
        except Exception as e:  # модель иногда не принимает отдельные символы
            print(f"[tts] ошибка синтеза: {e}", flush=True)
            return self._json(500, {"error": "не удалось озвучить текст"})
        ms = int((time.time() - t0) * 1000)
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(audio)))
        self.send_header("X-Synth-Ms", str(ms))
        self.send_header("X-Audio-Ms", str(audio_ms))
        self.end_headers()
        self.wfile.write(audio)
        rtag = f" {rate:g}x" if abs(rate - 1.0) >= 0.01 else ""
        print(f"[tts] POST /tts 200 {len(text)} зн.{rtag} -> {len(audio) / 1024:.1f} КБ {AUDIO_FORMAT} ({audio_ms / 1000:.1f} с) за {ms} мс", flush=True)

    def log_message(self, fmt, *args):
        # Текст реплик в журнал не пишем (SPEC 13.1) — только служебное; успешный /tts логируется выше с таймингами
        code = args[1] if len(args) > 1 else ""
        if self.command == "POST" and self.path == "/tts" and str(code) == "200":
            return
        print(f"[tts] {self.command} {self.path} {code}", flush=True)


def _idle_watchdog(httpd):
    while True:
        time.sleep(15)
        with _activity_lock:
            idle = time.monotonic() - _last_active
            busy = _active_reqs > 0
        if not busy and idle >= IDLE_SEC:
            print(f"[tts] простой {int(idle)} с — завершаюсь для освобождения памяти", flush=True)
            httpd.shutdown()
            return


if __name__ == "__main__":
    httpd = SystemdHTTPServer((HOST, PORT), Handler)

    def _stop(_sig, _frame):
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)
    if IDLE_SEC > 0:
        threading.Thread(target=_idle_watchdog, args=(httpd,), daemon=True).start()
    print(f"[tts] слушаю http://{httpd.server_address[0]}:{httpd.server_address[1]} (простой: {IDLE_SEC} с)", flush=True)
    try:
        httpd.serve_forever()
    finally:
        httpd.server_close()
