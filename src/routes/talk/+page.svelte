<script>
	// Разговор о схеме беспокойства (этап 1) в фокусном формате сценария (как /daily):
	// 3D/2D лицо, субтитры, полоса обдумывания, большой микрофон, чистый экран проверки черновика.
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { createVoice, readSpeaker } from '$lib/speak.js';
	import { startRecording, transcribe } from '$lib/recorder.js';
	import { BELIEF_TYPES, COPING } from '$lib/labels.js';
	import Face from '$lib/Face.svelte';
	import Subtitles from '$lib/Subtitles.svelte';
	import SpeedControl from '$lib/SpeedControl.svelte';
	import Thinking from '$lib/Thinking.svelte';
	import Icon from '$lib/Icon.svelte';

	let { data, form } = $props();

	const FINISH_TEXT = 'Давайте подведём итог.';

	let model = $state(data.defaultModel);
	let voiceName = $state('xenia');
	let voiceOn = $state(true);
	let text = $state('');
	let pending = $state(null);
	let busy = $state(false);
	let typing = $state(false);
	let all = $state(false);
	let backToTalk = $state(false);
	let error = $state('');
	let level = $state(0);
	let shapes = $state(null);
	let speaking = $state(false);
	let subText = $state('');
	let subPos = $state(-1);
	let chunkBase = 0;
	let chunkStart = 0;
	let chunkDur = 0;
	let chunkLen = 0;
	let raf = 0;
	let thinkStages = $state([]);
	let thinkStep = $state(-1);

	const voice = createVoice({
		show: false,
		onLevel: (v, sh) => {
			level = level * 0.4 + v * 0.6;
			shapes = sh;
		},
		onStart: (t, ms, part) => {
			thinkStep = -1;
			chunkBase = part?.offset ?? 0;
			chunkStart = performance.now() - (part?.skipMs ?? 0);
			chunkDur = ms;
			chunkLen = t.length;
		}
	});

	const messages = $derived(data.conv?.messages ?? []);
	const draft = $derived(data.conv?.draft ?? null);
	const userTurns = $derived(messages.filter((m) => m.role === 'user').length);
	const lastAssistant = $derived(messages.findLast((m) => m.role === 'assistant'));
	const started = $derived(messages.length > 0 || busy);
	const showDraft = $derived(!!draft && !backToTalk && !busy);
	const faceMode = $derived(speaking ? 'speaking' : busy || thinkStep >= 0 ? 'thinking' : micMode === 'rec' ? 'listening' : 'idle');
	const showMine = $derived(pending !== null);
	const stepNames = ['Начало', 'Разговор', 'Черновик'];
	const stepNow = $derived(showDraft || form?.saved ? 2 : started ? 1 : 0);

	function tickSubs() {
		if (chunkDur) subPos = chunkBase + Math.round(Math.min(1, (performance.now() - chunkStart) / chunkDur) * chunkLen);
		raf = requestAnimationFrame(tickSubs);
	}

	async function speak(said) {
		subText = said.replace(/\s+/g, ' ').trim();
		subPos = 0;
		speaking = true;
		cancelAnimationFrame(raf);
		tickSubs();
		try {
			chunkDur = 0;
			await voice.speakAll(said, readSpeaker());
		} catch (e) {
			error = 'Ответ не озвучен: ' + (e?.message ?? e);
		} finally {
			cancelAnimationFrame(raf);
			speaking = false;
			subPos = -1;
			level = 0;
			shapes = null;
			thinkStep = -1;
		}
	}

	function stopVoice() {
		voice.stop();
		speaking = false;
		cancelAnimationFrame(raf);
		subPos = -1;
		level = 0;
		shapes = null;
	}

	function replay() {
		if (!lastAssistant) return;
		voice.stop();
		voice.unlock();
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

	const stagesFor = (voiceIn) => [
		...(voiceIn ? [{ label: 'Распознаю речь', until: 0.3 }] : []),
		{ label: 'Думаю над ответом', until: voiceOn ? 0.78 : 1 },
		...(voiceOn ? [{ label: 'Готовлю голос', until: 1 }] : [])
	];

	// Микрофон через общий recorder.js
	let rec = null;
	let micMode = $state('idle');
	let micSec = $state(0);
	let micError = $state('');
	let micTimer;

	async function toggleMic() {
		micError = '';
		if (micMode === 'rec') return stopMic();
		if (micMode !== 'idle' || busy) return;
		stopVoice();
		if (voiceOn) voice.unlock();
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
				await send(said, true);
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

	async function send(msg, alreadyUnlocked = false) {
		if (busy) return;
		error = '';
		stopVoice();
		if (!alreadyUnlocked && voiceOn) voice.unlock();
		busy = true;
		backToTalk = false;
		if (msg) pending = msg;
		if (thinkStep < 0) {
			thinkStages = stagesFor(false);
			thinkStep = 0;
		} else thinkStep = thinkStages.findIndex((x) => x.label !== 'Распознаю речь');
		try {
			const res = await fetch('/api/talk', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ text: msg, model, speaker: voiceName })
			});
			const out = await res.json().catch(() => ({}));
			if (!res.ok) {
				error = out.error ?? `Ошибка ${res.status}`;
				thinkStep = -1;
				return;
			}
			if (msg === text) text = '';
			if (voiceOn && out.reply && !out.draft) {
				thinkStep = thinkStages.length - 1;
				speak(out.reply);
			} else thinkStep = -1;
			await invalidateAll();
		} catch (e) {
			error = 'Нет связи с сервером: ' + (e?.message ?? e);
			thinkStep = -1;
		} finally {
			busy = false;
			pending = null;
		}
	}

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
</script>

<div class="scn-top">
	<a href="/path" class="x" aria-label="Выйти"><Icon name="x" size={24} /></a>
	<div class="steps">{#each stepNames as _, i}<span class:on={i <= stepNow}></span>{/each}</div>
	<span class="t">{stepNames[stepNow]}</span>
</div>

{#if form?.saved}
	<div class="appear">
		<div class="scn-title">Схема сохранена</div>
		<p class="done card">
			Схема обновлена, добавлено убеждений — {form.beliefs}.
		</p>
		<a href="/formulation" class="btn big">Посмотреть схему</a>
		<a href="/beliefs" class="btn big secondary" style="margin-top: 10px">К убеждениям</a>
	</div>
{:else if showDraft}
	<!-- Чистый режим проверки черновика без чата и микрофона -->
	<div class="appear">
		<div class="row-sp" style="margin-bottom: 10px">
			<div class="scn-title" style="margin: 0">Черновик схемы</div>
			<button type="button" class="link small" onclick={() => (backToTalk = true)}>← К разговору</button>
		</div>
		<p class="small muted" style="margin-top: 0">Проверьте и поправьте своими словами перед сохранением.</p>

		<form method="POST" action="?/save" class="card">
			<label for="d1">Что запускает беспокойство</label>
			<textarea id="d1" name="trigger_examples">{draft.formulation.trigger_examples}</textarea>
			<label for="d2">Как оно разворачивается</label>
			<textarea id="d2" name="worry_chain">{draft.formulation.worry_chain}</textarea>
			<label for="d3">Что пугает в самом беспокойстве</label>
			<textarea id="d3" name="type2_worry">{draft.formulation.type2_worry}</textarea>

			<p><b>Что делаете, чтобы справиться</b></p>
			{#each COPING as c}
				<label class="inline" style="display: flex">
					<input type="checkbox" name="coping" value={c.id} checked={draft.formulation.coping.checked.includes(c.id)} />
					{c.label}
				</label>
			{/each}
			<label for="d4">Другое</label>
			<textarea id="d4" name="coping_other" style="min-height: 60px">{draft.formulation.coping.other}</textarea>

			<h2>Убеждения</h2>
			{#if !draft.beliefs.length}<p class="muted small">Модель не выделила убеждений. Их можно добавить на экране «Убеждения».</p>{/if}
			<input type="hidden" name="belief_count" value={draft.beliefs.length} />
			{#each draft.beliefs as b, i}
				<div class="belief">
					<label class="inline" style="display: flex">
						<input type="checkbox" name="b{i}_use" value="1" checked /> сохранить
					</label>
					<select name="b{i}_type">
						{#each BELIEF_TYPES as t}<option value={t.id} selected={t.id === b.type}>{t.label}</option>{/each}
					</select>
					<textarea name="b{i}_text" style="min-height: 60px">{b.text}</textarea>
					<label class="inline small">
						Верю на <input type="number" name="b{i}_percent" min="0" max="100" value={b.percent ?? ''} style="width: 80px" /> %
					</label>
				</div>
			{/each}

			{#if form?.error}<p class="error">{form.error}</p>{/if}
			<p style="margin-bottom: 0"><button type="submit" class="big">Сохранить в схему и убеждения</button></p>
		</form>
	</div>
{:else}
	<!-- Старт и активный разговор с одним общим 3D/2D лицом -->
	{#if !started}
		<div class="appear">
			<div class="scn-title">Разговор о схеме</div>
			<p class="muted" style="margin: 0 0 14px">
				Вопросы по одному — и в конце черновик вашей схемы беспокойства и убеждений.
			</p>
		</div>
	{/if}

	<Face avatar3d={data.avatar3d} {level} {shapes} mode={started ? faceMode : 'idle'} height={started && all ? 120 : 280} />

	{#if !started}
		<button type="button" class="big" style="margin-top: 18px" onclick={() => send('')}>
			<Icon name="player-play" size={20} />Начать разговор
		</button>
		{#if data.hasFormulation}
			<p class="muted small" style="margin-top: 10px">Схема уже заполнена: при сохранении обновятся только поля из нового черновика.</p>
		{/if}
		{#if error}<p class="error small">{error}</p>{/if}
	{:else}
		<div class="allrow">
			<SpeedControl />
			<div style="display: flex; gap: 8px; align-items: center">
				{#if draft}<button type="button" class="chip" onclick={() => (backToTalk = false)}>К черновику</button>{/if}
				<button type="button" class="chip" onclick={() => (all = !all)}><Icon name="message-2" size={18} />{all ? 'Свернуть' : 'Весь разговор'}</button>
			</div>
		</div>

		{#if all}
			<div class="transcript appear-one">
				{#each messages as m (m.id)}
					<div class="msg" class:u={m.role === 'user'}><div class="who">{m.role === 'user' ? 'Вы' : 'Собеседник'}</div>{m.content}</div>
				{/each}
				{#if pending && pending !== '…'}<div class="msg u"><div class="who">Вы</div>{pending}</div>{/if}
				<form method="POST" action="?/new" class="restart" onsubmit={(e) => confirm('Отложить этот разговор и начать новый? Он останется в базе.') || e.preventDefault()}>
					<button type="submit" class="link small">Начать заново</button>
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

		{#if error}<p class="error small">{error}</p>{/if}
		{#if micError}<p class="error small">{micError}</p>{/if}

		<div class="controls">
			{#if typing}
				<textarea data-novoice="1" bind:value={text} rows="2" maxlength="4000" placeholder="Ваш ответ" disabled={busy}></textarea>
				<div class="row" style="margin-top: 10px">
					<button type="button" class="secondary" onclick={() => (typing = false)}>Голосом</button>
					<button type="button" class="big" style="flex: 1" disabled={busy || !text.trim()} onclick={() => send(text.trim())}>Ответить</button>
				</div>
			{:else}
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
				<button type="button" class="link" onclick={toggleVoice}>{voiceOn ? 'без звука' : 'со звуком'}</button>
				{#if userTurns >= 3 && !draft} · <button type="button" class="link" disabled={busy} onclick={() => send(FINISH_TEXT)}>подвести итог</button>{/if}
			</div>
		</div>
	{/if}
{/if}

<style>
	.row-sp {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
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
		margin-top: 12px;
		color: var(--muted);
	}
	.restart {
		text-align: center;
		margin: 14px 0 4px;
	}
	.belief {
		border-top: 1px solid var(--line);
		padding: 10px 0;
	}
</style>
