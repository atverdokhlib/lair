# SEO: що зроблено і що робити після запуску

## Що вже є в сайті

- Унікальні заголовок і опис на кожній сторінці. Для товарів вони складаються з назви, моделі й ціни автоматично.
- Розмітка Schema.org: організація з контактами, товари з ціною, серії, хлібні крихти, часті питання, партнери, новини і статті.
- Карта сайту `/sitemap-index.xml`, `robots.txt`, RSS, `llms.txt` для AI-пошуку, картинки для соцмереж.
- Старі адреси WordPress на обох доменах ведуть на нові сторінки (301). Список: `src/data/legacy.mjs` і `deploy/nginx/lair.conf`, змінювати треба в обох.
- Індексація відкрита лише на `lair.ua`. Копія на `github.io` закрита (`noindex`).

## У день запуску

1. **Перевір перенаправлення** (мають показати сторінки на `lair.ua`):
   ```bash
   curl -sI 'https://lair.com.ua/?page_id=3813' | grep -i location
   curl -sI 'https://lair.ua/?page_id=3832' | grep -i location
   ```
2. **Google Search Console** (https://search.google.com/search-console): додай обидва домени як ресурс типу «Домен». Підтвердження через TXT-запис у DNS, решту записів не чіпай.
3. У ресурсі `lair.ua`: **Файли Sitemap** → `https://lair.ua/sitemap-index.xml`.
4. У ресурсі `lair.com.ua`: **Налаштування → Зміна адреси** → `lair.ua`. Роби це, коли перенаправлення вже працює.
5. **Перевірка URL** → «Надіслати запит на індексування» для головної, `/catalog/kondytsionery/`, `/catalog/kholodylni-ahrehaty/`, `/pidbir/`, `/kody-pomylok/`.
6. **Bing Webmaster Tools** (https://www.bing.com/webmasters): імпорт із Search Console.
7. **Google Business Profile**: сайт `https://lair.ua`, адреса й телефон точно як на сторінці контактів.
8. Заміни посилання на `https://lair.ua` у соцмережах, підписах листів, у партнерів.
9. Перевір розмітку товару: https://search.google.com/test/rich-results.

Cloudflare на `lair.ua` додає до `robots.txt` заборону для ботів, що збирають тексти для навчання AI (GPTBot, ClaudeBot, Google-Extended та інші). На пошук Google це не впливає. Якщо хочеш, щоб AI-моделі краще знали бренд, вимкни керований `robots.txt` у налаштуваннях AI-ботів у Cloudflare.

## Далі

- Перенаправлення з `lair.com.ua` тримай постійно, щонайменше рік. Домен продовжуй: на ньому пошта.
- Раз на місяць у Search Console: «Ефективність» (запити й покази) і «Сторінки» (помилки індексації). Коливання позицій у перші тижні після зміни домену звичайні.
- Що дасть найбільше: справжні фото встановлених систем, відгуки в Google Business Profile, посилання з сайтів партнерів, ціни для всіх моделей.
- Google Analytics: код `G-...` у полі `gaId` файлу `src/data/config.mjs`.
- Нові матеріали: правила в [ARTICLES.md](ARTICLES.md).
