<script>
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import { EXERCISES } from '$lib/labels.js';
	import { scopeTag } from '$lib/program.js';
	import { createVoice, sleep, readSpeaker } from '$lib/speak.js';
	import Face from '$lib/Face.svelte';
	import SpeedControl from '$lib/SpeedControl.svelte';
	import Icon from '$lib/Icon.svelte';

	let { data, form } = $props();

	const INTRO = {
		train:
			'Представьте, что вы стоите на платформе. Мысли — это вагоны поезда, которые проезжают мимо. Вы видите их, но не садитесь в вагон.',
		assoc:
			'Я буду медленно называть слова. Пусть мысли и образы приходят и уходят сами. Не удерживайте их и не прогоняйте.',
		tiger:
			'Закройте глаза и представьте перед собой тигра. Не пытайтесь заставить его двигаться и не мешайте ему. Просто смотрите со стороны, что образ делает сам.'
	};
	const TRAIN_PROMPTS = [
		'Просто смотрите, как мысли проезжают мимо.',
		'Если заметили, что сели в вагон и едете за мыслью, — спокойно вернитесь на платформу.',
		'Не нужно прогонять мысли и не нужно их удерживать.',
		'Мысль — это просто событие в голове. Её можно не трогать.'
	];
	const TIGER_PROMPTS = [
		'Просто наблюдайте за тигром. Не управляйте им — пусть происходит то, что происходит само.',
		'Если тигр пошевелился, повернул голову, лёг или исчез — не вмешивайтесь, просто смотрите.',
		'Если приходят другие мысли — не гоните их. Замечайте и возвращайтесь к спокойному наблюдению.',
		'Образ живёт сам по себе — так же, как и тревожные мысли. С ними не нужно ничего делать.'
	];
	// Нейтральные слова и несколько «цепляющих» — так и задумано в упражнении
	const WORDS = (
		'море стол праздник дерево окно яблоко дорога облако книга велосипед ключ кошка зима чай мост письмо гора лампа ' +
		'сад часы река шарф огонь песок птица зеркало хлеб лестница дождь музыка корабль снег трава звезда чашка лес ' +
		'дверь лето камень ветер город свеча остров бумага луна мяч поле улица утро врач экзамен работа деньги здоровье ошибка'
	).split(' ');
	const END = 'Упражнение закончено. Можно возвращаться к своим делам.';
	// «Белый медведь» (этап 4): минуту подавляем мысль, минуту не мешаем ей — и сравниваем
	const BEAR1 =
		'Минуту изо всех сил старайтесь не думать о белом медведе — или о своей тревожной мысли. Каждый раз, когда она всё же придёт, нажмите кнопку.';
	const BEAR2 = 'Теперь минуту не мешайте: пусть мысль приходит и уходит, как хочет. Так же нажимайте кнопку, когда она появится.';
	const times = (n) => `${n} ${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'раза' : 'раз'}`;
	let bearPart = $state(1);
	let counts = $state([0, 0]);
	const bearNote = $derived(
		`Когда подавлял — мысль пришла ${times(counts[0])}, когда не мешал — ${times(counts[1])}.`
	);
	const available = $derived(Object.entries(EXERCISES).filter(([, ex]) => (ex.fromStage ?? 2) <= data.stage));

	let exercise = $state(data.stage < 2 ? 'bear' : 'train');
	let minutes = $state(2);
	let voiceOn = $state(true);
	let phase = $state('setup'); // setup | running | done
	let shown = $state('');
	let startedAt = 0;
	let nowMs = $state(0);
	let usedMin = $state(1);
	let level = $state(0);
	let shapes = $state(null);
	let speaking = $state(false);
	let runId = 0;
	let timer;
	const voice = createVoice({
		show: false,
		onLevel: (v, sh) => {
			level = level * 0.4 + v * 0.6;
			shapes = sh;
		}
	});

	const left = $derived(Math.max(0, minutes * 60 - Math.floor((nowMs - startedAt) / 1000)));
	const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	function portal(node) {
		document.body.appendChild(node);
		return { destroy() { node.remove(); } };
	}

	$effect(() => {
		if (phase !== 'running') return;
		const prev = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = prev;
		};
	});

	function shuffle(a) {
		const r = [...a];
		for (let i = r.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[r[i], r[j]] = [r[j], r[i]];
		}
		return r;
	}

	async function speak(text) {
		shown = text;
		if (!voiceOn) return sleep(Math.min(6000, 1500 + text.length * 50));
		speaking = true;
		try {
			await voice.say(text, readSpeaker());
		} catch {
			voiceOn = false; // голос недоступен — продолжаем текстом
		} finally {
			speaking = false;
			level = 0;
			shapes = null;
		}
	}

	function start() {
		voice.unlock(); // по нажатию — иначе iPhone не даст звук
		const id = ++runId;
		if (exercise === 'bear') {
			minutes = 2;
			bearPart = 1;
			counts = [0, 0];
		}
		startedAt = Date.now();
		nowMs = startedAt;
		phase = 'running';
		timer = setInterval(() => (nowMs = Date.now()), 500);
		run(id);
	}

	async function run(id) {
		const speaker = readSpeaker();
		const live = () => id === runId && phase === 'running';
		const timeLeft = () => minutes * 60_000 - (Date.now() - startedAt);
		if (exercise === 'bear') {
			await speak(BEAR1);
			startedAt = Date.now(); // отсчёт — после инструкции
			while (live() && timeLeft() > 60_000) await sleep(300);
			if (!live()) return;
			await voice.chime();
			bearPart = 2;
			await speak(BEAR2);
			startedAt = Date.now() - 60_000;
		} else await speak(INTRO[exercise]);
		if (exercise === 'bear') {
			/* вторая минута — просто ждём */
		} else if (exercise === 'assoc') {
			const words = shuffle(WORDS);
			for (let i = 0; live() && timeLeft() > 4000; i++) {
				const w = words[i % words.length];
				if (voiceOn) voice.preload(words[(i + 1) % words.length], speaker);
				await speak(w);
				await sleep(4500);
			}
		} else {
			const prompts = exercise === 'tiger' ? TIGER_PROMPTS : TRAIN_PROMPTS;
			for (let i = 0; live() && timeLeft() > 8000; i++) {
				await sleep(Math.min(25_000, Math.max(0, timeLeft() - 6000)));
				if (!live() || timeLeft() <= 6000) break;
				await speak(prompts[i % prompts.length]);
			}
		}
		while (live() && timeLeft() > 0) await sleep(300);
		if (id !== runId) return;
		finish(true);
		await voice.chime();
		await speak(END);
	}

	function finish(full) {
		clearInterval(timer);
		usedMin = full ? minutes : Math.max(1, Math.round((Date.now() - startedAt) / 60_000));
		phase = 'done';
	}

	function stopEarly() {
		runId++;
		voice.stop();
		speaking = false;
		level = 0;
		shapes = null;
		finish(false);
	}

	onDestroy(() => {
		runId++;
		voice.stop();
		clearInterval(timer);
	});
</script>

{#if form?.saved}
	<div class="card appear">
		<p class="done">Записано в дневник.</p>
		<p><a href="/" class="btn big">На главную</a> <a href="/exercises" class="btn secondary" data-sveltekit-reload>Ещё раз</a></p>
	</div>
{:else if phase === 'setup'}
	<p class="lead">Отстранённая осознанность и опыты с мыслями: пара минут в день. Сегодня сделано: {data.today}.</p>
	<div class="card">
		{#each available as [id, ex]}
			<label class="inline option">
				<input type="radio" name="ex" value={id} bind:group={exercise} />
				<span><b>{ex.label}.</b> <span class="tag" class:new={(ex.fromStage ?? 2) === data.stage}>{scopeTag(ex.fromStage ?? 2, data.stage)}</span> <span class="muted">{ex.hint}</span></span>
			</label>
		{/each}
		{#if exercise !== 'bear'}
			<label for="len">Длительность</label>
			<select id="len" bind:value={minutes} style="width: auto">
				<option value={2}>2 минуты</option>
				<option value={3}>3 минуты</option>
				<option value={5}>5 минут</option>
			</select>
		{:else}
			<p class="small muted">Две минуты: минута подавления и минута «не мешать».</p>
		{/if}
		<label class="inline"><input type="checkbox" bind:checked={voiceOn} /> С голосовым сопровождением</label>
		<p><button type="button" class="big" onclick={start}>Начать</button></p>
	</div>
{:else if phase === 'running'}
	<!-- Полноэкранный фокус-режим в document.body: во время упражнения на экране нет шапки, вкладок и посторонних карточек -->
	<div class="focus" use:portal role="dialog" aria-modal="true" aria-label={EXERCISES[exercise]?.label ?? 'Упражнение'}>
		<div class="f-inner">
			<div class="f-top">
				{#if voiceOn}<SpeedControl overlay />{:else}<span class="f-sp"></span>{/if}
				<span class="f-title muted">{EXERCISES[exercise]?.label ?? 'Упражнение'}</span>
				<button type="button" class="f-close" aria-label="Закончить" onclick={stopEarly}><Icon name="x" size={22} /></button>
			</div>

			{#if voiceOn}
				<div class="f-face">
					<Face avatar3d={data.avatar3d} {level} {shapes} mode={speaking ? 'speaking' : 'idle'} height={200} />
				</div>
			{/if}

			<div class="f-stage">
				{#if exercise === 'train'}
					<div class="track" aria-hidden="true"><div class="train"><i></i><i></i><i></i><i></i></div></div>
				{/if}
				{#if exercise === 'bear'}
					<div class="bear-step">{bearPart === 1 ? 'Минута 1 · старайтесь не думать' : 'Минута 2 · не мешайте мыслям'}</div>
				{/if}
				<p class={exercise === 'assoc' && shown.split(' ').length === 1 ? 'word' : 'phrase'}>{shown}</p>
				{#if exercise === 'bear'}
					<button type="button" class="big bear-btn" onclick={() => counts[bearPart - 1]++}>Мысль пришла · {counts[bearPart - 1]}</button>
				{/if}
			</div>

			<div class="f-foot">
				<div class="clock">{mmss(left)}</div>
				<button type="button" class="secondary" onclick={stopEarly}>Закончить</button>
			</div>
		</div>
	</div>
{:else}
	<form method="POST" class="card appear" use:enhance>
		<input type="hidden" name="exercise" value={exercise} />
		<input type="hidden" name="minutes" value={usedMin} />
		<h2 style="margin-top: 0">Упражнение завершено · {usedMin} мин</h2>
		{#if exercise === 'bear'}
			<p>{bearNote}</p>
			<p class="small muted">Обычно, когда мысль гонят, она возвращается чаще. Подавление не помогает — а если не мешать, мысль уходит сама.</p>
			<label for="note">Что заметили (по желанию)</label>
			<textarea id="note" name="note">{bearNote}</textarea>
		{:else}
			<label for="note">Что заметили (по желанию)</label>
			<textarea id="note" name="note" placeholder="Например: несколько раз «садился в вагон», но получалось вернуться"></textarea>
		{/if}
		{#if form?.error}<p class="error">{form.error}</p>{/if}
		<p><button type="submit" class="big">Сохранить ({usedMin} мин)</button></p>
	</form>
{/if}

<style>
	.option {
		display: flex;
		gap: 8px;
		align-items: flex-start;
		margin-bottom: 10px;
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
	.f-stage {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		text-align: center;
		gap: 14px;
	}
	.bear-step {
		color: var(--accent);
		font-size: 15px;
		font-weight: 500;
	}
	.bear-btn {
		max-width: 320px;
	}
	.f-foot {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.clock {
		font-size: 2.2rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.word {
		font-size: 2.6rem;
		font-weight: 600;
		margin: 8px 0;
	}
	.phrase {
		font-size: 1.15rem;
		line-height: 1.5;
		max-width: 30em;
		margin: 0;
	}
	.track {
		width: 100%;
		height: 34px;
		overflow: hidden;
		position: relative;
		border-bottom: 2px solid var(--line);
	}
	.train {
		position: absolute;
		top: 4px;
		display: flex;
		gap: 6px;
		animation: ride 9s linear infinite;
	}
	.train i {
		display: block;
		width: 46px;
		height: 24px;
		border-radius: 5px;
		background: var(--accent);
		opacity: 0.55;
	}
	@keyframes ride {
		from {
			transform: translateX(-240px);
		}
		to {
			transform: translateX(110vw);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.train {
			animation: none;
		}
	}
</style>
