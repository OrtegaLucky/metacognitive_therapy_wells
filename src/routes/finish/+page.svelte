<script>
	// Итог этапа — docs/ux/04-design.md, раздел 13. Сценарий без вкладок: ✕ вверху, полоска шагов, один шаг на экран.
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import Icon from '$lib/Icon.svelte';
	import Ring from '$lib/Ring.svelte';

	let { data, form } = $props();

	const NAMES = { summary: 'Что получилось', gad7: 'Самочувствие', rerating: 'Убеждения', review: 'Разбор' };
	const idx = $derived(data.screen === 'ready' ? data.steps.length : Math.max(0, data.steps.indexOf(data.screen)));
	const label = $derived(data.screen === 'ready' ? 'Готово' : data.screen === 'practice' ? 'Практика' : NAMES[data.screen]);

	// GAD-7: один вопрос на экран
	let q = $state(0);
	let answers = $state([]);
	let gadForm = $state();
	async function answer(v) {
		answers[q] = v;
		if (q < data.questions.length - 1) q++;
		else {
			await tick();
			gadForm?.requestSubmit();
		}
	}

	// Переоценка: ползунки начинаются с последней оценки (без bind:value — он затёр бы её серединой шкалы)
	let rates = $state({});

	const busyEnhance = () => async ({ update }) => update({ reset: false });
</script>

<div class="scn-top">
	<a href="/" class="x" aria-label="Выйти"><Icon name="x" size={24} /></a>
	<div class="steps">{#each data.steps as _, i}<span class:on={i <= idx}></span>{/each}</div>
	<span class="t">{label}</span>
</div>

{#if data.screen === 'practice'}
	<div class="appear">
		<div class="scn-title">Итог этапа {data.n} ещё рано</div>
		<p class="muted" style="margin: 0">Он откроется, когда будет готова практика этапа:</p>
		<div class="card list">
			{#each data.practice as it}
				<a class="rowlink" href={it.link ?? '/stage'}>
					<Icon name={it.done ? 'circle-check' : 'circle'} size={22} style="color: {it.done ? 'var(--accent)' : 'var(--icon)'}" />
					<span class="grow">{it.label}</span>
				</a>
			{/each}
		</div>
		<a href="/" class="btn big secondary">На «Сейчас»</a>
	</div>
{:else if data.screen === 'summary'}
	<div class="appear">
		<div class="scn-title">Этап {data.n}: что получилось</div>
		<p class="muted" style="margin: 0">{data.title} · день {data.days}</p>
		<div class="card">
			<div class="row-sp"><span class="muted small">Дни практики</span><span><b class="acc">{data.stats.done}</b> <span class="muted small">из {data.stats.total}</span></span></div>
			<div class="days" style="grid-template-columns: repeat({data.stats.list.length}, 1fr)">{#each data.stats.list as on}<span class:on></span>{/each}</div>
		</div>
		<div class="card">
			<div class="tiles">
				<div class="tile"><b>{data.stats.postponed}</b><span>мыслей отложено</span></div>
				<div class="tile">
					<b>{data.stats.worryTotal ? `${data.stats.worryEmpty}/${data.stats.worryTotal}` : '—'}{#if data.stats.worryEmpty > 0}<Icon name="trophy" size={20} style="color: var(--accent)" />{/if}</b>
					<span>беспокоиться не понадобилось</span>
				</div>
				{#if data.stats.att}<div class="tile"><b>{data.stats.att}</b><span>упражнений внимания</span></div>{/if}
				{#if data.stats.experiments}<div class="tile"><b>{data.stats.experiments}</b><span>экспериментов</span></div>{/if}
			</div>
		</div>
		<p class="muted small" style="margin: 0 0 16px">Дальше — {data.steps.length - 1} коротких шага по 3–7 минут. Можно по частям: приложение запомнит, где вы остановились.</p>
		<form method="POST" action="?/seen" use:enhance={busyEnhance}>
			<button type="submit" class="big"><Icon name="chevron-right" size={22} />Дальше</button>
		</form>
	</div>
{:else if data.screen === 'gad7'}
	<form method="POST" action="?/gad" bind:this={gadForm} use:enhance={busyEnhance}>
		{#each answers as a, i}<input type="hidden" name="q{i}" value={a} />{/each}
		{#key q}
			<div class="appear">
				<div class="muted small" style="margin-top: 8px">Вопрос {q + 1} из {data.questions.length} · за последние 2 недели</div>
				<div class="qq">{data.questions[q]}</div>
				<div class="opts">
					{#each data.options as o, v}
						<button type="button" class="big secondary opt" class:sel={answers[q] === v} onclick={() => answer(v)}>{o}</button>
					{/each}
				</div>
				{#if q > 0}<button type="button" class="link small back" onclick={() => q--}><Icon name="chevron-left" size={18} />назад</button>{/if}
			</div>
		{/key}
	</form>
{:else if data.screen === 'rerating'}
	<form method="POST" action="?/rate" use:enhance={busyEnhance} class="appear">
		<div class="scn-title">Насколько вы сейчас в это верите?</div>
		{#each data.beliefs as b}
			<div class="card">
				<div class="bt">«{b.text}»</div>
				<div class="row-sp" style="margin-top: 10px">
					<span class="muted small">{b.first !== null ? `в начале ${b.first}%` : ''}</span>
					<b class="pc">{rates[b.id] ?? b.last}%</b>
				</div>
				<input type="range" min="0" max="100" step="5" name="b{b.id}" value={b.last} oninput={(e) => (rates[b.id] = +e.currentTarget.value)} aria-label="Вера в убеждение, %" />
			</div>
		{:else}
			<p class="muted">Убеждений пока нет — этот шаг можно пропустить на странице «Убеждения».</p>
		{/each}
		<button type="submit" class="big"><Icon name="check" size={22} />Сохранить оценки</button>
	</form>
{:else if data.screen === 'review'}
	<div class="appear center">
		<div style="margin-top: 24px"><Icon name="message-circle" size={46} style="color: var(--accent)" /></div>
		<div class="scn-title">Разбор этапа</div>
		<p class="muted" style="margin: 0 6px">Обсудите с собеседником, что получилось и что дальше. В конце сохраните свой итог — и вернитесь сюда.</p>
		<a href="/review" class="btn big" style="margin-top: 26px"><Icon name="player-play" size={20} />Начать разбор · 5–7 минут</a>
	</div>
{:else}
	<div class="appear center">
		<div style="margin-top: 16px"><Ring value={1} total={1} size={130} stroke={7} check title="Этап пройден" /></div>
		<div class="scn-title">Этап {data.n} пройден</div>
		<div class="route" aria-label="Маршрут: этап {data.n} из {data.stages.length}">
			{#each data.stages as s}<span class:done={s.n <= data.n} class:next={s.n === data.n + 1}></span>{/each}
		</div>
		<p class="muted small" style="margin: 8px 0 0">{data.n} из {data.stages.length} этапов</p>
		{#if data.next}
			<div class="card left">
				<div class="muted small">Дальше · этап {data.n + 1}</div>
				<div class="t2">{data.next}</div>
			</div>
			<form method="POST" action="?/advance" use:enhance>
				<button type="submit" class="big"><Icon name="chevron-right" size={22} />Перейти на этап {data.n + 1}</button>
			</form>
		{:else}
			<p class="muted">Это последний этап — дальше поддержка: итог раз в неделю.</p>
			<a href="/" class="btn big">На «Сейчас»</a>
		{/if}
	</div>
{/if}

{#if form?.error}<p class="error small">{form.error}</p>{/if}

<style>
	.center {
		text-align: center;
	}
	.left {
		text-align: left;
		margin-top: 20px;
	}
	.list {
		padding: 4px 18px;
	}
	.row-sp {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 10px;
	}
	.acc {
		color: var(--accent);
		font-weight: 500;
	}
	.days {
		display: grid;
		gap: 5px;
		margin-top: 12px;
	}
	.days span {
		height: 22px;
		border-radius: 6px;
		background: var(--line);
	}
	.days span.on {
		background: var(--accent);
	}
	.qq {
		font-size: 21px;
		font-weight: 500;
		line-height: 1.4;
		margin: 14px 0 22px;
		min-height: 88px;
	}
	.opts {
		display: grid;
		gap: 12px;
	}
	.opt {
		color: var(--text);
		font-weight: 400;
	}
	.opt.sel {
		border-color: var(--accent);
		color: var(--accent);
	}
	.back {
		margin-top: 18px;
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.bt {
		font-size: 17px;
		line-height: 1.45;
	}
	.pc {
		font-size: 22px;
		font-weight: 500;
		color: var(--accent);
	}
	input[type='range'] {
		width: 100%;
		margin-top: 8px;
		accent-color: var(--accent);
		height: 32px;
	}
	.t2 {
		font-size: 18px;
		font-weight: 500;
		margin-top: 4px;
	}
	.route {
		display: flex;
		gap: 6px;
		justify-content: center;
		margin-top: 18px;
	}
	.route span {
		width: 22px;
		height: 8px;
		border-radius: 4px;
		background: var(--line);
	}
	.route span.done {
		background: var(--accent);
	}
	.route span.next {
		background: var(--accent-soft);
		outline: 1px solid var(--accent);
	}
</style>
