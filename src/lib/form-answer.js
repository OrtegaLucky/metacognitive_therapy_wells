// Ответ по форме модели → текст реплики человека. Общий для экрана (что показать сразу)
// и для сервера (что записать и отправить модели). Оценки убеждений — в src/lib/server/forms.js.
// get(name) — одно значение поля, all(name) — все значения (несколько галочек).

const int = (raw, min, max) => {
	if (raw === null || raw === undefined || raw === '') return null;
	const v = Number(raw);
	return Number.isInteger(v) && v >= min && v <= max ? v : null;
};

/** Виды, которые экран показывает одним общим блоком быстрого ответа. */
export const QUICK_TYPES = ['scale', 'choice', 'number'];

export function answerText(form, get, all) {
	switch (form?.type) {
		case 'scale': {
			const v = int(get('scale'), form.min ?? 0, form.max ?? 10);
			return v === null ? null : `${v} из ${form.max ?? 10}`;
		}
		case 'number': {
			const v = int(get('number'), form.min ?? 0, form.max ?? 100);
			return v === null ? null : form.unit ? `${form.unit}: ${v}` : String(v);
		}
		case 'choice': {
			const picked = (form.multi ? all('pick') : [get('pick')]).map((p) => String(p ?? '')).filter((p) => form.options.includes(p));
			return picked.length ? picked.join(', ') : null;
		}
	}
	return null;
}

/** То же по FormData. */
export const answerFromData = (form, fd) => answerText(form, (n) => fd.get(n), (n) => fd.getAll(n));
