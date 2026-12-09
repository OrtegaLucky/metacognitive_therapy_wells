#!/bin/bash
# Прогон приложения на временной базе с тестовым паролем. Реальный .env не используется.
export PATH=/home/ortega/.local/node/bin:$PATH
cd /home/ortega/projects_claude/metacognitive_therapy_wells
T=/tmp/mct-test; rm -rf $T; mkdir -p $T
# Пароль — только hex: base64url мог начаться с «-», и node принимал его за свой параметр
PW=$(node -e "console.log(require('crypto').randomBytes(12).toString('hex'))")
export DB_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
export PASSWORD_HASH=$(node --input-type=module -e "import {hashPassword} from './src/lib/server/password.js'; console.log(hashPassword(process.argv[1]))" "$PW")
export DB_PATH=$T/app.db
export PORT=3999 HOST=127.0.0.1 ORIGIN=http://127.0.0.1:3999
B=$ORIGIN
J=$T/jar
# Рабочая сборка (как на сервере). Cookie с флагом Secure curl по http не шлёт,
# поэтому храним её сами и передаём заголовком.
# Сервер поднят именно наш: порт до запуска свободен, наш процесс жив (иначе проверки шли бы не туда)
start() {
	if curl -s -o /dev/null $B/login; then echo "ПОРТ 3999 ЗАНЯТ другим сервером — остановите его и повторите"; exit 1; fi
	node build > $T/server.log 2>&1 &
	SRV=$!
	for i in $(seq 1 40); do curl -s -o /dev/null $B/login && break; sleep 0.5; done
	if ! kill -0 $SRV 2>/dev/null; then echo "СЕРВЕР НЕ ПОДНЯЛСЯ"; cat $T/server.log; exit 1; fi
}
# Останавливаем наш сервер и ждём, пока он действительно завершится (не больше 10 с)
stop() { kill $SRV 2>/dev/null; for i in $(seq 1 40); do kill -0 $SRV 2>/dev/null || break; sleep 0.25; done; }
c() {
	local sid=$(cat $J 2>/dev/null)
	local res
	# 408 — Node решил, что запрос «завис» (в WSL так бывает при скачке часов); запрос не выполнялся, повторяем
	for try in 1 2 3; do
		rm -f $T/out.html $T/hdr; touch $T/out.html $T/hdr
		res=$(curl -s -o $T/out.html -D $T/hdr -w '%{http_code} %{redirect_url}' ${sid:+-H "Cookie: sid=$sid"} -H "Origin: $B" -H 'Accept: text/html' "$@")
		[ "${res%% *}" = 408 ] || break
		echo "  (сервер ответил 408, повтор $try)" >&2
	done
	echo "$res"
	local n=$(grep -i '^set-cookie: sid=' $T/hdr | sed -E 's/^[^=]*=([^;]*).*/\1/' | tr -d '\r')
	if grep -qi '^set-cookie: sid=;' $T/hdr || grep -qi '^set-cookie: sid=.*Max-Age=0' $T/hdr; then rm -f $J; elif [ -n "$n" ]; then echo "$n" > $J; fi
}
ok() { if [ "$1" = "$2" ]; then echo "  ✓ $3"; else echo "  ✗ $3 (ожидали $2, получили $1)"; FAIL=1; fi; }
has() { if grep -q "$1" $T/out.html; then echo "  ✓ на странице: $1"; else echo "  ✗ нет на странице: $1 (ответ: $(head -1 $T/hdr | tr -d '\r')$(grep -i '^location:' $T/hdr | tr -d '\r' | sed 's/^/, /'))"; FAIL=1; fi; }
FAIL=0
start
echo "1. Без входа"
ok "$(c $B/ | cut -d' ' -f1)" 303 "главная перенаправляет на вход"
echo "2. Вход"
ok "$(c -d password=wrong $B/login | cut -d' ' -f1)" 400 "неверный пароль отклонён"
ok "$(c --data-urlencode password=$PW $B/login | cut -d' ' -f1)" 303 "верный пароль принят"
test -s $J && echo "  ✓ cookie сессии выдана" || { echo "  ✗ нет cookie"; FAIL=1; }
echo "3. Этап 1"
ok "$(c $B/ | cut -d' ' -f1)" 200 "главная открывается"; has "Модель и концептуализация"
c $B/ >/dev/null; has "День 1 · этап 1"; has "Сейчас"; has "Мой путь"; has "Библиотека"
c $B/path >/dev/null; has "Этап 1 · Модель и концептуализация"; has "Практика 0 из"; has "Сдвиги"
ok "$(c -d "trigger_examples=Новости&worry_chain=Прокручиваю&type2_worry=Не смогу остановиться&coping=suppress&coping=reassurance&coping_other=" $B/formulation | cut -d' ' -f1)" 200 "концептуализация сохранена"
for t in uncontrollability danger usefulness; do ok "$(c -d "type=$t&text=Тест $t&percent=80" "$B/beliefs?/add" | cut -d' ' -f1)" 200 "убеждение $t"; done
ok "$(c -d "id=1&percent=70" "$B/beliefs?/rate" | cut -d' ' -f1)" 200 "переоценка убеждения"
ok "$(c -d "percent=80&type=danger&text=" "$B/beliefs?/add" | cut -d' ' -f1)" 400 "пустое убеждение отклонено"
c $B/stage >/dev/null; has "пройдена: 0 из 1"
ok "$(c -d "q0=1&q1=2&q2=1&q3=0&q4=3&q5=1&q6=2" $B/scales | cut -d' ' -f1)" 303 "GAD-7 сохранена"
c $B/scales >/dev/null; has "10 из 21"
c $B/finish >/dev/null; has "Этап 1: что получилось"
ok "$(c -d "" "$B/finish?/seen" | cut -d' ' -f1)" 200 "итог этапа: шаг 1 пройден"
c $B/finish >/dev/null; has "Этап 1 пройден"; has "Перейти на этап 2"; has "1 из 11 этапов"
c $B/stage >/dev/null; has "Перейти на этап 2"
ok "$(c -d "" "$B/finish?/advance" | cut -d' ' -f1)" 303 "переход 1 → 2 из итога этапа"
echo "4. Этап 2"
c $B/ >/dev/null; has "Отстранённая осознанность"; has "Что откладываю"; has "Отложить"
c $B/finish >/dev/null; has "Итог этапа 2 ещё рано"
for i in $(seq 1 10); do c -d "kind=trigger&postponed=yes&note=мысль $i&back=/" "$B/diary?/add" >/dev/null; done
c -d "kind=worry_window&wanted_to_worry=no&minutes_used=5&note=" "$B/diary?/add" >/dev/null
c "$B/diary?kind=trigger" >/dev/null; has "мысль 10"
c $B/stage >/dev/null; has "10 из 10"; has "Дней на этапе: 0 из 7 (осталось 7, выполнится"; has "Откроется, когда все задания этапа"; has "Задания этапа"; has "Послушать"
ok "$(c -d "" "$B/stage?/advance" | cut -d' ' -f1)" 400 "переход 2 → 3 без 7 дней запрещён"
c $B/window >/dev/null; has "Хочется ли сейчас об этом беспокоиться"
ok "$(c -d "wanted=yes&minutes=7&note=окно тест" $B/window | cut -d' ' -f1)" 200 "время для беспокойства сохранено"
c "$B/diary?kind=worry_window" >/dev/null; has "окно тест"; has "7 мин"
ok "$(c -d "exercise=assoc&minutes=2&note=" $B/exercises | cut -d' ' -f1)" 200 "упражнение сохранено"
ok "$(c -d "exercise=bad&minutes=2" $B/exercises | cut -d' ' -f1)" 400 "неизвестное упражнение отклонено"
c "$B/diary?kind=att" >/dev/null; has "Свободная ассоциация"
c $B/reminder.ics >/dev/null; has "RRULE:FREQ=DAILY"; has "TZID=Europe/Moscow:"
LOC=$(c -d "kind=trigger&postponed=no&note=&back=/?logged=1" "$B/diary?/add" | cut -d' ' -f2)
ok "$(echo "$LOC" | sed 's/logged=[0-9]*/logged=N/')" "$B/?logged=N" "быстрая кнопка триггера возвращает на главную с номером записи"
c "$LOC" >/dev/null; has "Записано"; has "Сегодня отложено: <b"
TID=${LOC##*=}
ok "$(c -d "id=$TID&a=yes&q=Успели начать прокручивать?" "$B/diary?/qcheck" | cut -d' ' -f2)" "$B/?checked=1" "ответ на вопрос дня после триггера"
c "$B/?checked=1" >/dev/null; has "Ответ записан"
ok "$(c -d "id=$TID&a=maybe" "$B/diary?/qcheck" | cut -d' ' -f1)" 400 "неверный ответ на вопрос дня отклонён"
c $B/path >/dev/null; has "мыслей отложено"; has "Лента по дням"; has "Отложил: мысль 10"
ok "$(c -d "back=//evil.example&kind=free&note=x" "$B/diary?/add" | cut -d' ' -f2)" "$B/diary?added=1" "внешний адрес возврата не принимается"
echo "5. Подделка формы с чужого сайта"
ok "$(curl -s -o /dev/null -w '%{http_code}' -H "Cookie: sid=$(cat $J)" -H 'Accept: text/html' -H 'Origin: https://evil.example' -d 'kind=free&note=x' "$B/diary?/add")" 403 "чужой Origin отклонён"
echo "6. Перезапуск: данные сохраняются"
stop; start
c $B/ >/dev/null; has "Отстранённая осознанность"
ok "$(c -d "confirm=yes" "$B/stage?/force" | cut -d' ' -f1)" 303 "ручной переход 2 → 3"
c $B/practice >/dev/null; has "(переход вручную)"
echo "6а. Этап 3, настройки, напоминания"
c $B/stage >/dev/null; has "Завершённых экспериментов: 0 из 2"
c $B/ >/dev/null; has "Усилить и отпустить"
ok "$(c -d "kind=amplify_release&belief_id=&prediction=не смогу остановиться&prediction_percent=70&belief_before_percent=" "$B/experiments?/create" | cut -d' ' -f1)" 200 "эксперимент этапа 3 создан"
c $B/experiments >/dev/null; has "Пройти с таймером"
ok "$(c -d "kind=stop_reassurance&belief_id=&prediction=тревога будет расти&prediction_percent=60&belief_before_percent=" "$B/experiments?/create" | cut -d' ' -f1)" 400 "эксперимент этапа 6 на этапе 3 ещё закрыт"
ok "$(c -d "telegram_chat_id=123" "$B/settings?/save" | cut -d' ' -f1)" 200 "настройки сохранены"
c $B/ >/dev/null; has 'data-theme="graphite"'
ok "$(c -d "theme=sky" "$B/settings?/theme" | cut -d' ' -f1)" 200 "тема «Ночное небо» выбрана"
c $B/ >/dev/null; has 'data-theme="sky"'
ok "$(c -d "theme=pink" "$B/settings?/theme" | cut -d' ' -f1)" 400 "неизвестная тема — отказ"
c $B/settings/reminders >/dev/null; has "Заметить триггеры"; has "каждый час с 07:00 до 20:00, пн–пт"; has "каждый день в 12:10"
ok "$(c -d "activity=gad7&period=monthly&month_day=0&time=10:00&every_min=60&from_time=07:00&to_time=20:00" "$B/settings/reminders?/save" | cut -d' ' -f1)" 303 "новое правило сохранено"
c $B/settings/reminders >/dev/null; has "каждый месяц в последний день, в 10:00"
ok "$(c -d "activity=trigger&period=intraday&every_min=30&from_time=21:00&to_time=08:00&d0=1" "$B/settings/reminders?/save" | cut -d' ' -f1)" 400 "«с» позже «до» — отказ"
ok "$(c -d "activity=att&period=daily&time=&d0=1" "$B/settings/reminders?/save" | cut -d' ' -f1)" 400 "правило без времени — отказ"
c "$B/settings/reminders?edit=1" >/dev/null; has "Изменить напоминание"
ok "$(c -d "" "$B/settings?/telegram" | cut -d' ' -f1)" 400 "без токена бота проверка честно отказывает"
echo "6б. Этапы 3–11: фиксация, разбор, решение или беспокойство, план"
c $B/stage >/dev/null; has "GAD-7 пройдена меньше 2 недель назад"; has "Разбор этапа с моделью и ваш итог сохранены"; has "К чему прийти"
c $B/review >/dev/null; has "Начать разбор этапа"
ok "$(c -d "model=gemini-3.6-flash&text=" "$B/review?/say" | cut -d' ' -f1)" 400 "без ключа модели разбор честно отказывает"
c "$B/review?kind=interim" >/dev/null; has "Начать промежуточный разбор"
ok "$(c -d "model=gemini-3.6-flash&kind=interim&text=" "$B/review?/say" | cut -d' ' -f1)" 400 "промежуточный разбор без ключа тоже отказывает"
c "$B/daily?kind=morning" >/dev/null; has "Доброе утро"; has "Начать · 8–12 минут"
ok "$(c -d "model=gemini-3.6-flash&kind=morning&text=" "$B/daily?/say" | cut -d' ' -f1)" 400 "дейли без ключа модели честно отказывает"
ok "$(c -d "model=gemini-3.6-flash&kind=evening&text=" "$B/daily?/say" | cut -d' ' -f1)" 400 "итог дня (понятие дня вечером) без ключа — тоже честный отказ"
ok "$(c $B/api/avatar | cut -d' ' -f1)" 404 "без модели аватар не отдаётся"
c "$B/daily?kind=evening" >/dev/null; has "Поговорить · 5–7 мин"; has "мысли отложено"
c $B/ >/dev/null; has "Утро"; has "Итог дня"; has "Время для беспокойства"
c $B/settings/reminders >/dev/null; has "Утреннее дейли"; has "Итог дня"
for i in 4 5 6 7; do c -d "confirm=yes" "$B/stage?/force" >/dev/null; done
c $B/ >/dev/null; has "решение или беспокойство"; c $B/stage >/dev/null; has "7 дней"
c $B/library >/dev/null; has "Как это устроено"; has "Решение или беспокойство?"; has "Время для беспокойства"
c $B/library/stage/2 >/dev/null; has "Послушать"; has "Отстранённая осознанность"
ok "$(c $B/library/stage/99 | cut -d' ' -f1)" 404 "несуществующий этап — 404"
ok "$(c -d "worry=машина сломается&actionable=yes&step=записаться в сервис&when=завтра" "$B/problem?/add" | cut -d' ' -f1)" 200 "задача с шагом записана"
ok "$(c -d "worry=а вдруг всё плохо&actionable=no" "$B/problem?/add" | cut -d' ' -f1)" 200 "беспокойство записано"
ok "$(c -d "worry=x&actionable=yes&step=" "$B/problem?/add" | cut -d' ' -f1)" 400 "задача без шага отклонена"
c $B/problem >/dev/null; has "записаться в сервис"
c $B/stage >/dev/null; has "Записи «Решение или беспокойство» на этом этапе: 2 из 5"
ok "$(c -d "id=1&type=usefulness" "$B/beliefs?/retype" | cut -d' ' -f1)" 200 "убеждение перенесено в другой тип"
for i in 8 9; do c -d "confirm=yes" "$B/stage?/force" >/dev/null; done
c $B/stage >/dev/null; has 'href="/plan">План на случай триггера заполнен'
ok "$(c -d "triggers=новости&steps=откладываю до окна&warning_signs=&old_way=&new_way=" "$B/plan" | cut -d' ' -f1)" 200 "план сохранён"
c $B/stage >/dev/null; grep -q 'href="/plan">План на случай' $T/out.html && { echo "  ✗ план не засчитан в условиях"; FAIL=1; } || echo "  ✓ план засчитан в условиях"
for i in 10 11; do c -d "confirm=yes" "$B/stage?/force" >/dev/null; done
c $B/path >/dev/null; has "Этап 11"
c "$B/diary?kind=problem" >/dev/null; has "беспокойство, отложил"
echo "6в. Практика: цепочка и перезапуск"
c $B/practice >/dev/null; has "Практика №1"; has "Решение или беспокойство"; has "Маршрут курса"
ok "$(c -d "" "$B/settings?/restart" | cut -d' ' -f1)" 400 "перезапуск без галочки — отказ"
ok "$(c -d "confirm=yes" "$B/settings?/restart" | cut -d' ' -f1)" 303 "практика начата заново"
c $B/ >/dev/null; has "День 1 · этап 1"
c $B/path >/dev/null; has "Переход на этап"; has "можно спросить и у модели\|Можно спросить и у модели"
c $B/practice >/dev/null; has "Практика №2"
c "$B/practice?run=1" >/dev/null; has "завершена"; has "Решение или беспокойство"
c $B/beliefs >/dev/null; grep -q "Тест danger" $T/out.html && { echo "  ✗ убеждения прошлой практики не ушли в архив"; FAIL=1; } || echo "  ✓ убеждения прошлой практики ушли в архив"
c "$B/diary?kind=problem" >/dev/null; grep -q "беспокойство, отложил" $T/out.html && { echo "  ✗ в дневнике записи прошлой практики"; FAIL=1; } || echo "  ✓ дневник показывает только текущую практику"
echo "6г. Словарь ударений"
ok "$(c -d "word=замОк" "$B/settings?/stressAdd" | cut -d' ' -f1)" 200 "ударение записано"
c $B/settings >/dev/null; has 'зам<b class="acc">о</b>к'
ok "$(c -d "word=замок" "$B/settings?/stressAdd" | cut -d' ' -f1)" 400 "слово без выделенного ударения отклонено"
ok "$(c -d "word=два слова" "$B/settings?/stressAdd" | cut -d' ' -f1)" 400 "два слова отклонены"
ok "$(c -d "word=замок" "$B/settings?/stressDel" | cut -d' ' -f1)" 200 "ударение убрано"
c $B/settings >/dev/null; grep -q 'class="acc"' $T/out.html && { echo "  ✗ слово не убралось из словаря"; FAIL=1; } || echo "  ✓ слово убрано из словаря"
node scripts/numbers-test.mjs | sed "s/^/  /"; [ ${PIPESTATUS[0]} = 0 ] || FAIL=1
echo "6д. «Неудобно» и «С возвращением»"
ok "$(c -H 'Content-Type: application/json' -d '{"path":"/path","text":"неудобно тест"}' $B/api/friction | cut -d' ' -f1)" 200 "заметка «Неудобно» записана"
ok "$(c -H 'Content-Type: application/json' -d '{"path":"/","text":"  "}' $B/api/friction | cut -d' ' -f1)" 400 "пустая заметка — отказ"
c $B/settings >/dev/null; has "неудобно тест"
c $B/welcome >/dev/null; has "С возвращением"; has "Продолжить с утра"; has "Сразу к делам"
echo "7. Заголовки"; curl -s -D - -o /dev/null $B/login | grep -i "access-control" && { echo "  ✗ лишний CORS-заголовок"; FAIL=1; }
curl -s -D - -o /dev/null -H "Cookie: sid=$(cat $J)" $B/ | grep -iE '^(content-security-policy|x-frame-options|referrer-policy|cache-control):' | cut -c1-90
curl -s -D - -o /dev/null $B/login | grep -qi "^referrer-policy: no-referrer" && { echo "  ✗ no-referrer ломает формы в браузере (Origin: null)"; FAIL=1; } || echo "  ✓ Referrer-Policy не ломает формы"
echo "8. Шифрование файла базы"
head -c 16 $DB_PATH | grep -q 'SQLite format' && { echo "  ✗ база НЕ зашифрована"; FAIL=1; } || echo "  ✓ файл базы не читается как обычная SQLite"
ls -l $DB_PATH | cut -d' ' -f1
echo "9. Выход"
ok "$(c -d "" $B/logout | cut -d' ' -f1)" 303 "выход"
ok "$(c $B/ | cut -d' ' -f1)" 303 "после выхода снова нужен вход"
echo "10. Подбор пароля"
for i in $(seq 1 6); do r=$(curl -s -o /dev/null -w '%{http_code}' -H "Origin: $B" -H "Accept: text/html" -d password=x $B/login); done; ok "$r" 429 "6-я попытка за минуту заблокирована"
stop
r=$(TELEGRAM_BOT_TOKEN= node scripts/remind.js --dry-run 2>&1; echo "код $?"); echo "$r" | grep -q "код 0" && echo "  ✓ скрипт напоминаний открывает базу" || { echo "  ✗ скрипт напоминаний: $r"; FAIL=1; }
echo "--- ошибки сервера:"; grep -iE 'error|warn' $T/server.log | head -10
echo "ИТОГ: $([ $FAIL = 0 ] && echo 'всё прошло' || echo 'ЕСТЬ ОШИБКИ')"
rm -rf $T
exit $FAIL
