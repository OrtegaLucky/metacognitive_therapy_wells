<script>
	// Утро и итог дня (docs/ux/04-design.md, разделы 9–10, 12):
	// лицо сверху, под ним субтитры реплики модели; ваш ответ встаёт на место субтитров, пока модель думает —
	// полоса обдумывания по этапам; «Весь разговор» раскрывает переписку; внизу — большой микрофон.
	import { enhance } from '$app/forms';
	import { onMount, tick } from 'svelte';
	import { createVoice, readSpeaker } from '$lib/speak.js';
	import { startRecording, transcribe } from '$lib/recorder.js';
	import QuickAnswer from '$lib/QuickAnswer.svelte';
	import { QUICK_TYPES, answerFromData } from '$lib/form-answer.js';
	import Face from '$lib/Face.svelte';
	import Subtitles from '$lib/Subtitles.svelte';
	import SpeedControl from '$lib/SpeedControl.svelte';
	import Thinking from '$lib/Thinking.svelte';
	import Icon from '$lib/Icon.svelte';
	import Ring from '$lib/Ring.svelte';

	let { data, form } = $props();

	const isMorning = $derived(data.kind === 'morning');
	const messages = $derived(data.daily?.messages ?? []);
	const userTurns = $derived(messages.filter((m) => m.role === 'user').length);
	const s = $derived(data.daily?.saved_at ? data.daily.summary : null);
	const lastAssistant = $derived(messages.findLast((m) => m.role === 'assistant'));
	// Модель спросила число, «да/нет» или вариант — показываем кнопки (последняя реплика — её)
	const quickForm = $derived(messages.at(-1)?.role === 'assistant' && QUICK_TYPES.includes(messages.at(-1).form?.type) ? messages.at(-1).form : null);

	let model = $state(data.defaultModel);
	let text = $state('');
	let pending = $state(null); // ваш ответ, пока модель думает
	let busy = $state(false);
	let typing = $state(false); // ввод текстом вместо голоса
	let all = $state(false); // «Весь разговор»
	let forceVoice = $state(false); // ответить словами вместо быстрых кнопок
	let formEl = $state();

	// Голос и рот
	let level = $state(0);
	let shapes = $state(null);
	let speaking = $state(false);
	let voiceOn = $state(true);
	let voiceError = $state('');
	let subText = $state('');
	let subPos = $state(-1);
	let chunkBase = 0;
	let chunkStart = 0;
	let chunkDur = 0;
	let chunkLen = 0;
	let raf = 0;
	let voiceName = $state('xenia'); // выбранный голос: модель говорит о себе в его роде
	const voice = createVoice({
		show: false,
		onLevel: (v, sh) => {
			level = level * 0.4 + v * 0.6;
			shapes = sh;
		},
		onStart: (t, ms, part) => {
			// Кусок начал звучать: «Готовлю голос» закончено, субтитры идут по времени куска от его места в тексте
			thinkStep = -1;
			chunkBase = part?.offset ?? 0;
			chunkStart = performance.now() - (part?.skipMs ?? 0);
			chunkDur = ms;
			chunkLen = t.length;
		}
	});

	// Полоса обдумывания
	let thinkStages = $state([]);
	let thinkStep = $state(-1);

	function tickSubs() {
		if (chunkDur) subPos = chunkBase + Math.round(Math.min(1, (performance.now() - chunkStart) / chunkDur) * chunkLen);
		raf = requestAnimationFrame(tickSubs);
	}

	async function speak(said) {
		voiceError = '';
		subText = said.replace(/\s+/g, ' ').trim(); // как звучит: места кусков считаются по этому тексту
		subPos = 0;
		speaking = true;
		cancelAnimationFrame(raf);
		tickSubs();
		try {
			chunkDur = 0;
			// Растущие куски по цепочке: первый — одно предложение, звучит почти сразу (docs/voice)
			await voice.speakAll(said, readSpeaker());
		} catch (e) {
			voiceError = 'Озвучка не получилась: ' + e.message;
		} finally {
			cancelAnimationFrame(raf);
			speaking = false;
			subPos = -1;
			level = 0;
			thinkStep = -1;
		}
	}

	function stopVoice() {
		voice.stop();
		speaking = false;
		cancelAnimationFrame(raf);
		subPos = -1;
		level = 0;
	}

	function replay() {
		if (!lastAssistant) return;
		voice.stop();
		voice.unlock(); // прямо в нажатии — иначе iPhone не даст звук
		speak(lastAssistant.content);
	}

	function toggleVoice() {
		voiceOn = !voiceOn;
		try {
			localStorage.setItem('talk.voice', voiceOn ? '1' : '0');
		} catch {
			/* без запоминания */
		}
		if (!voiceOn) stopVoice();
	}

	// Микрофон: запись → распознавание → ответ уходит сам
	let rec = null;
	let micMode = $state('idle'); // idle | starting | rec | busy
	let micSec = $state(0);
	let micError = $state('');
	let micTimer;

	async function toggleMic() {
		micError = '';
		if (micMode === 'rec') return stopMic();
		if (micMode !== 'idle' || busy) return;
		stopVoice();
		voice.unlock(); // прямо в нажатии — чтобы потом прозвучал ответ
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
		pending = '…';
		thinkStages = stagesFor(true);
		thinkStep = 0;
		try {
			const said = await transcribe(await rec.stop());
			if (!said) {
				micError = 'Не расслышал — попробуйте ещё раз.';
				pending = null;
				thinkStep = -1;
			} else {
				text = said;
				await tick();
				formEl?.requestSubmit();
			}
		} catch (e) {
			micError = 'Не получилось распознать: ' + e.message;
			pending = null;
			thinkStep = -1;
		} finally {
			rec = null;
			micMode = 'idle';
		}
	}

	const stagesFor = (voiceIn) => [
		...(voiceIn ? [{ label: 'Распознаю речь', until: 0.3 }] : []),
		{ label: isMorning ? 'Думаю над ответом' : 'Подвожу итог дня', until: voiceOn ? 0.78 : 1 },
		...(voiceOn ? [{ label: 'Готовлю голос', until: 1 }] : [])
	];

	onMount(() => {
		voiceName = readSpeaker();
		try {
			const m = localStorage.getItem('talk.model');
			if (m && data.models.some((x) => x.id === m && x.available)) model = m;
			voiceOn = localStorage.getItem('talk.voice') !== '0';
		} catch {
			/* без запоминания */
		}
		return () => {
			voice.stop();
			clearInterval(micTimer);
			cancelAnimationFrame(raf);
			rec?.stop();
		};
	});

	const sending = ({ formData }) => {
		const finishing = !!formData.get('finish');
		const said = finishing ? data.finishText : formData.get('form') ? (answerFromData(quickForm, formData) ?? '') : String(formData.get('text') ?? '');
		busy = true;
		if (said) pending = said;
		// Распознавание уже прошло (если был голос) — дальше «думаю»
		if (thinkStep < 0) {
			thinkStages = stagesFor(false);
			thinkStep = 0;
		} else thinkStep = thinkStages.findIndex((x) => x.label !== 'Распознаю речь');
		text = '';
		forceVoice = false;
		stopVoice();
		if (voiceOn) voice.unlock(); // прямо в нажатии — иначе iPhone не даст звук
		return async ({ update, result }) => {
			// Запускаем озвучку сразу по ответу action, параллельно с обновлением __data.json (экономит сетевой круг)
			const reply = result.type === 'success' && !result.data?.saved ? result.data?.reply : null;
			if (voiceOn && reply) {
				thinkStep = thinkStages.length - 1; // «Готовлю голос» — до первого звука
				speak(reply);
			}
			await update({ reset: false });
			busy = false;
			pending = null;
			if (!voiceOn || !reply) thinkStep = -1;
		};
	};

	// Полоска шагов вверху
	const MORNING = ['Самочувствие', 'Тема дня', 'Вопрос дня', 'План'];
	const EVENING = ['Сводка', 'Разговор', 'Готово'];
	const stepNames = $derived(isMorning ? MORNING : EVENING);
	const stepNow = $derived(
		s ? stepNames.length : isMorning ? (userTurns === 0 ? 0 : userTurns <= 2 ? 1 : userTurns === 3 ? 2 : 3) : data.daily || busy ? 1 : 0
	);
	const faceMode = $derived(speaking ? 'speaking' : busy || thinkStep >= 0 ? 'thinking' : micMode === 'rec' ? 'listening' : 'idle');
	const started = $derived(!!data.daily || busy);
	const showMine = $derived(pending !== null);
</script>

<div class="scn-top">
	<a href="/" class="x" aria-label="Выйти"><Icon name="x" size={24} /></a>
	<div class="steps">{#each stepNames as _, i}<span class:on={i < Math.max(1, stepNow + (s ? 0 : 1))}></span>{/each}</div>
	<span class="t">{s ? 'Готово' : stepNames[Math.min(stepNow, stepNames.length - 1)]}</span>
</div>

{#if s}
	<!-- Итог -->
	{#if isMorning}
		<div class="appear">
			<div class="scn-title">На сегодня</div>
			{#if s.question}
				<div class="card">
					<div class="muted small"><Icon name="help-circle" size={18} /> Вопрос дня</div>
					<div class="q">{s.question}</div>
					<p class="small muted" style="margin: 8px 0 0">Он будет на экране «Сейчас» и в напоминаниях. Вечером спрошу, что вы заметили.</p>
				</div>
			{/if}
			{#if data.topic?.title || s.topic?.takeaway}
				<div class="card">
					<div class="muted small">Тема дня</div>
					{#if data.topic?.title}<div class="t2">{data.topic.title}</div>{/if}
					{#if s.topic?.takeaway}<p class="small" style="margin: 6px 0 0">Ваш вывод: {s.topic.takeaway}</p>{/if}
				</div>
			{/if}
			{#if s.plan?.length}
				<div class="card">
					<div class="muted small">План</div>
					<ul class="plan">{#each s.plan as x}<li>{x}</li>{/each}</ul>
				</div>
			{/if}
			<a href="/" class="btn big done-btn">Готово</a>
		</div>
	{:else}
		<div class="appear center">
			<div><Ring value={1} total={1} size={150} stroke={7} check title="День записан" /></div>
			<div class="scn-title" style="text-align: center">День записан</div>
			<p class="muted" style="margin: 0">Спасибо. Завтра утром продолжим</p>
			<div class="card left">
				<div class="row-sp"><span class="muted small">Последние {data.practice.total} дней</span><span><b class="acc">{data.practice.done}</b> <span class="muted small">из {data.practice.total} в практике</span></span></div>
				<div class="days" style="grid-template-columns: repeat({data.practice.list.length}, 1fr)">{#each data.practice.list as on}<span class:on></span>{/each}</div>
				{#if s.note}<p class="small" style="margin: 14px 0 0">{s.note}</p>{/if}
				{#if s.question_answer}<p class="small" style="margin: 6px 0 0"><span class="muted">По вопросу дня:</span> {s.question_answer}</p>{/if}
			</div>
			<a href="/" class="btn big done-btn">Готово</a>
		</div>
	{/if}
{:else if !started && !isMorning}
	<!-- Начало (вечер: сводка дня без лица) -->
	<div class="appear">
		<div class="head">
			<Ring value={data.day.ringDone} total={data.day.ringTotal} size={84} />
			<div><div class="t2">Итог дня</div><div class="muted small">остался этот разговор</div></div>
		</div>
		<div class="card">
			<div class="tiles">
				<div class="tile"><b>{data.day.postponed}</b><span>мысли отложено</span></div>
				<div class="tile">
					<b>{data.day.worryMinutes === null ? '—' : `${data.day.worryMinutes} мин`}{#if data.day.worryMinutes === 0}<Icon name="trophy" size={22} style="color: var(--accent)" label="Победа" />{/if}</b>
					<span>{data.day.worryMinutes === null ? 'времени для беспокойства не было' : 'беспокойства вечером'}</span>
				</div>
				{#if data.day.att}<div class="tile"><b>{data.day.att}</b><span>упражнение</span></div>{/if}
				{#if data.day.experiment}<div class="tile"><b>{data.day.experiment}</b><span>эксперимент</span></div>{/if}
			</div>
		</div>
		{#if data.day.question}
			<div class="card"><div class="muted small"><Icon name="help-circle" size={18} /> Вопрос дня</div><div class="q">{data.day.question}</div></div>
		{/if}
		<form method="POST" action="?/say" use:enhance={sending}>
			<input type="hidden" name="model" value={model} />
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="speaker" value={voiceName} />
			<input type="hidden" name="text" value="" />
			<button type="submit" class="big"><Icon name="message-circle" size={22} />Поговорить · 5–7 мин</button>
		</form>
		{#if form?.error}<p class="error small">{form.error}</p>{/if}
	</div>
{:else}
	{#if !started && isMorning}
		<div class="appear">
			<div class="scn-title">Доброе утро</div>
			<p class="muted" style="margin: 0 0 14px">День {data.days} · этап {data.n}{data.topic?.title ? ` · тема: ${data.topic.title}` : ''}</p>
		</div>
	{/if}

	<!-- Лицо общее для утреннего старта и разговора — при нажатии «Начать» 3D-аватар не пересоздаётся -->
	<Face avatar3d={data.avatar3d} {level} {shapes} mode={started ? faceMode : 'idle'} height={started && all ? 120 : 300} />

	{#if !started}
		<form method="POST" action="?/say" use:enhance={sending} class="appear">
			<input type="hidden" name="model" value={model} />
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="speaker" value={voiceName} />
			<input type="hidden" name="text" value="" />
			<button type="submit" class="big" style="margin-top: 20px"><Icon name="player-play" size={20} />Начать · 8–12 минут</button>
		</form>
		{#if form?.error}<p class="error small">{form.error}</p>{/if}
	{:else}
		<!-- Разговор -->
		<div class="allrow">
			<SpeedControl />
			<button type="button" class="chip" onclick={() => (all = !all)}><Icon name="message-2" size={18} />{all ? 'Свернуть' : 'Весь разговор'}</button>
		</div>

	{#if all}
		<div class="transcript appear-one">
			{#each messages as m}
				<div class="msg" class:u={m.role === 'user'}><div class="who">{m.role === 'user' ? 'Вы' : 'Собеседник'}</div>{m.content}</div>
			{/each}
			{#if pending && pending !== '…'}<div class="msg u"><div class="who">Вы</div>{pending}</div>{/if}
			<form
				method="POST"
				action="?/restart"
				use:enhance
				class="restart"
				onsubmit={(e) => confirm(isMorning ? 'Начать утро заново? Этот разговор удалится.' : 'Начать итог дня заново? Разговор удалится, записи останутся.') || e.preventDefault()}
			>
				<input type="hidden" name="kind" value={data.kind} />
				<input type="hidden" name="speaker" value={voiceName} />
				<button type="submit" class="link small">начать заново</button>
			</form>
		</div>
	{:else if showMine}
		<div class="mine appear-one">
			<div class="who">Вы</div>
			<div class="said">{pending === '…' ? '' : pending}</div>
			{#if thinkStep >= 0}<Thinking stages={thinkStages} step={thinkStep} />{/if}
		</div>
	{:else if lastAssistant}
		<div class="subwrap">
			<Subtitles text={speaking ? subText : lastAssistant.content} pos={speaking ? subPos : -1} lines={speaking ? 5 : 6} />
			{#if thinkStep >= 0}<Thinking stages={thinkStages} step={thinkStep} />{/if}
		</div>
	{:else if thinkStep >= 0}
		<div class="subwrap"><Thinking stages={thinkStages} step={thinkStep} /></div>
	{/if}

	{#if form?.error}<p class="error small">{form.error}</p>{/if}
	{#if micError}<p class="error small">{micError}</p>{/if}
	{#if voiceError}<p class="error small">{voiceError}</p>{/if}

	{#if quickForm && !busy && thinkStep < 0 && micMode === 'idle' && !forceVoice}
		{#key messages.length}<QuickAnswer form={quickForm} hidden={{ model, kind: data.kind, speaker: voiceName }} submit={sending} />{/key}
		<div class="more small">
			<button type="button" class="link" onclick={() => (forceVoice = true)}>ответить своими словами</button>
			{#if userTurns >= 2}
				· <form method="POST" action="?/say" use:enhance={sending} style="display: inline">
					<input type="hidden" name="model" value={model} />
					<input type="hidden" name="kind" value={data.kind} />
					<input type="hidden" name="speaker" value={voiceName} />
					<button type="submit" name="finish" value="1" class="link" disabled={busy}>подвести итог</button>
				</form>
			{/if}
		</div>
	{:else}
		<form method="POST" action="?/say" use:enhance={sending} bind:this={formEl} class="controls">
			<input type="hidden" name="model" value={model} />
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="speaker" value={voiceName} />
			{#if typing}
				<textarea name="text" data-novoice="1" bind:value={text} rows="2" placeholder="Ваш ответ" disabled={busy}></textarea>
				<div class="row" style="margin-top: 10px">
					<button type="button" class="secondary" onclick={() => (typing = false)}>Голосом</button>
					<button type="submit" class="big" style="flex: 1" disabled={busy || !text.trim()}>Ответить</button>
				</div>
			{:else}
				<input type="hidden" name="text" value={text} />
				<div class="hint muted">
					{#if micMode === 'rec'}<span class="wave"><i></i><i></i><i></i><i></i></span> Слушаю… {micSec} с — нажмите, когда закончите
					{:else if busy || thinkStep >= 0}&nbsp;
					{:else if speaking}Говорит…
					{:else}Нажмите и ответьте голосом{/if}
				</div>
				<div class="ctl">
					<button type="button" class="side" aria-label={speaking ? 'Остановить голос' : 'Повторить голосом'} onclick={() => (speaking ? stopVoice() : replay())} disabled={busy}>
						<Icon name={speaking ? 'player-pause' : 'refresh'} size={24} />
					</button>
					<button type="button" class="mic" class:rec={micMode === 'rec'} aria-label={micMode === 'rec' ? 'Готово — отправить' : 'Ответить голосом'} onclick={toggleMic} disabled={busy || micMode === 'starting' || micMode === 'busy'}>
						<Icon name={micMode === 'rec' ? 'player-stop' : 'microphone'} size={34} />
					</button>
					<button type="button" class="side" aria-label="Написать текстом" onclick={() => (typing = true)}><Icon name="keyboard" size={24} /></button>
				</div>
			{/if}
			<div class="more small">
				{#if quickForm}<button type="button" class="link" onclick={() => (forceVoice = false)}>к вариантам</button> · {/if}
				<button type="button" class="link" onclick={toggleVoice}>{voiceOn ? 'без звука' : 'со звуком'}</button>
				{#if userTurns >= 2} · <button type="submit" name="finish" value="1" class="link" disabled={busy}>подвести итог</button>{/if}
			</div>
		</form>
	{/if}
	{/if}
{/if}

<style>
	.q {
		font-size: 18px;
		line-height: 1.5;
		margin-top: 4px;
	}
	.t2 {
		font-weight: 500;
		font-size: 19px;
	}
	.plan {
		margin: 6px 0 0;
		padding-left: 20px;
	}
	.done-btn {
		margin-top: 24px;
	}
	.center {
		text-align: center;
	}
	.left {
		text-align: left;
	}
	.row-sp {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
	}
	.acc {
		color: var(--accent);
		font-weight: 500;
		font-size: 20px;
	}
	.days {
		display: grid;
		gap: 4px;
		margin-top: 12px;
	}
	.days span {
		height: 22px;
		border-radius: 5px;
		background: var(--line);
	}
	.days span.on {
		background: var(--accent);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 18px;
	}
	.allrow {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin: 12px 0 0;
	}
	.chip {
		border: 1px solid var(--line);
		color: var(--muted);
		font-weight: 400;
		font-size: 14px;
		padding: 4px 12px;
		gap: 6px;
		border-radius: 14px;
	}
	.subwrap,
	.mine {
		margin-top: 10px;
		min-height: 120px;
	}
	.who {
		font-size: 12px;
		color: var(--icon);
	}
	.said {
		font-size: 19px;
		line-height: 1.6;
	}
	.transcript {
		margin-top: 10px;
	}
	.msg {
		margin-bottom: 14px;
		font-size: 15px;
		line-height: 1.55;
		white-space: pre-wrap;
	}
	.msg.u {
		padding-left: 14px;
		border-left: 2px solid var(--accent);
	}
	.controls {
		margin-top: 12px;
	}
	.hint {
		text-align: center;
		font-size: 14px;
		min-height: 24px;
		margin: 6px 0 10px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
	}
	.ctl {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 34px;
	}
	.side {
		border: none;
		color: var(--icon);
		padding: 8px;
	}
	.side.onk {
		color: var(--accent);
	}
	.mic {
		width: 84px;
		height: 84px;
		border-radius: 42px;
		padding: 0;
	}
	@keyframes pl {
		50% {
			box-shadow: 0 0 0 12px var(--accent-soft);
		}
	}
	.mic.rec {
		background: var(--accent-soft);
		animation: pl 1.1s ease-in-out infinite;
	}
	.more {
		text-align: center;
		margin-top: 10px;
		color: var(--muted);
	}
	.restart {
		text-align: center;
		margin-top: 6px;
	}
</style>
