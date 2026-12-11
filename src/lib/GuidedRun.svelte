<script>
	// Пошаговый проход эксперимента с таймером (этапы 3–5).
	// Во время активного таймера открывается полноэкранный фокус-режим без лишних карточек, форм и нижней панели.
	// amplify_release: 2 минуты усиливаем беспокойство → отпускаем, засекаем, за сколько отпустило.
	// lose_control: 5–15 минут беспокоимся изо всех сил → отмечаем, случилось ли то, чего боялись.
	// В конце передаёт итог в карточку эксперимента (onFill или поля did/hap).
	import { onDestroy } from 'svelte';
	import { createVoice, sleep, readSpeaker } from '$lib/speak.js';
	import Face from '$lib/Face.svelte';
	import SpeedControl from '$lib/SpeedControl.svelte';
	import Icon from '$lib/Icon.svelte';

	let { kind, id, avatar3d = false, onFill } = $props();

	const PLAN = {
		amplify_release: {
			start: 'Вспомните, о чём вы обычно беспокоитесь. Две минуты специально беспокойтесь об этом как можно сильнее — прокручивайте, усиливайте.',
			push: ['Ещё сильнее. Представьте самое плохое.', 'Не сдерживайтесь — попробуйте разогнать беспокойство.', 'Продолжайте, сильнее.'],
			release: 'Достаточно. Теперь отпустите эти мысли: скажите себе «подумаю вечером» и переключитесь на то, что вокруг. Нажмите кнопку, когда беспокойство стихнет.'
		},
		lose_control: {
			start: 'Беспокойтесь изо всех сил. Попробуйте довести себя до того, чего боитесь: потерять контроль, сойти с ума, навредить себе беспокойством.',
			push: ['Сильнее. Попробуйте по-настоящему потерять контроль.', 'Не сдерживайтесь. Что происходит с вами на самом деле?', 'Продолжайте беспокоиться изо всех сил.'],
			release: null
		}
	};
	const plan = PLAN[kind];

	let step = $state('idle'); // idle | push | release | ask | done
	let minutes = $state(kind === 'lose_control' ? 10 : 2);
	let voiceOn = $state(true);
	let shown = $state('');
	let left = $state(0);
	let releaseSec = $state(0);
	let level = $state(0);
	let shapes = $state(null);
	let speaking = $state(false);
	let runId = 0;
	const voice = createVoice({
		show: false,
		onLevel: (v, sh) => {
			level = level * 0.4 + v * 0.6;
			shapes = sh;
		}
	});
	const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	const active = $derived(step === 'push' || step === 'release' || step === 'ask');
	const stepLabel = $derived(step === 'push' ? 'Усиливаем беспокойство' : step === 'release' ? 'Отпускаем мысли' : 'Что получилось?');

	$effect(() => {
		if (!active) return;
		const prev = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = prev;
		};
	});

	async function speak(text) {
		shown = text;
		if (!voiceOn) return;
		speaking = true;
		try {
			await voice.say(text, readSpeaker());
		} catch {
			voiceOn = false;
		} finally {
			speaking = false;
			level = 0;
			shapes = null;
		}
	}

	async function run() {
		voice.unlock();
		const my = ++runId;
		const live = () => my === runId;
		step = 'push';
		left = minutes * 60;
		await speak(plan.start);
		const end = Date.now() + minutes * 60_000;
		let nextPush = Date.now() + 40_000;
		for (let i = 0; live() && Date.now() < end; ) {
			left = Math.ceil((end - Date.now()) / 1000);
			if (Date.now() >= nextPush && end - Date.now() > 15_000) {
				await speak(plan.push[i++ % plan.push.length]);
				nextPush = Date.now() + 40_000;
			}
			await sleep(250);
		}
		if (!live()) return;
		left = 0;
		await voice.chime();
		if (plan.release) {
			step = 'release';
			releaseSec = 0;
			const t0 = Date.now();
			const tick = setInterval(() => (releaseSec = Math.round((Date.now() - t0) / 1000)), 500);
			speak(plan.release);
			while (live() && step === 'release' && Date.now() - t0 < 5 * 60_000) await sleep(250);
			clearInterval(tick);
			releaseSec = Math.round((Date.now() - t0) / 1000);
			if (!live()) return;
		}
		step = 'ask';
	}

	function fill(did, happened) {
		voice.stop();
		if (onFill) {
			onFill(did, happened);
		} else {
			const put = (fid, text) => {
				const el = document.getElementById(fid);
				if (!el) return;
				el.value = el.value.trim() ? el.value.trim() + '\n' + text : text;
				el.dispatchEvent(new Event('input', { bubbles: true }));
			};
			put('did' + id, did);
			put('hap' + id, happened);
		}
		step = 'done';
	}

	function answer(a) {
		if (kind === 'amplify_release') {
			const r = { yes: 'получилось', part: 'получилось частично', no: 'не получилось' }[a];
			fill(
				`${minutes} мин специально усиливал беспокойство, потом отпустил.`,
				`Отпустить ${r}; беспокойство стихло примерно за ${releaseSec < 60 ? releaseSec + ' с' : Math.round(releaseSec / 60) + ' мин'}.`
			);
		} else {
			const r = { no: 'Ничего из того, чего боялся, не случилось.', part: 'Было неприятно, но контроль я не потерял.', yes: 'Мне показалось, что я теряю контроль.' }[a];
			fill(`${minutes} мин беспокоился изо всех сил, пытаясь потерять контроль.`, r);
		}
	}

	function cancel() {
		runId++;
		voice.stop();
		speaking = false;
		level = 0;
		shapes = null;
		step = 'idle';
	}
	onDestroy(cancel);
</script>

{#if step === 'idle'}
	<div class="guided">
		<div class="row">
			{#if kind === 'lose_control'}
				<select bind:value={minutes} style="width: auto">
					<option value={5}>5 минут</option>
					<option value={10}>10 минут</option>
					<option value={15}>15 минут</option>
				</select>
			{/if}
			<label class="inline small"><input type="checkbox" bind:checked={voiceOn} /> голосом</label>
			<button type="button" onclick={run}>Пройти с таймером</button>
		</div>
	</div>
{:else if step === 'done'}
	<div class="guided">
		<p class="small done" style="margin: 0">Итог записан в поля ниже — проверьте и переходите к выводу.</p>
	</div>
{:else}
	<!-- Полноэкранный фокус-режим во время эксперимента -->
	<div class="focus appear-one" role="dialog" aria-modal="true" aria-label={stepLabel}>
		<div class="f-inner">
			<div class="f-top">
				{#if voiceOn && step !== 'ask'}<SpeedControl overlay />{:else}<span class="f-sp"></span>{/if}
				<span class="f-title muted">{stepLabel}</span>
				<button type="button" class="f-close" aria-label="Прервать" onclick={cancel}><Icon name="x" size={22} /></button>
			</div>

			{#if voiceOn && step !== 'ask'}
				<div class="f-face">
					<Face {avatar3d} {level} {shapes} mode={speaking ? 'speaking' : 'idle'} height={200} />
				</div>
			{/if}

			<div class="f-body">
				{#if step === 'push'}
					<p class="prompt">{shown}</p>
					<div class="clock">{mmss(left)}</div>
				{:else if step === 'release'}
					<p class="prompt">{shown}</p>
					<div class="clock">{mmss(releaseSec)}</div>
				{:else if step === 'ask'}
					{#if kind === 'amplify_release'}
						<h2 class="q">Получилось отпустить беспокойство?</h2>
						<p class="muted small" style="margin: 0">Прошло {releaseSec < 60 ? `${releaseSec} с` : `${Math.round(releaseSec / 60)} мин`}</p>
						<div class="choices">
							<button type="button" class="big" onclick={() => answer('yes')}>Да</button>
							<button type="button" class="big secondary" onclick={() => answer('part')}>Частично</button>
							<button type="button" class="big secondary" onclick={() => answer('no')}>Нет</button>
						</div>
					{:else}
						<h2 class="q">Случилось то, чего вы боялись?</h2>
						<div class="choices">
							<button type="button" class="big" onclick={() => answer('no')}>Нет</button>
							<button type="button" class="big secondary" onclick={() => answer('part')}>Было тяжело, но нет</button>
							<button type="button" class="big secondary" onclick={() => answer('yes')}>Да</button>
						</div>
					{/if}
				{/if}
			</div>

			<div class="f-foot">
				{#if step === 'release'}
					<button type="button" class="big" onclick={() => { voice.stop(); step = 'ask'; }}>Беспокойство стихло</button>
				{/if}
				{#if step !== 'ask'}
					<button type="button" class="link small" onclick={cancel}>Прервать</button>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.guided {
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 10px 12px;
		margin: 10px 0;
	}
	.focus {
		position: fixed;
		inset: 0;
		z-index: 45;
		background: var(--bg);
	}
	.f-inner {
		max-width: 760px;
		height: 100%;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		padding: calc(env(safe-area-inset-top, 0px) + 12px) 16px calc(env(safe-area-inset-bottom, 0px) + 20px);
		gap: 12px;
	}
	.f-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-shrink: 0;
	}
	.f-sp {
		width: 48px;
	}
	.f-title {
		flex: 1;
		text-align: center;
		font-size: 15px;
		font-weight: 500;
	}
	.f-close {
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
	.f-face {
		flex-shrink: 0;
	}
	.f-body {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		text-align: center;
		gap: 14px;
	}
	.prompt {
		font-size: 1.1rem;
		line-height: 1.5;
		max-width: 30em;
		margin: 0;
	}
	.q {
		margin: 0;
		font-size: 22px;
	}
	.choices {
		width: 100%;
		max-width: 340px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 8px;
	}
	.f-foot {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.clock {
		font-size: 2.8rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		margin: 4px 0;
	}
</style>
