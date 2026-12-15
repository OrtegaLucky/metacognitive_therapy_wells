<script>
	import { enhance } from '$app/forms';
	import { fmtDate } from '$lib/labels.js';

	let { data, form } = $props();
	const p = $derived(data.plan ?? {});
	const hasPlan = $derived(Boolean(p.triggers || p.steps || p.warning_signs || p.old_way || p.new_way));
	const hasTriggerCard = $derived(Boolean(p.steps || p.triggers || p.warning_signs));
	const hasCompareCard = $derived(Boolean(p.old_way || p.new_way));

	let editing = $state(false);
	let justSaved = $state(false);

	const STEPS_HINT =
		'1. Замечаю: это мысль-триггер, а не задача.\n2. Не спорю с ней и не прокручиваю: «подумаю об этом вечером».\n3. Если есть конкретный шаг — делаю его, если нет — откладываю до времени для беспокойства.\n4. Возвращаюсь к тому, чем был занят.';
</script>

{#if hasPlan && !editing}
	<p class="lead">Короткая памятка — чтобы прочитать за минуту, когда трудно.</p>

	{#if justSaved || form?.saved}
		<p class="done small">План сохранён.</p>
	{/if}

	{#if hasTriggerCard}
		<section class="card memo">
			<h2 class="sec-h">На случай триггера</h2>
			{#if p.steps}
				<div class="block main-block">
					<div class="k">Что я делаю</div>
					<div class="v main-v">{p.steps}</div>
				</div>
			{/if}
			{#if p.triggers}
				<div class="block">
					<div class="k">Мои типичные триггеры</div>
					<div class="v">{p.triggers}</div>
				</div>
			{/if}
			{#if p.warning_signs}
				<div class="block">
					<div class="k">Признаки, что снова вовлекаюсь</div>
					<div class="v">{p.warning_signs}</div>
				</div>
			{/if}
		</section>
	{/if}

	{#if hasCompareCard}
		<section class="card memo">
			<h2 class="sec-h">Старый способ → новый способ</h2>
			{#if p.old_way}
				<div class="block">
					<div class="k">Раньше</div>
					<div class="v muted">{p.old_way}</div>
				</div>
			{/if}
			{#if p.new_way}
				<div class="block main-block">
					<div class="k">Теперь</div>
					<div class="v">{p.new_way}</div>
				</div>
			{/if}
		</section>
	{/if}

	{#if data.evidence?.length}
		<section class="card memo">
			<h2 class="sec-h">Мои доказательства из опытов</h2>
			{#each data.evidence as ev (ev.id)}
				<div class="block">
					<div class="k">
						{ev.kindLabel}{#if ev.belief_text} · «{ev.belief_text}»{/if}{#if ev.belief_before_percent != null && ev.belief_after_percent != null} ({ev.belief_before_percent}% → {ev.belief_after_percent}%){/if}
					</div>
					<div class="v">{ev.conclusion}</div>
				</div>
			{/each}
		</section>
	{/if}

	<div class="actions">
		<button
			type="button"
			class="secondary"
			onclick={() => {
				justSaved = false;
				editing = true;
			}}
		>
			Изменить план
		</button>
		{#if p.updated_at}
			<span class="small muted">Обновлён: {fmtDate(p.updated_at)}</span>
		{/if}
	</div>
{:else}
	<p class="lead">Ваш способ обходиться с беспокойством — коротко, чтобы прочитать за минуту, когда трудно.</p>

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
		<h2 style="margin-top: 0">На случай триггера</h2>
		<label for="triggers">Мои типичные триггеры</label>
		<textarea id="triggers" name="triggers">{p.triggers ?? data.hints.triggers}</textarea>

		<label for="steps">Что я делаю, когда замечаю триггер</label>
		<textarea id="steps" name="steps" style="min-height: 140px" placeholder={STEPS_HINT}>{p.steps ?? ''}</textarea>

		<label for="warning_signs">Признаки, что я снова вовлекаюсь в беспокойство</label>
		<textarea id="warning_signs" name="warning_signs" placeholder="Например: долго не могу уснуть, ищу в интернете, звоню проверить">{p.warning_signs ?? ''}</textarea>

		<h2>Старый способ → новый способ</h2>
		<p class="small muted">Этап 10. Что вы делали раньше и что делаете теперь — по пунктам.</p>
		<label for="old_way">Старый способ</label>
		<textarea id="old_way" name="old_way">{p.old_way ?? data.hints.old_way}</textarea>
		<label for="new_way">Новый способ</label>
		<textarea id="new_way" name="new_way" placeholder="Например: откладываю до времени для беспокойства; не ищу успокоения; делаю шаг, если он есть">{p.new_way ?? ''}</textarea>

		<div class="edit-foot">
			<button type="submit" class="big">Сохранить</button>
			{#if hasPlan}
				<button type="button" class="link small" onclick={() => (editing = false)}>Отмена</button>
			{/if}
		</div>
		{#if form?.saved}<p class="done">Сохранено.</p>{/if}
	</form>
{/if}

<style>
	.sec-h {
		margin: 0 0 12px;
	}
	.memo {
		display: grid;
		gap: 14px;
	}
	.block {
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.memo > .sec-h + .block {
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
		font-size: 1rem;
	}
	.main-v {
		font-size: 1.06rem;
		line-height: 1.6;
	}
	.actions {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 14px;
	}
	.edit-foot {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: 16px;
	}
</style>
