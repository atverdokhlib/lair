#!/usr/bin/env bash
# Перевірка пошти сайту на VPS.
#   sudo lair-mail-check              з'єднання і логін SMTP
#   sudo lair-mail-check --test-mail  ще й пробний лист на MAIL_TO
# setup-vps.sh копіює цей файл у /usr/local/sbin (власник root): з папки користувача lair від root нічого не запускаємо.
set -euo pipefail
ENV_FILE="${MAIL_ENV:-/etc/lair-mail.env}"
APP_DIR="${APP_DIR:-/opt/lair}"
[[ -r "$ENV_FILE" ]] || { echo "Немає доступу до $ENV_FILE (запусти через sudo)"; exit 1; }
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a
echo "Сервіс: $(systemctl is-active lair-mailer 2>/dev/null || true)"
echo "Health: $(curl -s --max-time 5 "http://127.0.0.1:${PORT:-8797}/api/mail/health" || echo 'немає відповіді')"
# Код сервісу належить lair, тому й виконується від lair-mailer, а не від root
exec runuser -u "${APP_USER:-lair-mailer}" -- "${NODE_BIN:-/opt/lair-node/current/bin/node}" "$APP_DIR/mailer/server.mjs" "${1:---check}"
