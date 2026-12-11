<script>
	// Общая рамка (docs/ux/03-structure.md):
	//   «Сейчас», «Мой путь», «Библиотека» — нижняя панель, без шапки;
	//   сценарии (утро, время для беспокойства, итоги, возврат) — без панели, свою шапку с «✕» рисуют сами;
	//   остальные экраны — шапка «‹ назад» + название, панель внизу.
	// На всех экранах — кнопка «Неудобно» (Friction); пока звучит голос — лицо и субтитры (SpeechOverlay).
	import '../app.css';
	import { page } from '$app/stores';
	import VoiceFields from '$lib/VoiceFields.svelte';
	import Friction from '$lib/Friction.svelte';
	import SpeechOverlay from '$lib/SpeechOverlay.svelte';
	import { speech } from '$lib/speech.svelte.js';
	import Icon from '$lib/Icon.svelte';
	import { TABS, isScenario, isTabRoot, activeTab, pageInfo } from '$lib/nav.js';

	let { data, children } = $props();

	const path = $derived($page.url.pathname);
	const shell = $derived(!data.authed || path === '/login' ? 'none' : isScenario(path) ? 'scenario' : isTabRoot(path) ? 'tab' : 'page');
	const info = $derived(pageInfo(path));
	const tab = $derived(activeTab(path));
</script>

{#if shell === 'page'}
	<header>
		<div class="bar">
			<a href={info.back} class="back" aria-label="Назад"><Icon name="chevron-left" size={26} /></a>
			<span class="title">{info.title}</span>
			<span class="spacer"></span>
		</div>
	</header>
{/if}

{#if data.authed}<VoiceFields /><SpeechOverlay avatar3d={data.avatar3d} />{/if}

<main class:with-tabs={shell === 'tab' || shell === 'page'} class:scenario={shell === 'scenario'}>
	{#if shell !== 'none' && !(speech.active && speech.full)}<Friction />{/if}
	{@render children()}
</main>

{#if shell === 'tab' || shell === 'page'}
	<nav class="tabs" aria-label="Разделы">
		{#each TABS as t}
			<a href={t.href} class="tab" class:on={tab === t.href} aria-current={tab === t.href ? 'page' : undefined}>
				<span class="pill"><Icon name={t.icon} size={22} /></span>
				{t.label}
			</a>
		{/each}
	</nav>
{/if}

<style>
	header {
		position: sticky;
		top: 0;
		z-index: 20;
		background: var(--bg);
	}
	.bar {
		max-width: 760px;
		margin: 0 auto;
		padding: calc(env(safe-area-inset-top, 0px) + 6px) 56px 6px 8px;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 52px;
	}
	.back {
		color: var(--icon);
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
	}
	.title {
		flex: 1;
		font-weight: 500;
		font-size: 17px;
		text-align: center;
	}
	.spacer {
		width: 40px;
	}
	main.with-tabs {
		padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 100px);
	}
	main.scenario {
		padding-top: calc(env(safe-area-inset-top, 0px) + 10px);
		padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 24px);
	}
	.tabs {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 25;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 120px));
		justify-content: center;
		gap: 8px;
		padding: 10px 12px calc(env(safe-area-inset-bottom, 0px) + 12px);
		background: var(--panel);
	}
	.tab {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		color: var(--icon);
		text-decoration: none;
		transition: color 0.3s;
	}
	.tab:active {
		transform: scale(0.96);
	}
	.pill {
		width: 60px;
		height: 32px;
		border-radius: 16px;
		display: grid;
		place-items: center;
		transition: background 0.3s;
	}
	.tab.on {
		color: var(--accent);
	}
	.tab.on .pill {
		background: var(--accent-soft);
	}
</style>
