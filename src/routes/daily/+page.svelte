<script>
	import { enhance } from '$app/forms';
	import { onMount, tick } from 'svelte';
	import { createVoice, readSpeaker, chunks } from '$lib/speak.js';
	import { startRecording, transcribe } from '$lib/recorder.js';
	import Avatar from '$lib/Avatar.svelte';
	import Avatar3D from '$lib/Avatar3D.svelte';

	let { data, form } = $props();

	// Аватар. 3D — если модель загружена на сервер (и не выбран 2D); иначе 2D-лицо у каждой реплики модели
	let level = $state(0);
	let shapes = $state(null);
	let speakingIdx = $state(-1);
	let want3d = $state(true);
	let failed3d = $state(false);
	const show3d = $derived(data.avatar3d && want3d && !failed3d);
	function setAvatarMode(v) {
		want3d = v;
		try {
			localStorage.setItem('avatar.mode', v ? '3d' : '2d');
		} catch {
			/* без запоминания */
		}
	}

	let model = $state(data.defaultModel);
	let text = $state('');
	let pending = $state(null); // текст, который сейчас отправляется
	let busy = $state(false);

	// Озвучка ответов (тот же выбор, что в «Разговоре» и «Разборе»)
	const voice = createVoice({
		onLevel: (v, sh) => {
			level = level * 0.4 + v * 0.6;
			shapes = sh;
		}
	});
	let voiceOn = $state(false);
	let speaking = $state(false);
	let voiceError = $state('');

	function setVoiceOn() {
		try {
			localStorage.setItem('talk.voice', voiceOn ? '1' : '0');
		} catch {
			/* без запоминания */
		}
		if (!voiceOn) stopVoice();
	}

	async function speak(said, idx) {
		voiceError = '';
		speaking = true;
		speakingIdx = idx;
		try {
			const parts = chunks(said);
			const speaker = readSpeaker();
			parts.forEach((p) => voice.preload(p, speaker));
			for (const p of parts) await voice.say(p, speaker);
		} catch (e) {
			voiceError = 'Озвучка не получилась: ' + e.message;
		} finally {
			if (speakingIdx === idx) {
				speaking = false;
				speakingIdx = -1;
				level = 0;
			}
		}
	}

	function replay(said, idx) {
		voice.stop();
		voice.unlock(); // прямо в нажатии — иначе iPhone не даст звук
		speak(said, idx);
	}

	function stopVoice() {
		voice.stop();
		speaking = false;
		speakingIdx = -1;
		level = 0;
	}

	// Микрофон: запись → распознавание → текст дописывается в поле ответа
	let rec = null;
	let micMode = $state('idle'); // idle | starting | rec | busy
	let micSec = $state(0);
	let micError = $state('');
	let micTimer;

	async function toggleMic() {
		micError = '';
		if (micMode === 'rec') return stopMic();
		if (micMode !== 'idle') return;
		stopVoice();
		micMode = 'starting';
		try {
			rec = await startRecording();
		} catch (e) {
			micError = 'Не записалось: ' + e.message;
			micMode = 'idle';
			return;
		}
		micMode = 'rec';
		micSec = 0;
		micTimer = setInterval(() => ++micSec >= 180 && stopMic(), 1000);
	}

	async function stopMic() {
		clearInterval(micTimer);
		micMode = 'busy';
		try {
			const said = await transcribe(await rec.stop());
			if (!said) micError = 'Не расслышал — попробуйте ещё раз.';
			else text = text.trim() ? text.replace(/\s*$/, ' ') + said : said;
		} catch (e) {
			micError = 'Не получилось распознать: ' + e.message;
		} finally {
			rec = null;
			micMode = 'idle';
		}
	}

	const isMorning = $derived(data.kind === 'morning');
	const messages = $derived(data.daily?.messages ?? []);
	const userTurns = $derived(messages.filter((m) => m.role === 'user').length);
	const s = $derived(data.daily?.saved_at ? data.daily.summary : null);
	const lastIdx = $derived(messages.findLastIndex((m) => m.role === 'assistant'));
	// Говорит — та реплика, что звучит; последняя слушает, пока вы диктуете
	const faceMode = (i) => (i === speakingIdx ? 'speaking' : i === lastIdx && micMode === 'rec' ? 'listening' : 'idle');
	const stageMode = $derived(speakingIdx >= 0 ? 'speaking' : busy ? 'thinking' : micMode === 'rec' ? 'listening' : 'idle');

	onMount(() => {
		try {
			const m = localStorage.getItem('talk.model');
			if (m && data.models.some((x) => x.id === m && x.available)) model = m;
			voiceOn = localStorage.getItem('talk.voice') === '1';
			want3d = localStorage.getItem('avatar.mode') !== '2d';
		} catch {
			/* без запоминания */
		}
		return () => {
			voice.stop();
			clearInterval(micTimer);
			rec?.stop();
		};
	});

	async function scrollDown() {
		await tick();
		window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
	}

	const sending = ({ formData }) => {
		busy = true;
		pending = formData.get('finish') ? data.finishText : String(formData.get('text') ?? '') || null;
		text = '';
		stopVoice();
		if (voiceOn) voice.unlock(); // прямо в нажатии — иначе iPhone не даст звук
		scrollDown();
		return async ({ update, result }) => {
			await update({ reset: false });
			busy = false;
			pending = null;
			scrollDown();
			const list = data.daily?.messages ?? [];
			const last = list.at(-1);
			if (voiceOn && result.type === 'success' && last?.role === 'assistant') speak(last.content, list.length - 1);
		};
	};
</script>

<h1>{data.kindLabel}</h1>

<nav class="tabs">
	<a href="/daily?kind=morning" class:on={isMorning}>Утро</a>
	<a href="/daily?kind=evening" class:on={!isMorning}>Вечер</a>
</nav>

<p class="lead">
	{isMorning
		? '5–10 минут: самочувствие, одна механика метода с новой стороны и вопрос на день — чтобы метод был «на слуху».'
		: '2–3 минуты о том, как прошёл день: окно, триггеры, упражнение, сработал ли якорь. Не о самих тревогах.'}
</p>

{#if show3d && !s}
	<div class="stage3d"><Avatar3D {level} {shapes} mode={stageMode} onfail={() => (failed3d = true)} /></div>
{/if}

{#if data.daily || pending !== null}
	<div class="chat" class:flat={show3d}>
		{#each messages as m, i}
			{#if m.role === 'assistant'}
				<div class="said">
					{#if !show3d}<div class="face"><Avatar level={i === speakingIdx ? level : 0} mode={faceMode(i)} /></div>{/if}
					<div class="msg assistant">
						<div style="white-space: pre-wrap">{m.content}</div>
						{#if m.recorded?.length}<div class="rated">Записал в дневник: {m.recorded.join(', ')}.</div>{/if}
						{#if m.modelLabel}
							<div class="meta">
								{m.modelLabel} · {(m.ms / 1000).toFixed(1).replace('.', ',')} с ·
								<button type="button" class="link small" onclick={() => replay(m.content, i)}>{i === speakingIdx ? '🔊 звучит' : '▶ прослушать'}</button> · <a class="small" href="/settings#stress">ударение?</a>
							</div>
						{/if}
					</div>
				</div>
			{:else}
				<div class="msg user"><div style="white-space: pre-wrap">{m.content}</div></div>
			{/if}
		{/each}
		{#if pending}<div class="msg user"><div style="white-space: pre-wrap">{pending}</div></div>{/if}
		{#if busy}
			<div class="said">
				{#if !show3d}<div class="face"><Avatar mode="thinking" /></div>{/if}
				<div class="msg assistant muted">Думаю…</div>
			</div>
		{/if}
	</div>
{/if}

{#if form?.error}<p class="error">{form.error}</p>{/if}

{#if s}
	<div class="card result">
		{#if isMorning}
			<h2>На сегодня</h2>
			{#if s.mood}<p class="small muted">Самочувствие: {s.mood}{s.mood_score != null ? ` · ${s.mood_score}/10` : ''}</p>{/if}
			{#if data.topic?.title}<p><b>Тема:</b> {data.topic.title}</p>{/if}
			{#if s.topic?.takeaway}<p class="small">Ваш вывод: {s.topic.takeaway}</p>{/if}
			{#if s.question}<p><b>Вопрос дня:</b> {s.question}</p>{/if}
			{#if s.plan?.length}<ul>{#each s.plan as x}<li>{x}</li>{/each}</ul>{/if}
			{#if s.anchor}<p><b>Якорь:</b> {s.anchor}</p>{/if}
			<p class="small muted">Вопрос и план видны на главной весь день, вопрос придёт и в напоминании о триггерах. Вечером спрошу, что вы заметили.</p>
		{:else}
			<h2>Итог дня</h2>
			{#if s.note}<p>{s.note}</p>{/if}
			{#if s.question_answer}<p class="small"><b>По вопросу дня:</b> {s.question_answer}</p>{/if}
			{#if s.anchor_worked != null}<p class="small">Якорь {s.anchor_worked ? 'сработал' : 'не сработал'}.</p>{/if}
			{#if s.anchor_next}<p class="small"><b>Якорь на завтра:</b> {s.anchor_next}</p>{/if}
			<p class="small muted">Записано в дневник. Завтра утром модель это увидит.</p>
		{/if}
		<p><a href="/" class="btn big">На главную</a></p>
	</div>
{:else if !data.daily && !busy}
	<form method="POST" action="?/say" use:enhance={sending} class="card">
		<input type="hidden" name="model" value={model} />
		<input type="hidden" name="kind" value={data.kind} />
		<input type="hidden" name="text" value="" />
		{#if !show3d}<div class="hero"><Avatar /></div>{/if}
		<button type="submit" class="big">{isMorning ? 'Начать утреннее дейли' : 'Подвести итог дня'}</button>
		{#if !isMorning && !data.otherDone}<p class="small muted">Утреннего дейли сегодня не было — ничего страшного, итог дня можно подвести и без него.</p>{/if}
	</form>
{:else}
	<form method="POST" action="?/say" use:enhance={sending} class="card">
		<input type="hidden" name="model" value={model} />
		<input type="hidden" name="kind" value={data.kind} />
		<button type="button" class="big mic" class:on={micMode === 'rec'} onclick={toggleMic} disabled={busy || micMode === 'starting' || micMode === 'busy'}>
			{micMode === 'rec' ? `■ Готово (${micSec} с)` : micMode === 'starting' ? 'Включаю микрофон…' : micMode === 'busy' ? 'Распознаю…' : '🎤 Сказать голосом'}
		</button>
		{#if micError}<p class="error small">{micError}</p>{/if}
		<textarea name="text" data-novoice="1" bind:value={text} placeholder="Ваш ответ — голосом (кнопка выше) или текстом. Перед отправкой можно поправить." disabled={busy}></textarea>
		<div class="row" style="margin-top: 8px">
			<button type="submit" disabled={busy || !text.trim()}>Ответить</button>
			{#if userTurns >= 2}
				<button type="submit" name="finish" value="1" class="secondary" disabled={busy}>Подвести итог</button>
			{/if}
		</div>
	</form>
{/if}

{#if data.daily}
	<form
		method="POST"
		action="?/restart"
		use:enhance
		onsubmit={(e) =>
			confirm(isMorning ? 'Начать утреннее дейли заново? Этот разговор удалится.' : 'Начать итог дня заново? Разговор удалится, записи в дневнике останутся.') ||
			e.preventDefault()}
	>
		<input type="hidden" name="kind" value={data.kind} />
		<button type="submit" class="link small">Начать заново</button>
	</form>
{/if}

<p class="small row" style="align-items: center">
	<label style="margin: 0"><input type="checkbox" bind:checked={voiceOn} onchange={setVoiceOn} style="width: auto" /> 🔊 Озвучивать ответы</label>
	{#if speaking}<button type="button" class="secondary" onclick={stopVoice}>Стоп</button>{/if}
	{#if data.avatar3d}
		<button type="button" class="link small" onclick={() => setAvatarMode(!want3d)}>Аватар: {want3d ? '3D → 2D' : '2D → 3D'}</button>
	{/if}
</p>
{#if failed3d}<p class="small muted">3D-аватар не загрузился — показываю простой.</p>{/if}
{#if voiceError}<p class="error small">{voiceError}</p>{/if}

<details class="small muted">
	<summary>Как это устроено</summary>
	<p>
		Модель видит этап, следующий шаг, ваши записи за вчера и сегодня и прошлые утро и вечер. Каждое утро — одна механика
		метода с новой стороны: механики текущего этапа звучат чаще, прошлых — реже. Модель помнит, что уже обсуждали и
		какие выводы вы сделали. О содержании тревог она не говорит и не успокаивает — в методе Уэллса это поддерживает
		беспокойство. Время напоминаний — в «Настройки → Напоминания».
	</p>
	<p>
		Модель:
		<select bind:value={model} style="width: auto">
			{#each data.models as m}<option value={m.id} disabled={!m.available}>{m.label}</option>{/each}
		</select>
	</p>
</details>

<style>
	.tabs {
		display: flex;
		gap: 8px;
		margin: 8px 0 12px;
		flex-wrap: wrap;
	}
	.tabs a {
		padding: 6px 12px;
		border-radius: 999px;
		border: 1px solid var(--line);
		text-decoration: none;
	}
	.tabs a.on {
		background: var(--accent-text);
		font-weight: 600;
	}
	.chat {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 12px 0;
	}
	.msg {
		max-width: 88%;
		padding: 10px 12px;
		border-radius: 14px;
		background: var(--card);
		border: 1px solid var(--line);
	}
	.msg.user {
		align-self: flex-end;
		background: var(--accent-text);
	}
	/* 3D-аватар: прилипает под шапкой, пока листаете разговор */
	.stage3d {
		position: sticky;
		top: 57px;
		z-index: 5;
		height: 210px;
		margin: 0 -16px 8px;
		background: radial-gradient(ellipse at 50% 35%, var(--card), var(--bg) 75%);
		border-bottom: 1px solid var(--line);
	}
	/* Реплика модели: лицо слева, как в мессенджере */
	.said {
		display: flex;
		align-items: flex-end;
		gap: 8px;
		max-width: 94%;
	}
	.said .msg {
		max-width: none;
		flex: 1;
	}
	/* Кадр по голове: рисунок с плечами увеличен и сдвинут, плечи остаются за кругом */
	.face :global(svg.avatar),
	.hero :global(svg.avatar) {
		width: 140%;
		max-width: none;
		margin: -14% 0 0 -20%;
	}
	.face {
		flex: none;
		width: 60px;
		height: 60px;
		border-radius: 50%;
		overflow: hidden;
		background: var(--card);
		border: 1px solid var(--line);
	}
	.hero {
		width: 130px;
		height: 130px;
		margin: 4px auto 14px;
		border-radius: 50%;
		overflow: hidden;
		background: var(--bg);
		border: 1px solid var(--line);
	}
	.mic {
		width: 100%;
		margin-bottom: 8px;
	}
	.mic.on {
		background: #c0392b;
		border-color: #c0392b;
		color: #fff;
	}
	.rated {
		margin-top: 8px;
		padding-top: 6px;
		border-top: 1px dashed var(--line);
		font-size: 0.9rem;
	}
	.meta {
		font-size: 0.75rem;
		opacity: 0.6;
		margin-top: 4px;
	}
	.result {
		border-color: var(--accent);
	}
	.result h2 {
		margin-top: 0;
	}
</style>
