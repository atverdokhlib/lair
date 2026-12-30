# Запуск на VPS: коротко

Повна інструкція з поясненнями: [VPS.md](VPS.md). Посібник з усього сайту: [README.md](README.md).

## Що потрібно

| | Мінімум | Рекомендовано |
|---|---|---|
| ОС | Ubuntu 22.04 / 24.04 або Debian 12 | Ubuntu 24.04 LTS |
| CPU / RAM | 1 vCPU / 1 ГБ (+ swap, скрипт додасть сам) | 1-2 vCPU / 2 ГБ |
| Диск | 5 ГБ вільних | 10 ГБ SSD |
| Доступ | SSH з sudo, відкриті порти 22, 80, 443 | |
| Домен | A-записи `lair.com.ua` і `www` на IP сервера | |

Скрипт сам поставить: Node.js 22 (≥ 22.23.4), npm, git, nginx, certbot.

## 7 кроків

Старий сайт працює до кроку 6, тому кроки 1-5 можна робити будь-коли.

1. **Встановлення** (на VPS, впиши свою пошту):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
     | sudo DOMAIN=lair.com.ua EMAIL=твоя@пошта bash
   ```
   Інші сайти на сервері скрипт не чіпає. Якщо порти зайняті або домен уже налаштований, він зупиниться і пояснить причину.
2. **Ключ Claude** для помічника: рядок `ANTHROPIC_API_KEY=` у `sudo nano /etc/lair-chat.env`. Деталі в [CHAT.md](CHAT.md).
3. **Пошта для заявок:** `SMTP_HOST` і `SMTP_PASS='...'` у `sudo nano /etc/lair-mail.env`. Деталі в [MAIL.md](MAIL.md).
4. **Ще раз команда з кроку 1.** Вона вмикає помічника і перевіряє пошту.
5. **Перевірка до зміни DNS:**
   ```bash
   curl -s --resolve lair.com.ua:80:127.0.0.1 http://lair.com.ua/ | grep -o '<title>[^<]*'
   curl -s http://127.0.0.1:8798/api/chat/health      # "configured":true
   sudo lair-mail-check --test-mail                   # пробний лист
   ```
6. **DNS і HTTPS.** У Cloudflare зміни A-записи `@` і `www` на IP сервера, хмарка сіра (DNS only). Записи MX, TXT і `mail` не чіпай: від них залежить пошта. Коли `dig +short lair.com.ua` поверне IP сервера:
   ```bash
   sudo certbot --nginx -d lair.com.ua -d www.lair.com.ua --redirect -m твоя@пошта --agree-tos -n
   ```
   Після цього поверни помаранчеву хмарку і вибери SSL/TLS → Overview → **Full (strict)**. Цей режим діє на всі піддомени, деталі в [VPS.md](VPS.md#якщо-домен-у-cloudflare).
7. **Адмінка:** токен GitHub і логін за [ADMIN.md](ADMIN.md).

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
  | sudo DOMAIN=lair.com.ua bash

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
