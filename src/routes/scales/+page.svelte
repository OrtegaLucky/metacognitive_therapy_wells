<script>
	import { GAD7_QUESTIONS, GAD7_OPTIONS, gad7Level, fmtDate } from '$lib/labels.js';

	let { data, form } = $props();
</script>

<h1>GAD-7</h1>
<p class="lead">Раз в неделю: как часто за последние 2 недели вас беспокоило следующее.</p>
{#if data.results.length}
	{@const last = data.results[0]}
	<p class="small">Последний раз: <b>{last.total} из 21</b> — {gad7Level(last.total)}, {fmtDate(last.taken_at)}.</p>
{/if}

<form method="POST" class="card">
	{#each GAD7_QUESTIONS as q, i}
		<fieldset style="border: none; padding: 0; margin: 0 0 14px">
			<legend><b>{i + 1}.</b> {q}</legend>
			{#each GAD7_OPTIONS as opt, v}
				<label class="inline"><input type="radio" name="q{i}" value={v} required /> {opt}</label>
			{/each}
		</fieldset>
	{/each}
	{#if form?.error}<p class="error">{form.error}</p>{/if}
	<button type="submit" class="big">Сохранить результат</button>
</form>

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
<p class="small muted">Шкала показывает динамику и не является диагнозом.</p>
