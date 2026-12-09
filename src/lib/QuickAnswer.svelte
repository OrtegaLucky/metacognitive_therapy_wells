<script>
	// Быстрый ответ на вопрос модели: шкала 0–10, да/нет или выбор из вариантов, число.
	// Модель описывает его полем form (src/lib/server/forms.js); ответ уходит обычной репликой.
	import { enhance } from '$app/forms';

	/** form — форма из последней реплики модели; hidden — скрытые поля (модель, вид, голос); submit — обработчик use:enhance */
	let { form, hidden = {}, submit } = $props();
	let picks = $state([]);
	let num = $state(null);
</script>

<form method="POST" action="?/say" use:enhance={submit} class="qa">
	{#each Object.entries(hidden) as [k, v] (k)}<input type="hidden" name={k} value={v} />{/each}
	<input type="hidden" name="form" value="1" />

	{#if form.type === 'scale'}
		<div class="nums">
			{#each Array.from({ length: 11 }, (_, i) => i) as i (i)}
				<button type="submit" name="scale" value={i} class="num">{i}</button>
			{/each}
		</div>
		<div class="ends small muted"><span>{form.low}</span><span>{form.high}</span></div>
	{:else if form.type === 'choice' && !form.multi}
		<div class="opts">
			{#each form.options as o (o)}<button type="submit" name="pick" value={o} class="opt">{o}</button>{/each}
		</div>
	{:else if form.type === 'choice'}
		<div class="checks">
			{#each form.options as o (o)}
				<label class="chk" class:on={picks.includes(o)}><input type="checkbox" name="pick" value={o} bind:group={picks} /> {o}</label>
			{/each}
		</div>
		<button type="submit" class="big" disabled={!picks.length}>Ответить</button>
	{:else if form.type === 'number'}
		<div class="numrow">
			<input type="number" name="number" inputmode="numeric" min={form.min} max={form.max} step="1" bind:value={num} placeholder={form.unit || 'число'} aria-label={form.unit || 'Число'} />
			<button type="submit" disabled={num === null || num === '' || num < form.min || num > form.max}>Ответить</button>
		</div>
	{/if}
</form>

<style>
	.qa {
		margin: 8px 0 4px;
	}
	.nums {
		display: grid;
		grid-template-columns: repeat(11, 1fr);
		gap: 4px;
	}
	.num {
		padding: 10px 0;
		min-width: 0;
		font-weight: 600;
	}
	.ends {
		display: flex;
		justify-content: space-between;
		margin-top: 4px;
	}
	.opts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.opt {
		flex: 1 1 auto;
		min-width: 30%;
		font-weight: 600;
	}
	.checks {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: 10px;
	}
	.chk {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.chk.on {
		border-color: var(--accent, currentColor);
	}
	.chk input {
		width: auto;
		margin: 0;
	}
	.numrow {
		display: flex;
		gap: 8px;
		align-items: stretch;
	}
	.numrow input {
		flex: 1;
		margin: 0;
	}
</style>
