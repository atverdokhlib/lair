# Сайт LAir

Каталог кліматичної техніки LAir: інверторні кондиціонери Master і Lito, холодильні агрегати ECO-COOL, випаровувач конденсату. Статичний сайт на **Astro 7 + Tailwind CSS 4**, без бази даних: товари, ціни і тексти лежать у git.

## Що є на сайті

- Каталог із характеристиками, порівнянням моделей серії, інструкціями PDF і заявкою на модель.
- Підбір кондиціонера за площею, калькулятор холодильної камери.
- Коди помилок Master і Lito з пошуком, гарантія, партнери, пошук у шапці.
- Новини щосереди (`/news/`), поради (`/articles/`), RSS.
- AI-помічник ([docs/CHAT.md](docs/CHAT.md)): на GitHub Pages відповідає з довідника сайту, з сервером `chat/` через Claude.
- SEO: canonical, sitemap, JSON-LD (Product, ItemList, FAQPage, BlogPosting), Open Graph, `llms.txt`, перенаправлення зі старих адрес WordPress. Індексація відкрита лише на `lair.ua`.

Посібник для тих, хто веде сайт: **[docs/README.md](docs/README.md)**.

## Де що змінювати

```
src/data/config.mjs        контакти, адреса, тексти, аналітика, строки гарантії
src/data/catalog.json      товари, ціни (priceUah, 0 = «Ціну уточнюйте»), характеристики
src/data/categories.mjs    розділи і серії, описи серій
src/data/dealers.mjs       партнери в містах
src/data/errors.mjs        коди помилок
src/data/faq.mjs           часті питання
src/data/legacy.mjs        старі адреси WordPress
src/lib/advise.mjs         формула підбору потужності
src/lib/coldroom.mjs       формула холодильної камери, дані в src/data/coldroom.mjs
src/content/articles/      новини і поради в Markdown (docs/ARTICLES.md)
public/docs/               інструкції PDF
chat/ mailer/ admin/       сервіси для сервера: AI, пошта, адмінка
deploy/                    VPS: встановлення, збірка, відкат, nginx, systemd
```

## Команди

```bash
npm ci
npm run dev       # http://localhost:4321/
npm run check     # типи
npm run build     # збірка у dist/
npm test          # посилання, SEO, помічник (після збірки)
```

Тести сервісів: `npm ci && npm test` у папках `chat`, `mailer`, `admin`.

## GitHub Pages

Кожен push у `main` перевіряється, збирається і публікується (`.github/workflows/deploy.yml`). Один раз: **Settings → Pages → Source: GitHub Actions**.

Змінні репозиторію (Settings → Secrets and variables → Actions → Variables), усі необов'язкові:

| Змінна | Навіщо |
|---|---|
| `SITE_URL`, `BASE_PATH` | власний домен: `https://lair.ua` і `/` |
| `MAIL_ENDPOINT` | адреса поштового сервісу; без неї форма відкриває лист у пошті відвідувача |
| `CHAT_ENDPOINT` | адреса AI-сервісу; без неї помічник відповідає з довідника |

## Власний сервер

`deploy/setup-vps.sh` встановлює сайт, пошту, AI-помічника, адмінку і HTTPS: [коротко](docs/VPS-QUICKSTART.md), [повністю](docs/VPS.md), [пошта](docs/MAIL.md), [адмінка](docs/ADMIN.md).

Репозиторій публічний: паролів, ключів і особистих адрес у ньому бути не може. Секрети лише у файлах `/etc/lair*.env` на сервері.
