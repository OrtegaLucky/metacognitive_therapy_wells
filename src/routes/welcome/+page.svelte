<script>
	// «С возвращением» — макет docs/ux/04-design.md, раздел 15. Без «вы пропустили N дней»: только где мы были и что накоплено.
	import { onDestroy } from 'svelte';
	import { createVoice, readSpeaker } from '$lib/speak.js';
	import Icon from '$lib/Icon.svelte';

	let { data } = $props();
	const voice = createVoice(); // лицо и субтитры показывает общая панель SpeechOverlay
	let reading = $state(false);
	let readError = $state('');
	let runId = 0;

	async function listen() {
		if (reading) return stop();
		voice.unlock();
		readError = '';
		reading = true;
		const id = ++runId;
		const sp = readSpeaker();
		try {
			await voice.speakAll(data.recap, sp); // растущие куски по цепочке; «Остановить» обрывает её
		} catch (e) {
			readError = 'Не получилось озвучить: ' + (e?.message ?? e);
		}
		if (id === runId) reading = false;
	}
	function stop() {
		runId++;
		voice.stop();
		reading = false;
	}
	onDestroy(stop);
</script>

<div class="scn-top">
	<a href="/?stay" class="x" aria-label="Закрыть"><Icon name="x" size={24} /></a>
</div>

<div class="appear">
	<div class="scn-title">С возвращением</div>
	<p class="muted" style="margin: 0">Перерывы — часть пути. Вот где мы были.</p>
	<button type="button" class="link listen" onclick={listen}>
		<Icon name={reading ? 'player-stop' : 'headphones'} size={20} />{reading ? 'Остановить' : 'Послушать за минуту'}
	</button>
	{#if readError}<p class="error small">{readError}</p>{/if}

	<div class="card wrow">
		<Icon name="map-pin" size={24} style="color: var(--icon)" />
		<div><div class="muted small">Этап {data.n}</div><div class="t">{data.stage.title}</div>{#if data.stage.goal}<div class="small muted d">{data.stage.goal}</div>{/if}</div>
	</div>
	{#if data.talk}
		<div class="card wrow">
			<Icon name="message-circle" size={24} style="color: var(--icon)" />
			<div>
				<div class="muted small">Последний разговор · {data.talk.day}, {data.talk.kind}</div>
				<div class="t">{data.talk.topic || 'Разговор дня'}</div>
				{#if data.talk.question}<div class="small muted d">Вопрос дня: {data.talk.question}</div>{/if}
			</div>
		</div>
	{/if}
	{#if data.where}
		<a class="card wrow lnk" href={data.where.href}>
			<Icon name="list-check" size={24} style="color: var(--icon)" />
			<div class="grow"><div class="muted small">Где остановились</div><div class="t">{data.where.title}</div>{#if data.where.text}<div class="small muted d">{data.where.text}</div>{/if}</div>
			<Icon name="chevron-right" size={20} style="color: var(--icon)" />
		</a>
	{/if}

	{#if data.days}
		<div class="acc-row"><Icon name="trophy" size={24} style="color: var(--accent)" />Всего {data.days} дней практики</div>
	{/if}

	<a href="/daily?kind=morning" class="btn big"><Icon name="sunrise" size={22} />Продолжить с утра</a>
	<a href="/?stay" class="btn big secondary" style="margin-top: 12px">Сразу к делам</a>
</div>

<style>
	.listen {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--accent);
		margin: 14px 0 6px;
		text-decoration: none;
		font-size: 16px;
	}
	.wrow {
		display: flex;
		gap: 14px;
		align-items: flex-start;
	}
	.lnk {
		color: var(--text);
		text-decoration: none;
		align-items: center;
	}
	.t {
		font-weight: 500;
		margin-top: 2px;
	}
	.d {
		margin-top: 4px;
		line-height: 1.45;
	}
	.acc-row {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 18px 0 22px;
		font-size: 17px;
	}
</style>
