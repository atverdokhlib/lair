# Запуск сайту на власному VPS

Коротка версія: [VPS-QUICKSTART.md](VPS-QUICKSTART.md).

## 1. Як це працює

Сайт статичний: Astro під час збірки бере каталог з `src/data/*.json` у репозиторії і генерує готові HTML-сторінки. Сторінки віддає nginx просто з папки; окремі маленькі сервіси Node.js потрібні лише для заявок, AI-помічника й адмінки.

```
GitHub (main) ──git fetch──> /opt/lair/src ──npm run build──> dist/
                                                                          │ копія
                         /var/www/lair/releases/20261215-050012/
                         /var/www/lair/current ──> (symlink на останню версію)
                                                                          │
                                                       nginx :80/:443 ──> відвідувач
Браузер ──(заявки з форм)──> nginx /api/mail/ ──> mailer (127.0.0.1:8797) ──SMTP──> пошта
```

Заявки з форм надсилає листом через SMTP маленький сервіс `mailer/` (Node.js, systemd `lair-mailer`). Налаштування і пароль у `/etc/lair-mail.env`, інструкція в [MAIL.md](MAIL.md).

- Node.js потрібен під час збірки (18-60 секунд, до ~500 МБ RAM) і для поштового сервісу (~40 МБ RAM).
- Кожна збірка кладеться в окрему папку `releases/<дата-час>`, а `current` перемикається атомарно. Якщо збірка впала, сайт лишається на попередній версії.
- Зберігаються 5 останніх версій, на будь-яку можна відкотитися однією командою.

## 2. Вимоги до VPS

### Сервер

| Параметр | Мінімум | Рекомендовано | Чому |
|---|---|---|---|
| ОС | Ubuntu 22.04 / 24.04, Debian 12 | Ubuntu 24.04 LTS | скрипт використовує apt і systemd |
| Архітектура | x86_64 або arm64 | x86_64 | `sharp` має готові бінарники для обох |
| CPU | 1 vCPU | 1-2 vCPU | збірка однопотокова, ~20 с на 1 vCPU |
| RAM | 1 ГБ + swap 2 ГБ | 2 ГБ | пік збірки ~450 МБ; на 1 ГБ скрипт сам додасть swap |
| Диск | 5 ГБ вільних | 10 ГБ SSD | node_modules ~310 МБ, git ~75 МБ, кожна версія ~95 МБ × 5 |
| Мережа | публічний IPv4 | + IPv6 | порти 22 (SSH), 80 і 443 мають бути відкриті |

Підійде будь-який недорогий VPS (Hetzner CX22, DigitalOcean Basic 1-2 ГБ, Contabo, українські хостери з KVM). Shared-хостинг без SSH і root не підходить.

### Програмне забезпечення (ставить `setup-vps.sh`)

| Пакет | Версія | Навіщо |
|---|---|---|
| Node.js | 26 LTS, власна копія в `/opt/lair-node` (версія в `deploy/node.env`) | збірка Astro (вимога `astro@7`) |
| npm | ≥ 10 (іде з Node 26) | встановлення залежностей з `package-lock.json` |
| git | будь-яка | отримання коду з GitHub |
| nginx | актуальний стабільний з nginx.org (зараз 1.30); якщо nginx уже є, підійде від 1.18 | віддача статичних файлів, gzip, кеш, редиректи |
| certbot + python3-certbot-nginx | будь-яка | безкоштовний HTTPS від Let's Encrypt з автопродовженням |
| systemd | є в системі | таймери автоматичного оновлення |
| ufw | опційно | фаєрвол (вмикається лише з `ENABLE_UFW=1`) |

npm-залежності проєкту (ставляться автоматично через `npm ci`, точні версії зафіксовані в `package-lock.json`):

| Пакет | Роль |
|---|---|
| `astro` | генератор статичного сайту |
| `tailwindcss`, `@tailwindcss/vite` | стилі |
| `@astrojs/sitemap` | sitemap.xml |
| `@fontsource-variable/onest` | шрифт Onest (локально, без Google Fonts) |
| `sharp` | генерація OG-картинок під час збірки (тому `npm ci` без `--omit=dev`) |
| `@astrojs/check`, `typescript` | перевірка типів (`npm run check`) |

Скрипт сам завантажує Node з nodejs.org, звіряє контрольну суму і кладе в `/opt/lair-node`. Системного Node він не ставить і не оновлює, тому інші сайти на сервері не зачіпає. Лінія 26 підтримується до 30.04.2029. Оновити: нова версія і суми в `deploy/node.env`, коміт, повторити `setup-vps.sh`. Для GitHub Actions версія записана в `.nvmrc`.

### Доступи і дані

- SSH-доступ до VPS користувачем з `sudo`.
- Доступ до DNS домену `lair.ua` (панель реєстратора або Cloudflare).
- Email для Let's Encrypt (на нього приходять попередження про закінчення сертифіката).
- Доступ з VPS до `github.com`, `registry.npmjs.org`, `nodejs.org` і до SMTP-сервера пошти (порт 465 або 587) і до `api.anthropic.com` для AI-помічника.
- GitHub-токени не потрібні: репозиторій публічний, код береться через HTTPS.

## 3. Підготовка DNS

У панелі DNS домену (зроби заздалегідь, записи оновлюються від кількох хвилин до кількох годин):

| Тип | Ім'я | Значення |
|---|---|---|
| A | `@` (lair.ua) | IPv4 сервера |
| A | `www` | IPv4 сервера |
| AAAA | `@`, `www` | IPv6 сервера (якщо є, інакше не створюй) |

Якщо домен раніше налаштовували під GitHub Pages (CNAME на `atverdokhlib.github.io`), заміни ці записи на A-записи VPS.

Перевірка з будь-якого комп'ютера: `dig +short lair.ua` має повернути IP сервера.

### Якщо домен у Cloudflare

Домени `lair.ua` і `lair.com.ua` обслуговує Cloudflare. Записи з помаранчевою хмаркою (Proxied) показують назовні IP Cloudflare, а не сервера, тому `dig` поверне адреси `104.21.x.x` / `172.67.x.x`. Це нормально.

Обов'язково:

1. **SSL/TLS → Overview → Full (strict).** У режимі Flexible Cloudflare ходить на сервер по HTTP, nginx перенаправляє на HTTPS, і браузер показує "забагато переспрямувань" (`ERR_TOO_MANY_REDIRECTS`).
2. **Перший сертифікат** отримуй із сірою хмаркою (DNS only) на `@` і `www`: так Let's Encrypt напряму бачить сервер. Після `certbot` поверни помаранчеву хмарку. Подальші продовження сертифіката працюють і через проксі.
3. Після зміни режиму SSL: **Caching → Configuration → Purge Everything**, бо Cloudflare кешує редиректи до 4 годин.

**Увага: режим SSL діє на весь домен.** Піддомени, у яких на сервері немає HTTPS, після переключення на Full (strict) перестануть працювати: дай їм сертифікат (`sudo certbot --nginx -d <піддомен>.lair.com.ua`) або Configuration Rule з SSL Flexible для цього піддомену.

`setup-vps.sh` сам помічає Cloudflare і наприкінці перевіряє, чи немає петлі редиректів.

### Старий домен lair.com.ua

Перенаправлення вмикає `REDIRECT_FROM=lair.com.ua` у команді встановлення (окремий конфіг `lair-redirect.conf`). Роби це після запуску `lair.ua`, порядок у [VPS-QUICKSTART.md](VPS-QUICKSTART.md#8-кроків). Поштові записи `lair.com.ua` (MX, TXT, `mail`) не змінюй.

## 4. Встановлення

### Варіант А: одна команда (рекомендовано)

Підключись до сервера (`ssh user@IP`) і виконай:

```bash
curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
  | sudo DOMAIN=lair.ua EMAIL=твоя@пошта ENABLE_UFW=1 bash
```

Скрипт по черзі:

1. Перевіряє, що в nginx ще немає іншого сайту з цим доменом (наприклад, старого). Якщо є, зупиняється з підказкою.
2. Ставить git, certbot, nginx (актуальний стабільний з nginx.org; якщо nginx уже є, його версію не змінює) і власну копію Node.js 26 в `/opt/lair-node`.
3. Додає swap 2 ГБ, якщо RAM менше 1,8 ГБ і swap немає.
4. Створює системного користувача `lair` (без входу по SSH) і папки `/opt/lair`, `/var/www/lair`.
5. Пише налаштування в `/etc/lair.env`.
6. Клонує репозиторій і робить першу збірку.
7. Встановлює конфіг nginx і вимикає стандартну сторінку "Welcome to nginx".
8. Вмикає таймери оновлення і щоденну копію журналу заявок.
9. З `ENABLE_UFW=1` вмикає фаєрвол: SSH (22), HTTP, HTTPS.
10. Якщо DNS уже вказує на сервер, отримує HTTPS-сертифікат і вмикає редирект http → https.

Скрипт можна запускати повторно: він оновить конфіги і нічого не зламає.

> Якщо SSH у тебе на нестандартному порту, не вмикай `ENABLE_UFW=1`, або спершу виконай `sudo ufw allow <порт>/tcp`.

### Варіант Б: вручну (якщо хочеш бачити кожен крок)

```bash
# 1. Пакети
sudo apt update
sudo apt install -y ca-certificates curl git nginx certbot python3-certbot-nginx
sudo apt install -y libatomic1
# Node.js: архів linux-x64 (або linux-arm64) версії з deploy/node.env, суму звірити з тим самим файлом
V=26.15.1; curl -fsSLO https://nodejs.org/dist/v$V/node-v$V-linux-x64.tar.gz
sha256sum node-v$V-linux-x64.tar.gz
sudo install -d /opt/lair-node && sudo tar xzf node-v$V-linux-x64.tar.gz -C /opt/lair-node --no-same-owner
sudo ln -sfn /opt/lair-node/node-v$V-linux-x64 /opt/lair-node/current

# 2. Користувач і папки
sudo useradd --system --home-dir /opt/lair --create-home --shell /usr/sbin/nologin lair
for s in mailer chat admin; do sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin lair-$s; done
sudo install -d -o lair -g lair /var/www/lair/releases

# 3. Код і налаштування
sudo -u lair git clone https://github.com/atverdokhlib/lair.git /opt/lair/src
sudo cp /opt/lair/src/deploy/lair.env.example /etc/lair.env
sudo nano /etc/lair.env      # за потреби змінити SITE_URL

# 4. Перша збірка
sudo -u lair env HOME=/opt/lair /opt/lair/src/deploy/deploy.sh

# 5. nginx
sudo cp /opt/lair/src/deploy/nginx/lair.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/lair.conf /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

# 6. Автооновлення
sudo cp /opt/lair/src/deploy/systemd/lair-* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lair-build.timer lair-pull.timer
sudo install -m 755 /opt/lair/src/deploy/backup.sh /usr/local/sbin/lair-backup
sudo systemctl enable --now lair-backup.timer      # щоденна копія журналу заявок

# 7. Пошта для заявок: SMTP_HOST, SMTP_PASS, MAIL_TO (docs/MAIL.md)
sudo install -m 600 /opt/lair/src/deploy/mail.env.example /etc/lair-mail.env
sudo nano /etc/lair-mail.env
sudo install -m 755 /opt/lair/src/deploy/mail-check.sh /usr/local/sbin/lair-mail-check
sudo systemctl enable --now lair-mailer-restart.path lair-mailer.service
sudo lair-mail-check --test-mail

# 8. AI-помічник: ANTHROPIC_API_KEY (docs/CHAT.md), без нього працює довідковий режим
sudo install -m 600 /opt/lair/src/deploy/chat.env.example /etc/lair-chat.env
sudo nano /etc/lair-chat.env
echo 'CHAT_ENDPOINT=/api/chat' | sudo tee -a /etc/lair.env      # лише коли ключ вписано
sudo systemctl enable --now lair-chat-restart.path lair-chat.service

# 9. Адмінка: GITHUB_TOKEN і ADMIN_USERS (docs/ADMIN.md)
sudo install -m 600 /opt/lair/src/deploy/admin.env.example /etc/lair-admin.env
sudo systemctl start lair-build                                # ставить адмінку, коли є цей файл
sudo -u lair /opt/lair-node/current/bin/node /opt/lair/admin-app/admin/passwd.mjs admin   # рядок для ADMIN_USERS
sudo nano /etc/lair-admin.env
sudo systemctl enable --now lair-admin-restart.path lair-admin-rebuild.path lair-admin.service

# 10. HTTPS (після того, як DNS вказує на сервер)
sudo certbot --nginx -d lair.ua -d www.lair.ua --redirect -m твоя@пошта --agree-tos -n
```

## 5. Перевірка після запуску

- [ ] `https://lair.ua` відкривається, замок у браузері зелений.
- [ ] `http://...` і `https://www...` перенаправляють на `https://lair.ua`.
- [ ] Каталог, сторінка товару, пошук у шапці працюють; ціни відображаються.
- [ ] Заявка: відкрити товар, натиснути «Замовити», надіслати з позначкою «тест» (перевір, що лист дійшов).
- [ ] Форма "Передзвоніть мені" надсилається.
- [ ] Старий URL, з `redirects` у scripts/postbuild.mjs (якщо задано), відкривається і перенаправляє.
- [ ] `https://lair.ua/robots.txt` і `/sitemap-index.xml` містять правильний домен.
- [ ] `systemctl list-timers 'lair-*'` показує два таймери.
- [ ] `sudo certbot renew --dry-run` проходить без помилок.

## 6. Як оновити сайт на VPS

Шпаргалка (усі команди виконуються на VPS після `ssh user@IP`):

| Що сталося | Що зробити |
|---|---|
| Зміни в коді змерджено в `main` | нічого, сайт оновиться сам за ~10 хв; щоб одразу: [6.2](#62-оновити-зараз) |
| Треба оновити ціни й наявність | адмінка https://lair.ua/admin/ ([ADMIN.md](ADMIN.md)), або змінити `src/data/catalog.json` / `local-items.json` і закомітити в `main` |
| Змінилися файли в `deploy/` (nginx, systemd, скрипти) | [6.4](#64-оновити-налаштування-сервера) |
| Змінив `/etc/lair.env` | [6.2](#62-оновити-зараз) |
| Робив відкат, а тепер `main` виправлено | [6.5](#65-зняти-паузу-після-відкату) |
| Оновлення не з'явилося | [6.6](#66-якщо-оновлення-не-зявилося) |

### 6.1. Автоматично

| Подія | Що відбувається | Механізм |
|---|---|---|
| Щодня о 05:00 UTC (07:00 за Києвом взимку) | повна збірка (страховка, якщо пропущено коміт) | `lair-build.timer` |
| Новий коміт у `main` | збірка протягом ~10 хвилин | `lair-pull.timer` перевіряє GitHub кожні 10 хв |

Ціни й наявність беруться з `src/data/catalog.json` (USD за курсом із `src/data/settings.json` або фіксовані грн) і `src/data/local-items.json` (грн). Змінювати їх найпростіше в адмінці ([ADMIN.md](ADMIN.md)): вона комітить у `main` і одразу запускає збірку.

### 6.2. Оновити зараз

```bash
sudo systemctl start lair-build         # забрати main з GitHub, зібрати, опублікувати (1-3 хв)
journalctl -u lair-build -n 30 --no-pager   # результат: в кінці має бути "Опубліковано: ..."
```

Стежити за збіркою наживо: `journalctl -fu lair-build` (вийти: Ctrl+C).

### 6.3. Перевірити, яка версія на сайті

```bash
cat /var/www/lair/current/.commit       # коміт, з якого зібрано сайт
git -C /opt/lair/src log --oneline -1 origin/main   # останній відомий коміт main
systemctl list-timers 'lair-*'          # коли наступні автоматичні запуски
```

Перші 7 символів коміту можна звірити з https://github.com/atverdokhlib/lair/commits/main.

### 6.4. Оновити налаштування сервера

Код сайту і `deploy.sh` оновлюються самі, але конфіг nginx і таймери systemd лежать копіями в `/etc`. Якщо в репозиторії змінилися `deploy/nginx/`, `deploy/systemd/` або `setup-vps.sh`, запусти встановлення ще раз тією самою командою:

```bash
curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
  | sudo DOMAIN=lair.ua bash
```

Повторний запуск безпечний: дані і `/etc/lair.env` не чіпає, наявний HTTPS-сертифікат підключає назад (EMAIL вдруге не потрібен), сайт перезбирає.

### 6.5. Зняти паузу після відкату

Після `rollback.sh` автоматичні збірки на паузі, щоб таймер не повернув зламану версію. Коли `main` виправлено:

```bash
sudo rm /var/www/lair/HOLD
sudo systemctl start lair-build
```

### 6.6. Якщо оновлення не з'явилося

1. Подивись лог: `journalctl -u lair-build -u lair-pull -n 100 --no-pager`.
   - `Сайт закріплено на ... після відкату` означає паузу, див. [6.5](#65-зняти-паузу-після-відкату).
   - `Інша збірка вже йде` означає, що треба зачекати 1-3 хвилини.
   - Помилка `npm` або `astro` означає, що збірка впала, а на сайті лишилась попередня версія. Виправ код у `main`, або напиши текст помилки.
2. Звір версію: [6.3](#63-перевірити-яка-версія-на-сайті).
3. Онови сторінку без кешу браузера (на iPhone: приватна вкладка). Cloudflare HTML не кешує, але якщо в ньому вмикали правило "Cache Everything", зроби Caching → Configuration → Purge Everything.

## 7. Обслуговування

```bash
# Логи останніх збірок
journalctl -u lair-build -u lair-pull -n 100 --no-pager

# Коли наступні запуски
systemctl list-timers 'lair-*'

# Перезібрати зараз (детальніше в розділі 6)
sudo systemctl start lair-build

# Список версій і відкат
sudo -u lair /opt/lair/src/deploy/rollback.sh --list
sudo -u lair /opt/lair/src/deploy/rollback.sh             # на одну назад
sudo -u lair /opt/lair/src/deploy/rollback.sh 20261215-050012
# Після відкату автоматичні збірки на паузі. Коли main виправлено:
sudo rm /var/www/lair/HOLD && sudo systemctl start lair-build

# Логи nginx
sudo tail -f /var/log/nginx/access.log /var/log/nginx/error.log

# Оновлення системи (раз на місяць) і перевірка HTTPS
sudo apt update && sudo apt upgrade -y
sudo certbot renew --dry-run
```

Сертифікат Let's Encrypt діє 90 днів і продовжується автоматично (`certbot.timer`).

Конфіг nginx віддає заголовки безпеки, зокрема HSTS і Content-Security-Policy. CSP дозволяє лише сам сайт, Google Analytics, карту Google і YouTube. Якщо додаєш на сайт новий зовнішній сервіс (чат, піксель, віджет), допиши його домен у `Content-Security-Policy` в `deploy/nginx/lair.conf`, інакше браузер його заблокує.

Після оновлення скриптів у репозиторії (`deploy/systemd`, `deploy/nginx`) перезапусти `setup-vps.sh`, див. [6.4](#64-оновити-налаштування-сервера).

## 8. Налаштування (`/etc/lair.env`)

| Змінна | Типово | Значення |
|---|---|---|
| `SITE_URL` | `https://lair.ua` | адреса сайту для canonical, sitemap, Open Graph |
| `BASE_PATH` | `/` | шлях сайту на домені (на VPS завжди `/`) |
| `REPO_URL` | GitHub-репозиторій | звідки брати код |
| `BRANCH` | `main` | яку гілку публікувати |
| `KEEP_RELEASES` | `5` | скільки версій зберігати для відкату |

Після зміни: `sudo systemctl start lair-build`.

## 9. GitHub Pages і VPS разом

Workflow `.github/workflows/deploy.yml` і далі публікує копію на `atverdokhlib.github.io/lair/`. Щоб пошуковики не бачили дві різні адреси, після переїзду на VPS обери одне:

- вимкнути Pages: Settings → Pages → Unpublish site, і вимкнути workflow (Actions → Deploy to GitHub Pages → Disable); або
- нічого не робити: копія на `github.io` сама закрита від пошуковиків (`noindex`), поки її адреса не `lair.ua`. Змінну `SITE_URL=https://lair.ua` для копії не задавай: сторінки під `/lair/` стануть відкритими для індексації з неправильними адресами.

## 10. Типові проблеми

| Симптом | Причина і рішення |
|---|---|
| "Забагато переспрямувань" / `ERR_TOO_MANY_REDIRECTS`, `curl -I https://домен/` дає 301 на ту саму адресу | Cloudflare у режимі SSL Flexible. Переключи SSL/TLS → Overview → Full (strict) і зроби Purge Everything (див. розділ 3). Перевіряй у приватній вкладці. |
| Форма пише "Не вдалося надіслати" | Не працює поштовий сервіс: `sudo lair-mail-check`, `journalctl -u lair-mailer -n 50` (див. docs/MAIL.md). |
| Помилка Cloudflare 526 або 525 | Cloudflare у Full (strict), а на сервері немає дійсного сертифіката. Тимчасово сіра хмарка, `sudo certbot --nginx -d lair.ua -d www.lair.ua --redirect`, потім знову помаранчева. |
| `Помилка: у /etc/nginx вже є сайт з доменом` | На сервері вже налаштований інший сайт з цим доменом (наприклад, старий). Перевір `grep -rn lair.ua /etc/nginx`, вимкни старий конфіг або запусти з `FORCE=1`. |
| certbot: `Timeout during connect` / `NXDOMAIN` | DNS ще не оновився або порт 80 закритий у фаєрволі хостера. Перевір `dig +short`, відкрий 80/443 у панелі хостера і повтори команду certbot. |
| Збірка падає з `JavaScript heap out of memory` або процес вбито | Мало RAM. Перевір `free -h`, додай swap (скрипт робить це сам при RAM < 1,8 ГБ). |
| `npm ci` падає на `sharp` | Немає доступу до GitHub/npm або незвичайна архітектура. Перевір мережу з сервера: `curl -I https://registry.npmjs.org`. |
| `Unsupported engine` / помилка Astro про версію Node | Збірка йде не на власній копії Node. Повтори `setup-vps.sh`, `/opt/lair-node/current/bin/node -v` має бути ≥ 22.23.4. |
| Ціни на сайті не ті | Ціни беруться лише з `src/data/*.json` у репозиторії. Зміни ціну в адмінці ([ADMIN.md](ADMIN.md)) або у файлі; після коміту в main сайт оновиться за 1-10 хвилин. |
| Зміни з GitHub не з'являються | `journalctl -u lair-pull -n 50`; часто це помилка збірки, сайт тоді лишається на попередній версії. |
| 403/404 на всьому сайті | Немає жодної збірки: `ls -l /var/www/lair/current`, запусти `sudo systemctl start lair-build`. |

## 11. Файли в репозиторії

```
deploy/setup-vps.sh                    одноразове налаштування сервера
deploy/deploy.sh                       збірка і атомарна публікація
deploy/rollback.sh                     відкат на попередню версію
deploy/lair.env.example     приклад /etc/lair.env
deploy/nginx/lair.conf      конфіг nginx (кеш, gzip, заголовки безпеки, www → без www)
deploy/nginx/lair-redirect.conf  старий домен lair.com.ua: 301 на lair.ua
deploy/systemd/lair-build.* щоденна повна збірка о 05:00 UTC (страховка)
deploy/systemd/lair-pull.*  перевірка нових комітів кожні 10 хв
deploy/systemd/lair-mailer* пошта для заявок і її перезапуск після оновлення
deploy/mail.env.example                приклад /etc/lair-mail.env (без пароля)
deploy/mail-check.sh                   перевірка SMTP і пробний лист
mailer/                                сервіс, що надсилає заявки через SMTP (docs/MAIL.md)
.nvmrc, deploy/node.env                версія Node.js
```
