<script>
	// Голосовой ввод во все текстовые поля: у каждого видимого поля всегда есть кнопка микрофона —
	// снаружи, над полем у правого края (в строке подписи). Нажали — запись, ещё раз — текст дописывается в поле.
	// Поля с атрибутом data-novoice (у «Разговора» и «Разбора» свой микрофон) пропускаются.
	import { onMount } from 'svelte';
	import { startRecording, transcribe } from '$lib/recorder.js';

	const MAX_SEC = 120;
	let fields = $state([]); // [{ el, top, left }]
	let active = $state(null); // поле, для которого идёт запись или распознавание
	let mode = $state('idle'); // idle | starting | rec | busy
	let sec = $state(0);
	let error = $state('');
	let errorEl = $state(null);
	let recording = null;
	let timer;

	const eligible = (el) =>
		el instanceof HTMLElement &&
		!el.dataset.novoice &&
		!el.readOnly &&
		!el.disabled &&
		(el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && ['text', 'search', ''].includes(el.getAttribute('type') ?? '')));

	function scan() {
		const list = [];
		for (const el of document.querySelectorAll('main textarea, main input')) {
			if (!eligible(el) && el !== active) continue;
			const r = el.getBoundingClientRect();
			if (!r.width || !r.height) continue; // поле скрыто (например, в свёрнутом блоке)
			list.push({ el, top: r.top + window.scrollY - 38, left: r.right + window.scrollX });
		}
		fields = list;
	}

	let raf = 0;
	const schedule = () => {
		if (!raf) raf = requestAnimationFrame(() => ((raf = 0), scan()));
	};

	onMount(() => {
		scan();
		const main = document.querySelector('main') ?? document.body;
		const mo = new MutationObserver(schedule);
		mo.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'disabled', 'readonly', 'class', 'style', 'hidden'] });
		const ro = new ResizeObserver(schedule);
		ro.observe(document.body);
		window.addEventListener('resize', schedule);
		document.addEventListener('toggle', schedule, true);
		const t = setInterval(schedule, 1500); // на случай сдвигов, которые наблюдатели не ловят
		return () => {
			mo.disconnect();
			ro.disconnect();
			window.removeEventListener('resize', schedule);
			document.removeEventListener('toggle', schedule, true);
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
			schedule();
		}
	}
</script>

{#each fields as f (f.el)}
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
			{#if active === f.el && mode === 'rec'}■ {sec}{:else if active === f.el}…{:else}🎤{/if}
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
		padding: 0 8px;
		border-radius: 16px;
		border: 1px solid var(--line);
		background: var(--card);
		color: var(--text);
		font-size: 0.95rem;
		white-space: nowrap;
	}
	.mic:disabled {
		opacity: 0.4;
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
