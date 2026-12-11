<script>
	import { enhance } from '$app/forms';
	import { page } from '$app/stores';
	import { ACTIVITIES, PERIODS, EVERY, EVERY_LABEL, DAY_NAMES, blankRule, describe } from '$lib/reminder-rules.js';

	let { data, form } = $props();

	const HOURS = Array.from({ length: 19 }, (_, i) => String(i + 5).padStart(2, '0') + ':00'); // 05:00 … 23:00
	const MONTH_DAYS = [...Array.from({ length: 28 }, (_, i) => i + 1), 0];

	// Редактор: одно правило. Состояние — копия правила, превью собирается на лету.
	const init = (e) => (e ? { ...e, times: e.times.length ? [...e.times] : [''] } : null);
	let r = $state(init(data.editing));
	let daysTouched = !!data.editing?.id;
	let shown = data.editing;
	$effect(() => {
		// перешли к другому правилу (или закрыли редактор) — берём его заново
		if (data.editing !== shown) {
			shown = data.editing;
			r = init(data.editing);
			daysTouched = !!data.editing?.id;
		}
	});
	const days = $derived(r ? r.days.split('') : []);
	const preview = $derived(r ? describe({ ...r, times: r.times.filter(Boolean) }) : '');
	const savedId = $derived(Number($page.url.searchParams.get('saved')) || null);
	const currentGroups = $derived(data.groups.filter((g) => g.from <= data.stage));
	const futureGroups = $derived(data.groups.filter((g) => g.from > data.stage));

	function setPeriod(p) {
		const keepTimes = r.times.filter(Boolean);
		const b = blankRule(r.activity, p);
		r.period = p;
		if (!daysTouched) r.days = b.days;
		if (p !== 'intraday' && !keepTimes.length) r.times = [...b.times];
	}
	function toggleDay(i) {
		daysTouched = true;
		const d = r.days.split('');
		d[i] = d[i] === '1' ? '0' : '1';
		r.days = d.join('');
	}
</script>

{#if !data.botReady || !data.chatSet}
	<p class="error small">Telegram ещё не подключён — заполните chat id в <a href="/settings">настройках</a>.</p>
{/if}

{#if r}
	<!-- Редактор правила: 1 занятие → 2 как часто → 3 настройки → итог -->
	<form method="POST" action="?/save" class="card editor" use:enhance>
		<h2 style="margin-top: 0">{r.id ? 'Изменить напоминание' : 'Новое напоминание'}</h2>
		<input type="hidden" name="id" value={r.id ?? ''} />

		<p class="step"><span class="n">1</span> Занятие</p>
		<select name="activity" bind:value={r.activity}>
			{#each Object.entries(ACTIVITIES) as [id, a]}<option value={id}>{a.label}</option>{/each}
		</select>
		{#if ACTIVITIES[r.activity].from > data.stage}<p class="small muted">Начнёт приходить с этапа {ACTIVITIES[r.activity].from}.</p>{/if}

		<p class="step"><span class="n">2</span> Как часто</p>
		<div class="seg">
			{#each Object.entries(PERIODS) as [p, label]}
				<button type="button" class:on={r.period === p} onclick={() => setPeriod(p)}>{label}</button>
			{/each}
		</div>
		<input type="hidden" name="period" value={r.period} />

		<p class="step"><span class="n">3</span> {PERIODS[r.period]}</p>
		{#if r.period === 'intraday'}
			<div class="row3">
				<label class="inline">каждые
					<select name="every_min" bind:value={r.every_min}>
						{#each EVERY as m}<option value={m}>{EVERY_LABEL[m].replace('каждые ', '').replace('каждый ', '')}</option>{/each}
					</select>
				</label>
				<label class="inline">с
					<select name="from_time" bind:value={r.from_time}>{#each HOURS as h}<option value={h}>{h}</option>{/each}</select>
				</label>
				<label class="inline">до
					<select name="to_time" bind:value={r.to_time}>{#each HOURS as h}<option value={h}>{h}</option>{/each}</select>
				</label>
			</div>
		{:else}
			<input type="hidden" name="every_min" value={r.every_min} />
			<input type="hidden" name="from_time" value={r.from_time} />
			<input type="hidden" name="to_time" value={r.to_time} />
			{#if r.period === 'monthly'}
				<label class="inline">число
					<select name="month_day" bind:value={r.month_day}>
						{#each MONTH_DAYS as d}<option value={d}>{d === 0 ? 'последний день месяца' : d}</option>{/each}
					</select>
				</label>
			{/if}
			<div class="times">
				{#each r.times as _, i}
					<div class="time">
						<input type="time" name="time" bind:value={r.times[i]} aria-label="Время" />
						{#if r.times.length > 1}<button type="button" class="link" onclick={() => r.times.splice(i, 1)} aria-label="Убрать время">✕</button>{/if}
					</div>
				{/each}
				{#if r.period === 'daily' && r.times.length < 6}
					<button type="button" class="secondary small-btn" onclick={() => r.times.push('')}>+ ещё время</button>
				{/if}
			</div>
		{/if}
		{#if r.period !== 'monthly'}
			<input type="hidden" name="month_day" value={r.month_day} />
			<p class="small muted" style="margin: 10px 0 4px">{r.period === 'weekly' ? 'В какие дни недели' : 'Дни недели'}</p>
			<div class="days">
				{#each DAY_NAMES as d, i}
					<button type="button" class="day" class:on={days[i] === '1'} onclick={() => toggleDay(i)}>{d}</button>
					{#if days[i] === '1'}<input type="hidden" name="d{i}" value="1" />{/if}
				{/each}
			</div>
		{/if}

		{#if ACTIVITIES[r.activity].skip}
			<p class="step"><span class="n">4</span> Дополнительно</p>
			<label class="inline small"><input type="checkbox" name="skip_if_done" bind:checked={r.skip_if_done} /> {ACTIVITIES[r.activity].skip}</label>
		{/if}

		<p class="preview">Будет так: <b>{ACTIVITIES[r.activity].label.toLowerCase()} — {preview}</b></p>
		{#if form?.error}<p class="error">{form.error}</p>{/if}
		<div class="row" style="gap: 8px">
			<button type="submit">Сохранить</button>
			<a class="btn secondary" href="/settings/reminders">Отмена</a>
		</div>
	</form>
{:else}
	<p class="muted small">
		Для каждого занятия можно завести одно или несколько правил: например, триггеры каждый час в будни и раз в 3 часа в выходные.
		Под каждым сообщением бота — кнопка «Остановить на сегодня».
	</p>
	<p><a class="btn big" href="?new">+ Новое напоминание</a></p>

	{#each currentGroups as g (g.id)}
		<div class="card group">
			<div class="ghead">
				<h2>{g.label}</h2>
				<a class="small" style="white-space: nowrap" href="?new={g.id}">+ правило</a>
			</div>
			{#if !g.rules.length}<p class="small muted">Напоминаний нет.</p>{/if}
			{#each g.rules as rule (rule.id)}
				<div class="rule" class:off={!rule.enabled} class:just={savedId === rule.id}>
					<span class="what">{rule.summary}{#if rule.skip_if_done}<small> · не напомнит, если уже сделано</small>{/if}</span>
					<div class="acts">
						<form method="POST" action="?/toggle" use:enhance>
							<input type="hidden" name="id" value={rule.id} />
							<button type="submit" class="link small">{rule.enabled ? 'выключить' : 'включить'}</button>
						</form>
						<a class="small" href="?edit={rule.id}">изменить</a>
						<form method="POST" action="?/delete" use:enhance onsubmit={(e) => confirm('Удалить это напоминание?') || e.preventDefault()}>
							<input type="hidden" name="id" value={rule.id} />
							<button type="submit" class="link small">удалить</button>
						</form>
					</div>
				</div>
			{/each}
		</div>
	{/each}

	{#if futureGroups.length}
		<details class="future">
			<summary class="small muted">Напоминания будущих этапов · {futureGroups.length}</summary>
			{#each futureGroups as g (g.id)}
				<div class="card group">
					<div class="ghead">
						<h2>{g.label}</h2>
						<a class="small" style="white-space: nowrap" href="?new={g.id}">+ правило</a>
					</div>
					<p class="small muted" style="margin: 0">Начнёт приходить с этапа {g.from}.</p>
					{#if !g.rules.length}<p class="small muted">Напоминаний нет.</p>{/if}
					{#each g.rules as rule (rule.id)}
						<div class="rule" class:off={!rule.enabled} class:just={savedId === rule.id}>
							<span class="what">{rule.summary}{#if rule.skip_if_done}<small> · не напомнит, если уже сделано</small>{/if}</span>
							<div class="acts">
								<form method="POST" action="?/toggle" use:enhance>
									<input type="hidden" name="id" value={rule.id} />
									<button type="submit" class="link small">{rule.enabled ? 'выключить' : 'включить'}</button>
								</form>
								<a class="small" href="?edit={rule.id}">изменить</a>
								<form method="POST" action="?/delete" use:enhance onsubmit={(e) => confirm('Удалить это напоминание?') || e.preventDefault()}>
									<input type="hidden" name="id" value={rule.id} />
									<button type="submit" class="link small">удалить</button>
								</form>
							</div>
						</div>
					{/each}
				</div>
			{/each}
		</details>
	{/if}
{/if}

<style>
	.step {
		margin: 14px 0 6px;
		font-weight: 600;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.n {
		width: 1.5em;
		height: 1.5em;
		border-radius: 50%;
		border: 1px solid var(--line);
		display: inline-grid;
		place-items: center;
		font-size: 0.8rem;
	}
	.seg {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}
	.seg button,
	.day {
		background: transparent;
		color: var(--text);
		border: 1px solid var(--line);
		padding: 8px 6px;
	}
	.seg button.on,
	.day.on {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.row3 {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 0;
	}
	.row3 select,
	.editor .inline select {
		width: auto;
	}
	.times {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
		margin-top: 6px;
	}
	.time {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	.time input {
		width: 8em;
	}
	.small-btn {
		padding: 6px 10px;
	}
	.days {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.day {
		min-width: 2.8em;
	}
	.preview {
		margin: 16px 0 10px;
		padding: 10px 12px;
		border-radius: 10px;
		border: 1px dashed var(--line);
	}
	.ghead {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
	}
	.ghead h2 {
		margin: 0;
	}
	.rule {
		border-top: 1px solid var(--line);
		padding: 8px 0;
		margin-top: 8px;
	}
	.rule.off .what {
		opacity: 0.5;
	}
	.rule.just .what {
		color: var(--accent);
	}
	.rule small {
		opacity: 0.7;
	}
	.acts {
		display: flex;
		gap: 14px;
		align-items: center;
		margin-top: 2px;
	}
	.acts form {
		margin: 0;
	}
	.future {
		margin-top: 14px;
	}
	.future summary {
		cursor: pointer;
	}
</style>
