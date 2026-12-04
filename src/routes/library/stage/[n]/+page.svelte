<script>
	// Этап в Библиотеке. «Послушать» — голос с лицом и субтитрами (общая панель SpeechOverlay).
	import { onDestroy } from 'svelte';
	import { createVoice, readSpeaker } from '$lib/speak.js';
	import Icon from '$lib/Icon.svelte';

	let { data } = $props();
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

<div class="appear">
	<div class="muted small">Этап {data.n} из 11{data.n === data.current ? ' · сейчас' : data.n < data.current ? ' · пройден' : ''}{data.stage.duration ? ` · ${data.stage.duration}` : ''}</div>
	<h1 class="h">{data.stage.title}</h1>
	{#if data.stage.goal}<p style="margin: 0">{data.stage.goal}</p>{/if}
	{#if data.stage.outcome}<p class="muted"><span style="color: var(--text)">К чему прийти:</span> {data.stage.outcome}</p>{/if}
	{#if data.speech.length}
		<button type="button" class="big" onclick={read}><Icon name={reading ? 'player-stop' : 'headphones'} size={22} />{reading ? 'Остановить' : 'Послушать'}</button>
	{/if}
	{#if readError}<p class="error small">{readError}</p>{/if}
	{#if data.html}
		<!-- Тексты этапов — свои файлы из content/, не пользовательский ввод -->
		<div class="card text">{@html data.html}</div>
	{:else}
		<p class="muted">Текст этого этапа ещё не написан.</p>
	{/if}
</div>

<style>
	.h {
		font-size: 22px;
		font-weight: 500;
		margin: 4px 0 10px;
		line-height: 1.3;
	}
	.big {
		margin: 18px 0 6px;
	}
	.text {
		line-height: 1.6;
	}
	.text :global(h2),
	.text :global(h3) {
		font-size: 17px;
		font-weight: 500;
		margin: 18px 0 6px;
	}
	.text :global(h1) {
		display: none;
	}
</style>
