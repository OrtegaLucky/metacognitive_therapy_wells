<script>
	import { onMount } from 'svelte';
	import { fmtDate } from '$lib/labels.js';
	import { SPEECH_RATES, speechSettings, setSpeechRate, fmtRate } from '$lib/speech.svelte.js';

	let { data, form } = $props();

	const VOICES = [
		['xenia', 'Ксения'],
		['baya', 'Бая'],
		['kseniya', 'Ксения 2'],
		['aidar', 'Айдар'],
		['eugene', 'Евгений']
	];
	let speaker = $state('xenia');
	let model = $state(data.defaultModel);

	onMount(() => {
		try {
			speaker = localStorage.getItem('talk.speaker') || 'xenia';
			const m = localStorage.getItem('talk.model');
			if (m && data.models?.some((x) => x.id === m && x.available)) model = m;
		} catch {
			/* без запоминания */
		}
	});

	function setSpeaker(id) {
		speaker = id;
		try {
			localStorage.setItem('talk.speaker', id);
		} catch {
			/* без запоминания */
		}
	}

	function setModel(id) {
		model = id;
		try {
			localStorage.setItem('talk.model', id);
		} catch {
			/* без запоминания */
		}
	}
</script>

<div class="card">
	<h2 style="margin-top: 0">Текущая практика №{data.practice.number}</h2>
	<p style="margin: 0">
		Начата {fmtDate(data.practice.started_at)} · день {data.practice.days} · этап {data.practice.stage} из 11
	</p>
	<p><a class="btn secondary" href="/practice">Маршрут и история практики ›</a></p>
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

<form method="POST" action="?/theme" class="card">
	<h2 style="margin-top: 0">Оформление</h2>
	<div class="themes">
		<label class="th" class:on={data.profile.theme === 'graphite'} style="background: #272727; color: #ededed">
			<input type="radio" name="theme" value="graphite" checked={data.profile.theme === 'graphite'} onchange={(e) => e.currentTarget.form.requestSubmit()} />
			Графит
			<span class="sw"><i style="background: #ffe400"></i><i style="background: #747474"></i><i style="background: #3a3a3a"></i></span>
		</label>
		<label class="th" class:on={data.profile.theme === 'lime'} style="background: #141a04; color: #eef2d8">
			<input type="radio" name="theme" value="lime" checked={data.profile.theme === 'lime'} onchange={(e) => e.currentTarget.form.requestSubmit()} />
			Лайм
			<span class="sw"><i style="background: #d6ce15"></i><i style="background: #9ccb4a"></i><i style="background: #53900f"></i></span>
		</label>
		<label class="th" class:on={data.profile.theme === 'sky'} style="background: #172230; color: #fbeec1">
			<input type="radio" name="theme" value="sky" checked={data.profile.theme === 'sky'} onchange={(e) => e.currentTarget.form.requestSubmit()} />
			Ночное небо
			<span class="sw"><i style="background: #daad86"></i><i style="background: #8fbeda"></i><i style="background: #8d8741"></i></span>
		</label>
	</div>
	<noscript><p><button type="submit">Сохранить</button></p></noscript>
</form>

<details class="card fold" id="notes">
	<summary><b>Заметки «Неудобно»</b> <span class="small muted">· {data.notes.length}</span></summary>
	<p class="small muted" style="margin-top: 10px">То, что вы записали кнопкой в правом верхнем углу любого экрана.</p>
	{#if data.notes.length}
		{#each data.notes as n}
			<div class="note">
				<p class="small muted">{new Date(n.created_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {n.path}</p>
				<p>{n.text}</p>
				<form method="POST" action="?/noteDel"><input type="hidden" name="id" value={n.id} /><button class="link" type="submit">удалить</button></form>
			</div>
		{/each}
	{:else}
		<p class="small muted">Пока заметок нет.</p>
	{/if}
</details>

<a class="card rem" href="/settings/reminders">
	<b>Напоминания ›</b>
	<ul class="small">
		{#each data.reminders as r}<li>{r.label}: <span class="muted">{r.summary}</span></li>{/each}
		{#if !data.reminders.length}<li class="muted">все выключены</li>{/if}
	</ul>
</a>

<div class="card" id="speed">
	<h2 style="margin-top: 0">Голос и собеседник</h2>
	<p class="small muted" style="margin-top: 0">Скорость речи (можно менять и прямо во время разговора рядом с лицом):</p>
	<div class="rates">
		{#each SPEECH_RATES as r}
			<button type="button" class="rate-btn" class:on={speechSettings.rate === r} onclick={() => setSpeechRate(r)}>{fmtRate(r)}</button>
		{/each}
	</div>
	<p class="small muted" style="margin: 14px 0 6px">Голос аватара:</p>
	<div class="rates">
		{#each VOICES as [id, label]}
			<button type="button" class="rate-btn" class:on={speaker === id} onclick={() => setSpeaker(id)}>{label}</button>
		{/each}
	</div>
	{#if data.models?.length}
		<label for="llm-model" class="small muted" style="margin-top: 14px">Модель для разговоров</label>
		<select id="llm-model" value={model} onchange={(e) => setModel(e.currentTarget.value)} style="width: auto">
			{#each data.models as m}
				<option value={m.id} disabled={!m.available}>{m.label}{m.available ? '' : ' — нет ключа'}</option>
			{/each}
		</select>
	{/if}
</div>

<details class="card fold" id="stress" open={Boolean(form?.stressError || form?.stressAdded)}>
	<summary><b>Ударения в озвучке</b> <span class="small muted">· {data.stress.length}</span></summary>
	<p class="small muted" style="margin-top: 10px">Если голос ставит ударение неверно, запишите слово с заглавной ударной буквой — «замОк». Дальше оно всегда будет звучать так.</p>
	<form method="POST" action="?/stressAdd" class="stress-add">
		<input name="word" type="text" placeholder="замОк" autocomplete="off" autocapitalize="off" spellcheck="false" data-novoice="1" aria-label="Слово с ударением" />
		<button type="submit">Добавить</button>
	</form>
	{#if form?.stressError}<p class="error">{form.stressError}</p>{/if}
	{#if form?.stressAdded}<p class="done">Записал: {form.stressAdded}</p>{/if}
	{#if data.stress.length}
		<ul class="stress-list">
			{#each data.stress as s}
				<li>
					<span>{@html s.marked.replace(/\+(.)/, '<b class="acc">$1</b>')}</span>
					<form method="POST" action="?/stressDel"><input type="hidden" name="word" value={s.word} /><button type="submit" class="link small">убрать</button></form>
				</li>
			{/each}
		</ul>
	{/if}
</details>

<details class="card fold" id="telegram" open={Boolean(form?.error || form?.saved || form?.tgOk || form?.tgError || !data.profile.telegram_chat_id)}>
	<summary>
		<b>Telegram</b>
		<span class="small muted">· {data.botReady && data.profile.telegram_chat_id ? 'подключён' : 'не настроен'}</span>
	</summary>
	<form method="POST" action="?/save" style="margin-top: 10px">
		<label for="c" style="margin-top: 0">Telegram chat id</label>
		<input id="c" name="telegram_chat_id" type="text" inputmode="numeric" data-novoice="1" value={data.profile.telegram_chat_id ?? ''} />
		<p class="small muted">Чтобы бот мог написать, откройте его в Telegram и нажмите «Start».</p>
		{#if form?.error}<p class="error">{form.error}</p>{/if}
		<p><button type="submit">Сохранить</button></p>
		{#if form?.saved}<p class="done">Сохранено.</p>{/if}
	</form>
	<form method="POST" action="?/telegram" class="tg-check">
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
</details>

<style>
	.themes {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.th {
		display: block;
		margin: 0;
		padding: 10px;
		border-radius: 12px;
		border: 2px solid transparent;
		cursor: pointer;
		font-weight: 600;
	}
	.th.on {
		border-color: var(--accent);
	}
	.th input {
		position: absolute;
		opacity: 0;
	}
	.sw {
		display: flex;
		gap: 4px;
		margin-top: 8px;
	}
	.sw i {
		width: 18px;
		height: 18px;
		border-radius: 50%;
	}
	.rem {
		display: block;
		text-decoration: none;
		color: var(--text);
	}
	.rem ul {
		margin: 6px 0 0;
		padding-left: 18px;
	}
	.stress-add {
		display: flex;
		gap: 8px;
	}
	.rates {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.rate-btn {
		padding: 6px 12px;
		border-radius: 12px;
		border: 1px solid var(--line);
		color: var(--text);
		font-size: 15px;
	}
	.rate-btn.on {
		border-color: var(--accent);
		color: var(--accent);
		background: var(--accent-soft);
		font-weight: 600;
	}
	.stress-add input {
		flex: 1;
	}
	.stress-list {
		list-style: none;
		padding: 0;
		margin: 10px 0 0;
	}
	.stress-list li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 4px 0;
		border-top: 1px solid var(--line, rgba(255, 255, 255, 0.08));
	}
	.stress-list form {
		margin: 0;
	}
	:global(.acc) {
		color: var(--accent);
		text-transform: uppercase;
	}
	.note {
		border-bottom: 1px solid var(--line);
		padding: 6px 0;
	}
	.note p {
		margin: 2px 0;
	}
	.fold summary {
		cursor: pointer;
	}
	.tg-check {
		margin-top: 14px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}
</style>
