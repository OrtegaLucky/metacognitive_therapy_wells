<!--
	Переключатель скорости речи (как в YouTube: 0,75× … 1,25×) прямо рядом с аватаром.
	Выбор сохраняется в localStorage (talk.rate) и сразу применяется к звучащей речи.
-->
<script>
	import { SPEECH_RATES, speechSettings, setSpeechRate, fmtRate } from './speech.svelte.js';

	let { overlay = false, align = 'left' } = $props();
	let open = $state(false);
	let wrap = $state();

	function pick(r) {
		setSpeechRate(r);
		open = false;
	}

	function onDocClick(e) {
		if (open && wrap && !wrap.contains(e.target)) open = false;
	}
</script>

<svelte:window onclick={onDocClick} />

<div class="spd" bind:this={wrap}>
	<button
		type="button"
		class="btn-spd"
		class:ov={overlay}
		class:custom={speechSettings.rate !== 1}
		aria-label="Скорость речи"
		aria-expanded={open}
		onclick={() => (open = !open)}
	>
		{fmtRate(speechSettings.rate)}
	</button>
	{#if open}
		<div class="menu" class:right={align === 'right'} role="menu" aria-label="Выбор скорости речи">
			{#each SPEECH_RATES as r}
				<button type="button" role="menuitemradio" aria-checked={speechSettings.rate === r} class:on={speechSettings.rate === r} onclick={() => pick(r)}>
					{fmtRate(r)}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.spd {
		position: relative;
		display: inline-block;
	}
	.btn-spd {
		border: 1px solid var(--line);
		color: var(--muted);
		font-weight: 500;
		font-size: 14px;
		padding: 4px 10px;
		border-radius: 14px;
		min-width: 48px;
	}
	.btn-spd.ov {
		border: none;
		padding: 6px 11px;
		border-radius: 18px;
		background: var(--panel);
		color: var(--text);
	}
	.btn-spd.custom {
		color: var(--accent);
		border-color: var(--accent);
	}
	.btn-spd.ov.custom {
		border: 1px solid var(--accent);
	}
	.menu {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		z-index: 40;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 84px;
		padding: 4px;
		border-radius: 14px;
		background: var(--panel);
		border: 1px solid var(--line);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.45);
	}
	.menu.right {
		left: auto;
		right: 0;
	}
	.menu button {
		border: none;
		border-radius: 10px;
		padding: 7px 12px;
		font-size: 15px;
		color: var(--text);
		text-align: center;
		width: 100%;
	}
	.menu button.on {
		color: var(--accent);
		background: var(--accent-soft);
		font-weight: 600;
	}
</style>
