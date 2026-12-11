<script>
	// Пошаговый сценарий «Эксперименты» (шаг 6.2б):
	// 0. Вводная от аватара (1 раз автоматически на вид, дальше — по кнопке «Напомнить, как делать»)
	// 1. Подготовка: смысл, умный выбор убеждения с прогрессом, режим «в моменте» / «по плану», прогноз
	// 2. Проведение: понятная инструкция + полноэкранный таймер (или дневная отметка)
	// 3. Разбор и вывод: сравнение «Прогноз → Факт», вопросы модели, свой вывод и ползунок новой веры %
	import { onMount, onDestroy, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { EXPERIMENT_KINDS } from '$lib/experiments.js';
	import GuidedRun from '$lib/GuidedRun.svelte';
	import DayLog from '$lib/DayLog.svelte';
	import Face from '$lib/Face.svelte';
	import Icon from '$lib/Icon.svelte';
	import { BELIEF_LABEL, fmtDate } from '$lib/labels.js';
	import { createVoice, readSpeaker } from '$lib/speak.js';

	let { data, form } = $props();

	// Текущий выбранный вид для нового эксперимента (по умолчанию — основной эксперимент этапа)
	let chosenKind = $state('');
	const kind = $derived(chosenKind && data.kinds.includes(chosenKind) ? chosenKind : data.primaryKind);
	const k = $derived(EXPERIMENT_KINDS[kind] ?? EXPERIMENT_KINDS.custom);

	const open = $derived(data.experiments.filter((e) => !e.completed_at));
	const done = $derived(data.experiments.filter((e) => e.completed_at));

	// Активный открытый эксперимент (показываем ровно один, не сваливая карточки друг на друга)
	let selectedOpenId = $state(null);
	let creatingNew = $state(false);
	const activeExp = $derived.by(() => {
		if (creatingNew || !open.length) return null;
		return open.find((e) => e.id === selectedOpenId) ?? open[0];
	});

	// Если только что создали эксперимент — сразу переключаемся на него (шаг 2)
	$effect(() => {
		if (form?.createdId) {
			creatingNew = false;
			selectedOpenId = form.createdId;
		}
	});

	// Счётчик просмотров объяснения аватара по видам (localStorage: exp.explained.<kind>)
	let seenMap = $state({});
	let mounted = $state(false);
	let skippedIntro = $state({});
	onMount(() => {
		const m = {};
		try {
			for (const id of Object.keys(EXPERIMENT_KINDS)) {
				m[id] = parseInt(localStorage.getItem(`exp.explained.${id}`) || '0', 10) || 0;
			}
		} catch {
			/* без localStorage */
		}
		seenMap = m;
		mounted = true;
	});

	function markExplained(id) {
		const next = (seenMap[id] ?? 0) + 1;
		seenMap = { ...seenMap, [id]: next };
		try {
			localStorage.setItem(`exp.explained.${id}`, String(next));
		} catch {
			/* без localStorage */
		}
	}

	// Показываем вводный экран с аватаром автоматически только при первом входе в новый эксперимент этого вида
	const showIntro = $derived(mounted && !activeExp && (seenMap[kind] ?? 0) === 0 && !skippedIntro[kind]);

	// Озвучка объяснения через полноэкранный SpeechOverlay
	const voice = createVoice();
	let reading = $state(false);
	let readError = $state('');
	let readRun = 0;

	async function playExplain(expKind) {
		const info = EXPERIMENT_KINDS[expKind];
		if (!info?.explain?.length) return;
		if (reading) {
			stopExplain();
			return;
		}
		voice.unlock();
		readError = '';
		reading = true;
		markExplained(expKind);
		const my = ++readRun;
		try {
			await voice.speakAll(info.explain, readSpeaker(), { title: info.label });
		} catch (e) {
			readError = 'Не получилось озвучить: ' + (e?.message ?? e);
		}
		if (my === readRun) reading = false;
	}

	function stopExplain() {
		readRun++;
		voice.stop();
		reading = false;
	}
	onDestroy(stopExplain);

	// Умный выбор убеждения: подходящие по типу первыми; сортировка — непроверенные и с самым высоким %
	const sortedBeliefs = $derived.by(() => {
		const match = k.belief ? data.beliefs.filter((b) => b.type === k.belief) : data.beliefs;
		const rest = k.belief ? data.beliefs.filter((b) => b.type !== k.belief) : [];
		const rank = (a, b) => a.tested - b.tested || (b.current ?? 0) - (a.current ?? 0);
		return { primary: [...match].sort(rank), other: [...rest].sort(rank) };
	});
	const recommendedId = $derived(sortedBeliefs.primary[0]?.id ?? sortedBeliefs.other[0]?.id ?? null);

	let pickedBeliefId = $state(undefined); // undefined = брать рекомендованное, '' = без убеждения
	const beliefId = $derived(
		pickedBeliefId === undefined ? (recommendedId != null ? String(recommendedId) : '') : pickedBeliefId
	);
	const chosenBelief = $derived(data.beliefs.find((b) => String(b.id) === String(beliefId)));
	let showOtherBeliefs = $state(false);

	// Шаг 1: режим входа и форма
	let entryMode = $state('moment'); // 'moment' | 'planned'
	let worryTopic = $state('');
	let prediction = $state('');
	let predPct = $state(70);

	// Шаг 2 и 3: локальные черновики и явный шаг для активного эксперимента
	let didDraft = $state({});
	let hapDraft = $state({});
	let manualStep = $state({}); // { [id]: 2 | 3 }
	let editingFact = $state({});
	let afterRates = $state({});
	let pending = $state(null);
	let autoSaveForm = $state();

	const didVal = (e) => didDraft[e.id] ?? e.what_i_did ?? '';
	const hapVal = (e) => hapDraft[e.id] ?? e.what_happened ?? '';
	const currentStep = (e) => {
		if (manualStep[e.id]) return manualStep[e.id];
		if (hapVal(e).trim() || e.gpt_questions || (form?.id === e.id && form?.error)) return 3;
		return 2;
	};
	const afterPct = (e) => afterRates[e.id] ?? e.belief_before_percent ?? 50;

	// Извлекаем короткую тему беспокойства из what_i_did, чтобы показать её в таймере и на шаге 2
	function extractTopic(text) {
		const m = String(text ?? '').match(/^Тема(?:\s*\([^)]+\))?:\s*(.+)/);
		return m ? m[1].trim() : '';
	}

	async function onTimerDone(e, did, hap) {
		const prevDid = didVal(e).trim();
		const prevHap = hapVal(e).trim();
		didDraft[e.id] = prevDid ? `${prevDid}\n${did}` : did;
		hapDraft[e.id] = prevHap ? `${prevHap}\n${hap}` : hap;
		manualStep[e.id] = 3;
		// Автоматически сохраняем результат таймера на сервере, чтобы он не потерялся
		await tick();
		autoSaveForm?.requestSubmit();
	}

	const withPending = (name, afterOk) => () => {
		pending = name;
		return async ({ result, update }) => {
			await update({ reset: false });
			pending = null;
			if (result.type === 'success') afterOk?.();
		};
	};

	const errFor = (id) => (form?.error && form?.id === id ? form.error : '');
	const testedLabel = (n) => (n === 0 ? 'ещё не проверяли' : n === 1 ? 'проверяли 1 раз' : n >= 2 && n <= 4 ? `проверяли ${n} раза` : `проверяли ${n} раз`);
</script>

{#if activeExp}
	{@const e = activeExp}
	{@const ek = EXPERIMENT_KINDS[e.kind] ?? EXPERIMENT_KINDS.custom}
	{@const step = currentStep(e)}
	{@const topic = extractTopic(didVal(e))}

	{#if open.length > 1}
		<div class="open-bar">
			<span class="small muted">Открыто: {open.length}</span>
			<div class="open-pills">
				{#each open as item, idx (item.id)}
					<button
						type="button"
						class="pill"
						class:on={item.id === e.id}
						onclick={() => {
							selectedOpenId = item.id;
							creatingNew = false;
						}}
					>
						№{idx + 1} · {fmtDate(item.created_at).slice(0, 5)}
					</button>
				{/each}
			</div>
		</div>
	{/if}

	<!-- Скрытая форма автосохранения после таймера -->
	<form
		method="POST"
		action="?/result"
		bind:this={autoSaveForm}
		style="display: none"
		use:enhance={() => async ({ update }) => update({ reset: false })}
	>
		<input type="hidden" name="id" value={e.id} />
		<input type="hidden" name="what_i_did" value={didVal(e)} />
		<input type="hidden" name="what_happened" value={hapVal(e)} />
	</form>

	<div class="appear">
		<div class="step-head">
			<div class="steps-bar" aria-hidden="true">
				<span class="on"></span>
				<span class:on={step >= 2}></span>
				<span class:on={step >= 3}></span>
			</div>
			<div class="step-meta">
				<span class="small muted">Шаг {step} из 3 · {step === 2 ? 'Проведение' : 'Разбор и вывод'}</span>
				<button type="button" class="link small" onclick={() => playExplain(e.kind)}>
					{reading ? '■ Остановить' : 'Напомнить, как делать'}
				</button>
			</div>
		</div>

		{#if readError}<p class="error small">{readError}</p>{/if}

		{#if step === 2}
			<!-- ШАГ 2 · ПРОВЕДЕНИЕ -->
			<section class="card">
				<h2 class="title">{ek.label}</h2>
				<p class="small muted" style="margin: 4px 0 12px">{ek.step2Note}</p>

				<div class="brief">
					{#if topic}
						<div><span class="muted">О чём беспокоюсь:</span> {topic}</div>
					{/if}
					{#if e.belief_text}
						<div><span class="muted">Убеждение:</span> «{e.belief_text}»{#if e.belief_before_percent != null} ({e.belief_before_percent}%){/if}</div>
					{/if}
					<div><span class="muted">Прогноз:</span> {e.prediction}{#if e.prediction_percent != null} ({e.prediction_percent}%){/if}</div>
				</div>

				{#if ek.timed}
					<GuidedRun
						kind={e.kind}
						id={e.id}
						avatar3d={data.avatar3d}
						{topic}
						onFill={(did, hap) => onTimerDone(e, did, hap)}
					/>

					<details class="alt-box">
						<summary class="small muted">Уже провёл без таймера — записать результат</summary>
						<form
							method="POST"
							action="?/result"
							class="alt-form"
							use:enhance={withPending('res' + e.id, () => {
								manualStep[e.id] = 3;
							})}
						>
							<input type="hidden" name="id" value={e.id} />
							<label for="did{e.id}">О чём беспокоился и что делал</label>
							<textarea
								id="did{e.id}"
								name="what_i_did"
								value={didVal(e)}
								oninput={(ev) => (didDraft[e.id] = ev.currentTarget.value)}
								placeholder="Например: 2 минуты усиливал мысль о работе, потом отпустил"
							></textarea>
							<label for="hap{e.id}">Что получилось прямо сейчас?</label>
							<textarea
								id="hap{e.id}"
								name="what_happened"
								value={hapVal(e)}
								oninput={(ev) => (hapDraft[e.id] = ev.currentTarget.value)}
								placeholder="Например: получилось отпустить за полминуты, тревога спала"
								required
							></textarea>
							<p style="margin-bottom: 0">
								<button type="submit" class="secondary" disabled={pending === 'res' + e.id}>
									Сохранить и перейти к выводу ›
								</button>
							</p>
						</form>
					</details>
				{:else}
					{#if e.kind === 'stop_reassurance'}
						<DayLog id={e.id} />
					{/if}
					<form
						method="POST"
						action="?/result"
						use:enhance={withPending('res' + e.id)}
					>
						<input type="hidden" name="id" value={e.id} />
						<label for="did{e.id}">Что я делал</label>
						<textarea
							id="did{e.id}"
							name="what_i_did"
							value={didVal(e)}
							oninput={(ev) => (didDraft[e.id] = ev.currentTarget.value)}
							placeholder={ek.how}
						></textarea>
						<label for="hap{e.id}">Что произошло на самом деле</label>
						<textarea
							id="hap{e.id}"
							name="what_happened"
							value={hapVal(e)}
							oninput={(ev) => (hapDraft[e.id] = ev.currentTarget.value)}
							placeholder="Запишите факты и наблюдения"
						></textarea>
						<div class="row-actions">
							<button type="submit" formaction="?/result" class="secondary" disabled={pending === 'res' + e.id}>
								{pending === 'res' + e.id ? 'Сохраняю…' : 'Сохранить'}
							</button>
							<button
								type="button"
								class="big"
								onclick={() => (manualStep[e.id] = 3)}
							>
								Перейти к выводу ›
							</button>
						</div>
					</form>
				{/if}

				{#if errFor(e.id)}<p class="error">{errFor(e.id)}</p>{/if}
			</section>
		{:else}
			<!-- ШАГ 3 · РАЗБОР И ВЫВОД -->
			<section class="card">
				<h2 class="title">{ek.label}</h2>

				<div class="compare">
					<div class="cmp-block">
						<div class="k">Прогноз до</div>
						<div class="v">{e.prediction}{#if e.prediction_percent != null} <span class="muted">({e.prediction_percent}%)</span>{/if}</div>
					</div>
					<div class="cmp-block">
						<div class="cmp-row">
							<span class="k">Что произошло на самом деле</span>
							<button type="button" class="link small" onclick={() => (editingFact[e.id] = !editingFact[e.id])}>
								{editingFact[e.id] ? 'готово' : 'править'}
							</button>
						</div>
						{#if editingFact[e.id] || !hapVal(e).trim()}
							<textarea
								id="hap{e.id}"
								value={hapVal(e)}
								oninput={(ev) => (hapDraft[e.id] = ev.currentTarget.value)}
								placeholder="Опишите коротко, что вышло на самом деле"
							></textarea>
						{:else}
							<div class="v fact">{hapVal(e)}</div>
						{/if}
					</div>
				</div>

				<!-- Вопросы модели -->
				<div class="ai-box">
					{#if e.gpt_questions}
						<div class="questions">
							<p class="small muted" style="margin: 0 0 6px">Вопросы для осмысления:</p>
							<ol>{#each e.gpt_questions.questions as q}<li>{q}</li>{/each}</ol>
							<p class="small muted" style="margin: 6px 0 0">Вывод ниже напишите своими словами.</p>
						</div>
					{:else}
						<form method="POST" action="?/questions" use:enhance={withPending('q' + e.id)}>
							<input type="hidden" name="id" value={e.id} />
							<input type="hidden" name="what_i_did" value={didVal(e)} />
							<input type="hidden" name="what_happened" value={hapVal(e)} />
							<button type="submit" class="secondary" style="width: 100%" disabled={pending === 'q' + e.id}>
								{pending === 'q' + e.id ? 'Модель готовит вопросы…' : 'Попросить вопросы у модели'}
							</button>
						</form>
					{/if}
				</div>

				<!-- Свой вывод и переоценка убеждения -->
				<form
					method="POST"
					action="?/complete"
					use:enhance={withPending('done' + e.id, () => {
						selectedOpenId = null;
					})}
				>
					<input type="hidden" name="id" value={e.id} />
					<input type="hidden" name="what_i_did" value={didVal(e)} />
					<input type="hidden" name="what_happened" value={hapVal(e)} />

					<label for="con{e.id}">Мой вывод</label>
					<textarea
						id="con{e.id}"
						name="conclusion"
						placeholder="Что этот опыт показал про ваше убеждение?"
					></textarea>

					<div class="rate-head">
						<label for="after{e.id}" style="margin: 0">
							{e.belief_text ? 'Насколько верите в убеждение теперь?' : 'Насколько верите в прогноз теперь?'}
						</label>
						<b class="pct">{afterPct(e)}%</b>
					</div>
					{#if e.belief_text}
						<p class="small muted" style="margin: 2px 0 4px">
							«{e.belief_text}»{#if e.belief_before_percent != null} · было {e.belief_before_percent}%{/if}
						</p>
					{/if}
					<input
						id="after{e.id}"
						type="range"
						name="belief_after_percent"
						min="0"
						max="100"
						step="5"
						value={afterPct(e)}
						oninput={(ev) => (afterRates[e.id] = Number(ev.currentTarget.value))}
					/>

					{#if errFor(e.id)}<p class="error">{errFor(e.id)}</p>{/if}

					<p style="margin: 14px 0 0">
						<button type="submit" class="big" disabled={pending === 'done' + e.id}>
							{pending === 'done' + e.id ? 'Сохраняю…' : 'Завершить эксперимент'}
						</button>
					</p>
				</form>
			</section>

			<p class="back-row">
				<button type="button" class="link small" onclick={() => (manualStep[e.id] = 2)}>← Вернуться к проведению</button>
			</p>
		{/if}

		<!-- Вторичные действия внизу -->
		<div class="foot-bar">
			<details class="more-menu">
				<summary class="small muted">Ещё</summary>
				<div class="more-list">
					<button
						type="button"
						class="link small"
						onclick={() => (creatingNew = true)}
					>
						+ Начать другой эксперимент
					</button>
					<form
						method="POST"
						action="?/remove"
						use:enhance={withPending('rm' + e.id, () => {
							selectedOpenId = null;
						})}
						onsubmit={(ev) => confirm('Удалить этот незавершённый эксперимент?') || ev.preventDefault()}
					>
						<input type="hidden" name="id" value={e.id} />
						<button type="submit" class="link small muted">Удалить этот эксперимент</button>
					</form>
				</div>
			</details>
		</div>
	</div>
{:else if showIntro}
	<!-- ШАГ 0 · ВВОДНАЯ ОТ АВАТАРА (1 раз при первом запуске вида, дальше по запросу) -->
	<section class="card intro appear">
		<div class="intro-face">
			<Face avatar3d={data.avatar3d} mode="idle" height={175} />
		</div>
		<div class="muted small">Эксперимент этапа · первый раз</div>
		<h2 class="title" style="margin-top: 4px">{k.label}</h2>
		<p class="intro-purpose">{k.purpose}</p>
		{#if readError}<p class="error small">{readError}</p>{/if}
		<button type="button" class="big" onclick={() => playExplain(kind)}>
			<Icon name="headphones" size={20} />
			Послушать, как это делать (30 сек)
		</button>
		<p class="intro-skip">
			<button
				type="button"
				class="link small"
				onclick={() => {
					markExplained(kind);
					skippedIntro = { ...skippedIntro, [kind]: true };
				}}
			>
				Я уже знаю, перейти к эксперименту ›
			</button>
		</p>
	</section>
{:else}
	<!-- ШАГ 1 · ПОДГОТОВКА НОВОГО ЭКСПЕРИМЕНТА -->
	<div class="appear">
		{#if creatingNew && open.length}
			<p class="small" style="margin-top: 0">
				<button type="button" class="link small" onclick={() => (creatingNew = false)}>
					← Вернуться к начатому эксперименту
				</button>
			</p>
		{/if}

		<div class="step-head">
			<div class="steps-bar" aria-hidden="true">
				<span class="on"></span>
				<span></span>
				<span></span>
			</div>
			<div class="step-meta">
				<span class="small muted">Шаг 1 из 3 · Подготовка</span>
				<button type="button" class="link small" onclick={() => playExplain(kind)}>
					{reading ? '■ Остановить' : 'Напомнить, как делать'}
				</button>
			</div>
		</div>

		{#if readError}<p class="error small">{readError}</p>{/if}

		<section class="card">
			<h2 class="title">{k.label}</h2>
			<p class="purpose">{k.purpose}</p>

			<form
				method="POST"
				action="?/create"
				use:enhance={withPending('create', () => {
					worryTopic = '';
					prediction = '';
				})}
			>
				<input type="hidden" name="kind" value={kind} />
				<input type="hidden" name="belief_id" value={beliefId} />
				<input type="hidden" name="belief_before_percent" value={chosenBelief?.current ?? ''} />

				<!-- 1. Выбор убеждения с прогрессом -->
				{#if data.beliefs.length}
					<div class="field-lbl">Какое убеждение проверяем сегодня</div>
					<div class="belief-list">
						{#each sortedBeliefs.primary as b, idx (b.id)}
							<button
								type="button"
								class="b-opt"
								class:on={String(b.id) === String(beliefId)}
								onclick={() => (pickedBeliefId = String(b.id))}
							>
								<div class="b-top">
									<span class="b-txt">«{b.text}»</span>
									{#if b.current != null}<b class="b-pct">{b.current}%</b>{/if}
								</div>
								<div class="b-meta small">
									<span>{testedLabel(b.tested)}</span>
									{#if idx === 0 && b.id === recommendedId}
										<span class="rec-tag">лучше взять сегодня</span>
									{/if}
								</div>
							</button>
						{/each}

						{#if sortedBeliefs.other.length}
							{#if showOtherBeliefs || !sortedBeliefs.primary.length}
								{#each sortedBeliefs.other as b (b.id)}
									<button
										type="button"
										class="b-opt"
										class:on={String(b.id) === String(beliefId)}
										onclick={() => (pickedBeliefId = String(b.id))}
									>
										<div class="b-top">
											<span class="b-txt">«{b.text}»</span>
											{#if b.current != null}<b class="b-pct">{b.current}%</b>{/if}
										</div>
										<div class="b-meta small">
											<span>{BELIEF_LABEL[b.type]} · {testedLabel(b.tested)}</span>
										</div>
									</button>
								{/each}
							{:else}
								<button type="button" class="link small" style="text-align: left" onclick={() => (showOtherBeliefs = true)}>
									Показать остальные убеждения ({sortedBeliefs.other.length})
								</button>
							{/if}
						{/if}
					</div>
				{:else}
					<p class="small muted">Убеждения можно выписать в разделе <a href="/beliefs">«Убеждения»</a> — но эксперимент можно пройти и без них.</p>
				{/if}

				<!-- 2. Два сценария входа для экспериментов с таймером -->
				{#if k.timed}
					<div class="field-lbl">Как вы начинаете</div>
					<div class="mode-grid">
						<button
							type="button"
							class="mode-btn"
							class:on={entryMode === 'moment'}
							onclick={() => (entryMode = 'moment')}
						>
							<b>Беспокойство уже началось</b>
							<span class="small muted">Поймал мысль прямо сейчас — усилю и проверю</span>
						</button>
						<button
							type="button"
							class="mode-btn"
							class:on={entryMode === 'planned'}
							onclick={() => (entryMode = 'planned')}
						>
							<b>Тренировка по плану</b>
							<span class="small muted">Сам выберу привычную тему и проверю</span>
						</button>
					</div>
					<input type="hidden" name="entry_mode" value={entryMode} />

					<label for="topic">
						{entryMode === 'moment' ? 'О чём сейчас беспокойство? (коротко)' : 'Какую тему возьмём для тренировки?'}
					</label>
					<input
						id="topic"
						name="worry_topic"
						type="text"
						bind:value={worryTopic}
						placeholder={entryMode === 'moment' ? 'Например: не успею сдать задачу вовремя' : 'Выберите ниже или напишите свою тему'}
						maxlength="240"
					/>
					{#if entryMode === 'planned' && data.recentTriggers.length}
						<div class="chips">
							{#each data.recentTriggers as t}
								<button type="button" class="chip" onclick={() => (worryTopic = t)}>{t}</button>
							{/each}
						</div>
					{/if}
				{/if}

				<!-- 3. Прогноз -->
				<label for="prediction">Прогноз: что, по-вашему, случится?</label>
				<textarea
					id="prediction"
					name="prediction"
					bind:value={prediction}
					placeholder={k.predictionHint}
					required
				></textarea>

				<div class="rate-head">
					<label for="pred-pct" style="margin: 0">Насколько уверены в этом прогнозе?</label>
					<b class="pct">{predPct}%</b>
				</div>
				<input id="pred-pct" type="range" name="prediction_percent" min="0" max="100" step="5" bind:value={predPct} />

				{#if form?.error && form?.id == null}<p class="error">{form.error}</p>{/if}

				<p style="margin: 14px 0 0">
					<button type="submit" class="big" disabled={pending === 'create'}>
						{pending === 'create' ? 'Создаю…' : 'Перейти к эксперименту ›'}
					</button>
				</p>
			</form>
		</section>

		{#if data.kinds.length > 1}
			<details class="alt-kinds">
				<summary class="small muted">Выбрать другой вид эксперимента</summary>
				<div class="kind-list">
					{#each data.kinds as id}
						<button
							type="button"
							class="kind-btn"
							class:on={id === kind}
							onclick={() => {
								chosenKind = id;
								pickedBeliefId = undefined;
							}}
						>
							<b>{EXPERIMENT_KINDS[id].label}</b>
							<span class="small muted">{EXPERIMENT_KINDS[id].how}</span>
						</button>
					{/each}
				</div>
			</details>
		{/if}
	</div>
{/if}

{#if done.length}
	<details class="history">
		<summary>Завершённые эксперименты · {done.length}</summary>
		{#each done as e (e.id)}
			<div class="card small">
				<p class="muted" style="margin: 0 0 4px">{fmtDate(e.completed_at)} · {EXPERIMENT_KINDS[e.kind]?.label ?? e.kind}</p>
				{#if e.belief_text}<p style="margin: 4px 0"><b>Убеждение:</b> «{e.belief_text}»</p>{/if}
				<p style="margin: 4px 0"><b>Прогноз:</b> {e.prediction}</p>
				<p style="margin: 4px 0"><b>На самом деле:</b> {e.what_happened}</p>
				<p style="margin: 4px 0"><b>Вывод:</b> {e.conclusion}</p>
				{#if e.belief_before_percent != null || e.belief_after_percent != null}
					<p class="muted" style="margin: 6px 0 0">Вера: {e.belief_before_percent ?? '—'}% → <b>{e.belief_after_percent ?? '—'}%</b></p>
				{/if}
			</div>
		{/each}
	</details>
{/if}

<style>
	.step-head {
		margin-bottom: 12px;
	}
	.steps-bar {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
		margin-bottom: 8px;
	}
	.steps-bar span {
		height: 4px;
		border-radius: 99px;
		background: var(--line);
	}
	.steps-bar span.on {
		background: var(--accent);
	}
	.step-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}
	.title {
		margin: 0;
		font-size: 20px;
	}
	.purpose {
		margin: 8px 0 14px;
		line-height: 1.5;
		color: var(--muted);
		font-size: 0.95rem;
	}
	.intro {
		text-align: center;
		padding: 20px 16px;
	}
	.intro-face {
		margin-bottom: 10px;
	}
	.intro-purpose {
		margin: 10px 0 18px;
		line-height: 1.55;
		font-size: 1rem;
	}
	.intro-skip {
		margin: 14px 0 0;
	}
	.open-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 12px;
	}
	.open-pills {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.pill {
		padding: 5px 10px;
		border-radius: 12px;
		border: 1px solid var(--line);
		background: transparent;
		color: var(--text);
		font-size: 13px;
	}
	.pill.on {
		border-color: var(--accent);
		color: var(--accent);
		background: var(--accent-soft);
	}
	.field-lbl {
		font-weight: 500;
		margin: 14px 0 8px;
	}
	.belief-list {
		display: grid;
		gap: 8px;
	}
	.b-opt {
		text-align: left;
		padding: 12px;
		border-radius: 12px;
		border: 1px solid var(--line);
		background: var(--bg);
		color: var(--text);
		display: grid;
		gap: 4px;
		font-weight: 400;
	}
	.b-opt.on {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.b-top {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 10px;
	}
	.b-txt {
		line-height: 1.4;
		flex: 1;
	}
	.b-pct {
		color: var(--accent);
		white-space: nowrap;
	}
	.b-meta {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		color: var(--muted);
	}
	.rec-tag {
		color: var(--accent);
		font-weight: 500;
	}
	.mode-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	@media (max-width: 460px) {
		.mode-grid {
			grid-template-columns: 1fr;
		}
	}
	.mode-btn {
		text-align: left;
		padding: 12px;
		border-radius: 12px;
		border: 1px solid var(--line);
		background: var(--bg);
		color: var(--text);
		display: grid;
		gap: 4px;
		font-weight: 400;
	}
	.mode-btn.on {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 8px;
	}
	.chip {
		padding: 6px 10px;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: var(--bg);
		color: var(--text);
		font-size: 13px;
		font-weight: 400;
	}
	.rate-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 10px;
		margin-top: 14px;
	}
	.pct {
		font-size: 1.15rem;
		color: var(--accent);
	}
	input[type='range'] {
		width: 100%;
		margin-top: 6px;
		accent-color: var(--accent);
		height: 30px;
	}
	.brief {
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 10px 12px;
		display: grid;
		gap: 6px;
		font-size: 0.94rem;
		line-height: 1.45;
	}
	.alt-box {
		margin-top: 16px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.alt-box summary {
		cursor: pointer;
	}
	.alt-form {
		margin-top: 8px;
	}
	.row-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 12px;
	}
	.compare {
		display: grid;
		gap: 12px;
		margin: 12px 0;
		padding: 12px;
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.cmp-block {
		padding-top: 10px;
		border-top: 1px solid var(--line);
	}
	.cmp-block:first-child {
		padding-top: 0;
		border-top: none;
	}
	.cmp-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
	}
	.k {
		font-size: 0.85rem;
		color: var(--muted);
		margin-bottom: 4px;
	}
	.v {
		line-height: 1.45;
		white-space: pre-line;
	}
	.v.fact {
		font-weight: 500;
	}
	.ai-box {
		margin: 12px 0;
	}
	.questions {
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 10px 12px;
	}
	.questions ol {
		margin: 4px 0;
		padding-left: 20px;
		line-height: 1.5;
	}
	.back-row {
		margin: 10px 0 0;
	}
	.foot-bar {
		margin-top: 12px;
		padding-bottom: 20px;
	}
	.more-menu summary {
		cursor: pointer;
	}
	.more-list {
		display: flex;
		flex-wrap: wrap;
		gap: 14px;
		margin-top: 8px;
		align-items: center;
	}
	.more-list form {
		margin: 0;
	}
	.alt-kinds {
		margin-top: 14px;
	}
	.alt-kinds summary {
		cursor: pointer;
	}
	.kind-list {
		display: grid;
		gap: 8px;
		margin-top: 10px;
	}
	.kind-btn {
		text-align: left;
		padding: 12px;
		border-radius: 12px;
		border: 1px solid var(--line);
		background: var(--panel);
		color: var(--text);
		display: grid;
		gap: 4px;
		font-weight: 400;
	}
	.kind-btn.on {
		border-color: var(--accent);
	}
	.history {
		margin-top: 20px;
	}
</style>
