<script>
	// «Сейчас» — макет docs/ux/04-design.md (версии 5–6): всё главное на первом экране телефона.
	import { enhance } from '$app/forms';
	import Icon from '$lib/Icon.svelte';
	import Ring from '$lib/Ring.svelte';

	let { data } = $props();
	let open = $state(false);
	let bump = $state(false);
	let prev;
	$effect(() => {
		const v = data.postponed;
		if (prev !== undefined && v > prev) {
			bump = true;
			setTimeout(() => (bump = false), 450);
		}
		prev = v;
	});
	const c = $derived(data.card);
	// Итог этапа и переход: на экране только этот шаг — без «Отложить», вопроса дня и списка дел
	const focus = $derived(c.key === 'finish' || c.key === 'advance');
	let showRest = $state(false); // всё-таки нужно «Отложить» или дела дня
	let skipCheck = $state(false); // пропустить вопрос дня, чтобы сразу отложить ещё мысль
	$effect(() => {
		// при новой записи снова показываем вопрос дня на первом плане
		data.loggedId;
		skipCheck = false;
	});
	const showQCheck = $derived(data.loggedId > 0 && !!data.check && !skipCheck);
</script>

{#if data.restarted}<p class="done small">Практика начата заново — это этап 1. Прошлая сохранена в «Мой путь → Маршрут».</p>{/if}

<div class="appear">
	<a class="head" href="/path">
		<Ring value={data.ring.done} total={data.ring.total} title="Дела дня: {data.ring.done} из {data.ring.total}" />
		<div>
			<div class="h-title">День {data.days} · этап {data.n}</div>
			<div class="muted small">{data.practice.done} из {data.practice.total} дней в практике</div>
		</div>
	</a>

	<div class="card main" class:quiet={c.quiet}>
		<div class="kicker">{c.kicker}</div>
		<div class="m-title"><Icon name={c.icon} size={22} style="color: var(--icon)" /> {c.title}</div>
		{#if c.text}<p class="muted small m-text">{c.text}</p>{/if}
		{#if c.href}<a class="btn big" href={c.href}>{#if !c.quiet}<Icon name={c.key === 'att' ? 'player-play' : 'chevron-right'} size={20} />{/if}{c.button}</a>{/if}
		{#if c.alt}<p class="small alt"><a href={c.alt.href}>{c.alt.label}</a></p>{/if}
	</div>

	{#if focus && !showRest}
		<p class="small focus-note"><button type="button" class="link small" onclick={() => (showRest = true)}>Показать остальное на сегодня</button></p>
	{:else}
	{#if data.finishReady && !focus && c.href !== '/finish'}
		<a class="card finish-strip" href="/finish"><Icon name="list-check" size={22} style="color: var(--accent)" /><span class="grow"><b>Этап {data.n} готов к итогу</b><br /><span class="muted small">4 шага по 3–7 минут, потом — переход на этап {data.n + 1}</span></span><Icon name="chevron-right" size={20} style="color: var(--icon)" /></a>
	{/if}

	{#if showQCheck}
		<form method="POST" action="/diary?/qcheck" class="card qcheck appear-one" use:enhance>
			<input type="hidden" name="id" value={data.loggedId} />
			<input type="hidden" name="q" value={data.check} />
			<p class="logged-top">
				<Icon name="check" size={16} style="color: var(--accent)" />
				Записано · сегодня отложено: <b class:bump>{data.postponed}</b>
			</p>
			<p class="qc-q">🔥 <b>Вопрос дня:</b> {data.check}</p>
			<div class="qc-b">
				<button type="submit" name="a" value="yes">Да</button>
				<button type="submit" name="a" value="no">Нет</button>
				<button type="submit" name="a" value="unsure" class="secondary">Не знаю</button>
			</div>
			{#if data.trigger}
				<p class="qc-skip"><button type="button" class="link small" onclick={() => (skipCheck = true)}>Отложить ещё мысль</button></p>
			{/if}
		</form>
	{:else if data.trigger}
		<form
			method="POST"
			action="/diary?/add"
			class="card"
			id="trigger"
			use:enhance={({ formElement }) =>
				async ({ update }) => {
					await update();
					formElement.reset();
				}}
		>
			<input type="hidden" name="kind" value="trigger" />
			<input type="hidden" name="postponed" value="yes" />
			<input type="hidden" name="back" value="/?logged=1" />
			<input class="what" name="note" type="text" maxlength="300" placeholder="Что откладываю" aria-label="Что откладываю" data-voice="inside" autocomplete="off" />
			<button type="submit" class="big postpone"><Icon name="hand-stop" size={24} />Отложить</button>
			<p class="count">Сегодня отложено: <b class:bump>{data.postponed}</b></p>
			{#if data.logged}<p class="logged appear-one"><Icon name="check" size={18} style="color: var(--accent)" /> Записано{data.worryTime ? ` · время для беспокойства в ${data.worryTime}` : ''}</p>{/if}
		</form>
	{/if}

	{#if !showQCheck && data.checked}
		<p class="logged small appear-one"><Icon name="check" size={18} style="color: var(--accent)" /> Ответ записан — вечером разберём</p>
	{/if}

	{#if data.question && !showQCheck}
		<p class="question"><Icon name="help-circle" size={20} style="color: var(--icon)" /> <span><span class="muted">Вопрос дня:</span> {data.question}</span></p>
	{/if}

	<div class="day">
		<button type="button" class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
			<span class="muted">День · {data.ring.done} из {data.ring.total}</span>
			<span class="chev" class:up={open}><Icon name="chevron-down" size={20} /></span>
		</button>
		<div class="expand" class:open>
			<div>
				{#each data.items as it}
					<a class="rowlink" href={it.href}>
						<Icon name={it.done ? 'circle-check' : 'circle'} size={22} style="color: {it.done ? 'var(--accent)' : 'var(--icon)'}" />
						<Icon name={it.icon} size={20} style="color: var(--icon)" />
						<span class="grow">{it.label}{#if it.sub}<span class="muted small"> · {it.sub}</span>{/if}</span>
						<span class="meta">{it.done ? 'готово' : (it.note ?? it.time ?? '')}</span>
					</a>
				{/each}
				<p class="extra small muted">
					Ещё отметить:
					{#each data.extra as x, i}{#if i}, {/if}<a href={x.href}>{x.label}</a>{/each}
				</p>
			</div>
		</div>
	</div>
	{/if}
</div>

<style>
	.focus-note {
		text-align: center;
		margin-top: 4px;
	}
	.finish-strip {
		display: flex;
		align-items: center;
		gap: 12px;
		color: inherit;
		text-decoration: none;
	}
	.finish-strip .grow {
		flex: 1;
	}
	.logged-top {
		display: flex;
		align-items: center;
		gap: 5px;
		margin: 0 0 10px;
		font-size: 13px;
		color: var(--muted);
	}
	.logged-top b {
		color: var(--text);
		font-weight: 500;
	}
	.qc-q {
		margin: 0;
		line-height: 1.4;
		font-size: 16px;
	}
	.qc-b {
		display: flex;
		gap: 8px;
		margin-top: 12px;
	}
	.qc-b button {
		flex: 1;
	}
	.qc-skip {
		text-align: center;
		margin: 10px 0 0;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 18px;
		margin-top: 4px;
		color: var(--text);
		text-decoration: none;
	}
	.h-title {
		font-weight: 500;
		font-size: 19px;
	}
	.kicker {
		color: var(--muted);
		font-size: 14px;
	}
	.m-title {
		font-weight: 500;
		font-size: 19px;
		margin-top: 4px;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.m-text {
		margin: 6px 0 0;
	}
	.main .big {
		margin-top: 16px;
	}
	.main.quiet .big {
		border-color: var(--line);
		color: var(--text);
	}
	.alt {
		margin: 10px 0 0;
	}
	.what {
		height: 50px;
		padding-right: 52px;
	}
	.postpone {
		margin-top: 14px;
		min-height: 60px;
	}
	.count {
		text-align: center;
		color: var(--muted);
		font-size: 14px;
		margin: 10px 0 0;
	}
	.count b {
		color: var(--text);
		font-weight: 500;
	}
	.logged {
		text-align: center;
		color: var(--muted);
		font-size: 14px;
		margin: 6px 0 0;
	}
	.question {
		display: flex;
		gap: 8px;
		align-items: flex-start;
		font-size: 15px;
		margin: 16px 2px 0;
	}
	.day {
		margin-top: 8px;
	}
	.toggle {
		width: 100%;
		justify-content: space-between;
		border: none;
		padding: 12px 2px;
		font-weight: 400;
		color: var(--text);
	}
	.toggle:active {
		background: none;
	}
	.chev {
		color: var(--icon);
		display: inline-flex;
		transition: transform 0.45s;
	}
	.chev.up {
		transform: rotate(180deg);
	}
	.extra {
		margin: 12px 2px 4px;
	}
</style>
