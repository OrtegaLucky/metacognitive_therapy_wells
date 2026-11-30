<script>
	// Голосовой ввод во все текстовые поля: у каждого видимого поля всегда есть кнопка микрофона —
	// снаружи, над полем у правого края. Если поле спрятано в свёрнутом блоке — кнопка стоит в его заголовке
	// и сама раскрывает блок. Нажали — запись, ещё раз — распознавание, текст дописывается в поле.
	// Пока идёт запись или распознавание, отправка формы ждёт текст и уходит сама, когда он готов.
	// Поля с атрибутом data-novoice (у «Разговора» и «Разбора» свой микрофон) пропускаются.
	import { onMount, tick } from 'svelte';
	import { startRecording, transcribe } from '$lib/recorder.js';

	const MAX_SEC = 120;
	let spots = $state([]); // [{ el, top, left }] — el: поле, куда пойдёт текст
	let active = $state(null);
	let mode = $state('idle'); // idle | starting | rec | busy
	let sec = $state(0);
	let error = $state('');
	let errorEl = $state(null);
	let waiting = $state(false); // форма ждёт распознанный текст
	let recording = null;
	let timer;
	let pendingSubmit = null; // { form, submitter }

	const isTextField = (el) =>
		el instanceof HTMLElement &&
		!el.dataset.novoice &&
		!el.readOnly &&
		!el.disabled &&
		(el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && ['text', 'search', ''].includes(el.getAttribute('type') ?? '')));

	const visible = (r) => r.width > 0 && r.height > 0;

	function scan() {
		const list = [];
		const seen = new Set();
		for (const el of document.querySelectorAll('main textarea, main input')) {
			if (!isTextField(el) && el !== active) continue;
			// Свёрнутый блок проверяем первым: Chrome отдаёт у скрытого в нём поля «настоящие» размеры,
			// и без этой проверки кнопка встаёт поверх чужого содержимого
			const d = el.closest('details:not([open])');
			const r = el.getBoundingClientRect();
			if (!d) {
				if (visible(r)) list.push({ el, top: r.top + window.scrollY - 38, left: r.right + window.scrollX });
				continue;
			}
			// Спрятано в свёрнутом блоке: одна кнопка на блок, в строке его заголовка
			const s = d.querySelector(':scope > summary');
			if (!s || seen.has(d)) continue;
			const sr = s.getBoundingClientRect();
			if (!visible(sr)) continue;
			seen.add(d);
			list.push({ el, top: sr.top + window.scrollY + (sr.height - 32) / 2, left: sr.right + window.scrollX });
		}
		spots = list;
	}

	let raf = 0;
	const schedule = () => {
		if (!raf) raf = requestAnimationFrame(() => ((raf = 0), scan()));
	};

	// Отправка формы во время записи или распознавания — придержать до готового текста
	function onSubmit(e) {
		if (mode === 'idle' || !active || e.target !== active.form) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		pendingSubmit = { form: e.target, submitter: e.submitter ?? null };
		waiting = true;
		if (mode === 'rec') stop();
	}

	onMount(() => {
		scan();
		const main = document.querySelector('main') ?? document.body;
		const mo = new MutationObserver(schedule);
		mo.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'disabled', 'readonly', 'class', 'style', 'hidden'] });
		const ro = new ResizeObserver(schedule);
		ro.observe(document.body);
		window.addEventListener('resize', schedule);
		document.addEventListener('toggle', schedule, true);
		document.addEventListener('submit', onSubmit, true);
		const t = setInterval(schedule, 1500); // на случай сдвигов, которые наблюдатели не ловят
		return () => {
			mo.disconnect();
			ro.disconnect();
			window.removeEventListener('resize', schedule);
			document.removeEventListener('toggle', schedule, true);
			document.removeEventListener('submit', onSubmit, true);
			clearInterval(t);
			cancelAnimationFrame(raf);
			recording?.stop();
		};
	});

	function insert(el, said) {
		const v = el.value;
		el.value = v.trim() ? v.replace(/\s*$/, ' ') + said : said;
		el.dispatchEvent(new Event('input', { bubbles: true }));
	}

	async function toggle(el) {
		error = '';
		if (mode === 'rec') return stop();
		if (mode !== 'idle') return;
		// Поле в свёрнутом блоке — раскрываем, чтобы было видно, куда идёт текст
		const d = el.closest('details:not([open])');
		if (d) {
			d.open = true;
			await tick();
			schedule();
		}
		active = el;
		mode = 'starting';
		try {
			recording = await startRecording();
		} catch (e) {
			error = 'Не записалось: ' + e.message;
			errorEl = el;
			mode = 'idle';
			active = null;
			return;
		}
		mode = 'rec';
		sec = 0;
		timer = setInterval(() => ++sec >= MAX_SEC && stop(), 1000);
	}

	async function stop() {
		clearInterval(timer);
		const el = active;
		mode = 'busy';
		try {
			const said = await transcribe(await recording.stop());
			if (!said) {
				error = 'Не расслышал — попробуйте ещё раз.';
				errorEl = el;
			} else if (el?.isConnected) insert(el, said);
		} catch (e) {
			error = 'Не получилось распознать: ' + e.message;
			errorEl = el;
		} finally {
			recording = null;
			mode = 'idle';
			active = null;
			waiting = false;
			schedule();
			// Форма ждала текст — отправляем, но только если он распознан (иначе человек увидит ошибку и решит сам)
			const p = pendingSubmit;
			pendingSubmit = null;
			if (p && !error && p.form.isConnected) {
				await tick();
				p.form.requestSubmit(p.submitter?.isConnected ? p.submitter : undefined);
			}
		}
	}

	const label = (f) => {
		if (active !== f.el) return '🎤';
		if (mode === 'rec') return `■ Готово · ${sec}`;
		if (mode === 'busy') return waiting ? 'Распознаю, потом отправлю…' : 'Распознаю…';
		return 'Включаю…';
	};
</script>

{#each spots as f (f.el)}
	<div class="mic-wrap" style="top: {f.top}px; left: {f.left}px">
		<button
			type="button"
			class="mic"
			class:on={active === f.el && mode === 'rec'}
			aria-label={active === f.el && mode === 'rec' ? 'Остановить запись' : 'Сказать голосом'}
			onmousedown={(e) => e.preventDefault()}
			onclick={() => toggle(f.el)}
			disabled={(mode !== 'idle' && active !== f.el) || (active === f.el && (mode === 'starting' || mode === 'busy'))}
		>
			{label(f)}
		</button>
		{#if error && errorEl === f.el}<div class="err">{error}</div>{/if}
	</div>
{/each}

<style>
	.mic-wrap {
		position: absolute;
		z-index: 15; /* ниже шапки с меню */
		transform: translateX(-100%);
	}
	.mic {
		min-width: 36px;
		height: 32px;
		padding: 0 10px;
		border-radius: 16px;
		border: 1px solid var(--line);
		background: var(--card);
		color: var(--text);
		font-size: 0.9rem;
		white-space: nowrap;
	}
	.mic:disabled {
		opacity: 0.85;
	}
	.mic.on {
		background: #c0392b;
		color: #fff;
		border-color: #c0392b;
	}
	.err {
		position: absolute;
		right: 0;
		top: 36px;
		width: min(260px, 80vw);
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 6px 8px;
		font-size: 0.85rem;
		color: var(--danger, #c0392b);
		z-index: 16;
	}
</style>
