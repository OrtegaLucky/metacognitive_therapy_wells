import adapter from '@sveltejs/adapter-node';

/** @type {import('@sveltejs/kit').Config} */
export default {
	kit: {
		adapter: adapter(),
		// Открытая вкладка замечает новую версию на сервере и при переходе загружает её
		version: { pollInterval: 60_000 },
		// Политика безопасности контента: грузим только своё (SPEC 13.1)
		csp: {
			mode: 'auto',
			directives: {
				'default-src': ['self'],
				'script-src': ['self'],
				'style-src': ['self', 'unsafe-inline'],
				'img-src': ['self', 'data:', 'blob:'], // blob: — текстуры внутри модели аватара
				'connect-src': ['self', 'blob:'],
				'base-uri': ['self'],
				'form-action': ['self'],
				'frame-ancestors': ['none'],
				'object-src': ['none']
			}
		}
	}
};
