<script>
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	const DAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
	const HOURS = Array.from({ length: 19 }, (_, i) => String(i + 5).padStart(2, '0') + ':00'); // 05:00 … 23:00
	const EVERY_LABEL = { 15: '15 минут', 30: '30 минут', 60: 'час', 90: 'полтора часа', 120: '2 часа', 180: '3 часа' };

	// Режим у каждой карточки свой: «в определённое время» или «повторять»
	let modes = $state(Object.fromEntries(data.list.map((x) => [x.id, x.s.mode])));
	let on = $state(Object.fromEntries(data.list.map((x) => [x.id, x.s.enabled])));
</script>

<p class="small"><a href="/settings">← Настройки</a></p>
<h1>Напоминания</h1>
<p class="muted small">
	Бот в Telegram напоминает по расписанию каждого занятия. Под каждым напоминанием есть кнопка «Остановить на сегодня».
	Совпавшие по времени напоминания приходят одним сообщением.
</p>
{#if !data.botReady || !data.chatSet}
	<p class="error small">Telegram ещё не подключён — заполните chat id в <a href="/settings">настройках</a>.</p>
{/if}

{#each data.list as x (x.id)}
	<form method="POST" action="?/save" class="card" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<input type="hidden" name="activity" value={x.id} />
		<div class="head">
			<h2>{x.label}</h2>
			<label class="switch"><input type="checkbox" name="enabled" bind:checked={on[x.id]} /> {on[x.id] ? 'вкл' : 'выкл'}</label>
		</div>
		<p class="small muted" style="margin: 0">
			{x.hint}{#if x.from > data.stage} Начнёт приходить с этапа {x.from}.{/if}
		</p>
		<p class="small" style="margin: 4px 0 0">Сейчас: {x.summary}</p>

		{#if on[x.id]}
			<div class="modes">
				<label class="inline"><input type="radio" name="mode" value="times" bind:group={modes[x.id]} /> В определённое время</label>
				<label class="inline"><input type="radio" name="mode" value="repeat" bind:group={modes[x.id]} /> Повторять</label>
			</div>

			{#if modes[x.id] === 'times'}
				<div class="times">
					{#each [0, 1, 2] as i}
						<input type="time" name="time{i + 1}" value={x.s.times[i] ?? ''} aria-label="Время {i + 1}" />
					{/each}
				</div>
				<p class="small muted" style="margin: 2px 0 0">До трёх раз в день; лишние поля оставьте пустыми.</p>
			{:else}
				<div class="repeat">
					<label class="inline">каждые
						<select name="every_min">
							{#each data.every as m}<option value={m} selected={m === x.s.every_min}>{EVERY_LABEL[m]}</option>{/each}
						</select>
					</label>
					<label class="inline">с
						<select name="from_time">
							{#each HOURS as h}<option value={h} selected={h === x.s.from_time}>{h}</option>{/each}
						</select>
					</label>
					<label class="inline">до
						<select name="to_time">
							{#each HOURS as h}<option value={h} selected={h === x.s.to_time}>{h}</option>{/each}
						</select>
					</label>
				</div>
			{/if}

			<div class="days">
				{#each DAYS as d, i}
					<label class="day"><input type="checkbox" name="d{i}" checked={x.s.days[i] === '1'} /><span>{d}</span></label>
				{/each}
			</div>

			{#if x.skip}
				<label class="inline small"><input type="checkbox" name="skip_if_done" checked={x.s.skip_if_done} /> {x.skip}</label>
			{/if}
		{:else}
			<!-- выключенное расписание сохраняем как есть -->
			<input type="hidden" name="mode" value={x.s.mode} />
			{#each x.s.times as t, i}<input type="hidden" name="time{i + 1}" value={t} />{/each}
			<input type="hidden" name="every_min" value={x.s.every_min} />
			<input type="hidden" name="from_time" value={x.s.from_time} />
			<input type="hidden" name="to_time" value={x.s.to_time} />
			{#each DAYS as _, i}{#if x.s.days[i] === '1'}<input type="hidden" name="d{i}" value="1" />{/if}{/each}
			{#if x.s.skip_if_done}<input type="hidden" name="skip_if_done" value="1" />{/if}
		{/if}

		<p style="margin-bottom: 0">
			<button type="submit">Сохранить</button>
			{#if form?.id === x.id && form?.saved}<span class="done"> Сохранено.</span>{/if}
		</p>
		{#if form?.id === x.id && form?.error}<p class="error">{form.error}</p>{/if}
	</form>
{/each}

<style>
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
	}
	.head h2 {
		margin: 0;
	}
	.switch {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		margin: 0;
		font-weight: 400;
		white-space: nowrap;
	}
	.modes {
		margin-top: 10px;
	}
	.times {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 6px;
		margin-top: 6px;
	}
	.repeat {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 0;
		margin-top: 6px;
	}
	.repeat select {
		width: auto;
	}
	.days {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 10px 0 6px;
	}
	.day {
		margin: 0;
		font-weight: 400;
	}
	.day input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.day span {
		display: inline-block;
		min-width: 2.6em;
		padding: 6px 8px;
		text-align: center;
		border: 1px solid var(--line);
		border-radius: 8px;
	}
	.day input:checked + span {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.day input:focus-visible + span {
		outline: 2px solid var(--accent);
	}
</style>
