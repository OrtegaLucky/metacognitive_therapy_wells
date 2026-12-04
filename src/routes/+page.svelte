<script>
	import { JOURNAL_KINDS } from '$lib/labels.js';

	let { data } = $props();
	// У этих записей свои экраны или быстрая кнопка — остальные отмечаются через дневник
	const SPECIAL = ['free', 'trigger', 'worry_window', 'att', 'problem'];
	const quick = $derived(data.enabled.filter((k) => !SPECIAL.includes(k)));
</script>

{#if data.restarted}<p class="done">Практика начата заново — это этап 1. Прошлая сохранена в «Настройки → Вся цепочка».</p>{/if}

<p class="muted small" style="margin-bottom: 0">
	<a href="/stage">Этап {data.n} из 11</a> · день {data.days}{#if !data.welcome} · {data.title}{/if}
</p>

{#if data.welcome}
	<div class="card welcome">
		<p class="small muted label">{data.n === 1 ? 'Начало курса' : 'Начался новый этап'}</p>
		<h2>Этап {data.n}: {data.title}</h2>
		{#if data.goal}<p>{data.goal}</p>{/if}
		<a href="/stage" class="small">Подробнее и послушать — «Мой этап» ›</a>
	</div>
{/if}

{#if data.next}
	{@const s = data.next}
	<div class="card next">
		<p class="small muted label">{s.ongoing ? 'Сейчас на этапе' : 'Следующий шаг'}</p>
		<h2>{s.title}</h2>
		{#if s.text}<p class="small">{s.text}</p>{/if}
		{#if s.advance}
			<form method="POST" action="/stage?/advance"><button type="submit" class="big">{s.button}</button></form>
		{:else if s.button}
			<a class="btn big" class:secondary={s.ongoing} href={s.href}>{s.button}</a>
		{/if}
		{#if s.alt}<p class="small alt"><a href={s.alt.href}>{s.alt.label}</a></p>{/if}
		<a class="prog" href="/stage">
			<span class="row-sp small"><span>До перехода на этап {data.n + 1}</span><span>{s.done} из {s.total} ›</span></span>
			<span class="track"><span class="fill" style="width: {(s.done / s.total) * 100}%"></span></span>
		</a>
	</div>
{/if}

{#if data.plan}
	<a class="card dayplan" href="/daily?kind=morning">
		<p class="small muted label">Сегодня · из утреннего дейли</p>
		{#if data.plan.question}<p class="question"><b>Вопрос дня:</b> {data.plan.question}</p>{/if}
		{#if data.topicTitle}<p class="small muted">Тема: {data.topicTitle}</p>{/if}
		{#if data.plan.plan?.length}<ul>{#each data.plan.plan as x}<li>{x}</li>{/each}</ul>{/if}
		{#if data.plan.anchor}<p class="anchor"><b>Якорь:</b> {data.plan.anchor}</p>{/if}
	</a>
{/if}

{#if data.n === 11}
	<div class="card">
		<h2 style="margin-top: 0">Еженедельная проверка</h2>
		<p class="small muted">{data.lastReview > 0 ? `Последний разбор: ${data.lastReview} дн. назад.` : 'Разбор недели — раз в неделю.'}</p>
		<div class="grid">
			<a class="btn secondary" href="/scales">GAD-7</a>
			<a class="btn secondary" href="/beliefs">Переоценить убеждения</a>
			<a class="btn" href="/review">Разбор недели</a>
		</div>
	</div>
{/if}

{#if data.enabled.includes('trigger')}
	<form method="POST" action="/diary?/add" class="card trigger" id="trigger">
		<input type="hidden" name="kind" value="trigger" />
		<input type="hidden" name="back" value="/?logged=1" />
		<h2 style="margin-top: 0">Заметил триггер?{#if data.newTrigger} <span class="tag new">новое</span>{/if}</h2>
		<p class="muted small">Скажите себе: «Подумаю об этом вечером» — и отметьте.</p>
		<label for="note" class="small">Что за мысль — 2–3 слова, по желанию</label>
		<input id="note" name="note" type="text" maxlength="300" placeholder="Например: не успею с отчётом" />
		<div class="grid" style="margin-top: 8px">
			<button type="submit" name="postponed" value="yes" class="big">Отложил на вечер</button>
			<button type="submit" name="postponed" value="no" class="big secondary">Не получилось</button>
		</div>
		{#if data.logged}<p class="done">Записано. Возвращайтесь к своим делам.</p>
		{:else if data.today.trigger}<p class="small muted">Сегодня отмечено: {data.today.trigger}</p>{/if}
	</form>
{/if}

{#if data.todo.length}
	<h2>Сделать сегодня</h2>
	<ul class="todo">
		{#each data.todo as item}
			<li class:ok={item.done}>
				<a href={item.href}>
					<span class="mark">{item.done ? '✓' : '○'}</span>
					<span class="txt">{item.label}{#if item.isNew} <span class="tag new">новое</span>{/if}<small>{item.sub}</small></span>
					<span class="go">›</span>
				</a>
			</li>
		{/each}
	</ul>
{/if}

{#if quick.length}
	<p class="small">
		Ещё можно отметить:
		{#each quick as kind, i}{i ? ' · ' : ''}<a href="/diary?new={kind}&back=/">{JOURNAL_KINDS[kind]}</a>{#if data.today[kind]} ({data.today[kind]}){/if}{/each}
	</p>
{/if}

<style>
	h2 .tag,
	.todo .tag {
		margin-left: 6px;
		vertical-align: middle;
	}
	.label {
		margin: 0;
	}
	.dayplan {
		display: block;
		text-decoration: none;
		color: var(--text);
		border-color: var(--accent2);
	}
	.dayplan ul {
		margin: 6px 0;
		padding-left: 20px;
	}
	.dayplan .anchor {
		margin: 6px 0 0;
	}
	.dayplan .question {
		margin: 6px 0 2px;
		font-size: 1.05em;
	}
	.welcome h2,
	.next h2 {
		margin: 4px 0 6px;
	}
	.next {
		border-color: var(--accent);
	}
	.alt {
		margin: 8px 0 0;
		text-align: center;
	}
	.prog {
		display: block;
		margin-top: 14px;
		text-decoration: none;
		color: var(--muted);
	}
	.todo {
		list-style: none;
		padding: 0;
		margin: 0 0 12px;
		display: grid;
		gap: 6px;
	}
	.todo a {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 14px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--card);
		text-decoration: none;
		color: var(--text);
	}
	.todo .mark {
		font-size: 1.2rem;
		width: 1.2em;
		text-align: center;
		color: var(--todo);
	}
	.todo .txt {
		flex: 1;
	}
	.todo small {
		display: block;
		font-size: 0.85rem;
		opacity: 0.65;
	}
	.todo .go {
		opacity: 0.4;
		font-size: 1.3rem;
	}
	.todo li.ok a {
		opacity: 0.55;
	}
	.todo li.ok .mark {
		color: var(--ok);
	}
	.row-sp {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
	}
	.track {
		display: block;
		height: 8px;
		border-radius: 4px;
		background: var(--line);
		overflow: hidden;
		margin: 8px 0 6px;
	}
	.fill {
		display: block;
		height: 100%;
		background: var(--progress);
		border-radius: 4px;
	}
</style>
