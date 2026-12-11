<script>
	// Разбор этапа и промежуточный разбор в фокусном формате сценария (как /daily):
	// без шапки и нижней панели, лицо + субтитры + полоса обдумывания + микрофон,
	// «Весь разговор» раскрывает переписку, настройки модели и голоса — в Настройках.
	import { enhance } from '$app/forms';
	import { onMount, tick } from 'svelte';
	import { fmtDate } from '$lib/labels.js';
	import { createVoice, readSpeaker } from '$lib/speak.js';
	import { startRecording, transcribe } from '$lib/recorder.js';
	import QuickAnswer from '$lib/QuickAnswer.svelte';
	import { QUICK_TYPES, answerFromData } from '$lib/form-answer.js';
	import Face from '$lib/Face.svelte';
	import Subtitles from '$lib/Subtitles.svelte';
	import SpeedControl from '$lib/SpeedControl.svelte';
	import Thinking from '$lib/Thinking.svelte';
	import Icon from '$lib/Icon.svelte';

	let { data, form } = $props();

	let model = $state(data.defaultModel);
	let text = $state('');
	let pending = $state(null);
	let busy = $state(false);
	let typing = $state(false);
	let all = $state(false);
	let forceVoice = $state(false);
	let newOne = $state(false);
	let sayForm = $state();
	let vals = $state({});
	let touched = $state({});

	// Голос и рот (встроенный Face, без SpeechOverlay)
	let voiceName = $state('xenia');
	let voiceOn = $state(true);
	let speaking = $state(false);
	let voiceError = $state('');
	let level = $state(0);
	let shapes = $state(null);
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

	function tickSubs() {
		if (chunkDur) subPos = chunkBase + Math.round(Math.min(1, (performance.now() - chunkStart) / chunkDur) * chunkLen);
		raf = requestAnimationFrame(tickSubs);
	}

	async function speak(said) {
		voiceError = '';
		subText = said.replace(/\s+/g, ' ').trim();
		subPos = 0;
		speaking = true;
		cancelAnimationFrame(raf);
		tickSubs();
		try {
			chunkDur = 0;
			await voice.speakAll(said, readSpeaker());
		} catch (e) {
			voiceError = 'Озвучка не получилась: ' + e.message;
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

	// Микрофон: запись → распознавание → автоотправка
	let rec = null;
	let micMode = $state('idle');
	let micSec = $state(0);
	let micError = $state('');
	let micTimer;

	const stagesFor = (voiceIn) => [
		...(voiceIn ? [{ label: 'Распознаю речь', until: 0.3 }] : []),
		{ label: 'Думаю над ответом', until: voiceOn ? 0.78 : 1 },
		...(voiceOn ? [{ label: 'Готовлю голос', until: 1 }] : [])
	];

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
				text = text.trim() ? text.replace(/\s*$/, ' ') + said : said;
				await tick();
				sayForm?.requestSubmit();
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

	const messages = $derived(data.review?.messages ?? []);
	const userTurns = $derived(messages.filter((m) => m.role === 'user').length);
	const summary = $derived(data.review?.model_summary ?? null);
	const isStage = $derived(data.kind === 'stage');
	const lastAssistant = $derived(messages.findLast((m) => m.role === 'assistant'));
	const rated = $derived(messages.flatMap((m) => m.ratings ?? []).length);
	const lastForm = $derived(messages.at(-1)?.role === 'assistant' && messages.at(-1).form?.type === 'ratings' ? messages.at(-1).form : null);
	const valOf = (b) => vals[b.id] ?? b.last ?? 50;
	const quickForm = $derived(messages.at(-1)?.role === 'assistant' && QUICK_TYPES.includes(messages.at(-1).form?.type) ? messages.at(-1).form : null);
	const anyTouched = $derived(!!lastForm?.beliefs.some((b) => touched[b.id]));
	const hasSavedCard = $derived(!data.review && !busy && data.last && !newOne && (isStage || data.sinceLast < 7));
	const started = $derived(!!data.review || busy);
	const faceMode = $derived(speaking ? 'speaking' : busy || thinkStep >= 0 ? 'thinking' : micMode === 'rec' ? 'listening' : 'idle');
	const showMine = $derived(pending !== null);
	const hasInteractiveForm = $derived(!!(lastForm || quickForm) && !busy && thinkStep < 0 && micMode === 'idle');
	const stepNames = ['Начало', 'Разбор', 'Итог'];
	const stepNow = $derived(hasSavedCard || summary ? 2 : started ? 1 : 0);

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
		const said = finishing
			? data.finishText
			: formData.get('form')
				? lastForm
					? 'Оценки сейчас: ' + lastForm.beliefs.filter((b) => touched[b.id]).map((b) => `${valOf(b)}%`).join(', ')
					: (answerFromData(quickForm, formData) ?? '')
				: String(formData.get('text') ?? '');
		busy = true;
		if (said) pending = said;
		if (thinkStep < 0) {
			thinkStages = stagesFor(false);
			thinkStep = 0;
		} else thinkStep = thinkStages.findIndex((x) => x.label !== 'Распознаю речь');
		text = '';
		forceVoice = false;
		stopVoice();
		if (voiceOn) voice.unlock();
		return async ({ update, result }) => {
			const reply = result.type === 'success' && !result.data?.hasSummary ? result.data?.reply : null;
			if (voiceOn && reply) {
				thinkStep = thinkStages.length - 1;
				speak(reply);
			}
			await update({ reset: false });
			busy = false;
			pending = null;
			if (result.type === 'success') {
				vals = {};
				touched = {};
			}
			if (!voiceOn || !reply) thinkStep = -1;
		};
	};
</script>

<div class="scn-top">
	<a href={isStage ? '/finish' : '/path'} class="x" aria-label="Выйти"><Icon name="x" size={24} /></a>
	<div class="steps">{#each stepNames as _, i}<span class:on={i <= stepNow}></span>{/each}</div>
	<span class="t">{stepNames[stepNow]}</span>
</div>

{#if hasSavedCard}
	<!-- Итог уже сохранён -->
	<div class="appear">
		<div class="scn-title">{isStage ? 'Итог этапа сохранён' : 'Разбор сохранён'}</div>
		<p class="muted small" style="margin: 0 0 14px">Этап {data.stage}: {data.title} · {fmtDate(data.last.saved_at)}</p>
		{#if form?.saved}<p class="done">Итог сохранён.</p>{/if}
		<div class="card">
			{#if data.last.user_summary?.learned}<p style="margin-top: 0"><b>Что я понял.</b> {data.last.user_summary.learned}</p>{/if}
			{#if data.last.user_summary?.still_hard}<p><b>Что пока трудно.</b> {data.last.user_summary.still_hard}</p>{/if}
			{#if data.last.user_summary?.next_focus}<p style="margin-bottom: 0"><b>На чём сосредоточиться.</b> {data.last.user_summary.next_focus}</p>{/if}
		</div>
		{#if isStage}
			<a href="/finish" class="btn big" style="margin-top: 14px">{form?.saved ? 'Вернуться к итогу этапа' : 'К итогу этапа'}</a>
		{:else}
			<p class="small muted">Следующий промежуточный разбор — через неделю после этого{data.sinceLast < 7 ? ` (через ${7 - data.sinceLast} дн.)` : ''}.</p>
			<a href="/" class="btn big" style="margin-top: 10px">Готово</a>
		{/if}
		<p class="small center" style="margin-top: 14px">
			<button type="button" class="link small" onclick={() => (newOne = true)}>Начать новый разбор</button>
		</p>
		{#if data.saved.length > 1}
			<details class="saved-list">
				<summary class="small muted">Прошлые итоги ({data.saved.length})</summary>
				{#each data.saved as r (r.id)}
					<div class="card small">
						<div class="muted"><b>Этап {r.stage}</b> · {data.kinds[r.kind] ?? 'Итог этапа'} · {fmtDate(r.saved_at)}</div>
						<p style="margin: 6px 0 0"><b>Понял:</b> {r.user_summary?.learned}</p>
						{#if r.user_summary?.still_hard}<p style="margin: 4px 0 0"><b>Трудно:</b> {r.user_summary.still_hard}</p>{/if}
						{#if r.user_summary?.next_focus}<p style="margin: 4px 0 0"><b>Дальше:</b> {r.user_summary.next_focus}</p>{/if}
					</div>
				{/each}
			</details>
		{/if}
	</div>
{:else if summary}
	<!-- Сохранение итога после разговора -->
	<form method="POST" action="?/save" use:enhance class="appear">
		<input type="hidden" name="kind" value={data.kind} />
		<input type="hidden" name="speaker" value={voiceName} />
		<div class="scn-title">{isStage ? 'Итог этапа' : 'Итог разбора'}</div>
		{#if isStage && summary.ready_reason}
			<div class="verdict" class:ready={summary.ready}>
				<b>Мнение модели: {summary.ready ? 'вы готовы к следующему этапу' : 'стоит задержаться на этом этапе'}.</b>
				<div>{summary.ready_reason}</div>
				<div class="small muted">
					Это мнение, а не решение.
					{#if data.unlock.hasRule}Формальные условия: {data.unlock.ok ? 'все выполнены' : 'выполнены не все'}.{/if}
				</div>
			</div>
		{/if}
		<div class="card">
			<p class="small muted" style="margin-top: 0">Модель предложила итог — поправьте своими словами.</p>
			<label for="l">Что я понял</label>
			<textarea id="l" name="learned">{summary.learned}</textarea>
			<label for="h">Что пока трудно</label>
			<textarea id="h" name="still_hard">{summary.still_hard}</textarea>
			<label for="n">На чём сосредоточиться дальше</label>
			<textarea id="n" name="next_focus">{summary.next_focus}</textarea>
			{#if form?.error}<p class="error small">{form.error}</p>{/if}
			<p style="margin-bottom: 0"><button type="submit" class="big">Сохранить итог</button></p>
		</div>
	</form>
{:else}
	<!-- Старт и активный разговор с одним общим лицом -->
	{#if !started}
		<div class="appear">
			<nav class="tabs">
				<a href="/review" class:on={isStage}>Итог этапа</a>
				<a href="/review?kind=interim" class:on={!isStage}>Промежуточный разбор</a>
			</nav>
			<div class="scn-title">{data.kindLabel}</div>
			<p class="muted" style="margin: 0 0 14px">
				Этап {data.stage}: {data.title}.
				{isStage ? 'Короткий разговор по вашим записям, переоценка убеждений и итог.' : 'Проверка посреди этапа: 3–5 вопросов, что получается и что мешает.'}
			</p>
			{#if data.otherOpen}
				<p class="small muted" style="margin: 0 0 10px">
					Есть незаконченный {isStage ? 'промежуточный разбор' : 'разбор итога этапа'} —
					<a href={isStage ? '/review?kind=interim' : '/review'}>продолжить</a>.
				</p>
			{/if}
		</div>
	{/if}

	<Face avatar3d={data.avatar3d} {level} {shapes} mode={started ? faceMode : 'idle'} height={started && all ? 120 : 280} />

	{#if !started}
		<form method="POST" action="?/say" use:enhance={sending} class="appear">
			<input type="hidden" name="model" value={model} />
			<input type="hidden" name="kind" value={data.kind} />
			<input type="hidden" name="speaker" value={voiceName} />
			<input type="hidden" name="text" value="" />
			<button type="submit" class="big" style="margin-top: 18px">
				<Icon name="player-play" size={20} />{isStage ? 'Начать разбор этапа' : 'Начать промежуточный разбор'}
			</button>
		</form>
		{#if form?.error}<p class="error small">{form.error}</p>{/if}
		{#if data.saved.length}
			<details class="saved-list">
				<summary class="small muted">Сохранённые итоги ({data.saved.length})</summary>
				{#each data.saved as r (r.id)}
					<div class="card small">
						<div class="muted"><b>Этап {r.stage}</b> · {data.kinds[r.kind] ?? 'Итог этапа'} · {fmtDate(r.saved_at)}</div>
						<p style="margin: 6px 0 0"><b>Понял:</b> {r.user_summary?.learned}</p>
					</div>
				{/each}
			</details>
		{/if}
	{:else}
		<div class="allrow">
			<SpeedControl />
			<button type="button" class="chip" onclick={() => (all = !all)}><Icon name="message-2" size={18} />{all ? 'Свернуть' : 'Весь разговор'}</button>
		</div>

		{#if all}
			<div class="transcript appear-one">
				{#each messages as m}
					<div class="msg" class:u={m.role === 'user'}>
						<div class="who">{m.role === 'user' ? 'Вы' : 'Собеседник'}</div>
						{m.content}
						{#if m.ratings?.length}
							<div class="rated small muted">
								Записано: {m.ratings.map((r) => `«${r.text}» — ${r.percent}%`).join('; ')}
							</div>
						{/if}
					</div>
				{/each}
				{#if pending && pending !== '…'}<div class="msg u"><div class="who">Вы</div>{pending}</div>{/if}
				<form
					method="POST"
					action="?/restart"
					use:enhance
					class="restart"
					onsubmit={(e) => confirm('Начать разбор заново? Этот разговор удалится (записанные оценки убеждений останутся).') || e.preventDefault()}
				>
					<input type="hidden" name="kind" value={data.kind} />
					<input type="hidden" name="speaker" value={voiceName} />
					<button type="submit" class="link small">Начать разбор заново</button>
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
				{#if lastAssistant.ratings?.length}
					<div class="rated small muted">
						Записал оценки: {lastAssistant.ratings.map((r) => `${r.percent}%`).join(', ')}
					</div>
				{/if}
				{#if thinkStep >= 0}<Thinking stages={thinkStages} step={thinkStep} />{/if}
			</div>
		{:else if thinkStep >= 0}
			<div class="subwrap"><Thinking stages={thinkStages} step={thinkStep} /></div>
		{/if}

		{#if form?.error}<p class="error small">{form.error}</p>{/if}
		{#if micError}<p class="error small">{micError}</p>{/if}
		{#if voiceError}<p class="error small">{voiceError}</p>{/if}

		{#if hasInteractiveForm && !forceVoice}
			{#if lastForm}
				<form method="POST" action="?/say" use:enhance={sending} class="card sliders">
					<input type="hidden" name="model" value={model} />
					<input type="hidden" name="kind" value={data.kind} />
					<input type="hidden" name="speaker" value={voiceName} />
					<input type="hidden" name="form" value="1" />
					<p class="small muted" style="margin-top: 0">Насколько вы верите в это сейчас? Подвиньте ползунок — оценка запишется.</p>
					{#each lastForm.beliefs as b (b.id)}
						<div class="slider" class:off={!touched[b.id]}>
							<div class="stext">«{b.text}»</div>
							<div class="srow">
								<input
									type="range"
									min="0"
									max="100"
									step="5"
									name={touched[b.id] ? `r${b.id}` : undefined}
									value={valOf(b)}
									aria-label={`Вера в «${b.text}», %`}
									oninput={(e) => {
										vals[b.id] = +e.currentTarget.value;
										touched[b.id] = true;
									}}
								/>
								<b class="sval">{touched[b.id] ? `${valOf(b)}%` : '—'}</b>
							</div>
							<div class="small muted">
								{#if b.last !== null}было {b.last}% ·{/if}
								{#if !touched[b.id]}
									<button type="button" class="link small" onclick={() => (touched[b.id] = true)}>{b.last !== null ? `оставить ${b.last}%` : 'оценить 50%'}</button>
								{:else}
									<button type="button" class="link small" onclick={() => { touched[b.id] = false; delete vals[b.id]; }}>не оценивать</button>
								{/if}
							</div>
						</div>
					{/each}
					<button type="submit" class="big" disabled={!anyTouched}>Ответить оценками</button>
				</form>
			{:else if quickForm}
				{#key messages.length}<QuickAnswer form={quickForm} hidden={{ model, kind: data.kind, speaker: voiceName }} submit={sending} />{/key}
			{/if}
			<div class="more small">
				<button type="button" class="link" onclick={() => (forceVoice = true)}>ответить своими словами</button>
				{#if userTurns >= (isStage ? 3 : 2)}
					· <form method="POST" action="?/say" use:enhance={sending} style="display: inline">
						<input type="hidden" name="model" value={model} />
						<input type="hidden" name="kind" value={data.kind} />
						<input type="hidden" name="speaker" value={voiceName} />
						<button type="submit" name="finish" value="1" class="link" disabled={busy}>подвести итог</button>
					</form>
				{/if}
			</div>
		{:else}
			<form method="POST" action="?/say" use:enhance={sending} bind:this={sayForm} class="controls">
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
					{#if hasInteractiveForm}<button type="button" class="link" onclick={() => (forceVoice = false)}>к вариантам</button> · {/if}
					<button type="button" class="link" onclick={toggleVoice}>{voiceOn ? 'без звука' : 'со звуком'}</button>
					{#if userTurns >= (isStage ? 3 : 2)} · <button type="submit" name="finish" value="1" class="link" disabled={busy}>подвести итог</button>{/if}
				</div>
				{#if rated}<p class="small muted center" style="margin: 6px 0 0">Оценок убеждений записано: {rated}</p>{/if}
			</form>
		{/if}
	{/if}
{/if}

<style>
	.tabs {
		display: flex;
		gap: 8px;
		margin: 0 0 12px;
		flex-wrap: wrap;
	}
	.tabs a {
		padding: 6px 12px;
		border-radius: 999px;
		border: 1px solid var(--line);
		text-decoration: none;
		color: var(--muted);
		font-size: 14px;
	}
	.tabs a.on {
		border-color: var(--accent);
		color: var(--accent);
		background: var(--accent-soft);
		font-weight: 500;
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
	.rated {
		margin-top: 6px;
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
	.center {
		text-align: center;
	}
	.saved-list {
		margin-top: 18px;
	}
	.saved-list summary {
		cursor: pointer;
	}
	.verdict {
		padding: 12px 14px;
		border-radius: 14px;
		border: 1px solid var(--accent);
		margin-bottom: 12px;
	}
	.verdict.ready {
		border-color: var(--ok);
	}
	.verdict div {
		margin-top: 4px;
	}
	.sliders .slider {
		padding: 10px 0;
		border-bottom: 1px solid var(--line);
	}
	.sliders .slider.off .srow input {
		opacity: 0.45;
	}
	.sliders .srow {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 6px 0 2px;
	}
	.sliders .srow input {
		flex: 1;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		accent-color: var(--accent, currentColor);
		min-height: 32px;
	}
	.sliders .sval {
		min-width: 3.2em;
		text-align: right;
	}
	.sliders .big {
		margin-top: 12px;
	}
</style>
