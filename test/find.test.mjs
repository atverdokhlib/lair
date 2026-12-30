// Пошук по сайту на справжньому індексі з dist/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { find } from '../src/lib/find.mjs';
const index = JSON.parse(readFileSync(new URL('../dist/search-index.json', import.meta.url), 'utf8'));
const first = (q) => { const x = find(index, q)[0]; return x ? x.u ?? `/product/${x.s}/` : null; };
for (const [q, re] of [
  ['F6', /#f6$/], ['помилка Е4', /#e4$/], ['р4', /#p4$/], ['E0', /#e0$/], ['гарантія', /warranty/], ['гарантії', /warranty/], ['інструкція', /\.pdf$/],
  ['інструкції lito', /lito.*\.pdf$/], ['калькулятор камери', /\/calc\//], ['контакти', /contacts/], ['телефон', /contacts/], ['Мукачево', /de-kupyty/],
  ['монтаж', /backcall/], ['фільтр', /dohliad/], ['master 12', /product\/.*12imr/i], ['ціна', /catalog/], ['AIR-L12ILI', /product\/.*12ili/i], ['S3.1k', /product\/.*s3/i],
]) test(`пошук: ${q}`, () => assert.match(first(q) || '-', re));
test('серія показує товари', () => assert.ok(find(index, 'lito').some((x) => x.s)));
test('немає збігів', () => assert.equal(find(index, 'холодильник bosch').length, 0));
