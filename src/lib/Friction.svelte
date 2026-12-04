<!--
	Кнопка «Неудобно» на каждом экране: заметка в моменте — что мешает на этом экране.
	Сохраняется с адресом экрана и временем (таблица friction_notes); список — в Настройках.
-->
<script>
	import { page } from '$app/stores';
	import Icon from './Icon.svelte';

	let open = $state(false);
	let text = $state('');
	let saved = $state(false);
	let busy = $state(false);
	let err = $state('');

	async function save() {
		if (!text.trim()) {
			err = 'Напишите пару слов';
			return;
		}
		busy = true;
		err = '';
		try {
			const res = await fetch('/api/friction', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ path: $page.url.pathname + $page.url.search, text })
			});
			if (!res.ok) throw new Error();
			text = '';
			open = false;
			saved = true;
			setTimeout(() => (saved = false), 2500);
		} catch {
			err = 'Не сохранилось. Попробуйте ещё раз';
		}
		busy = false;
	}
	const onKey = (e) => e.key === 'Escape' && (open = false);
</script>

<svelte:window onkeydown={onKey} />

<button type="button" class="fr-btn" aria-label="Неудобно — записать замечание об этом экране" onclick={() => (open = true)}>
	<Icon name="mood-puzzled" size={20} />
</button>

{#if saved}<div class="fr-toast appear-one" role="status">Записано — спасибо</div>{/if}

{#if open}
	<button type="button" class="fr-back" aria-label="Закрыть" onclick={() => (open = false)}></button>
	<div class="fr-sheet appear-one" data-voice-top role="dialog" aria-label="Что неудобно на этом экране">
		<div class="fr-h">
			<b>Что неудобно на этом экране?</b>
			<button type="button" class="fr-x" aria-label="Закрыть" onclick={() => (open = false)}><Icon name="x" /></button>
		</div>
		<textarea bind:value={text} rows="3" maxlength="2000" placeholder="Например: не понял, куда нажать"></textarea>
		{#if err}<p class="error small">{err}</p>{/if}
		<button type="button" class="big" onclick={save} disabled={busy}>Записать</button>
	</div>
{/if}

<style>
	.fr-btn {
		position: fixed;
		top: calc(env(safe-area-inset-top, 0px) + 10px);
		right: max(10px, calc((100vw - 760px) / 2 + 10px));
		z-index: 30;
		width: 38px;
		height: 38px;
		padding: 0;
		border: none;
		border-radius: 19px;
		background: var(--panel);
		color: var(--icon);
		opacity: 0.85;
	}
	.fr-toast {
		position: fixed;
		top: calc(env(safe-area-inset-top, 0px) + 56px);
		left: 50%;
		transform: translateX(-50%);
		z-index: 40;
		background: var(--panel);
		color: var(--text);
		padding: 8px 16px;
		border-radius: 14px;
		font-size: 14px;
	}
	.fr-back {
		position: fixed;
		inset: 0;
		z-index: 40;
		background: rgb(0 0 0 / 0.45);
		border: none;
		border-radius: 0;
		padding: 0;
	}
	.fr-sheet {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 41;
		max-width: 760px;
		margin: 0 auto;
		background: var(--card);
		border-radius: 24px 24px 0 0;
		padding: 18px 18px calc(env(safe-area-inset-bottom, 0px) + 18px);
	}
	.fr-h {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 10px;
	}
	.fr-h b {
		font-weight: 500;
	}
	.fr-x {
		border: none;
		padding: 6px;
		color: var(--icon);
	}
	.fr-sheet textarea {
		margin-top: 22px;
	}
	.fr-sheet .big {
		margin-top: 12px;
	}
</style>
