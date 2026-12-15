<script>
	// Библиотека — объяснения, которые раньше жили внутри рабочих экранов: этапы, механизмы, «как делать».
	import Icon from '$lib/Icon.svelte';

	let { data } = $props();
	let open = $state(null); // id раскрытого механизма
	let allStages = $state(false);
	let allMechanics = $state(false);
	const HOW = [
		{ href: '/exercises', icon: 'headphones', title: 'Упражнения (отстранённость)', text: '2–5 минут: поезд, слова, тигр, медведь' },
		{ href: '/experiments', icon: 'flask', title: 'Эксперименты', text: 'проверить убеждение на деле' },
		{ href: '/problem', icon: 'bulb', title: 'Решение или беспокойство?', text: 'когда накатила мысль' }
	];
	const shown = $derived(allStages ? data.stages : data.stages.filter((s) => s.n !== data.n));
	const curMechanics = $derived(data.mechanics.filter((m) => m.from <= data.n || m.count > 0));
	const futureMechanics = $derived(data.mechanics.filter((m) => m.from > data.n && !m.count));
	const shownMechanics = $derived(allMechanics ? data.mechanics : curMechanics);
</script>

<div class="appear">
	<h1 class="h">Библиотека</h1>

	{#if data.current}
		<a class="card cur" href="/library/stage/{data.current.n}">
			<div class="muted small">Сейчас · этап {data.current.n}</div>
			<div class="t2">{data.current.title}</div>
			{#if data.current.goal}<p class="small muted goal">{data.current.goal}</p>{/if}
			<span class="btn secondary inl"><Icon name="headphones" size={20} />Послушать и прочитать</span>
		</a>
	{/if}

	<div class="card list">
		<div class="sec">Этапы</div>
		{#each shown.slice(0, allStages ? shown.length : 4) as s}
			<a class="rowlink" href="/library/stage/{s.n}">
				<span class="num" class:done={s.n < data.n} class:now={s.n === data.n}>{s.n}</span>
				<span class="grow">{s.title}</span>
				<Icon name="chevron-right" size={20} style="color: var(--icon)" />
			</a>
		{/each}
		{#if !allStages}<button type="button" class="link small more" onclick={() => (allStages = true)}>все 11 этапов</button>{/if}
	</div>

	<div class="card list">
		<div class="sec">Как это устроено</div>
		{#each shownMechanics as m}
			<button type="button" class="rowlink btnrow" onclick={() => (open = open === m.id ? null : m.id)} aria-expanded={open === m.id}>
				<span class="grow">
					<span class="mt" class:later={m.from > data.n}>{m.title}</span>
					<span class="meta">{m.count ? `обсуждали ${m.count} ${m.count % 10 === 1 && m.count % 100 !== 11 ? 'раз' : m.count % 10 >= 2 && m.count % 10 <= 4 && (m.count % 100 < 12 || m.count % 100 > 14) ? 'раза' : 'раз'} · последний — ${m.last}` : m.from > data.n ? `с этапа ${m.from}` : 'ещё не обсуждали'}</span>
				</span>
				<span class="chev" class:up={open === m.id}><Icon name="chevron-down" size={20} /></span>
			</button>
			<div class="expand" class:open={open === m.id}>
				<div>
					<div class="body small">
						{#if m.points}<p>{m.points}</p>{/if}
						{#if m.traps}<p><span class="muted">Частая путаница:</span> {m.traps}</p>{/if}
						{#if m.try}<p><span class="muted">Попробовать:</span> {m.try}</p>{/if}
					</div>
				</div>
			</div>
		{/each}
		{#if !allMechanics && futureMechanics.length}
			<button type="button" class="link small more" onclick={() => (allMechanics = true)}>
				показать следующие этапы · {futureMechanics.length}
			</button>
		{/if}
	</div>

	<div class="card list">
		<div class="sec">Как делать</div>
		{#each HOW as h}
			<a class="rowlink" href={h.href}>
				<Icon name={h.icon} size={22} style="color: var(--icon)" />
				<span class="grow"><span class="mt">{h.title}</span><span class="meta">{h.text}</span></span>
				<Icon name="chevron-right" size={20} style="color: var(--icon)" />
			</a>
		{/each}
		<button type="button" class="rowlink btnrow" onclick={() => (open = open === 'window' ? null : 'window')} aria-expanded={open === 'window'}>
			<Icon name="hourglass" size={22} style="color: var(--icon)" />
			<span class="grow"><span class="mt">Время для беспокойства</span><span class="meta">15 минут вечером</span></span>
			<span class="chev" class:up={open === 'window'}><Icon name="chevron-down" size={20} /></span>
		</button>
		<div class="expand" class:open={open === 'window'}>
			<div>
				<div class="body small">
					<p>Днём, когда приходит тревожная мысль, не спорьте с ней и не гоните — запишите в «Что откладываю» и вернитесь к делам.</p>
					<p>Вечером в назначенное время спросите себя: хочется ли ещё об этом беспокоиться? Чаще всего — уже нет. Если да — беспокойтесь только 15 минут и остановитесь по сигналу.</p>
					<p class="muted">Так проверяется убеждение «беспокойство нельзя остановить».</p>
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	.h {
		font-size: 24px;
		font-weight: 500;
		margin: 8px 0 0;
		padding-right: 48px;
	}
	.cur {
		display: block;
		color: var(--text);
		text-decoration: none;
	}
	.t2 {
		font-size: 18px;
		font-weight: 500;
		margin-top: 4px;
	}
	.goal {
		margin: 8px 0 0;
		line-height: 1.5;
	}
	.inl {
		margin-top: 14px;
		width: 100%;
	}
	.list {
		padding: 4px 18px;
	}
	.sec {
		font-weight: 500;
		margin: 14px 0 4px;
	}
	.num {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 1px solid var(--line);
		display: inline-grid;
		place-items: center;
		font-size: 13px;
		color: var(--muted);
		flex-shrink: 0;
	}
	.num.done {
		border-color: var(--accent);
		color: var(--accent);
	}
	.num.now {
		background: var(--accent);
		border-color: var(--accent);
		color: #272727;
	}
	.more {
		display: block;
		margin: 10px 0 14px;
	}
	.btnrow {
		width: 100%;
		border: none;
		border-bottom: 1px solid var(--line);
		border-radius: 0;
		font-weight: 400;
		color: var(--text);
		justify-content: flex-start;
		text-align: left;
	}
	.btnrow:active {
		background: none;
	}
	.mt {
		display: block;
	}
	.mt.later {
		color: var(--muted);
	}
	.meta {
		display: block;
		color: var(--muted);
		font-size: 13px;
		margin-top: 2px;
	}
	.chev {
		color: var(--icon);
		display: inline-flex;
		transition: transform 0.45s;
	}
	.chev.up {
		transform: rotate(180deg);
	}
	.body {
		padding: 6px 0 10px;
		line-height: 1.55;
	}
	.body p {
		margin: 0 0 8px;
	}
</style>
