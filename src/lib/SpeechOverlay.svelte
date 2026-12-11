<!--
	Лицо и субтитры поверх экрана, пока звучит голос (speech.svelte.js).
	В обычном режиме прослушивания (speech.full = true) открывается на весь экран — без дубля текста под ним и без нижнего меню:
	только скорость речи, аватар, текущий подзаголовок, просторные субтитры, прогресс и кнопка «Остановить».
	В компактном режиме (speech.full = false — для экранов с интерактивными кнопками/таймером) — верхняя шторка.
	Экраны со своим лицом (утро и итог дня) передают show: false и сюда не попадают.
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
		if (!speech.active || speech.paused) return;
		let raf = 0;
		const loop = () => {
			pos = spokenChars();
			raf = requestAnimationFrame(loop);
		};
		loop();
		return () => cancelAnimationFrame(raf);
	});

	$effect(() => {
		if (!speech.active || !speech.full) return;
		const prev = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = prev;
		};
	});

	const progressPct = $derived(speech.count > 1 ? Math.round(((speech.index + 1) / speech.count) * 100) : 0);
</script>

{#if speech.active}
	{#if speech.full}
		<div class="full appear-one" role="dialog" aria-modal="true" aria-label="Прослушивание">
			<div class="inner">
				<div class="top">
					<SpeedControl overlay />
					<span class="title muted">{speech.title}</span>
					<button type="button" class="close" aria-label="Остановить" onclick={() => speech.stop?.()}><Icon name="x" size={22} /></button>
				</div>

				<div class="face-wrap">
					<Face {avatar3d} level={speech.level} shapes={speech.shapes} mode={speech.paused ? 'idle' : 'speaking'} height={250} />
				</div>

				{#if speech.heading && speech.kind !== 'heading'}
					<div class="section">{speech.heading}</div>
				{/if}

				<div class="sub-full" class:is-head={speech.kind === 'heading'}>
					<Subtitles text={speech.text} {pos} lines={6} size={speech.kind === 'heading' ? 22 : 19} />
				</div>

				<div class="foot">
					{#if speech.count > 1}
						<div class="prog" aria-label={`Часть ${speech.index + 1} из ${speech.count}`}>
							<span style="width: {progressPct}%"></span>
						</div>
					{/if}
					<div class="actions" class:single={!speech.togglePause}>
						{#if speech.togglePause}
							<button type="button" class="big" onclick={() => speech.togglePause?.()}>
								<Icon name={speech.paused ? 'player-play' : 'player-pause'} size={20} />{speech.paused ? 'Продолжить' : 'Пауза'}
							</button>
						{/if}
						<button type="button" class="big secondary" onclick={() => speech.stop?.()}>
							<Icon name="player-stop" size={20} />Остановить
						</button>
					</div>
				</div>
			</div>
		</div>
	{:else}
		<div class="ov appear-one" role="region" aria-label="Голос">
			<div class="spd-ov"><SpeedControl overlay /></div>
			<button type="button" class="x" aria-label="Остановить" onclick={() => speech.stop?.()}><Icon name="x" /></button>
			<Face {avatar3d} level={speech.level} shapes={speech.shapes} mode="speaking" height={220} />
			<div class="sub"><Subtitles text={speech.text} {pos} size={18} /></div>
		</div>
	{/if}
{/if}

<style>
	.full {
		position: fixed;
		inset: 0;
		z-index: 45;
		background: var(--bg);
	}
	.inner {
		max-width: 760px;
		height: 100%;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		padding: calc(env(safe-area-inset-top, 0px) + 12px) 16px calc(env(safe-area-inset-bottom, 0px) + 18px);
		gap: 12px;
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-shrink: 0;
	}
	.title {
		flex: 1;
		text-align: center;
		font-size: 15px;
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.close {
		border: none;
		padding: 6px;
		color: var(--icon);
		background: var(--panel);
		border-radius: 18px;
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
	}
	.face-wrap {
		flex-shrink: 0;
	}
	.section {
		flex-shrink: 0;
		color: var(--accent);
		font-size: 14px;
		font-weight: 500;
		letter-spacing: 0.01em;
		padding-top: 2px;
	}
	.sub-full {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		overflow: hidden;
	}
	.sub-full.is-head {
		font-weight: 500;
	}
	.foot {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding-top: 4px;
	}
	.prog {
		height: 3px;
		border-radius: 2px;
		background: var(--line);
		overflow: hidden;
	}
	.prog span {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 0.4s ease;
	}
	.actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}
	.actions.single {
		grid-template-columns: 1fr;
	}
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
