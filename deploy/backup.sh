#!/usr/bin/env bash
# Щоденна копія журналу заявок і їхніх статусів (таймер lair-backup, щоночі).
#   sudo lair-backup          зробити копію зараз
#   sudo lair-backup --list   показати копії
# Копії лежать на цьому ж сервері в /var/backups/lair (читає лише root), останні 30.
# Там персональні дані клієнтів: у git чи відкриті папки їх не класти.
# Від втрати самого сервера захищають лише знімки (снапшоти) у хостера.
set -euo pipefail
DIR="${BACKUP_DIR:-/var/backups/lair}"
STATE="${STATE_DIR:-/var/lib}"
KEEP="${KEEP:-30}"
[[ $EUID -eq 0 || -n "${BACKUP_DIR:-}" ]] || { echo "Запусти через sudo"; exit 1; }
if [[ "${1:-}" == --list ]]; then ls -lh "$DIR" 2>/dev/null || echo "Копій ще немає"; exit 0; fi

files=()
for f in lair-mailer/orders.jsonl lair-admin/orders-status.json; do
  if [[ -f "$STATE/$f" ]]; then files+=("$f"); fi
done
# Без журналу нічого не робимо, щоб порожні копії не витіснили справжні
if [[ ! -s "$STATE/lair-mailer/orders.jsonl" ]]; then echo "Заявок ще немає, копіювати нічого."; exit 0; fi

umask 077
mkdir -p "$DIR"
chmod 700 "$DIR"
name="orders-$(date -u +%Y%m%d-%H%M%S).tar.gz"
trap 'rm -f "$DIR/.tmp.tar.gz"' EXIT
# Код 1 у tar: файл змінився під час читання (прийшла нова заявка), копія придатна
tar -C "$STATE" -czf "$DIR/.tmp.tar.gz" "${files[@]}" || [[ $? -eq 1 ]]
gzip -t "$DIR/.tmp.tar.gz"
mv "$DIR/.tmp.tar.gz" "$DIR/$name"
echo "Копія заявок: $DIR/$name"
find "$DIR" -maxdepth 1 -name 'orders-*.tar.gz' -printf '%f\n' | sort -r | tail -n +"$((KEEP + 1))" \
  | while read -r old; do rm -f "${DIR:?}/$old"; done
