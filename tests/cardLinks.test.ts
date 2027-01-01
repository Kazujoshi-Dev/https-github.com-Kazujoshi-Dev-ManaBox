import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

// Bez bazy: dane w pamięci; EDHREC udaje lokalny serwer
delete process.env.DATABASE_URL;
delete process.env.PGHOST;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manabox-links-'));
process.chdir(dir);

const page = (numDecks: number) => ({
  container: { json_dict: { card: { num_decks: numDecks }, cardlists: [{ cardviews: [
    { name: 'Obok // Tył', lift: 2.345, num_decks: 80 }, { name: 'Przypadek', lift: 50, num_decks: 2 }, { name: 'Bez danych', num_decks: 90 }
  ] }] } }
});

test('pobieranie powiązań: kolejka, zapis, braki i przerwa przy awarii', async (t) => {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    seen.push(req.url!);
    if (req.url!.includes('/awaria-')) return void res.writeHead(500).end();
    if (req.url === '/cards/ogien.json') return void res.writeHead(200).end(JSON.stringify({ redirect: '/cards/znana' }));
    if (req.url !== '/cards/znana.json') return void res.writeHead(403).end();
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(page(700)));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  process.env.EDHREC_PAGES_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t.after(() => {
    server.close();
    process.chdir(os.tmpdir());
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const { ensureCardLinks, EdhrecLinksError } = await import('../src/server/cardLinks');
  const { getCardLinks } = await import('../src/server/db/repositories/cardLinkRepository');
  const until = async (names: string[]) => {
    for (;;) {
      const p = await ensureCardLinks(names);
      if (p.ready === p.total) return p;
      await new Promise((r) => setTimeout(r, 100));
    }
  };

  const first = await ensureCardLinks(['Znana', 'Nieznana']);
  assert.deepEqual([first.total, first.ready], [2, 0]);
  await ensureCardLinks(['Znana', 'Nieznana']); // ponowne pytanie nie dubluje pobierania
  await until(['Znana', 'Nieznana']);
  assert.deepEqual(seen, ['/cards/znana.json', '/cards/nieznana.json']);
  const data = await getCardLinks(['Znana', 'Nieznana']);
  assert.deepEqual(data.get('znana'), { links: { obok: 2.35 }, numDecks: 700 });
  assert.equal(data.get('nieznana'), null);

  await until(['Ogien // Lód']);
  assert.equal((await getCardLinks(['Ogien // Lód'])).get('ogien')?.numDecks, 700);

  // Po czterech błędach z rzędu przestajemy pytać, mimo że w kolejce są kolejne karty
  const broken = Array.from({ length: 9 }, (_, i) => `Awaria ${i}`);
  await assert.rejects(until(broken), EdhrecLinksError);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(seen.filter((u) => u.includes('awaria')).length, 4);
});
