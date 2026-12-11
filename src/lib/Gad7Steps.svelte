<script>
	// Пошаговая шкала GAD-7: один вопрос на экран, 4 крупные кнопки (общий компонент для /scales и /finish).
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import Icon from '$lib/Icon.svelte';
	import { GAD7_QUESTIONS, GAD7_OPTIONS } from '$lib/labels.js';

	let {
		action = '',
		questions = GAD7_QUESTIONS,
		options = GAD7_OPTIONS,
		oncancel = null,
		ondone = null
	} = $props();

	let q = $state(0);
	let answers = $state([]);
	let gadForm = $state();
	let submitting = $state(false);

	async function answer(v) {
		if (submitting) return;
		answers[q] = v;
		if (q < questions.length - 1) q++;
		else {
			submitting = true;
			await tick();
			gadForm?.requestSubmit();
		}
	}
</script>

<form
	method="POST"
	action={action || undefined}
	bind:this={gadForm}
	use:enhance={() => {
		submitting = true;
		return async ({ result, update }) => {
			await update({ reset: false });
			submitting = false;
			if (result.type === 'redirect' || result.type === 'success') ondone?.();
		};
	}}
>
	{#each answers as a, i}<input type="hidden" name="q{i}" value={a} />{/each}
	{#key q}
		<div class="appear">
			<div class="progress" aria-hidden="true">
				{#each questions as _, i}<span class:on={i <= q}></span>{/each}
			</div>
			<div class="muted small" style="margin-top: 10px">
				Вопрос {q + 1} из {questions.length} · за последние 2 недели
			</div>
			<div class="qq">{questions[q]}</div>
			<div class="opts">
				{#each options as o, v}
					<button
						type="button"
						class="big secondary opt"
						class:sel={answers[q] === v}
						disabled={submitting}
						onclick={() => answer(v)}
					>
						{o}
					</button>
				{/each}
			</div>
			<div class="foot">
				{#if q > 0}
					<button type="button" class="link small back" disabled={submitting} onclick={() => q--}>
						<Icon name="chevron-left" size={18} />назад
					</button>
				{:else if oncancel}
					<button type="button" class="link small back" disabled={submitting} onclick={oncancel}>
						<Icon name="chevron-left" size={18} />отмена
					</button>
				{/if}
			</div>
		</div>
	{/key}
</form>

<style>
	.progress {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 5px;
		margin-top: 6px;
	}
	.progress span {
		height: 4px;
		border-radius: 99px;
		background: var(--line);
		transition: background 0.2s;
	}
	.progress span.on {
		background: var(--accent);
	}
	.qq {
		font-size: 21px;
		font-weight: 500;
		line-height: 1.4;
		margin: 14px 0 22px;
		min-height: 88px;
	}
	.opts {
		display: grid;
		gap: 12px;
	}
	.opt {
		color: var(--text);
		font-weight: 400;
	}
	.opt.sel {
		border-color: var(--accent);
		color: var(--accent);
	}
	.foot {
		min-height: 36px;
		margin-top: 16px;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
</style>
