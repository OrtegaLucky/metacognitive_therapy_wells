<script>
	import { gad7Level, fmtDate } from '$lib/labels.js';
	import Gad7Steps from '$lib/Gad7Steps.svelte';

	let { data, form } = $props();
	let taking = $state(false);

	const last = $derived(data.results[0] ?? null);
	// Последние 8 замеров в хронологическом порядке — для наглядной динамики
	const trend = $derived(data.results.slice(0, 8).reverse());
</script>

{#if taking}
	{#if form?.error}<p class="error">{form.error}</p>{/if}
	<Gad7Steps oncancel={() => (taking = false)} ondone={() => (taking = false)} />
{:else}
	{#if last}
		<section class="card summary">
			<div class="muted small">Последний результат · {fmtDate(last.taken_at)}</div>
			<div class="score">{last.total} <span class="of">из 21</span></div>
			<div class="level">{gad7Level(last.total)}</div>
			{#if trend.length >= 2}
				<div class="bars" aria-label="Динамика последних замеров">
					{#each trend as r (r.id)}
						<div class="bar-col" title="{fmtDate(r.taken_at)}: {r.total} из 21">
							<div class="bar-track">
								<div class="bar" style="height: {Math.max(10, Math.round((r.total / 21) * 100))}%"></div>
							</div>
							<span class="bar-val">{r.total}</span>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	{:else}
		<p class="lead">7 коротких вопросов о самочувствии за последние 2 недели — занимает около минуты.</p>
	{/if}

	<button type="button" class="big" onclick={() => (taking = true)}>
		{last ? 'Пройти GAD-7 ещё раз' : 'Пройти GAD-7'}
	</button>

	{#if data.results.length}
		<details class="history">
			<summary>Все результаты · {data.results.length}</summary>
			<table>
				<thead><tr><th>Дата</th><th>Баллы</th><th>Уровень</th></tr></thead>
				<tbody>
					{#each data.results as r (r.id)}
						<tr><td>{fmtDate(r.taken_at)}</td><td>{r.total} из 21</td><td>{gad7Level(r.total)}</td></tr>
					{/each}
				</tbody>
			</table>
		</details>
	{/if}

	<p class="small muted">Шкала показывает динамику раз в неделю и не является диагнозом.</p>
{/if}

<style>
	.summary {
		text-align: center;
		padding: 20px 16px;
	}
	.score {
		font-size: 38px;
		font-weight: 600;
		color: var(--accent);
		line-height: 1.15;
		margin-top: 8px;
	}
	.of {
		font-size: 18px;
		font-weight: 400;
		color: var(--muted);
	}
	.level {
		font-size: 16px;
		margin-top: 4px;
	}
	.bars {
		display: flex;
		justify-content: center;
		align-items: flex-end;
		gap: 10px;
		margin-top: 18px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}
	.bar-col {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		min-width: 24px;
	}
	.bar-track {
		width: 14px;
		height: 54px;
		border-radius: 99px;
		background: var(--line);
		display: flex;
		align-items: flex-end;
		overflow: hidden;
	}
	.bar {
		width: 100%;
		border-radius: 99px;
		background: var(--accent);
	}
	.bar-val {
		font-size: 12px;
		color: var(--muted);
	}
	.history {
		margin-top: 18px;
	}
</style>
