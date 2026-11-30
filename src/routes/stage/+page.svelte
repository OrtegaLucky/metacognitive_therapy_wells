<script>
	import { onDestroy } from 'svelte';
	import { fmtDate } from '$lib/labels.js';
	import { EXPERIMENT_KINDS } from '$lib/experiments.js';
	import { createVoice, readSpeaker } from '$lib/speak.js';

	let { data, form } = $props();
	const n = $derived(data.profile.current_stage);
	const b = $derived(data.blocks);
	const items = $derived(data.unlock.items ?? []);
	const doneCount = $derived(items.filter((i) => i.done).length);

	// Озвучка описания этапа: по кускам, следующий кусок готовится, пока звучит текущий
	const voice = createVoice();
	let reading = $state(false);
	let readError = $state('');
	let runId = 0;
	async function read() {
		if (reading) return stopRead();
		voice.unlock(); // по нажатию — иначе iPhone не даст звук
		readError = '';
		reading = true;
		const id = ++runId;
		const sp = readSpeaker();
		try {
			for (let i = 0; i < data.speech.length && id === runId; i++) {
				if (data.speech[i + 1]) voice.preload(data.speech[i + 1], sp);
				await voice.say(data.speech[i], sp);
			}
		} catch (e) {
			readError = 'Не получилось озвучить: ' + (e?.message ?? e);
		}
		if (id === runId) reading = false;
	}
	function stopRead() {
		runId++;
		voice.stop();
		reading = false;
	}
	onDestroy(stopRead);
</script>

<p class="muted small" style="margin-bottom: 0">
	Этап {n} из 11 · день {data.days + 1}{#if data.stage?.duration} · срок: {data.stage.duration}{/if}
</p>
<h1>{data.stage?.title ?? 'Этап'}</h1>

<!-- О чём этап -->
<section class="card">
	<h2 class="block">О чём этап</h2>
	{#if data.stage?.goal}<p style="margin-top: 0">{data.stage.goal}</p>{/if}
	{#if data.stage?.outcome}<p><b>К чему прийти:</b> {data.stage.outcome}</p>{/if}
	<div class="row">
		{#if data.speech.length}
			<button type="button" class="secondary" onclick={read}>{reading ? '■ Остановить' : '▶ Послушать'}</button>
		{/if}
	</div>
	{#if readError}<p class="error small">{readError}</p>{/if}
	{#if data.html}
		<details>
			<summary>Читать полностью</summary>
			<!-- Тексты этапов — свои файлы из content/, не пользовательский ввод -->
			<div class="text">{@html data.html}</div>
		</details>
	{/if}
</section>

<!-- Задания этапа: условия перехода с галочками; как делать — подсказки ниже -->
<section class="card">
	<div class="head">
		<h2 class="block">Задания этапа</h2>
		{#if items.length}<span class="small muted">{doneCount} из {items.length}</span>{/if}
	</div>
	{#if items.length}
		<ul class="checks">
			{#each items as item}
				<li class:ok={item.done}>
					<span class="mark">{item.done ? '✓' : '○'}</span>
					{#if item.link && !item.done}<a href={item.link}>{item.label}</a>{:else}<span>{item.label}</span>{/if}
				</li>
			{/each}
		</ul>
	{:else if data.isLast}
		<p class="muted small">Это этап поддержки: без условий и срока. Раз в неделю — проверка: GAD-7, переоценка убеждений и разбор.</p>
	{/if}

	{#if b.toolsStage.length || b.expStage.length}
		<p class="sub">Новое на этом этапе</p>
		<div class="chips">
			{#each b.toolsStage as t}<a class="chip" href={t.href}>{t.label}</a>{/each}
			{#each b.expStage as k}
				<a class="chip" href="/experiments">{EXPERIMENT_KINDS[k].label}{#if data.expDone[k]} · {data.expDone[k]} ✓{/if}</a>
			{/each}
		</div>
	{/if}

	{#if data.stage?.tasks?.length}
		<details>
			<summary>Как выполнять</summary>
			<ul class="tasks">
				{#each data.stage.tasks as t}<li>{t}</li>{/each}
			</ul>
		</details>
	{/if}
</section>

<!-- Разбор -->
<section class="card">
	<h2 class="block">Разбор</h2>
	{#if data.review}
		<div class="summary">
			<p class="small muted" style="margin: 0">Итог этапа · {fmtDate(data.review.saved_at)}</p>
			<p><b>Понял:</b> {data.review.learned}</p>
			{#if data.review.still_hard}<p><b>Трудно:</b> {data.review.still_hard}</p>{/if}
			{#if data.review.next_focus}<p><b>Дальше:</b> {data.review.next_focus}</p>{/if}
			{#if data.review.ready_reason}
				<p><b>Мнение модели:</b> {data.review.ready ? 'готовы к следующему этапу' : 'стоит задержаться'} — {data.review.ready_reason}
					<span class="muted">Решение за вами.</span></p>
			{/if}
		</div>
	{:else if items.some((i) => i.link === '/review') || data.isLast}
		<p style="margin-top: 0"><a class="btn" href="/review">{data.isLast ? 'Разбор недели' : 'Разбор этапа с моделью'}</a></p>
	{/if}
	{#if !data.isLast}
		<p class="small" style="margin-bottom: 0">
			<a href="/review?kind=interim">Промежуточный разбор</a> — короткая проверка посреди этапа{#if data.sinceLast >= 7}; с прошлого разбора прошла неделя, самое время{/if}.
		</p>
	{/if}
</section>

<!-- Переход -->
{#if !data.isLast}
	<section class="card">
		<h2 class="block">Переход на этап {n + 1}</h2>
		{#if data.unlock.ok}
			<form method="POST" action="?/advance">
				<button type="submit" class="big">Перейти на этап {n + 1}</button>
			</form>
		{:else if data.unlock.hasRule}
			<p class="muted small" style="margin-top: 0">Откроется, когда все задания этапа будут отмечены: сейчас {doneCount} из {items.length}.</p>
		{/if}
		<details>
			<summary class="muted small">Перейти вручную</summary>
			<form method="POST" action="?/force">
				<label class="inline"><input type="checkbox" name="confirm" value="yes" /> Понимаю, что перехожу без выполнения условий</label>
				<p><button type="submit" class="danger">Перейти вручную</button></p>
			</form>
		</details>
		{#if form?.error}<p class="error">{form.error}</p>{/if}
	</section>
{/if}

<p class="small"><a href="/practice">Весь маршрут курса и история — в «Вся цепочка практики» ›</a></p>

<style>
	.block {
		margin: 0 0 8px;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
	}
	.checks {
		list-style: none;
		padding: 0;
		margin: 4px 0;
	}
	.checks li {
		display: flex;
		gap: 10px;
		padding: 6px 0;
		border-top: 1px solid var(--line);
	}
	.checks li:first-child {
		border-top: none;
	}
	.mark {
		color: var(--todo);
		font-size: 1.1rem;
		line-height: 1.3;
		min-width: 1em;
	}
	.checks li.ok .mark {
		color: var(--ok);
	}
	.checks li.ok span:last-child {
		opacity: 0.6;
	}
	.sub {
		margin: 14px 0 6px;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chip {
		padding: 6px 12px;
		border-radius: 999px;
		background: var(--tag-bg);
		color: var(--tag-text);
		text-decoration: none;
		font-size: 0.9rem;
	}
	.tasks {
		padding-left: 20px;
		margin: 6px 0;
		line-height: 1.6;
	}
	details {
		margin-top: 10px;
	}
	summary {
		cursor: pointer;
	}
	.summary {
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 8px 12px;
		margin: 0 0 10px;
	}
	.text {
		margin-top: 8px;
	}
</style>
