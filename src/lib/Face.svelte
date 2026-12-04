<!--
	Лицо собеседника: 3D-модель, если она есть на сервере (avatar3d), иначе — простое 2D-лицо.
	Пока 3D грузится — пульсирующая заготовка «готовлю лицо…» (внутри Avatar3D).
	mode — 'idle' | 'thinking' | 'speaking' | 'listening'; level/shapes — рот по звуку.
-->
<script>
	import Avatar from './Avatar.svelte';
	import Avatar3D from './Avatar3D.svelte';

	let { avatar3d = false, level = 0, shapes = null, mode = 'idle', height = 300 } = $props();
	let failed = $state(false);
	let want3d = $state(true);
	$effect(() => {
		try {
			want3d = localStorage.getItem('avatar.mode') !== '2d';
		} catch {
			/* без запоминания */
		}
	});
	const show3d = $derived(avatar3d && want3d && !failed);
</script>

<div class="face" style="height: {height}px">
	{#if show3d}
		<Avatar3D {level} {shapes} {mode} onfail={() => (failed = true)} />
	{:else}
		<div class="flat"><Avatar {level} {mode} /></div>
	{/if}
</div>

<style>
	.face {
		border-radius: 24px;
		background: var(--card);
		overflow: hidden;
		flex-shrink: 0;
		position: relative;
		transition: height 0.5s cubic-bezier(0.2, 0.7, 0.2, 1);
	}
	.flat {
		height: 100%;
		display: grid;
		place-items: center;
		padding: 16px;
	}
	.flat :global(svg) {
		height: 100%;
		max-height: 260px;
		width: auto;
	}
</style>
