<!-- Кольцо прогресса: дорисовывается после появления экрана. value/total, в центре — подпись (по умолчанию «value/total»). -->
<script>
	import { onMount } from 'svelte';

	let { value = 0, total = 1, size = 96, stroke = 8, label = null, title = '', check = false } = $props();
	const r = $derived((size - stroke) / 2 - 2);
	const c = $derived(2 * Math.PI * r);
	let shown = $state(0);
	onMount(() => {
		const t = setTimeout(() => (shown = 1), 350);
		return () => clearTimeout(t);
	});
	const frac = $derived(total > 0 ? Math.min(1, value / total) : 0);
</script>

<svg width={size} height={size} viewBox="0 0 {size} {size}" role="img" aria-label={title || `${value} из ${total}`}>
	<circle cx={size / 2} cy={size / 2} {r} fill="none" stroke="var(--line)" stroke-width={stroke} />
	<circle
		cx={size / 2}
		cy={size / 2}
		{r}
		fill="none"
		stroke="var(--progress)"
		stroke-width={stroke}
		stroke-linecap="round"
		transform="rotate(-90 {size / 2} {size / 2})"
		stroke-dasharray={c}
		stroke-dashoffset={c * (1 - frac * shown)}
		style="transition: stroke-dashoffset 1.2s cubic-bezier(.2,.7,.2,1)"
	/>
	{#if check}
		<path
			d="M{size * 0.34} {size * 0.51} l{size * 0.1} {size * 0.1} l{size * 0.21} -{size * 0.23}"
			fill="none"
			stroke="var(--progress)"
			stroke-width={stroke * 0.8}
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-dasharray="100"
			stroke-dashoffset={shown ? 0 : 100}
			style="transition: stroke-dashoffset .6s ease .9s"
		/>
	{:else}
		<text x={size / 2} y={size / 2 + size * 0.07} text-anchor="middle" font-size={size * 0.21} fill="var(--text)">{label ?? `${value}/${total}`}</text>
	{/if}
</svg>
