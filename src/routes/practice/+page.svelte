<script>
	import { fmtDate } from '$lib/labels.js';

	let { data } = $props();
	const ICON = { journal: '•', belief: '✦', rating: '%', experiment: '⚗', scale: '▦', review: '💬', talk: '🗺' };
	const dayOf = (iso) => new Date(iso).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long' });
	const timeOf = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });
	// события этапа по дням
	const byDay = (events) => {
		const out = [];
		for (const e of events) {
			const d = dayOf(e.at);
			if (out.at(-1)?.day !== d) out.push({ day: d, events: [] });
			out.at(-1).events.push(e);
		}
		return out;
	};
</script>

<h2 style="margin-top: 4px">Практика №{data.run.number}{data.run.current ? '' : ' (завершена)'}</h2>
<p class="muted small" style="margin-top: 0">
	{fmtDate(data.run.started_at)}{data.run.ended_at ? ` — ${fmtDate(data.run.ended_at)}` : ' — сейчас'} · дней: {data.days} · этап {data.stage} из 11
</p>

<div class="stats">
	<div><b>{data.chain.totals.journal}</b><span>записей</span></div>
	<div><b>{data.chain.totals.experiments}</b><span>экспериментов</span></div>
	<div><b>{data.chain.totals.reviews}</b><span>разборов</span></div>
	<div><b>{data.chain.totals.scales}</b><span>GAD-7</span></div>
</div>

<details class="card" open>
	<summary><b>Маршрут курса</b> <span class="small muted">· 11 этапов</span></summary>
	<ol class="route">
		{#each data.route as r}
			<li class:now={r.number === data.stage} class:later={r.number > data.stage}>{r.title}{#if r.number === data.stage && data.run.current} — сейчас{/if}</li>
		{/each}
	</ol>
</details>

<p class="small muted" style="margin: 18px 0 6px">История по этапам</p>
{#each data.chain.stages as s}
	<details class="card">
		<summary><b>{s.title}</b> <span class="small muted">· с {fmtDate(s.started_at)} · событий: {s.events.length}</span></summary>
		{#if !s.events.length}<p class="small muted">Пока ничего.</p>{/if}
		{#each byDay(s.events) as d}
			<p class="day">{d.day}</p>
			<ul class="ev">
				{#each d.events as e}
					<li class={e.type}>
						<span class="t">{timeOf(e.at)}</span>
						<span class="i">{ICON[e.type] ?? '•'}</span>
						<span class="x">
							{e.text}
							{#each e.details ?? [] as line}<small>{line}</small>{/each}
						</span>
					</li>
				{/each}
			</ul>
		{/each}
	</details>
{/each}

{#if data.runs.length > 1}
	<h2>Все практики</h2>
	<ul>
		{#each data.runs as r}
			<li>
				{#if r.id === data.run.id}<b>№{r.number}</b>{:else}<a href="/practice?run={r.id}">№{r.number}</a>{/if}
				· {fmtDate(r.started_at)}{r.ended_at ? ` — ${fmtDate(r.ended_at)}, дошли до этапа ${r.final_stage}` : ' — текущая'}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.route {
		margin: 8px 0 0;
		padding-left: 22px;
		line-height: 1.7;
	}
	.route .now {
		font-weight: 600;
		color: var(--accent);
	}
	.route .later {
		opacity: 0.55;
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px;
		margin: 12px 0;
	}
	.stats div {
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 8px 4px;
		text-align: center;
	}
	.stats b {
		display: block;
		font-size: 1.2rem;
	}
	.stats span {
		font-size: 0.75rem;
		opacity: 0.7;
	}
	summary {
		cursor: pointer;
	}
	.day {
		margin: 12px 0 4px;
		font-size: 0.85rem;
		font-weight: 600;
		opacity: 0.75;
	}
	.ev {
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.ev li {
		display: flex;
		gap: 8px;
		padding: 4px 0;
		font-size: 0.92rem;
		border-bottom: 1px dashed var(--line);
	}
	.t {
		opacity: 0.55;
		font-size: 0.8rem;
		min-width: 3em;
		padding-top: 2px;
	}
	.i {
		width: 1.2em;
		text-align: center;
	}
	.x {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.x small {
		display: block;
		opacity: 0.7;
	}
	.review .x,
	.experiment .x {
		font-weight: 500;
	}
</style>
