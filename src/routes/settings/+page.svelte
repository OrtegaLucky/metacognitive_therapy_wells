<script>
	import { fmtDate } from '$lib/labels.js';

	let { data, form } = $props();
</script>

<h1>Настройки</h1>

<div class="card">
	<h2 style="margin-top: 0">Текущая практика №{data.practice.number}</h2>
	<p style="margin: 0">
		Начата {fmtDate(data.practice.started_at)} · день {data.practice.days} · этап {data.practice.stage} из 11
	</p>
	<p><a class="btn secondary" href="/practice">Вся цепочка: что сделано ›</a></p>
	{#if data.practice.past}<p class="small muted">Прошлых практик: {data.practice.past} — их цепочки там же, внизу.</p>{/if}

	<details>
		<summary class="small">Начать практику заново</summary>
		<form method="POST" action="?/restart" onsubmit={(e) => confirm('Начать практику заново с этапа 1?') || e.preventDefault()}>
			<p class="small">
				Текущая практика сохранится целиком: её цепочку можно будет открыть в любой момент. Новая начнётся с этапа 1:
				схема беспокойства, убеждения и план — с чистого листа (прежние останутся в истории прошлой практики).
				Напоминания и настройки не меняются.
			</p>
			<label class="inline small"><input type="checkbox" name="confirm" value="yes" /> Понимаю, что практика начнётся заново</label>
			{#if form?.restartError}<p class="error small">{form.restartError}</p>{/if}
			<p><button type="submit" class="danger">Начать заново</button></p>
		</form>
	</details>
</div>

<a class="card rem" href="/settings/reminders">
	<b>Напоминания ›</b>
	<ul class="small">
		{#each data.reminders as r}<li>{r.label}: <span class="muted">{r.summary}</span></li>{/each}
		{#if !data.reminders.length}<li class="muted">все выключены</li>{/if}
	</ul>
</a>

<form method="POST" action="?/save" class="card">
	<label for="c">Telegram chat id</label>
	<input id="c" name="telegram_chat_id" type="text" inputmode="numeric" data-novoice="1" value={data.profile.telegram_chat_id ?? ''} />
	<p class="small muted">Чтобы бот мог написать, откройте его в Telegram и нажмите «Start».</p>
	{#if form?.error}<p class="error">{form.error}</p>{/if}
	<p><button type="submit">Сохранить</button></p>
	{#if form?.saved}<p class="done">Сохранено.</p>{/if}
</form>

<form method="POST" action="?/telegram" class="card">
	<p style="margin-top: 0"><b>Проверка бота</b></p>
	{#if data.botReady}
		<p class="small muted">Бот подключён. Проверьте, что сообщение доходит.</p>
		<button type="submit" class="secondary">Отправить проверочное сообщение</button>
	{:else}
		<p class="small muted">Токен бота на сервере ещё не записан.</p>
	{/if}
	{#if form?.tgOk}<p class="done">Отправлено — проверьте Telegram.</p>{/if}
	{#if form?.tgError}<p class="error">{form.tgError}</p>{/if}
</form>

<style>
	.rem {
		display: block;
		text-decoration: none;
		color: var(--text);
	}
	.rem ul {
		margin: 6px 0 0;
		padding-left: 18px;
	}
</style>
