import test from 'node:test';
import assert from 'node:assert/strict';

// Potrzebna pusta baza testowa: TEST_DATABASE_URL=postgresql://... (w CI ustawia ją workflow)
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

test('lista graczy: liczniki z bazy', { skip: url ? false : 'brak TEST_DATABASE_URL' }, async (t) => {
  const { initDb } = await import('../src/server/db/schema');
  const { getPool } = await import('../src/server/db/storage');
  const { getUserSummaries } = await import('../src/server/db/repositories/profileRepository');
  await initDb();
  await initDb(); // migracje można uruchamiać wielokrotnie
  const pool = getPool()!;
  const cleanup = () => pool.query("DELETE FROM users WHERE id LIKE 'test-sum-%'");
  t.after(async () => {
    await cleanup();
    await pool.end();
  });
  await cleanup();
  await pool.query(`INSERT INTO users (id, email, username, password_hash, salt) VALUES
    ('test-sum-1', 'test-sum-1@t.pl', 'Pełny', 'x', 'x'), ('test-sum-2', 'test-sum-2@t.pl', 'Pusty', 'x', 'x')`);
  await pool.query(`INSERT INTO user_collections (id, user_id, card_id, card, quantity, quantity_foil, is_for_sale, game) VALUES
    ('test-sum-a', 'test-sum-1', 'k', '{}', 3, 0, TRUE, 'mtg'),
    ('test-sum-b', 'test-sum-1', 'k', '{}', 0, 2, TRUE, 'mtg'),
    ('test-sum-c', 'test-sum-1', 'k', '{}', 4, NULL, FALSE, 'mtg'),
    ('test-sum-e', 'test-sum-1', 'k', '{}', NULL, 0, FALSE, 'mtg'),
    ('test-sum-d', 'test-sum-1', 'k', '{}', 9, 0, TRUE, 'pokemon')`);
  await pool.query(`INSERT INTO user_wishlists (id, user_id, card_id, card, game) VALUES
    ('test-sum-w', 'test-sum-1', 'k', '{}', 'mtg'), ('test-sum-x', 'test-sum-1', 'k', '{}', 'lorcana')`);

  const rows = new Map((await getUserSummaries()).map((u) => [u.id, u]));
  const { createdAt: _a, ...full } = rows.get('test-sum-1')!;
  assert.deepEqual(full, { id: 'test-sum-1', username: 'Pełny', totalCards: 10, saleCards: 5, saleItems: 2, wishlistItems: 1, currency: null });
  assert.equal(rows.get('test-sum-2')!.totalCards, 0);
});
