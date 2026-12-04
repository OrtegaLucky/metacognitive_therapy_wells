<!--
	Полоса обдумывания: пока модель готовит ответ. Этапы настоящие (приложение знает, когда закончился каждый);
	внутри этапа полоса плавно ползёт к его границе, чтобы ожидание не выглядело зависанием.
	stages — [{ label, until }] (until — доля 0..1), step — индекс текущего этапа.
-->
<script>
	import { untrack } from 'svelte';
	let { stages = [], step = 0 } = $props();
	const cur = $derived(stages[Math.min(step, stages.length - 1)] ?? { label: '', until: 1 });
	let w = $state(0);
	$effect(() => {
		const target = cur.until * 100;
		const from = step > 0 ? (stages[step - 1]?.until ?? 0) * 100 : 0;
		w = Math.max(untrack(() => w), from);
		// Сразу на 60% пути к границе этапа, дальше — медленно (до 95%)
		const t1 = setTimeout(() => (w = from + (target - from) * 0.6), 30);
		const t2 = setTimeout(() => (w = from + (target - from) * 0.95), 1600);
		return () => (clearTimeout(t1), clearTimeout(t2));
	});
</script>

<div class="th" role="status">
	<div class="lbl">{cur.label}</div>
	<div class="bar"><span style="width: {w}%"></span></div>
</div>

<style>
	.th {
		margin-top: 14px;
	}
	.lbl {
		color: var(--muted);
		font-size: 13px;
	}
	.bar {
		height: 4px;
		border-radius: 2px;
		background: var(--line);
		margin-top: 8px;
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 4px;
		background: var(--accent);
		transition: width 1.4s cubic-bezier(0.3, 0.6, 0.3, 1);
	}
</style>
