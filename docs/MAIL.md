# Пошта для заявок (SMTP)

Заявки з форми надсилає листом невеликий сервіс `mailer/` на тому ж VPS, що й сайт.

```
Браузер ──POST /api/mail/backcall──> nginx ──> mailer (127.0.0.1:8787) ──SMTP──> поштовий сервер ──> info@
```

- Пароль SMTP лежить лише у файлі `/etc/lair-mail.env` на сервері (права 600, власник root). У репозиторії його немає і бути не повинно: репозиторій публічний.
- Якщо сервіс не налаштований або SMTP не відповідає, покупець бачить прохання зателефонувати, а в журналі сервісу видно причину.
- Код сервісу оновлюється разом із сайтом (таймер раз на 10 хвилин), після оновлення systemd перезапускає його сам.

## Захист від спаму

- Приймаються лише заявки з браузера на сайті (`SITE_URL`, www і `ALLOWED_ORIGINS`).
- Приховане поле-пастка і мінімальний час заповнення форми (2,5 с).
- Не більше 5 заявок з однієї IP за 10 хвилин і 60 від усіх разом за годину (`RATE_MAX`, `RATE_MAX_TOTAL`), плюс ліміт nginx 10 запитів на хвилину з IP. За Cloudflare IP береться з `CF-Connecting-IP`, але лише коли запит прийшов з адрес Cloudflare (`geo` у конфігу nginx), інакше заголовок можна підробити. Ще надійніше: у фаєрволі хостера пускати 80/443 лише з https://www.cloudflare.com/ips/.
- Ціни в заявці приходять з браузера, тому сервіс звіряє їх з `prices.json` зібраного сайту (`PRICES_FILE` у systemd) і дописує в лист "УВАГА: на сайті зараз ...", якщо ціна інша або товару немає в каталозі.
- Перевірка полів: ім'я, телефон, email, довжина тексту, до 50 товарів, розмір запиту до 32 КБ. Лист лише текстовий, ім'я чи email не можуть додати заголовки (Bcc тощо).

## Налаштування (один раз)

1. Онови сервер до версії з поштою (повторний запуск безпечний, він встановить сервіс і додасть `/api/mail/` у nginx):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
     | sudo DOMAIN=lair.com.ua bash
   ```
2. Впиши пароль скриньки:
   ```bash
   sudo nano /etc/lair-mail.env
   ```
   Рядок `SMTP_PASS='пароль'` (в одинарних лапках). Перевір інші поля: сервер `SMTP_HOST` і порт, відправник `info@lair.com.ua`, отримувач `info@lair.com.ua`. Кілька отримувачів пишуться через кому.
3. Перезапусти і перевір:
   ```bash
   sudo systemctl restart lair-mailer
   sudo /opt/lair/src/deploy/mail-check.sh               # логін у SMTP
   sudo /opt/lair/src/deploy/mail-check.sh --test-mail   # пробний лист на MAIL_TO
   ```
4. Відкрий сайт і надішли заявку з позначкою "тест".

### Пароль SMTP

Краще не основний пароль скриньки, а окремий пароль застосунку, якщо поштовий сервіс його дає. Відправник (`MAIL_FROM`) має бути адресою цієї ж скриньки. Порт 465 з `SMTP_SECURE=true` або 587 з `SMTP_SECURE=false` (STARTTLS).

## Обслуговування

```bash
systemctl status lair-mailer                  # чи працює
journalctl -u lair-mailer -n 50               # журнал (sent order ..., smtp error ...)
sudo systemctl restart lair-mailer            # після зміни /etc/lair-mail.env
curl -s http://127.0.0.1:8787/api/mail/health            # {"ok":true,"configured":true}
```

Відповіді сервісу: `200` надіслано, `400` помилка в полях або спам, `403` чужий сайт, `429` забагато заявок, `502` SMTP не прийняв лист (дивись журнал), `503` не задано SMTP_HOST, MAIL_FROM чи MAIL_TO.

## GitHub Pages і копії сайту

На GitHub Pages сервера немає. Без змінної `MAIL_ENDPOINT` форма відкриває готовий лист у пошті відвідувача. Коли сервіс працює на сервері, додай у репозиторій змінну `MAIL_ENDPOINT` (Settings → Secrets and variables → Actions → Variables) з його адресою, а адресу сайту в `ALLOWED_ORIGINS`.

## Файли

| Файл | Що це |
|---|---|
| `mailer/server.mjs` | HTTP-сервіс і відправка через nodemailer |
| `mailer/lib.mjs` | перевірка полів, текст листа, ліміти |
| `mailer/test/` | тести (`cd mailer && npm ci && npm test`), з тестовим SMTP-сервером |
| `deploy/mail.env.example` | шаблон `/etc/lair-mail.env` |
| `deploy/mail-check.sh` | перевірка SMTP і пробний лист |
| `deploy/systemd/lair-mailer*.{service,path}` | сервіс і автоперезапуск після оновлення |
| `src/scripts/forms.ts` | відправка з браузера |
