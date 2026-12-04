<!--
	Иконка из набора Tabler Icons (MIT, файлы в src/lib/icons, версия — icons/VERSION).
	Рисуется линией цветом текста вокруг (currentColor). size — в пикселях.
	Новая иконка: скачать её SVG из того же набора (outline) в src/lib/icons.
-->
<script module>
	const files = import.meta.glob('./icons/*.svg', { query: '?raw', import: 'default', eager: true });
	const ICONS = {};
	for (const [p, svg] of Object.entries(files)) {
		const name = p.slice(p.lastIndexOf('/') + 1, -4);
		// Убираем размеры и классы из файла — размер задаёт компонент
		ICONS[name] = String(svg)
			.replace(/\s(width|height|class)="[^"]*"/g, '')
			.replace('<svg', '<svg width="100%" height="100%" aria-hidden="true" focusable="false"');
	}
</script>

<script>
	let { name, size = 22, label = '', style = '' } = $props();
	const svg = $derived(ICONS[name] ?? '');
</script>

<span class="ico" style="width: {size}px; height: {size}px; {style}" role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : 'true'}>{@html svg}</span>

<style>
	.ico {
		display: inline-block;
		flex-shrink: 0;
		line-height: 0;
		vertical-align: -0.2em;
	}
</style>
