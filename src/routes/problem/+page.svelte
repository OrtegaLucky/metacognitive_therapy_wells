<script>
	import { enhance } from '$app/forms';
	import { fmtDate } from '$lib/labels.js';

	let { data, form } = $props();
	let actionable = $state('');
	let closingId = $state(null);
</script>

<p class="lead">Есть конкретный шаг — это задача, делайте. Нет, только «а что если…» — это беспокойство, отложите до времени для беспокойства.</p>

<form
	method="POST"
	action="?/add"
	class="card"
	use:enhance={() =>
		async ({ update }) => {
			await update();
			actionable = '';
		}}
>
	<label for="worry" style="margin-top: 0">О чём беспокоюсь</label>
	<textarea id="worry" name="worry" placeholder="Например: а вдруг проблема с машиной выльется в аварию">{form?.worry ?? ''}</textarea>

	<p><b>Можно ли в ближайшие сутки сделать что-то конкретное?</b></p>
	<label class="inline"><input type="radio" name="actionable" value="yes" bind:group={actionable} /> Да, есть конкретный шаг</label>
	<label class="inline"><input type="radio" name="actionable" value="no" bind:group={actionable} /> Нет — только думать и прокручивать</label>

	{#if actionable === 'yes'}
		<label for="step">Первый шаг — что именно сделаю</label>
		<input id="step" name="step" type="text" placeholder="Например: записаться в сервис на пятницу" />
		<label for="when">Когда</label>
		<input id="when" name="when" type="text" placeholder="Например: сегодня до 18:00" />
		<p class="small muted">Сделайте шаг — и дальше мысль можно не прокручивать: всё, что можно было сделать, сделано.</p>
	{:else if actionable === 'no'}
		<p class="small muted">
			Это беспокойство, а не задача. Прокручивание здесь ничего не даст — отложите его до времени для беспокойства и вернитесь к делам.
		</p>
	{/if}

	{#if form?.error}<p class="error">{form.error}</p>{/if}
	<p style="margin-bottom: 0"><button type="submit" class="big">Записать</button></p>
	{#if form?.added === 'yes'}<p class="done">Шаг записан — он ниже, в списке дел.</p>{/if}
	{#if form?.added === 'no'}<p class="done">Записано. Отложите до времени для беспокойства.</p>{/if}
</form>

{#if data.open.length}
	<h2>Открытые шаги · {data.open.length}</h2>
	{#each data.open as i (i.id)}
		<div class="card">
			<p class="small muted" style="margin: 0 0 6px">{fmtDate(i.created_at)} · «{i.worry}»</p>
			<p style="margin: 0 0 10px"><b>{i.step}</b>{#if i.when} <span class="muted">— {i.when}</span>{/if}</p>
			{#if closingId === i.id}
				<form
					method="POST"
					action="?/done"
					use:enhance={() =>
						async ({ update }) => {
							await update();
							closingId = null;
						}}
				>
					<input type="hidden" name="id" value={i.id} />
					<input name="result" type="text" placeholder="Что получилось (по желанию)" />
					<div class="row" style="margin-top: 8px">
						<button type="submit" class="secondary">Подтвердить</button>
						<button type="button" class="link small" onclick={() => (closingId = null)}>Отмена</button>
					</div>
				</form>
			{:else}
				<button type="button" class="secondary" onclick={() => (closingId = i.id)}>Сделал</button>
			{/if}
		</div>
	{/each}
{/if}

{#if data.history.length}
	<details class="history">
		<summary>Раньше · {data.history.length}</summary>
		{#each data.history as i (i.id)}
			<div class="card small">
				<span class="muted">{fmtDate(i.created_at)}</span> · «{i.worry}» —
				{#if i.actionable}шаг: {i.step} ✓{#if i.result} ({i.result}){/if}{:else}беспокойство, отложил{/if}
			</div>
		{/each}
	</details>
{/if}
