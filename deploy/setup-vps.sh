#!/usr/bin/env bash
# Одноразове налаштування чистого VPS (Ubuntu 22.04/24.04, Debian 12) для сайту.
# Запускати від root:
#
#   curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
#     | sudo DOMAIN=lair.ua EMAIL=ТВОЯ_ПОШТА bash
#
# Змінні:
#   DOMAIN       домен сайту (типово lair.ua)
#   REDIRECT_FROM=lair.com.ua  перевести старий домен на DOMAIN. Вмикати, коли новий домен уже працює
#   EMAIL        пошта для Let's Encrypt; без неї HTTPS треба буде ввімкнути вручну
#   ENABLE_UFW=1 увімкнути фаєрвол (дозволить лише SSH 22, HTTP, HTTPS)
#   FORCE=1      продовжити, навіть якщо в nginx вже є конфіг з цим доменом
#   REPO_SLUG    репозиторій owner/name (типово atverdokhlib/lair, npm run init вписує свій)
#   REPO_URL, BRANCH  звідки брати код
#
# Скрипт можна запускати повторно: він нічого не ламає, лише оновлює налаштування.
set -euo pipefail

DOMAIN="${DOMAIN:-lair.ua}"
EMAIL="${EMAIL:-}"
REDIRECT_FROM="${REDIRECT_FROM:-}"
REPO_SLUG="${REPO_SLUG:-atverdokhlib/lair}"
REPO_URL="${REPO_URL:-https://github.com/$REPO_SLUG.git}"
BRANCH="${BRANCH:-main}"
APP_USER=lair
APP_DIR=/opt/lair
WEB_ROOT=/var/www/lair
ENV_FILE=/etc/lair.env
MAIL_ENV=/etc/lair-mail.env
ADMIN_ENV=/etc/lair-admin.env
CHAT_ENV=/etc/lair-chat.env
NODE_DIR=/opt/lair-node

# Домен проксується через Cloudflare? (відповідь з заголовком server: cloudflare)
behind_cloudflare() {
  curl -sI --max-time 10 "http://$1/" 2>/dev/null | grep -qi '^server: *cloudflare'
}
step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mПомилка: %s\033[0m\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "запусти через sudo"
command -v apt-get >/dev/null || die "потрібен Ubuntu або Debian (apt)"

[[ "$DOMAIN" != lair.com.ua ]] || die "основний домен тепер lair.ua. Запусти ту саму команду з DOMAIN=lair.ua (lair.com.ua лише перенаправляє)."
# Перенаправлення вже ввімкнене раніше: оновлюємо його й без змінної
if [[ -z "$REDIRECT_FROM" && -e /etc/nginx/sites-enabled/lair-redirect.conf ]]; then REDIRECT_FROM=lair.com.ua; fi

step "Перевірка nginx на конфлікти з $DOMAIN"
if [[ -d /etc/nginx ]] && [[ "${FORCE:-0}" != 1 ]]; then
  for d in "$DOMAIN" $REDIRECT_FROM; do
    found=$(grep -rlsE "server_name[^;]*[[:space:]]${d//./\\.}([[:space:]]|;)" /etc/nginx | grep -vE '/lair(-redirect)?\.conf$' || true)
    if [[ -n "$found" ]]; then
      die "у /etc/nginx вже є сайт з доменом $d (мабуть, старий): $found. Нічого не змінено. Щоб замінити його, вимкни старий конфіг у sites-enabled і запусти ще раз."
    fi
  done
fi

# На сервері можуть жити інші сайти: не займаємо їхні порти і не ставимо nginx поруч з Apache
listeners=$(ss -ltnpH 2>/dev/null || true)
web_other=$(awk '$4 ~ /:(80|443)$/' <<<"$listeners" | grep -v '"nginx"' || true)
[[ -z "$web_other" ]] || die "порт 80 або 443 зайняла інша програма (Apache, Docker, панель хостингу?), nginx не запуститься. Нічого не змінено. Надішли цей рядок розробнику: $web_other"
for unit in mailer:8797 chat:8798 admin:8799; do
  if ! systemctl is-active --quiet "lair-${unit%%:*}" 2>/dev/null \
     && awk -v p=":${unit##*:}$" '$4 ~ p' <<<"$listeners" | grep -q .; then
    die "порт ${unit##*:} зайнято іншою програмою, а він потрібен для lair-${unit%%:*}. Нічого не змінено."
  fi
done

step "Системні пакети"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
# libatomic1 потрібна Node.js 26, на мінімальних образах її немає
apt-get install -y -q ca-certificates curl git libatomic1

step "nginx"
# nginx, який уже є на сервері, не міняємо: на ньому можуть працювати інші сайти.
# На новий сервер ставимо актуальну стабільну версію з офіційного репозиторію nginx.org.
NGINX_LIST=/etc/apt/sources.list.d/lair-nginx.list
fresh_nginx=0
if ! command -v nginx >/dev/null; then
  fresh_nginx=1
  # shellcheck disable=SC1091
  os_id=$(. /etc/os-release && echo "$ID"); codename=$(. /etc/os-release && echo "$VERSION_CODENAME")
  install -d -m 755 /etc/apt/keyrings
  if curl -fsSL --retry 3 -o /etc/apt/keyrings/lair-nginx.asc https://nginx.org/keys/nginx_signing.key \
     && curl -fsSL -o /dev/null "https://nginx.org/packages/$os_id/dists/$codename/Release"; then
    chmod 644 /etc/apt/keyrings/lair-nginx.asc
    echo "deb [signed-by=/etc/apt/keyrings/lair-nginx.asc] https://nginx.org/packages/$os_id $codename nginx" > "$NGINX_LIST"
    printf 'Package: *\nPin: origin nginx.org\nPin-Priority: 900\n' > /etc/apt/preferences.d/lair-nginx
  fi
  if ! { apt-get update -q && apt-get install -y -q nginx; }; then
    echo "З nginx.org не вийшло, ставлю nginx із системного репозиторію."
    rm -f "$NGINX_LIST" /etc/apt/preferences.d/lair-nginx
    apt-get update -q
    apt-get install -y -q nginx
  fi
elif [[ -f "$NGINX_LIST" ]]; then
  # Його ставив цей скрипт: оновлюємо в межах стабільної лінії
  apt-get install -y -q nginx
else
  echo "nginx уже був на сервері, версію не змінюю."
fi
nginx -v
apt-get install -y -q certbot python3-certbot-nginx

step "Swap (збірці потрібно ~500 МБ RAM)"
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if (( mem_mb < 1800 )) && ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "Додано swap 2 ГБ (RAM ${mem_mb} МБ)"
else
  echo "RAM ${mem_mb} МБ, swap не потрібен або вже є"
fi

step "Користувач $APP_USER і папки"
id "$APP_USER" &>/dev/null || useradd --system --home-dir "$APP_DIR" --create-home --shell /usr/sbin/nologin "$APP_USER"
# Пошта, помічник і адмінка працюють від окремих користувачів: код зі збірки (npm) не прочитає їхні ключі
for service in mailer chat admin; do
  id "lair-$service" &>/dev/null || useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "lair-$service"
done
install -d -o "$APP_USER" -g "$APP_USER" "$APP_DIR" "$WEB_ROOT" "$WEB_ROOT/releases"

step "Налаштування $ENV_FILE"
if [[ ! -f "$ENV_FILE" ]]; then
  cat > "$ENV_FILE" <<CONF
SITE_URL=https://$DOMAIN
BASE_PATH=/
REPO_URL=$REPO_URL
BRANCH=$BRANCH
KEEP_RELEASES=5
CONF
  echo "Створено"
elif grep -qE '^SITE_URL=https://lair\.com\.ua/?$' "$ENV_FILE"; then
  # Сайт ставили ще на lair.com.ua: переводимо налаштування на новий домен, ключі й паролі не чіпаємо
  for file in "$ENV_FILE" "$MAIL_ENV" "$CHAT_ENV" "$ADMIN_ENV"; do
    [[ -f "$file" ]] && sed -i -E "/^(SITE_URL|ORIGIN)=/s#https://lair\.com\.ua#https://$DOMAIN#g" "$file"
  done
  echo "Адресу сайту змінено з lair.com.ua на $DOMAIN"
else
  echo "Вже існує, не чіпаю"
fi

step "Код з GitHub"
if [[ ! -d "$APP_DIR/src/.git" ]]; then
  sudo -u "$APP_USER" git clone --quiet --branch "$BRANCH" "$REPO_URL" "$APP_DIR/src"
else
  sudo -u "$APP_USER" git -C "$APP_DIR/src" fetch --quiet origin "$BRANCH"
  sudo -u "$APP_USER" git -C "$APP_DIR/src" reset --hard --quiet FETCH_HEAD
fi
# Файли, які встановлює root (nginx, systemd), беремо з окремої копії, куди користувач сайту не може писати
ROOT_SRC=$(mktemp -d)
trap 'rm -rf "$ROOT_SRC"' EXIT
git clone --quiet --depth 1 --branch "$BRANCH" "$REPO_URL" "$ROOT_SRC/src"
SRC="$ROOT_SRC/src/deploy"
# shellcheck disable=SC1091
source "$SRC/node.env"

step "Node.js для сайту (окрема копія в $NODE_DIR)"
# Системний Node не ставимо й не оновлюємо: ним можуть користуватися інші сайти на сервері
install_node() {
  local arch sha tmp
  case "$(uname -m)" in
    x86_64) arch=x64; sha=$NODE_SHA_x64 ;;
    aarch64) arch=arm64; sha=$NODE_SHA_arm64 ;;
    *) die "процесор $(uname -m) не підтримується, потрібен x86_64 або arm64" ;;
  esac
  [[ "$NODE_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && -n "$sha" ]] || die "пошкоджений deploy/node.env"
  local name="node-v$NODE_VERSION-linux-$arch" dst="$NODE_DIR/v$NODE_VERSION"
  if [[ ! -x "$dst/bin/node" ]]; then
    install -d -o root -g root -m 755 "$NODE_DIR"
    tmp=$(mktemp -d "$NODE_DIR/.tmp.XXXXXX")
    curl -fsSL --retry 3 -o "$tmp/node.tar.gz" "https://nodejs.org/dist/v$NODE_VERSION/$name.tar.gz" || { rm -rf "$tmp"; die "не вдалося завантажити Node.js з nodejs.org"; }
    echo "$sha  $tmp/node.tar.gz" | sha256sum -c --quiet || { rm -rf "$tmp"; die "контрольна сума Node.js не збігається"; }
    tar -xzf "$tmp/node.tar.gz" -C "$tmp" --no-same-owner
    rm -rf "$dst"
    mv "$tmp/$name" "$dst"
    rm -rf "$tmp"
  fi
  "$dst/bin/node" -e 0 || die "Node.js $NODE_VERSION не запускається на цій системі"
  ln -sfn "$dst" "$NODE_DIR/current"
}
install_node
export PATH="$NODE_DIR/current/bin:$PATH"
echo "node $(node -v), npm $(npm -v)"


if [[ ! -f "$MAIL_ENV" ]]; then
  # Шаблон без пароля; пароль SMTP вписується вручну (див. docs/MAIL.md)
  sed -e "s#^SITE_URL=.*#SITE_URL=https://$DOMAIN#" "$SRC/mail.env.example" > "$MAIL_ENV"
  chown root:root "$MAIL_ENV"
  chmod 600 "$MAIL_ENV"
  echo "Створено $MAIL_ENV: впиши SMTP_HOST і SMTP_PASS, перевір MAIL_TO (sudo nano $MAIL_ENV)"
else
  echo "$MAIL_ENV вже існує, не чіпаю"
fi

if [[ ! -f "$CHAT_ENV" ]]; then
  # Шаблон без ключа; ключ Claude API вписується вручну (див. docs/CHAT.md)
  sed -e "s#^SITE_URL=.*#SITE_URL=https://$DOMAIN#" "$SRC/chat.env.example" > "$CHAT_ENV"
  chown root:root "$CHAT_ENV"
  chmod 600 "$CHAT_ENV"
  echo "Створено $CHAT_ENV: для AI-помічника впиши ANTHROPIC_API_KEY (docs/CHAT.md)"
else
  echo "$CHAT_ENV вже існує, не чіпаю"
fi
# Сайт показує AI-помічника, лише коли є ключ
sed -i '/^CHAT_ENDPOINT=/d' "$ENV_FILE"
if grep -qE '^ANTHROPIC_API_KEY=.+' "$CHAT_ENV"; then echo 'CHAT_ENDPOINT=/api/chat' >> "$ENV_FILE"; fi

if [[ ! -f "$ADMIN_ENV" ]]; then
  # Шаблон без токена і користувачів; їх вписують вручну (див. docs/ADMIN.md). З цим файлом deploy.sh ставить адмінку.
  sed -e "s#^ORIGIN=.*#ORIGIN=https://$DOMAIN#" -e "s#^TARGETS=.*#TARGETS=${REPO_SLUG}:/var/www/lair#" "$SRC/admin.env.example" > "$ADMIN_ENV"
  chown root:root "$ADMIN_ENV"
  chmod 600 "$ADMIN_ENV"
  echo "Створено $ADMIN_ENV: для адмінки впиши GITHUB_TOKEN і ADMIN_USERS (docs/ADMIN.md)"
else
  # Файл зі старішої версії: дописуємо нові порожні рядки для входу через Google, решту не чіпаємо
  for key in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET ADMIN_EMAILS; do
    grep -qE "^${key}=" "$ADMIN_ENV" || echo "${key}=" >> "$ADMIN_ENV"
  done
  if ! grep -qE "^ORIGIN=" "$ADMIN_ENV"; then
    echo "ORIGIN=https://$DOMAIN" >> "$ADMIN_ENV"
  fi
  echo "$ADMIN_ENV вже існує, значення не чіпаю"
fi

step "Перша збірка (1-3 хвилини)"
sudo -u "$APP_USER" env HOME="$APP_DIR" CONFIG="$ENV_FILE" bash "$APP_DIR/src/deploy/deploy.sh"

step "Сайт у nginx"
nginx -t 2>/dev/null || die "конфіг nginx на цьому сервері вже з помилкою (ще до сайту LAir). Подивись: sudo nginx -t"
# Пакет з nginx.org не має папок sites-*, підключаємо їх так само, як в Ubuntu
install -d -m 755 /etc/nginx/sites-available /etc/nginx/sites-enabled
if ! nginx -T 2>/dev/null | grep -qE '^[[:space:]]*include[[:space:]]+/etc/nginx/sites-enabled/'; then
  echo 'include /etc/nginx/sites-enabled/*;' > /etc/nginx/conf.d/lair-sites.conf
fi
# Щойно встановлений nginx: стандартна сторінка не потрібна
if [[ "$fresh_nginx" == 1 && -f /etc/nginx/conf.d/default.conf ]]; then mv /etc/nginx/conf.d/default.conf /etc/nginx/conf.d/default.conf.off; fi
conf_backup=$(mktemp -d)
for name in lair lair-redirect; do
  if [[ -e "/etc/nginx/sites-enabled/$name.conf" ]]; then cp -p "/etc/nginx/sites-available/$name.conf" "$conf_backup/"; fi
done
sed -e "s/lair\.ua/$DOMAIN/g" \
  "$SRC/nginx/lair.conf" > /etc/nginx/sites-available/lair.conf
if [[ -n "$REDIRECT_FROM" ]]; then
  sed -e "s/lair\.ua/$DOMAIN/g" -e "s/lair\.com\.ua/$REDIRECT_FROM/g" \
    "$SRC/nginx/lair-redirect.conf" > /etc/nginx/sites-available/lair-redirect.conf
  ln -sfn /etc/nginx/sites-available/lair-redirect.conf /etc/nginx/sites-enabled/lair-redirect.conf
fi
# Сервер без IPv6: nginx не зможе слухати [::]
[[ -e /proc/net/if_inet6 ]] || sed -i '/listen \[::\]/d' /etc/nginx/sites-available/lair*.conf
ln -sfn /etc/nginx/sites-available/lair.conf /etc/nginx/sites-enabled/lair.conf
# Якщо наш конфіг не сумісний з рештою, прибираємо його: інші сайти мають пережити перезапуск nginx
if ! nginx -t; then
  for name in lair lair-redirect; do
    if [[ -f "$conf_backup/$name.conf" ]]; then cp -p "$conf_backup/$name.conf" "/etc/nginx/sites-available/$name.conf"
    else rm -f "/etc/nginx/sites-enabled/$name.conf"; fi
  done
  rm -rf "$conf_backup"
  die "конфіг LAir не підійшов до цього nginx, повернуто як було. Надішли розробнику рядки вище."
fi
rm -rf "$conf_backup"
# Стандартна сторінка "Welcome to nginx" не потрібна. Але часто в default дописують інші
# сайти або проксі на бекенд, тому вимикаємо його, лише якщо він справді стандартний.
default_site=/etc/nginx/sites-enabled/default
if [[ -L "$default_site" ]] && [[ "$(readlink -f "$default_site")" == /etc/nginx/sites-available/default ]]; then
  if grep -qE '^[[:space:]]*(proxy_pass|fastcgi_pass|uwsgi_pass)' "$default_site" \
     || grep -E '^[[:space:]]*server_name' "$default_site" | grep -qvE 'server_name[[:space:]]+_[[:space:]]*;'; then
    echo "sites-enabled/default змінено вручну (інший сайт або проксі), лишаю його ввімкненим."
  else
    rm "$default_site"
  fi
fi
# Конфіг щойно перезаписано, тому HTTPS від certbot з нього зник. Якщо сертифікат уже є,
# повертаємо його в конфіг (без EMAIL і без перевипуску), інакше сайт втратить HTTPS.
for d in "$DOMAIN" $REDIRECT_FROM; do
  if [[ -d "/etc/letsencrypt/live/$d" ]]; then certbot install --nginx --cert-name "$d" --redirect -n; fi
done
nginx -t
systemctl enable --now nginx
systemctl reload nginx

step "Таймери оновлення"
install -m 644 "$SRC"/systemd/lair-*.service "$SRC"/systemd/lair-*.timer "$SRC"/systemd/lair-*.path /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now lair-build.timer lair-pull.timer

step "Щоденна копія журналу заявок"
install -o root -g root -m 755 "$SRC/backup.sh" /usr/local/sbin/lair-backup
systemctl enable --now lair-backup.timer
lair-backup || echo "Копію не зроблено, дивись рядки вище."

step "Пошта для заявок (SMTP)"
systemctl enable --now lair-mailer-restart.path
systemctl enable lair-mailer.service
systemctl restart lair-mailer.service
sleep 2
install -o root -g root -m 755 "$SRC/mail-check.sh" /usr/local/sbin/lair-mail-check
if grep -qE '^SMTP_PASS=.+' "$MAIL_ENV" && grep -qE '^SMTP_HOST=.+' "$MAIL_ENV"; then
  lair-mail-check || echo "Перевір налаштування в $MAIL_ENV і запусти: sudo lair-mail-check"
else
  echo "Сервер або пароль SMTP ще не вписано. Поки їх немає, листи НЕ надсилаються (заявки видно лише в адмінці):"
  echo "  sudo nano $MAIL_ENV        (рядки SMTP_HOST=... і SMTP_PASS='...')"
  echo "  sudo systemctl restart lair-mailer"
  echo "  sudo lair-mail-check --test-mail"
fi

step "AI-помічник"
systemctl enable --now lair-chat-restart.path
systemctl enable lair-chat.service
systemctl restart lair-chat.service
if grep -qE '^ANTHROPIC_API_KEY=.+' "$CHAT_ENV"; then
  sleep 2
  curl -fsS --max-time 5 http://127.0.0.1:8798/api/chat/health || echo "Помічник не відповідає, дивись: journalctl -u lair-chat -n 50"
  echo
else
  echo "Ключ Claude API ще не вписано, на сайті працює довідковий режим без AI."
  echo "  sudo nano $CHAT_ENV        (рядок ANTHROPIC_API_KEY=...), потім запусти цей скрипт ще раз"
fi

step "Адмінка каталогу (/admin/)"
systemctl enable --now lair-admin-restart.path lair-admin-rebuild.path
systemctl enable lair-admin.service
if grep -qE '^GITHUB_TOKEN=.+' "$ADMIN_ENV" && { grep -qE '^ADMIN_EMAILS=.+' "$ADMIN_ENV" || grep -qE '^ADMIN_USERS=.+' "$ADMIN_ENV"; }; then
  systemctl restart lair-admin.service
  sleep 2
  if curl -fsS -o /dev/null --max-time 5 http://127.0.0.1:8799/admin/; then
    echo "Адмінка працює: https://$DOMAIN/admin/"
  else
    echo "Адмінка не відповідає, дивись: journalctl -u lair-admin -n 50"
  fi
else
  echo "Адмінку ще не налаштовано. Щоб увімкнути (docs/ADMIN.md):"
  echo "  1. sudo -u $APP_USER $NODE_DIR/current/bin/node $APP_DIR/admin-app/admin/passwd.mjs admin   (і створи токен GitHub)"
  echo "  2. sudo nano $ADMIN_ENV        (ADMIN_USERS=... і GITHUB_TOKEN=...)"
  echo "  3. sudo systemctl restart lair-admin"
fi

if [[ "${ENABLE_UFW:-0}" == 1 ]]; then
  step "Фаєрвол ufw"
  apt-get install -y -q ufw
  ufw allow OpenSSH
  ufw allow 'Nginx Full'
  ufw --force enable
fi

step "HTTPS (Let's Encrypt)"
get_https() {
  local d=$1 server_ips dns_ip
  local cmd="sudo certbot --nginx -d $d -d www.$d --redirect -m ${EMAIL:-ТВОЯ_ПОШТА} --agree-tos -n"
  if [[ -d "/etc/letsencrypt/live/$d" ]]; then
    echo "Сертифікат для $d уже є і підключений у nginx."
    return 0
  fi
  server_ips=" $(hostname -I 2>/dev/null || true) "
  dns_ip=$(getent ahostsv4 "$d" | awk 'NR==1 {print $1}' || true)
  if behind_cloudflare "$d"; then
    echo "Домен $d іде через проксі Cloudflare (помаранчева хмарка), тому перевірити DNS звідси не вийде."
    echo "1. У Cloudflare → DNS вкажи в A-записах @ і www IP цього сервера з 'DNS only' (сіра хмарка)."
    echo "2. Запусти: $cmd"
    echo "3. Поверни помаранчеву хмарку і в SSL/TLS → Overview обери Full (strict)."
  elif [[ -z "$EMAIL" ]]; then
    echo "EMAIL не задано. Коли DNS $d буде готовий, запусти: $cmd"
  elif [[ -z "$dns_ip" || "$server_ips" != *" $dns_ip "* ]]; then
    echo "DNS $d вказує на ${dns_ip:-нічого}, а адреси цього сервера:$server_ips"
    echo "Онови A-записи @ і www, потім запусти: $cmd"
  else
    certbot --nginx -d "$d" -d "www.$d" --redirect -m "$EMAIL" --agree-tos -n \
      || echo "Сертифікат для $d не отримано. Перевір записи @ і www, потім запусти: $cmd"
  fi
}
for d in "$DOMAIN" $REDIRECT_FROM; do get_https "$d"; done

step "Перевірка HTTPS"
https_check=$(curl -s -o /dev/null --max-time 15 -w '%{http_code} %{redirect_url}' "https://$DOMAIN/" || true)
if [[ "$https_check" == "301 https://$DOMAIN/" ]]; then
  printf '\033[1;31m%s\033[0m\n' "https://$DOMAIN перенаправляє сам на себе (петля, 'забагато переспрямувань')."
  if behind_cloudflare "$DOMAIN"; then
    echo "Причина: Cloudflare у режимі SSL 'Flexible' ходить на сервер по HTTP, а nginx перенаправляє на HTTPS."
    echo "Виправлення: Cloudflare → SSL/TLS → Overview → Full (strict), потім Caching → Configuration → Purge Everything."
    echo "Увага: цей режим діє на весь домен. Піддомени без HTTPS на сервері після цього перестануть працювати:"
    echo "дай їм сертифікат (certbot --nginx -d <піддомен>.$DOMAIN) або Configuration Rule з SSL Flexible."
  fi
else
  echo "https://$DOMAIN/ відповідає: ${https_check:-немає відповіді}"
  # Відповідь може йти ще зі старого сервера: новий сайт має файл /assistant-context.txt
  if curl -fsS -o /dev/null --max-time 15 "https://$DOMAIN/assistant-context.txt" 2>/dev/null; then
    echo "Це вже новий сайт."
  else
    echo "Це ще НЕ новий сайт: DNS досі веде на старий сервер або сертифіката ще немає. До зміни DNS це нормально."
  fi
fi

step "Готово"
echo "Сайт: http://$DOMAIN"
echo "Статус оновлень: systemctl list-timers 'lair-*'"
echo "Логи збірки:     journalctl -u lair-build -u lair-pull -n 100"
