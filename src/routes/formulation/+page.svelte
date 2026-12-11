<script>
	import { enhance } from '$app/forms';
	import { COPING, fmtDate } from '$lib/labels.js';

	let { data, form } = $props();
	const f = $derived(data.f ?? {});
	const copingLabels = $derived(
		(data.coping?.checked ?? []).map((id) => COPING.find((c) => c.id === id)?.label).filter(Boolean)
	);
	const hasCoping = $derived(Boolean(copingLabels.length || data.coping?.other));
	const hasFormulation = $derived(
		Boolean(f.trigger_examples || f.worry_chain || f.type2_worry || hasCoping)
	);

	let editing = $state(false);
	let justSaved = $state(false);
</script>

{#if hasFormulation && !editing}
	<p class="lead">Карта вашего беспокойства — как оно запускается, развивается и чем поддерживается.</p>

	{#if justSaved || form?.saved}
		<p class="done small">Схема сохранена.</p>
	{/if}

	<section class="card memo">
		{#if f.trigger_examples}
			<div class="block">
				<div class="k">1. Что запускает беспокойство</div>
				<div class="v">{f.trigger_examples}</div>
			</div>
		{/if}
		{#if f.worry_chain}
			<div class="block">
				<div class="k">2. Как разворачивается</div>
				<div class="v">{f.worry_chain}</div>
			</div>
		{/if}
		{#if f.type2_worry}
			<div class="block">
				<div class="k">3. Что пугает в самом беспокойстве</div>
				<div class="v">{f.type2_worry}</div>
			</div>
		{/if}
		{#if hasCoping}
			<div class="block">
				<div class="k">4. Что делаю, чтобы справиться</div>
				{#if copingLabels.length}
					<ul class="coping-list">
						{#each copingLabels as label}<li>{label}</li>{/each}
					</ul>
				{/if}
				{#if data.coping.other}
					<div class="v" style="margin-top: {copingLabels.length ? 6 : 0}px">{data.coping.other}</div>
				{/if}
			</div>
		{/if}
	</section>

	<div class="actions">
		<button
			type="button"
			class="secondary"
			onclick={() => {
				justSaved = false;
				editing = true;
			}}
		>
			Изменить схему
		</button>
		<a href="/talk" class="link small">Обновить в разговоре ›</a>
	</div>

	{#if f.updated_at}<p class="small muted">Обновлено: {fmtDate(f.updated_at)}</p>{/if}
	<p class="small muted">Убеждения из пунктов 3 и 4 — в разделе <a href="/beliefs">«Убеждения»</a>.</p>
{:else}
	<p class="lead">
		Карта вашего беспокойства по недавнему случаю. Проще заполнить через <a href="/talk">разговор о схеме</a>, а здесь поправить.
	</p>

	<form
		method="POST"
		class="card"
		use:enhance={() =>
			async ({ result, update }) => {
				await update({ reset: false });
				if (result.type === 'success') {
					editing = false;
					justSaved = true;
				}
			}}
	>
		<label for="trigger_examples">1. Что обычно запускает беспокойство?</label>
		<p class="small muted">Мысли «а вдруг…», ситуации, новости, ощущения в теле.</p>
		<textarea id="trigger_examples" name="trigger_examples">{f.trigger_examples ?? ''}</textarea>

		<label for="worry_chain">2. Как разворачивается беспокойство?</label>
		<p class="small muted">О чём думаете дальше, какие варианты прокручиваете, сколько это длится.</p>
		<textarea id="worry_chain" name="worry_chain">{f.worry_chain ?? ''}</textarea>

		<label for="type2_worry">3. Что пугает в самом беспокойстве?</label>
		<p class="small muted">Например: «не смогу остановиться», «это вредно», «я так сойду с ума».</p>
		<textarea id="type2_worry" name="type2_worry">{f.type2_worry ?? ''}</textarea>

		<label>4. Что вы делаете, чтобы справиться?</label>
		{#each COPING as c}
			<label class="inline" style="display: flex">
				<input type="checkbox" name="coping" value={c.id} checked={data.coping.checked?.includes(c.id)} />
				{c.label}
			</label>
		{/each}
		<label for="coping_other">Другое</label>
		<textarea id="coping_other" name="coping_other" style="min-height: 60px">{data.coping.other ?? ''}</textarea>

		<div class="edit-foot">
			<button type="submit" class="big">Сохранить</button>
			{#if hasFormulation}
				<button type="button" class="link small" onclick={() => (editing = false)}>Отмена</button>
			{/if}
		</div>
		{#if form?.saved}<p class="done">Сохранено.</p>{/if}
		{#if f.updated_at}<p class="small muted">Обновлено: {fmtDate(f.updated_at)}</p>{/if}
	</form>

	<p class="small muted">Дальше — выпишите <a href="/beliefs">убеждения о беспокойстве</a>, которые видны в пункте 3 и 4.</p>
{/if}

<style>
	.memo {
		display: grid;
		gap: 14px;
	}
	.block {
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.block:first-child {
		padding-top: 0;
		border-top: none;
	}
	.k {
		font-size: 0.85rem;
		color: var(--muted);
		margin-bottom: 4px;
	}
	.v {
		white-space: pre-line;
		line-height: 1.55;
	}
	.coping-list {
		margin: 2px 0 0;
		padding-left: 18px;
		line-height: 1.55;
	}
	.actions {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 14px;
	}
	.edit-foot {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: 16px;
	}
</style>
