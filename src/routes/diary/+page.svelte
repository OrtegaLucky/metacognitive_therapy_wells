<script>
	import { JOURNAL_KINDS, EXERCISES, fmtDate } from '$lib/labels.js';

	let { data, form } = $props();
	// Если пришли по ссылке ?new=…, фокусируемся только на форме записи
	const focusAdd = $derived(data.addOpen);
	const addOpen = $derived(!!form?.error || data.addOpen);
	const hasFilter = $derived(Boolean(data.filter.kind || data.filter.stage));

	let kind = $state('');
	$effect(() => {
		kind = data.newKind;
	});

	function summary(e) {
		const p = e.payload;
		const parts = [];
		if (e.kind === 'trigger') parts.push(p.postponed ? 'отложил' : 'не получилось отложить');
		if (e.kind === 'worry_window') {
			parts.push(p.wanted_to_worry ? 'захотелось беспокоиться' : 'желания не было');
			if (p.minutes_used != null) parts.push(`${p.minutes_used} мин`);
		}
		if (e.kind === 'att' && p.exercise) parts.push(EXERCISES[p.exercise]?.label ?? p.exercise);
		if (e.kind === 'att' && p.minutes != null) parts.push(`${p.minutes} мин`);
		if (e.kind === 'problem') parts.push(`«${p.worry}» — ${p.actionable ? 'шаг: ' + p.step + (p.done ? ' ✓' : '') : 'беспокойство, отложил'}`);
		return parts.join(', ');
	}
</script>

{#if data.added}<p class="done">Записано.</p>{/if}

{#if focusAdd}
	<div class="card">
		<form method="POST" action="?/add">
			<input type="hidden" name="back" value={data.back} />
			<label for="kind" style="margin-top: 0">Что записать</label>
			<select id="kind" name="kind" bind:value={kind}>
				{#each data.enabled as k}<option value={k}>{JOURNAL_KINDS[k]}</option>{/each}
			</select>

			{#if kind === 'trigger'}
				<p class="q-lbl">Получилось отложить беспокойство на вечер?</p>
				<label class="inline"><input type="radio" name="postponed" value="yes" checked /> Да</label>
				<label class="inline"><input type="radio" name="postponed" value="no" /> Нет</label>
			{:else if kind === 'worry_window'}
				<p class="q-lbl">Захотелось ли вечером беспокоиться?</p>
				<label class="inline"><input type="radio" name="wanted_to_worry" value="yes" /> Да</label>
				<label class="inline"><input type="radio" name="wanted_to_worry" value="no" checked /> Нет</label>
				<label for="minutes_used">Сколько минут потратили</label>
				<input id="minutes_used" name="minutes_used" type="number" min="0" max="120" class="short" inputmode="numeric" />
			{:else if kind === 'att'}
				<label for="minutes">Сколько минут</label>
				<input id="minutes" name="minutes" type="number" min="0" max="120" value="12" class="short" inputmode="numeric" />
			{/if}

			{#if kind !== 'att'}
				<label for="note">{kind === 'trigger' ? 'Какая мысль (коротко, по желанию)' : 'Заметка'}</label>
				<textarea id="note" name="note" required={kind === 'free'}></textarea>
			{/if}

			{#if form?.error}<p class="error">{form.error}</p>{/if}
			<p style="margin-bottom: 0"><button type="submit" class="big">Сохранить</button></p>
		</form>
	</div>
	<p class="small muted"><a href="/diary">Показать всю ленту ›</a></p>
{:else}
	<p class="lead">Всё, что вы отмечали в приложении, по дням. Запись вручную — если забыли отметить вовремя.</p>

	<details class="card add" open={addOpen}>
		<summary>+ Записать вручную</summary>
		<form method="POST" action="?/add">
			<input type="hidden" name="back" value={data.back} />
			<label for="kind">Что записать</label>
			<select id="kind" name="kind" bind:value={kind}>
				{#each data.enabled as k}<option value={k}>{JOURNAL_KINDS[k]}</option>{/each}
			</select>

			{#if kind === 'trigger'}
				<p class="q-lbl">Получилось отложить беспокойство на вечер?</p>
				<label class="inline"><input type="radio" name="postponed" value="yes" checked /> Да</label>
				<label class="inline"><input type="radio" name="postponed" value="no" /> Нет</label>
			{:else if kind === 'worry_window'}
				<p class="q-lbl">Захотелось ли вечером беспокоиться?</p>
				<label class="inline"><input type="radio" name="wanted_to_worry" value="yes" /> Да</label>
				<label class="inline"><input type="radio" name="wanted_to_worry" value="no" checked /> Нет</label>
				<label for="minutes_used">Сколько минут потратили</label>
				<input id="minutes_used" name="minutes_used" type="number" min="0" max="120" class="short" inputmode="numeric" />
			{:else if kind === 'att'}
				<label for="minutes">Сколько минут</label>
				<input id="minutes" name="minutes" type="number" min="0" max="120" value="12" class="short" inputmode="numeric" />
			{/if}

			{#if kind !== 'att'}
				<label for="note">{kind === 'trigger' ? 'Какая мысль (коротко, по желанию)' : 'Заметка'}</label>
				<textarea id="note" name="note" required={kind === 'free'}></textarea>
			{/if}

			{#if form?.error}<p class="error">{form.error}</p>{/if}
			<p style="margin-bottom: 0"><button type="submit" class="big">Сохранить</button></p>
		</form>
	</details>

	<details class="filters" open={hasFilter}>
		<summary class="small muted">
			Фильтр{#if data.filter.kind} · {JOURNAL_KINDS[data.filter.kind]}{/if}{#if data.filter.stage} · этап {data.filter.stage}{/if}
		</summary>
		<form method="GET" class="row" style="margin-top: 8px">
			<select name="kind" style="flex: 1">
				<option value="">Все типы</option>
				{#each Object.entries(JOURNAL_KINDS) as [k, label]}
					<option value={k} selected={data.filter.kind === k}>{label}</option>
				{/each}
			</select>
			<input name="stage" type="number" min="1" max="11" placeholder="Этап" class="short" value={data.filter.stage ?? ''} />
			<button type="submit" class="secondary">Показать</button>
			{#if hasFilter}<a class="small muted" href="/diary">сбросить</a>{/if}
		</form>
	</details>

	{#each data.entries as e (e.id)}
		<div class="card">
			<div class="entry-top">
				<div class="row small muted">
					<span>{fmtDate(e.created_at)}</span>
					<span>· этап {e.stage}</span>
					<span>· {JOURNAL_KINDS[e.kind]}</span>
				</div>
				<details class="del-menu">
					<summary class="small muted" aria-label="Действия">···</summary>
					<form method="POST" action="?/delete" onsubmit={(e) => confirm('Удалить эту запись?') || e.preventDefault()}>
						<input type="hidden" name="id" value={e.id} />
						<button type="submit" class="link small muted">удалить</button>
					</form>
				</details>
			</div>
			{#if summary(e)}<div>{summary(e)}</div>{/if}
			{#if e.payload.note}<div style="white-space: pre-wrap; margin-top: 4px">{e.payload.note}</div>{/if}
		</div>
	{:else}
		<p class="muted">Записей пока нет.</p>
	{/each}
{/if}

<style>
	.q-lbl {
		margin: 12px 0 4px;
		font-weight: 500;
	}
	.filters {
		margin: 12px 0;
	}
	.filters summary {
		cursor: pointer;
	}
	.entry-top {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 8px;
		margin-bottom: 4px;
	}
	.del-menu {
		text-align: right;
		flex-shrink: 0;
	}
	.del-menu summary {
		cursor: pointer;
		list-style: none;
		padding: 0 4px;
	}
	.del-menu summary::-webkit-details-marker {
		display: none;
	}
	.del-menu form {
		margin: 4px 0 0;
	}
</style>
