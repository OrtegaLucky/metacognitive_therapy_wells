<script>
	// «Мой путь» — макет docs/ux/04-design.md (раздел 2 и версия 4): наверху этап и сдвиги, остальное раскрывается.
	import { onMount } from 'svelte';
	import Icon from '$lib/Icon.svelte';

	let { data } = $props();
	let grow = $state(false);
	let openTopics = $state(false);
	let openDay = $state(null);
	onMount(() => {
		const t = setTimeout(() => (grow = true), 400);
		return () => clearTimeout(t);
	});
	const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
	const dayName = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
	const t = $derived(data.tiles);
</script>

<div class="appear">
	<div class="top">
		<h1 class="h">Мой путь</h1>
		<a href="/settings" class="gear" aria-label="Настройки"><Icon name="settings" size={24} /></a>
	</div>

	<div class="card stage-card" id="transition">
		<div class="stage-top">
			<div class="grow">
				<div class="st-title">Этап {data.n} · {data.title}</div>
				<div class="muted small">день {data.day} из {data.duration}</div>
			</div>
			<a class="stage-link small" href="/stage">Мой этап ›</a>
		</div>

		{#if data.tasks.hasRule}
			<div class="lbl">Практика {data.tasks.practiceDone} из {data.tasks.practiceTotal}</div>
			<span class="track"><span style="width: {grow ? pct(data.tasks.practiceDone, data.tasks.practiceTotal) : 0}%"></span></span>
			{#if data.tasks.finishTotal}
				<div class="lbl">Итог {data.tasks.finishDone} из {data.tasks.finishTotal}</div>
				<span class="track"><span style="width: {grow ? pct(data.tasks.finishDone, data.tasks.finishTotal) : 0}%"></span></span>
			{/if}
		{:else}
			<p class="small" style="margin: 8px 0 0">Поддержка: итог раз в неделю.</p>
		{/if}

		{#if data.tr.hasRule}
			<details class="tr-details">
				<summary class="tr-sum">
					<span>Переход на этап {data.tr.next.n}{data.tr.next.title ? ` · ${data.tr.next.title}` : ''}</span>
				</summary>
				<ul class="conds">
					{#each data.tr.items as it}
						<li><Icon name={it.done ? 'circle-check' : 'circle'} size={18} style="color: {it.done ? 'var(--accent)' : 'var(--icon)'}" /><span class:muted={it.done}>{it.label}</span></li>
					{/each}
				</ul>
				<p class="small todo"><b>{data.tr.todo.title}</b>{#if data.tr.todo.text}<br /><span class="muted">{data.tr.todo.text}</span>{/if}</p>
				{#if data.tr.todo.href && data.tr.todo.button}<a class="btn" href={data.tr.todo.href}>{data.tr.todo.button}</a>{/if}
				<p class="small muted ask">Можно спросить и у модели в <a href="/daily">дейли</a>.</p>
			</details>
		{/if}
	</div>

	<div class="card">
		<div class="sec">Сдвиги</div>
		<div class="tiles">
			<div class="tile"><b>{t.days}</b><span>дней в практике</span></div>
			<div class="tile"><b>{t.postponed}</b><span>мыслей отложено</span></div>
			<div class="tile">
				<b>{t.worry.total ? `${t.worry.empty}/${t.worry.total}` : '—'}{#if t.worry.empty > 0}<Icon name="trophy" size={20} style="color: var(--accent)" />{/if}</b>
				<span>беспокоиться не понадобилось</span>
			</div>
			{#if t.belief}<div class="tile"><b>{t.belief.from}→{t.belief.to}%</b><span>«{t.belief.text}»</span></div>{/if}
			{#if t.gad}<div class="tile"><b>{t.gad.n > 1 ? `${t.gad.from}→${t.gad.to}` : t.gad.to}</b><span>GAD-7, из 21</span></div>{/if}
			{#if t.experiments}<div class="tile"><b>{t.experiments}</b><span>экспериментов</span></div>{/if}
		</div>
	</div>

	<div class="card list">
		<button type="button" class="rowlink btnrow" onclick={() => (openTopics = !openTopics)} aria-expanded={openTopics}>
			<Icon name="message-circle" size={22} style="color: var(--icon)" /><span class="grow">О чём беспокоился</span>
			<span class="meta">неделя</span><span class="chev" class:up={openTopics}><Icon name="chevron-down" size={20} /></span>
		</button>
		<div class="expand" class:open={openTopics}>
			<div>
				{#if data.topics.length}
					{#each data.topics as x}<div class="topic"><span>{x.text}</span><span class="meta">{x.n}</span></div>{/each}
				{:else}<p class="small muted" style="margin: 8px 0">Пока нет записей с темой — пишите в поле «Что откладываю».</p>{/if}
			</div>
		</div>
		<a class="rowlink" href="/formulation"><Icon name="topology-star" size={22} style="color: var(--icon)" /><span class="grow">Моя схема</span><Icon name="chevron-right" size={20} style="color: var(--icon)" /></a>
		<a class="rowlink" href="/beliefs"><Icon name="adjustments-horizontal" size={22} style="color: var(--icon)" /><span class="grow">Убеждения</span><Icon name="chevron-right" size={20} style="color: var(--icon)" /></a>
		{#if data.planOpen}<a class="rowlink" href="/plan"><Icon name="notes" size={22} style="color: var(--icon)" /><span class="grow">Мой план</span><Icon name="chevron-right" size={20} style="color: var(--icon)" /></a>{/if}
		<a class="rowlink" href="/scales"><Icon name="chart-bar" size={22} style="color: var(--icon)" /><span class="grow">GAD-7</span><Icon name="chevron-right" size={20} style="color: var(--icon)" /></a>
		<a class="rowlink" href="/practice"><Icon name="map" size={22} style="color: var(--icon)" /><span class="grow">Маршрут</span><span class="meta">{data.n} из 11</span><Icon name="chevron-right" size={20} style="color: var(--icon)" /></a>
	</div>

	<div class="card list">
		<div class="sec" style="margin-top: 14px">Лента по дням</div>
		{#each data.feed as d}
			<button type="button" class="rowlink btnrow day" onclick={() => (openDay = openDay === d.day ? null : d.day)} aria-expanded={openDay === d.day}>
				<span class="grow"><span class="dn">{dayName(d.day)}</span><span class="meta dl">{d.line || 'записи'}</span></span>
				<span class="chev" class:up={openDay === d.day}><Icon name="chevron-down" size={20} /></span>
			</button>
			<div class="expand" class:open={openDay === d.day}>
				<div>
					{#each d.items as it}<div class="ev"><span class="meta">{it.at}</span><span>{it.text}</span></div>{/each}
				</div>
			</div>
		{:else}
			<p class="small muted">Пока пусто — здесь появятся ваши дни.</p>
		{/each}
		<a class="rowlink" href="/diary"><span class="grow muted">Вся лента и запись вручную</span><Icon name="chevron-right" size={20} style="color: var(--icon)" /></a>
	</div>
</div>

<style>
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-right: 48px;
	}
	.h {
		font-size: 24px;
		font-weight: 500;
		margin: 8px 0 0;
	}
	.gear {
		color: var(--icon);
		padding: 8px;
		margin-top: 8px;
	}
	.stage-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
	}
	.st-title {
		font-size: 18px;
		font-weight: 500;
		margin-top: 2px;
	}
	.stage-link {
		white-space: nowrap;
		text-decoration: none;
		padding-top: 2px;
	}
	.tr-details {
		margin-top: 14px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.tr-sum {
		cursor: pointer;
		font-size: 14px;
		color: var(--muted);
	}
	.lbl {
		margin-top: 12px;
		font-size: 15px;
	}
	.track {
		margin-top: 8px;
	}
	.conds {
		list-style: none;
		padding: 0;
		margin: 8px 0 0;
	}
	.conds li {
		display: flex;
		gap: 8px;
		align-items: flex-start;
		padding: 4px 0;
		line-height: 1.35;
	}
	.todo {
		margin: 12px 0 10px;
	}
	.ask {
		margin: 10px 0 0;
	}
	.sec {
		font-weight: 500;
		margin-bottom: 10px;
	}
	.list {
		padding: 4px 18px;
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
	.chev {
		color: var(--icon);
		display: inline-flex;
		transition: transform 0.45s;
	}
	.chev.up {
		transform: rotate(180deg);
	}
	.topic,
	.ev {
		display: flex;
		gap: 12px;
		justify-content: space-between;
		padding: 8px 0 8px 34px;
		font-size: 15px;
	}
	.ev {
		justify-content: flex-start;
		padding-left: 0;
	}
	.meta {
		color: var(--muted);
		font-size: 14px;
		white-space: nowrap;
	}
	.dn {
		display: block;
	}
	.dl {
		display: block;
		white-space: normal;
	}
</style>
