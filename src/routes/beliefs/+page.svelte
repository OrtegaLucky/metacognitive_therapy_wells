<script>
	import { enhance } from '$app/forms';
	import { RATING_CONTEXT, fmtDate } from '$lib/labels.js';

	let { data, form } = $props();
	let asking = $state(null);
	let ratingId = $state(null);
	let rateVal = $state(50);
	let newType = $state('');
	let newPct = $state(70);

	const totalCount = $derived(data.groups.reduce((s, g) => s + g.items.length, 0));
	const selectedType = $derived(newType || form?.type || data.groups[0]?.id || '');
	const selectedGroup = $derived(data.groups.find((g) => g.id === selectedType) ?? data.groups[0]);

	function openRate(b) {
		ratingId = b.id;
		rateVal = b.current ?? 50;
	}

	const ask = (id) => () => {
		asking = id;
		return async ({ update }) => {
			await update({ reset: false });
			asking = null;
		};
	};
</script>

<p class="lead">Насколько верите в каждое сейчас, 0–100%. Цель метода — чтобы эти цифры снижались.</p>
{#if form?.error && !form?.qid}<p class="error">{form.error}</p>{/if}

<details class="card add" open={totalCount === 0 || Boolean(form?.type)}>
	<summary>+ Добавить убеждение</summary>
	<form
		method="POST"
		action="?/add"
		use:enhance={() =>
			async ({ result, update }) => {
				await update();
				if (result.type === 'success') newPct = 70;
			}}
	>
		<label for="add-type">Тип убеждения</label>
		<select id="add-type" name="type" value={selectedType} onchange={(e) => (newType = e.currentTarget.value)}>
			{#each data.groups as g}<option value={g.id}>{g.label}</option>{/each}
		</select>
		<label for="add-text">Формулировка своими словами</label>
		<textarea id="add-text" name="text" placeholder={selectedGroup?.hint ?? ''} required></textarea>
		<div class="rate-row">
			<label for="add-pct" style="margin: 0">Насколько верите сейчас</label>
			<b class="pct">{newPct}%</b>
		</div>
		<input id="add-pct" name="percent" type="range" min="0" max="100" step="5" bind:value={newPct} />
		<p style="margin-bottom: 0"><button type="submit" class="big">Добавить</button></p>
	</form>
</details>

{#each data.groups as g}
	<h2>{g.label}</h2>
	{#each g.items as b (b.id)}
		<div class="card">
			<div class="b-head">
				<div class="b-text">{b.text}</div>
				<div class="b-score">{b.current ?? '—'}%</div>
			</div>

			{#if b.history.length > 1}
				<p class="small muted hist">
					{#each b.history as r, i}{i ? ' → ' : ''}<span title="{fmtDate(r.rated_at)}, {RATING_CONTEXT[r.context]}">{r.percent}%</span>{/each}
				</p>
			{/if}

			{#if ratingId === b.id}
				<form
					method="POST"
					action="?/rate"
					class="rate-box"
					use:enhance={() =>
						async ({ update }) => {
							await update({ reset: false });
							ratingId = null;
						}}
				>
					<input type="hidden" name="id" value={b.id} />
					<div class="rate-row">
						<span class="small muted">Новая оценка</span>
						<b class="pct">{rateVal}%</b>
					</div>
					<input name="percent" type="range" min="0" max="100" step="5" bind:value={rateVal} aria-label="Новая оценка, %" />
					<div class="row" style="margin-top: 8px">
						<button type="submit" class="secondary">Сохранить</button>
						<button type="button" class="link small" onclick={() => (ratingId = null)}>Отмена</button>
					</div>
				</form>
			{:else}
				<div class="b-bar">
					<button type="button" class="secondary small-btn" onclick={() => openRate(b)}>Оценить</button>
					<details class="more">
						<summary class="small muted">Ещё</summary>
						<div class="more-body">
							<form method="POST" action="?/questions" use:enhance={ask(b.id)}>
								<input type="hidden" name="id" value={b.id} />
								<button type="submit" class="link small" disabled={asking === b.id}>{asking === b.id ? 'Думаю…' : 'Вопросы к убеждению'}</button>
							</form>
							<form method="POST" action="?/retype" class="retype-row">
								<input type="hidden" name="id" value={b.id} />
								<select name="type" aria-label="Перенести в другой тип">
									{#each data.groups as t}<option value={t.id} selected={t.id === g.id}>{t.label}</option>{/each}
								</select>
								<button type="submit" class="secondary small-btn">Перенести</button>
							</form>
							<form method="POST" action="?/archive" onsubmit={(e) => confirm('Убрать убеждение в архив?') || e.preventDefault()}>
								<input type="hidden" name="id" value={b.id} />
								<button type="submit" class="link small muted">Убрать в архив</button>
							</form>
						</div>
					</details>
				</div>
			{/if}

			{#if form?.qid === b.id && form?.questions}
				<div class="questions">
					<ol>{#each form.questions as q}<li>{q}</li>{/each}</ol>
					<p class="small muted">{form.label} · {(form.ms / 1000).toFixed(1).replace('.', ',')} с. Ответьте себе — можно записать в дневник.</p>
				</div>
			{/if}
			{#if form?.qid === b.id && form?.error}<p class="error">{form.error}</p>{/if}
		</div>
	{:else}
		<p class="small muted">Пока нет убеждений в этой группе.</p>
	{/each}
{/each}

<style>
	.b-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	.b-text {
		white-space: pre-wrap;
		line-height: 1.45;
		flex: 1;
	}
	.b-score {
		font-size: 1.25rem;
		font-weight: 600;
		color: var(--accent);
		white-space: nowrap;
	}
	.hist {
		margin: 6px 0 0;
	}
	.b-bar {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		margin-top: 12px;
	}
	.small-btn {
		padding: 6px 12px;
		font-size: 0.9rem;
	}
	.rate-box {
		margin-top: 12px;
		padding-top: 10px;
		border-top: 1px solid var(--line);
	}
	.rate-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-top: 10px;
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
	.more {
		text-align: right;
	}
	.more summary {
		cursor: pointer;
		padding: 6px 4px;
	}
	.more-body {
		display: grid;
		gap: 10px;
		margin-top: 10px;
		padding-top: 10px;
		border-top: 1px solid var(--line);
		text-align: left;
	}
	.more-body form {
		margin: 0;
	}
	.retype-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}
	.retype-row select {
		width: auto;
		max-width: 100%;
	}
	.questions {
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 8px 12px;
		margin: 12px 0 0;
	}
	.questions ol {
		margin: 4px 0;
		padding-left: 20px;
		line-height: 1.5;
	}
</style>
