#!/bin/bash
# Копия базы вне сервера (SPEC 12.1): последние копии из BACKUP_DIR — в приватный репозиторий GitHub.
# Копии уже зашифрованы ключом DB_KEY (его в репозитории нет и не будет).
# Каждый раз репозиторий заменяется одним новым коммитом с последними OFFSITE_KEEP копиями — история не растёт.
# Запускается таймером mct-offsite.timer. Ключ доступа (deploy key только к этому репозиторию) — в OFFSITE_DIR.
set -euo pipefail
SRC=${BACKUP_DIR:-/opt/mct/backups}
DIR=${OFFSITE_DIR:-/opt/mct/offsite}
REPO=${OFFSITE_REPO:-git@github.com:OrtegaLucky/mct-backups.git}
KEEP=${OFFSITE_KEEP:-14}
export GIT_SSH_COMMAND="ssh -i $DIR/id_ed25519 -o UserKnownHostsFile=$DIR/known_hosts -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20"

mapfile -t files < <(cd "$SRC" && ls -1t app-*.db 2>/dev/null | head -n "$KEEP")
[ ${#files[@]} -gt 0 ] || { echo "[offsite] ОШИБКА: в $SRC нет копий"; exit 1; }

W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT
for f in "${files[@]}"; do cp "$SRC/$f" "$W/"; done
cat > "$W/README.md" <<EOF
# Копии базы дневника МКТ

Зашифрованы (SQLCipher) ключом DB_KEY, которого здесь нет. Хранятся последние $KEEP копий,
история перезаписывается при каждой выгрузке. Обновлено: $(TZ=Europe/Moscow date '+%Y-%m-%d %H:%M') МСК.

Восстановление: положить файл копии на место базы (DB_PATH) и запустить приложение с тем же DB_KEY.
EOF
cd "$W"
git init -q -b main
git -c user.name="mct-backup" -c user.email="mct-backup@localhost" add -A
git -c user.name="mct-backup" -c user.email="mct-backup@localhost" commit -q -m "backup $(date -u +%Y-%m-%dT%H:%MZ): ${#files[@]} copies"
git push -q -f "$REPO" main
local_head=$(git rev-parse HEAD)
remote_head=$(git ls-remote "$REPO" refs/heads/main | cut -f1)
[ "$local_head" = "$remote_head" ] || { echo "[offsite] ОШИБКА: на GitHub не та версия ($remote_head)"; exit 1; }
echo "[offsite] выгружено копий: ${#files[@]}, последняя: ${files[0]}"
