import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgresql://nikt:nic@127.0.0.1:9/brak';

test('skonfigurowana, ale niedostępna baza zatrzymuje start zamiast przełączać na pliki JSON', async () => {
  const { initDb } = await import('../src/server/db/schema');
  const { isPostgresActive } = await import('../src/server/db/storage');
  await assert.rejects(initDb(1), /PostgreSQL nie działa/);
  assert.equal(isPostgresActive(), false);
});
