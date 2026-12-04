<script>
	// Время для беспокойства (бывшее «вечернее окно») — docs/ux/04-design.md, разделы 11, 14–15:
	// что отложили сегодня (отметить «уже не волнует») → «Хочется ли сейчас об этом беспокоиться?» →
	// «Нет» — готово; «Да» — таймер 15 минут → итог с неделей.
	import { onMount, onDestroy, tick as flush } from 'svelte';
	import { enhance } from '$app/forms';
	import { createVoice } from '$lib/speak.js';
	import Icon from '$lib/Icon.svelte';

	let { data, form } = $props();

	const LENGTH = 15 * 60; // секунд
	const KEY = 'window.start';
	const voice = createVoice();

	let phase = $state('ask'); // ask | running | over
	let startedAt = $state(0);
	let nowMs = $state(Date.now());
	let off = $state([]); // индексы отмеченных «уже не волнует»
	let timer;
	let formEl = $state();
	let wanted = $state('no');

	const elapsed = $derived(startedAt ? Math.min(LENGTH, Math.floor((nowMs - startedAt) / 1000)) : 0);
	const left = $derived(Math.max(0, LENGTH - elapsed));
	const minutesUsed = $derived(Math.min(120, Math.max(1, Math.ceil(elapsed / 60))));
	const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
	const C = 2 * Math.PI * 104;
	const hhmm = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });
	const note = $derived(off.length ? 'Уже не волнует: ' + off.map((i) => data.triggers[i]?.note || 'без названия').join(', ') : '');

	function tick() {
		if (phase !== 'running') return;
		nowMs = Date.now();
		if (elapsed >= LENGTH) {
			voice.chime();
			finish();
		}
	}

	onMount(() => {
		// Перезагрузили страницу или телефон засыпал — продолжаем с того же места
		try {
			const s = Number(localStorage.getItem(KEY));
			if (s && Date.now() - s < 3 * 3600_000) {
				startedAt = s;
				phase = 'running';
				tick();
			}
		} catch {
			/* без запоминания */
		}
		timer = setInterval(tick, 1000);
	});
	onDestroy(() => clearInterval(timer));

	function toggle(i) {
		off = off.includes(i) ? off.filter((x) => x !== i) : [...off, i];
	}

	function start() {
		voice.unlock(); // по нажатию — чтобы в конце прозвучал сигнал
		startedAt = Date.now();
		nowMs = startedAt;
		phase = 'running';
		try {
			localStorage.setItem(KEY, String(startedAt));
		} catch {
			/* без запоминания */
		}
	}

	async function finish() {
		nowMs = Date.now();
		phase = 'over';
		wanted = 'yes';
		try {
			localStorage.removeItem(KEY);
		} catch {
			/* нечего чистить */
		}
		await flush();
		formEl?.requestSubmit();
	}
</script>

<div class="scn-top">
	<a href="/" class="x" aria-label="Выйти"><Icon name="x" size={24} /></a>
	<div class="ttl">Время для беспокойства · {data.time}</div>
</div>

<form method="POST" bind:this={formEl} use:enhance={() => async ({ update }) => update({ reset: false })}>
	<input type="hidden" name="wanted" value={wanted} />
	<input type="hidden" name="minutes" value={wanted === 'yes' ? minutesUsed : 0} />
	<input type="hidden" name="note" value={note} />

	{#if form?.saved}
		<div class="appear center">
			<div style="margin-top: 20px"><Icon name={form.wanted ? 'hourglass' : 'moon'} size={46} style="color: var(--accent)" /></div>
			<div class="scn-title">{form.wanted ? 'Время вышло' : 'Беспокоиться не понадобилось'}</div>
			<p class="muted" style="margin: 0">
				{form.wanted ? 'Вы беспокоились по расписанию, а не весь день — и остановились.' : 'Мысль ушла сама — это и есть проверка убеждения «беспокойство нельзя остановить».'}
			</p>
			<div class="card left">
				<div class="muted small">Эта неделя</div>
				<div class="wk">
					{#each data.week as d}<span class:y={d.state === 'empty'} class:u={d.state === 'used'}>{d.label}</span>{/each}
				</div>
				<p style="margin: 12px 0 0">Не понадобилось <b class="acc">{data.week.filter((d) => d.state === 'empty').length}</b> {data.week.filter((d) => d.state).length ? `из ${data.week.filter((d) => d.state).length}` : ''}</p>
			</div>
			<a href="/daily?kind=evening" class="btn big" style="margin-top: 24px"><Icon name="notes" size={22} />Дальше: итог дня</a>
			<a href="/" class="btn big secondary" style="margin-top: 12px">На «Сейчас»</a>
		</div>
	{:else if phase === 'running' || phase === 'over'}
		<div class="appear center">
			<svg width="240" height="240" viewBox="0 0 240 240" role="img" aria-label="Осталось {mmss(left)}" style="margin-top: 30px">
				<circle cx="120" cy="120" r="104" fill="none" stroke="var(--line)" stroke-width="10" />
				<circle cx="120" cy="120" r="104" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" transform="rotate(-90 120 120)" stroke-dasharray={C} stroke-dashoffset={C * (1 - left / LENGTH)} style="transition: stroke-dashoffset 1s linear" />
				<text x="120" y="134" text-anchor="middle" font-size="40" fill="var(--text)">{mmss(left)}</text>
			</svg>
			<p class="muted" style="margin: 14px 10px 0">Беспокойтесь только о том, что отложили. Когда время выйдет — остановитесь.</p>
			<button type="button" class="big secondary" style="margin-top: 28px" onclick={finish} disabled={phase === 'over'}>Закончить раньше</button>
		</div>
	{:else}
		<div class="appear">
			<div>
				<div class="scn-title">Что вы отложили сегодня</div>
				{#if data.triggers.length}<div class="muted small">Отметьте то, что уже не волнует</div>{/if}
			</div>
			{#if data.triggers.length}
				<div class="card list">
					{#each data.triggers as t, i}
						<button type="button" class="rowlink tr" class:off={off.includes(i)} onclick={() => toggle(i)}>
							<Icon name={off.includes(i) ? 'circle-check' : 'circle'} size={22} style="color: {off.includes(i) ? 'var(--accent)' : 'var(--icon)'}" />
							<span class="grow tx">{t.note || 'без названия'}</span>
							<span class="meta">{hhmm(t.created_at)}</span>
						</button>
					{/each}
				</div>
			{:else}
				<p class="muted">Сегодня ничего не откладывали — можно просто ответить на вопрос.</p>
			{/if}
			<div style="margin-top: 26px">
				<div class="qq">Хочется ли сейчас об этом беспокоиться?</div>
				<button type="submit" class="big" onclick={() => (wanted = 'no')}><Icon name="check" size={22} />Нет, не хочется</button>
				<button type="button" class="big secondary" style="margin-top: 12px" onclick={start}><Icon name="hourglass" size={22} style="color: var(--icon)" />Да, 15 минут</button>
			</div>
			{#if form?.error}<p class="error">{form.error}</p>{/if}
		</div>
	{/if}
</form>

<style>
	.ttl {
		flex: 1;
		text-align: center;
		font-weight: 500;
		font-size: 17px;
	}
	.center {
		text-align: center;
	}
	.left {
		text-align: left;
	}
	.list {
		padding: 4px 18px;
	}
	.tr {
		width: 100%;
		border: none;
		border-bottom: 1px solid var(--line);
		border-radius: 0;
		justify-content: flex-start;
		font-weight: 400;
		padding: 13px 0;
		transition: opacity 0.3s;
	}
	.tr:last-child {
		border-bottom: none;
	}
	.tr:active {
		background: none;
	}
	.tr.off {
		opacity: 0.45;
	}
	.tr.off .tx {
		text-decoration: line-through;
	}
	.tx {
		text-align: left;
		color: var(--text);
	}
	.qq {
		font-size: 19px;
		font-weight: 500;
		line-height: 1.4;
		margin-bottom: 4px;
	}
	.qq + .big {
		margin-top: 12px;
	}
	.wk {
		display: flex;
		gap: 8px;
		margin-top: 10px;
	}
	.wk span {
		flex: 1;
		height: 34px;
		border-radius: 10px;
		background: var(--line);
		display: grid;
		place-items: center;
		font-size: 12px;
		color: var(--icon);
	}
	.wk span.y {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.wk span.u {
		background: var(--card);
		border: 1px solid var(--line);
		color: var(--muted);
	}
	.acc {
		color: var(--accent);
		font-weight: 500;
	}
</style>
