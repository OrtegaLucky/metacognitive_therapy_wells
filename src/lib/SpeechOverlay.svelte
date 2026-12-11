<!--
	Лицо и субтитры поверх любого экрана, пока звучит голос (speech.svelte.js).
	Экраны утра и итога дня рисуют лицо сами и сюда не попадают (createVoice({ show: false })).
-->
<script>
	import { speech, spokenChars } from './speech.svelte.js';
	import Face from './Face.svelte';
	import Subtitles from './Subtitles.svelte';
	import SpeedControl from './SpeedControl.svelte';
	import Icon from './Icon.svelte';

	let { avatar3d = false } = $props();
	let pos = $state(0);
	$effect(() => {
		if (!speech.active) return;
		let raf = 0;
		const loop = () => {
			pos = spokenChars();
			raf = requestAnimationFrame(loop);
		};
		loop();
		return () => cancelAnimationFrame(raf);
	});
</script>

{#if speech.active}
	<div class="ov appear-one" role="region" aria-label="Голос">
		<div class="spd-ov"><SpeedControl overlay /></div>
		<button type="button" class="x" aria-label="Остановить" onclick={() => speech.stop?.()}><Icon name="x" /></button>
		<Face {avatar3d} level={speech.level} shapes={speech.shapes} mode="speaking" height={220} />
		<div class="sub"><Subtitles text={speech.text} {pos} size={18} /></div>
	</div>
{/if}

<style>
	.ov {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		z-index: 35;
		max-width: 760px;
		margin: 0 auto;
		background: var(--bg);
		padding: calc(env(safe-area-inset-top, 0px) + 12px) 16px 16px;
		border-radius: 0 0 24px 24px;
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.45);
	}
	.spd-ov {
		position: absolute;
		top: calc(env(safe-area-inset-top, 0px) + 20px);
		left: 24px;
		z-index: 2;
	}
	.x {
		position: absolute;
		top: calc(env(safe-area-inset-top, 0px) + 20px);
		right: 24px;
		z-index: 2;
		border: none;
		padding: 6px;
		color: var(--icon);
		background: var(--panel);
		border-radius: 18px;
	}
	.sub {
		margin-top: 12px;
	}
</style>
