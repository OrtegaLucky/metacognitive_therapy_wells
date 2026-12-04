<!--
	Субтитры как титры: сказанные слова светлые, будущие — тёмно-серые; текущая строка держится второй,
	дочитанные плавно уезжают вверх. pos — сколько символов уже сказано (-1 — весь текст светлый; длинный текст тогда листается пальцем).
	Блок никогда не сжимается (flex-shrink: 0) — иначе в колонке он может схлопнуться до нуля.
-->
<script>
	let { text = '', pos = -1, lines = 3, size = 19 } = $props();
	const lh = $derived(Math.round(size * 1.65));

	const words = $derived.by(() => {
		const out = [];
		let at = 0;
		for (const w of text.split(/(\s+)/)) {
			if (w.trim()) out.push({ w, at });
			at += w.length;
		}
		return out;
	});

	let box = $state();
	let shift = $state(0);
	$effect(() => {
		pos;
		text;
		if (!box) return;
		if (pos < 0) {
			shift = 0;
			return;
		}
		// Последнее сказанное слово — держим его во второй строке
		const spans = box.querySelectorAll('span.on');
		const last = spans[spans.length - 1];
		if (!last) {
			shift = 0;
			return;
		}
		shift = Math.max(0, last.offsetTop - box.offsetTop - lh);
	});
</script>

<div class="subs" class:scroll={pos < 0} style="height: {lh * lines}px; font-size: {size}px; line-height: {lh}px" aria-live="off">
	<div class="inner" bind:this={box} style="transform: translateY({-shift}px)">
		{#each words as x}<span class:on={pos < 0 || x.at < pos}>{x.w}</span>{' '}{/each}
	</div>
</div>

<style>
	.subs {
		overflow: hidden;
		flex-shrink: 0;
		position: relative;
	}
	.subs.scroll {
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.inner {
		transition: transform 0.5s ease;
	}
	span {
		color: #5a5a5a;
		transition: color 0.2s;
	}
	span.on {
		color: var(--text);
	}
</style>
