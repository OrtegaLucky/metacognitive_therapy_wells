<script>
	// Пошаговый проход эксперимента с таймером (этапы 3–5).
	// Полноэкранный фокус-режим монтируется напрямую в document.body (portal), чтобы анимации/карточки родителя
	// не ломали position: fixed на iOS Safari. Таймер стартует сразу и никогда не зависает из-за озвучки.
	import { onDestroy } from 'svelte';
	import { createVoice, sleep, readSpeaker } from '$lib/speak.js';
	import Face from '$lib/Face.svelte';
	import SpeedControl from '$lib/SpeedControl.svelte';
	import Icon from '$lib/Icon.svelte';

	let { kind, id, avatar3d = false, topic = '', onFill } = $props();

	const PLAN = {
		amplify_release: {
			start: 'Две минуты специально беспокойтесь об этой мысли как можно сильнее — прокручивайте, усиливайте.',
			push: ['Ещё сильнее. Представьте самое плохое.', 'Не сдерживайтесь — попробуйте разогнать беспокойство.', 'Продолжайте, сильнее.'],
			release: 'Достаточно. Теперь отпустите эти мысли: скажите себе «подумаю позже» и переключитесь на то, что вокруг. Нажмите кнопку, когда беспокойство стихнет.'
		},
		lose_control: {
			start: 'Беспокойтесь изо всех сил. Попробуйте довести себя до того, чего боитесь: потерять контроль, сойти с ума, навредить себе беспокойством.',
			push: ['Сильнее. Попробуйте по-настоящему потерять контроль.', 'Не сдерживайтесь. Что происходит с вами на самом деле?', 'Продолжайте беспокоиться изо всех сил.'],
			release: null
		}
	};
	const plan = $derived(PLAN[kind]);

	// Переносим полноэкранный слой прямо в <body>, чтобы transform/animation родительских карточек не обрезали fixed
	function portal(node) {
		document.body.appendChild(node);
		return {
			destroy() {
				node.remove();
			}
		};
	}

	let step = $state('idle'); // idle | push | release | ask | done
	let minutes = $state(2);
	$effect(() => {
		minutes = kind === 'lose_control' ? 10 : 2;
	});
	let voiceOn = $state(true);
	let soundError = $state(false);
	let paused = $state(false);
	let skipPush = false;
	let shown = $state('');
	let left = $state(0);
	let releaseSec = $state(0);
	let extraNote = $state('');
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
	const stepLabel = $derived(
		step === 'push'
			? kind === 'lose_control'
				? 'Беспокоимся изо всех сил'
				: 'Усиливаем беспокойство'
			: step === 'release'
				? 'Отпускаем мысли'
				: 'Что вышло прямо сейчас?'
	);

	$effect(() => {
		if (!active) return;
		const prev = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = prev;
		};
	});

	async function speak(text, my) {
		shown = text;
		if (!voiceOn) return;
		speaking = true;
		soundError = false;
		try {
			await voice.say(text, readSpeaker());
		} catch {
			if (my === runId) soundError = true;
		} finally {
			if (my === runId) {
				speaking = false;
				level = 0;
				shapes = null;
			}
		}
	}

	function retrySound() {
		voice.unlock();
		voiceOn = true;
		soundError = false;
		if (shown) void speak(shown, runId);
	}

	async function run() {
		if (!plan) return;
		voice.unlock();
		const my = ++runId;
		const live = () => my === runId;
		extraNote = '';
		paused = false;
		skipPush = false;
		soundError = false;
		step = 'push';
		let remainMs = minutes * 60_000;
		left = Math.ceil(remainMs / 1000);

		// Озвучка запускается параллельно и никогда не блокирует старт таймера
		void speak(plan.start, my);

		let lastTick = Date.now();
		let nextPushMs = 40_000;
		let elapsedMs = 0;
		let promptIdx = 0;

		while (live() && remainMs > 0 && !skipPush) {
			await sleep(250);
			if (!live()) return;
			const now = Date.now();
			const dt = now - lastTick;
			lastTick = now;
			if (paused) continue;
			remainMs = Math.max(0, remainMs - dt);
			elapsedMs += dt;
			left = Math.ceil(remainMs / 1000);
			if (elapsedMs >= nextPushMs && remainMs > 15_000 && !speaking) {
				void speak(plan.push[promptIdx++ % plan.push.length], my);
				nextPushMs = elapsedMs + 40_000;
			}
		}
		if (!live()) return;
		left = 0;
		voice.stop();
		await voice.chime().catch(() => {});
		if (!live()) return;

		if (plan.release) {
			step = 'release';
			releaseSec = 0;
			const t0 = Date.now();
			const tick = setInterval(() => (releaseSec = Math.round((Date.now() - t0) / 1000)), 500);
			void speak(plan.release, my);
			while (live() && step === 'release' && Date.now() - t0 < 5 * 60_000) await sleep(250);
			clearInterval(tick);
			releaseSec = Math.round((Date.now() - t0) / 1000);
			if (!live()) return;
		}
		step = 'ask';
	}

	function togglePause() {
		paused = !paused;
		if (paused) voice.stop();
		else voice.unlock();
	}

	function fill(did, happened) {
		voice.stop();
		const note = extraNote.trim();
		const fullHap = note ? `${happened} ${note}` : happened;
		if (onFill) {
			onFill(did, fullHap);
		} else {
			const put = (fid, text) => {
				const el = document.getElementById(fid);
				if (!el) return;
				el.value = el.value.trim() ? el.value.trim() + '\n' + text : text;
				el.dispatchEvent(new Event('input', { bubbles: true }));
			};
			put('did' + id, did);
			put('hap' + id, fullHap);
		}
		step = 'done';
	}

	function answer(a) {
		if (kind === 'amplify_release') {
			const r = { yes: 'получилось', part: 'получилось частично', no: 'не получилось' }[a];
			const dur = releaseSec < 60 ? `${releaseSec} с` : `${Math.round(releaseSec / 60)} мин`;
			fill(
				`${minutes} мин специально усиливал беспокойство, потом отпустил.`,
				`Сразу после таймера: отпустить ${r}; беспокойство стихло примерно за ${dur}.`
			);
		} else {
			const r = {
				no: 'Ничего из того, чего боялся, не случилось.',
				part: 'Было тяжело, но контроль я не потерял.',
				yes: 'Мне показалось, что я теряю контроль.'
			}[a];
			fill(`${minutes} мин беспокоился изо всех сил, пытаясь потерять контроль.`, r);
		}
	}

	function cancel() {
		runId++;
		voice.stop();
		paused = false;
		speaking = false;
		level = 0;
		shapes = null;
		step = 'idle';
	}
	onDestroy(cancel);
</script>

{#if step === 'idle' || step === 'done'}
	<div class="launcher">
		{#if kind === 'lose_control'}
			<div class="dur-row">
				<span class="small muted">Длительность:</span>
				<div class="dur-pills">
					{#each [5, 10, 15] as m}
						<button type="button" class="pill" class:on={minutes === m} onclick={() => (minutes = m)}>{m} мин</button>
					{/each}
				</div>
			</div>
		{/if}
		<label class="voice-row">
			<input type="checkbox" bind:checked={voiceOn} />
			<span>Подсказки аватара голосом</span>
		</label>
		<button type="button" class="big" onclick={run}>
			<Icon name="player-play" size={20} />
			Пройти с таймером{#if kind === 'amplify_release'} · 2 мин{/if}
		</button>
	</div>
{:else}
	<!-- Полноэкранный фокус-режим в document.body: без шапки, нижнего меню и карточек фона -->
	<div class="focus" use:portal role="dialog" aria-modal="true" aria-label={stepLabel}>
		<div class="f-inner">
			<div class="f-top">
				{#if voiceOn && step !== 'ask'}<SpeedControl overlay />{:else}<span class="f-sp"></span>{/if}
				<span class="f-title muted">{stepLabel}</span>
				<button type="button" class="f-close" aria-label="Прервать" onclick={cancel}><Icon name="x" size={22} /></button>
			</div>

			{#if topic && step !== 'ask'}
				<div class="topic-pill">Тема: «{topic}»</div>
			{/if}

			{#if voiceOn && step !== 'ask'}
				<div class="f-face">
					<Face {avatar3d} {level} {shapes} mode={speaking ? 'speaking' : 'idle'} height={190} />
				</div>
			{/if}

			<div class="f-body">
				{#if step === 'push'}
					<p class="prompt">{shown}</p>
					<div class="clock" class:dim={paused}>{mmss(left)}</div>
					{#if paused}<div class="small muted">На паузе</div>{/if}
					{#if soundError}
						<p class="small muted sound-hint">
							Без звука — читайте подсказку на экране.
							<button type="button" class="link small" onclick={retrySound}>Включить звук</button>
						</p>
					{/if}
				{:else if step === 'release'}
					<p class="prompt">{shown}</p>
					<div class="clock">{mmss(releaseSec)}</div>
					{#if soundError}
						<p class="small muted sound-hint">
							Без звука — читайте подсказку на экране.
							<button type="button" class="link small" onclick={retrySound}>Включить звук</button>
						</p>
					{/if}
				{:else if step === 'ask'}
					{#if kind === 'amplify_release'}
						<h2 class="q">Получилось отпустить беспокойство прямо сейчас?</h2>
						<p class="muted small" style="margin: 0">Прошло {releaseSec < 60 ? `${releaseSec} с` : `${Math.round(releaseSec / 60)} мин`}</p>
						<input
							type="text"
							class="note-in"
							bind:value={extraNote}
							placeholder="Что заметили? (по желанию)"
							maxlength="240"
						/>
						<div class="choices">
							<button type="button" class="big" onclick={() => answer('yes')}>Да, отпустил</button>
							<button type="button" class="big secondary" onclick={() => answer('part')}>Частично</button>
							<button type="button" class="big secondary" onclick={() => answer('no')}>Нет, осталось</button>
						</div>
					{:else}
						<h2 class="q">Случилось то, чего вы боялись?</h2>
						<input
							type="text"
							class="note-in"
							bind:value={extraNote}
							placeholder="Что заметили? (по желанию)"
							maxlength="240"
						/>
						<div class="choices">
							<button type="button" class="big" onclick={() => answer('no')}>Нет, ничего не случилось</button>
							<button type="button" class="big secondary" onclick={() => answer('part')}>Было тяжело, но нет</button>
							<button type="button" class="big secondary" onclick={() => answer('yes')}>Да</button>
						</div>
					{/if}
				{/if}
			</div>

			<div class="f-foot">
				{#if step === 'push'}
					<div class="foot-btns">
						<button type="button" class="secondary" onclick={togglePause}>
							<Icon name={paused ? 'player-play' : 'player-pause'} size={18} />
							{paused ? 'Продолжить' : 'Пауза'}
						</button>
						{#if plan?.release}
							<button type="button" class="secondary" onclick={() => (skipPush = true)}>
								Перейти к отпусканию ›
							</button>
						{:else}
							<button type="button" class="secondary" onclick={() => (skipPush = true)}>
								Завершить таймер ›
							</button>
						{/if}
					</div>
				{:else if step === 'release'}
					<button
						type="button"
						class="big"
						onclick={() => {
							voice.stop();
							step = 'ask';
						}}
					>
						Беспокойство стихло
					</button>
				{/if}
				{#if step !== 'ask'}
					<button type="button" class="link small" onclick={cancel}>Прервать</button>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.launcher {
		display: grid;
		gap: 12px;
		margin-top: 12px;
	}
	.dur-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}
	.dur-pills {
		display: flex;
		gap: 6px;
	}
	.pill {
		padding: 6px 12px;
		border-radius: 12px;
		border: 1px solid var(--line);
		background: transparent;
		color: var(--text);
		font-size: 14px;
	}
	.pill.on {
		border-color: var(--accent);
		color: var(--accent);
		background: var(--accent-soft);
	}
	.voice-row {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: 15px;
		color: var(--muted);
		cursor: pointer;
		margin: 0;
	}
	.focus {
		position: fixed;
		inset: 0;
		z-index: 60;
		background: var(--bg);
		overflow-y: auto;
	}
	.f-inner {
		max-width: 760px;
		min-height: 100dvh;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		padding: calc(env(safe-area-inset-top, 0px) + 12px) 16px calc(env(safe-area-inset-bottom, 0px) + 20px);
		gap: 14px;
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
	.topic-pill {
		text-align: center;
		font-size: 14px;
		color: var(--muted);
		padding: 6px 12px;
		border-radius: 12px;
		background: var(--panel);
		align-self: center;
		max-width: 100%;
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
		padding: 8px 0;
	}
	.prompt {
		font-size: 1.08rem;
		line-height: 1.5;
		max-width: 30em;
		margin: 0;
	}
	.sound-hint {
		margin: 0;
	}
	.q {
		margin: 0;
		font-size: 21px;
		line-height: 1.3;
	}
	.note-in {
		width: 100%;
		max-width: 340px;
	}
	.choices {
		width: 100%;
		max-width: 340px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.f-foot {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
	.foot-btns {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 10px;
		width: 100%;
	}
	.clock {
		font-size: 2.8rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		margin: 4px 0;
	}
	.clock.dim {
		opacity: 0.45;
	}
</style>
