# Запуск на VPS: коротко

Повна інструкція з поясненнями: [VPS.md](VPS.md). Посібник з усього сайту: [README.md](README.md).

## Що потрібно

| | Мінімум | Рекомендовано |
|---|---|---|
| ОС | Ubuntu 22.04 / 24.04 або Debian 12 | Ubuntu 24.04 LTS |
| CPU / RAM | 1 vCPU / 1 ГБ (+ swap, скрипт додасть сам) | 1-2 vCPU / 2 ГБ |
| Диск | 5 ГБ вільних | 10 ГБ SSD |
| Доступ | SSH з sudo, відкриті порти 22, 80, 443 | |
| Домени | доступ до DNS `lair.ua` (основний) і `lair.com.ua` (перенаправлення) | |

Скрипт сам поставить git, nginx, certbot і Node.js 26 (окремою копією в `/opt/lair-node`, системний Node інших сайтів не чіпає).

## 8 кроків

Основний домен `lair.ua`. Старий `lair.com.ua` перенаправляє на нього, кожна стара сторінка на відповідну нову. До кроку 6 працює старий сайт, тому кроки 1-5 можна робити будь-коли.

1. **Встановлення** (на VPS, впиши свою пошту):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
     | sudo DOMAIN=lair.ua EMAIL=твоя@пошта bash
   ```
   Інші сайти на сервері скрипт не чіпає. Якщо порти зайняті або домен уже налаштований, він зупиниться і пояснить причину. Якщо сайт уже ставили з `DOMAIN=lair.com.ua`, ця команда переведе його на `lair.ua`, ключі й паролі лишаться.
2. **Ключ Claude** для помічника: рядок `ANTHROPIC_API_KEY=` у `sudo nano /etc/lair-chat.env`. Деталі в [CHAT.md](CHAT.md).
3. **Пошта для заявок:** `SMTP_HOST` і `SMTP_PASS='...'` у `sudo nano /etc/lair-mail.env`. Деталі в [MAIL.md](MAIL.md).
4. **Ще раз команда з кроку 1.** Вона вмикає помічника і перевіряє пошту.
5. **Перевірка до зміни DNS:**
   ```bash
   curl -s --resolve lair.ua:80:127.0.0.1 http://lair.ua/ | grep -o '<title>[^<]*'
   curl -s http://127.0.0.1:8798/api/chat/health      # "configured":true
   sudo lair-mail-check --test-mail                   # пробний лист
   ```
6. **Запуск lair.ua.** У DNS домену зміни A-записи `@` і `www` на IP сервера (у Cloudflare хмарка сіра, DNS only). Записи AAAA `@` і `www`, якщо вони ведуть на старий сервер, видали. Коли `dig +short lair.ua` поверне IP сервера, ще раз виконай команду з кроку 1: вона отримає сертифікат. Відкрий https://lair.ua.
7. **Перенаправлення з lair.com.ua.** Так само зміни A-записи `@` і `www` домену `lair.com.ua`. **MX, TXT і `mail` не чіпай: від них залежить пошта info@lair.com.ua.** Потім:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
     | sudo DOMAIN=lair.ua REDIRECT_FROM=lair.com.ua EMAIL=твоя@пошта bash
   curl -sI 'https://lair.com.ua/?page_id=3813' | grep -i location   # .../master-inverter/
   ```
   Після сертифікатів можна повернути помаранчеву хмарку і вибрати SSL/TLS → Overview → **Full (strict)** для кожного домену. Режим діє на всі піддомени, деталі в [VPS.md](VPS.md#якщо-домен-у-cloudflare).
8. **Адмінка:** токен GitHub і логін за [ADMIN.md](ADMIN.md).

Домен `lair.com.ua` треба продовжувати й далі: на ньому пошта і старі посилання.

Далі сайт сам оновлюється протягом 10 хвилин після коміту в `main`.

## Як оновити сайт

Нові коміти в `main` з'являються на сайті самі за ~10 хвилин. Ціни й наявність змінюються у файлах `src/data/catalog.json` і `src/data/local-items.json` (або в адмінці). Команди нижче потрібні, лише щоб зробити це одразу або в особливих випадках. Детально: [VPS.md, розділ 6](VPS.md#6-як-оновити-сайт-на-vps).

```bash
# Оновити зараз (код з main + свіжі ціни), 1-3 хв
sudo systemctl start lair-build
journalctl -u lair-build -n 30 --no-pager     # в кінці "Опубліковано: ..."

# Яка версія на сайті
cat /var/www/lair/current/.commit

# Змінилися deploy/nginx, deploy/systemd або setup-vps.sh: повторити встановлення
curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
  | sudo DOMAIN=lair.ua bash

# Після відкату, коли main виправлено: зняти паузу і зібрати
sudo rm /var/www/lair/HOLD
sudo systemctl start lair-build
```

## Щоденні команди

```bash
journalctl -u lair-build -u lair-pull -n 100   # логи
systemctl list-timers 'lair-*'                  # коли наступне оновлення
sudo -u lair /opt/lair/src/deploy/rollback.sh   # відкат на попередню версію
```
