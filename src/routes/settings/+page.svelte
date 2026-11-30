<script>
	import { fmtDate } from '$lib/labels.js';

	let { data, form } = $props();
</script>

<h1>Настройки</h1>

<a class="card rem" href="/settings/reminders">
	<b>Напоминания ›</b>
	<ul class="small">
		{#each data.reminders as r}<li>{r.label}: <span class="muted">{r.summary}</span></li>{/each}
	</ul>
</a>

<form method="POST" action="?/save" class="card">
	<label for="c">Telegram chat id</label>
	<input id="c" name="telegram_chat_id" type="text" inputmode="numeric" value={data.profile.telegram_chat_id ?? ''} />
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

<p class="small muted">Начало программы: {fmtDate(data.profile.started_at)}</p>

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
