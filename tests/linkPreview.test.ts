import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';

// Zapis w plikach JSON w katalogu tymczasowym (moduł bazy czyta katalog roboczy przy imporcie)
delete process.env.DATABASE_URL;
delete process.env.PGHOST;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manabox-'));
process.chdir(dir);
fs.mkdirSync('data/users/u1', { recursive: true });
const cards = Array.from({ length: 11 }, (_, i) => ({
  id: `c${i}`, cardId: `k${i}`, quantity: 1, quantityFoil: 0, isForSale: true, salePrice: 20 - i,
  card: { id: `k${i}`, name: `Karta ${'ABCDEFGHIJK'[i]}`, set: 'tst', prices: {} }
}));
fs.writeFileSync('data/users.json', JSON.stringify([{ id: 'u1', username: 'Tester', email: 't@t.pl' }]));
fs.writeFileSync('data/users/u1/collection.json', JSON.stringify(cards));
fs.writeFileSync('data/users/u1/wishlist.json', JSON.stringify(cards.slice(0, 4)));

test('podgląd linku nie zawiera liczby kart (komunikatory długo go pamiętają), a strona tak', async (t) => {
  const { registerSeoRoutes } = await import('../src/server/seo');
  const app = express();
  registerSeoRoutes(app, async () => '<html><head><title>x</title></head><body><div id="root"></div></body></html>');
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    process.chdir(os.tmpdir());
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((r) => server.once('listening', r));
  const get = async (p: string) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${p}`)).text();

  const sale = await get('/sprzedam/Tester');
  for (const html of [sale, await get('/szukam/Tester')]) {
    const preview = [...html.matchAll(/property="og:(?:title|description)" content="([^"]*)"/g)].map((m) => m[1]);
    assert.equal(preview.length, 2);
    assert.doesNotMatch(preview.join(' '), /\d/);
    assert.match(preview[1], /Karta A, Karta B, Karta C/);
  }
  assert.match(sale, /11 kart Magic: The Gathering wystawionych na sprzedaż/);
});
