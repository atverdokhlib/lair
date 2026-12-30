# Запуск на VPS: коротко

Повна інструкція з поясненнями: [VPS.md](VPS.md).

## Що потрібно

| | Мінімум | Рекомендовано |
|---|---|---|
| ОС | Ubuntu 22.04 / 24.04 або Debian 12 | Ubuntu 24.04 LTS |
| CPU / RAM | 1 vCPU / 1 ГБ (+ swap, скрипт додасть сам) | 1-2 vCPU / 2 ГБ |
| Диск | 5 ГБ вільних | 10 ГБ SSD |
| Доступ | SSH з sudo, відкриті порти 22, 80, 443 | |
| Домен | A-записи `lair.com.ua` і `www` на IP сервера | |

Скрипт сам поставить: Node.js 22 (≥ 22.23.4), npm, git, nginx, certbot.

## 6 кроків

1. **DNS.** У реєстратора домену: A-запис `@` і `www` на IP VPS.
   **Cloudflare:** SSL/TLS → Overview → **Full (strict)**, інакше буде "забагато переспрямувань". Перший сертифікат отримуй із сірою хмаркою (DNS only), потім вмикай помаранчеву. Деталі в [VPS.md](VPS.md#якщо-домен-у-cloudflare).
2. **Встановлення** (на VPS, одна команда):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/atverdokhlib/lair/main/deploy/setup-vps.sh \
     | sudo DOMAIN=lair.com.ua EMAIL=твоя@пошта bash
   ```
3. **Пошта для заявок:** впиши пароль SMTP у `/etc/lair-mail.env` і перевір `sudo /opt/lair/src/deploy/mail-check.sh --test-mail`. Деталі в [MAIL.md](MAIL.md).
4. **AI-помічник** (необов'язково): ключ у `/etc/lair-chat.env`, деталі в [CHAT.md](CHAT.md).
5. **Перевірка:** відкрий https://lair.com.ua, форму заявки і помічника.
6. **Готово.** Сайт сам оновлюється протягом 10 хвилин після коміту в `main`.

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
