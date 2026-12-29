import test from 'node:test';
import assert from 'node:assert/strict';
import { hit } from '../src/server/rateLimit';

test('limit zapytań: blokuje po przekroczeniu, liczniki są osobne, okno wygasa', async () => {
  for (let i = 0; i < 3; i++) assert.equal(hit('t', 'a', 50, 3), 0);
  assert.ok(hit('t', 'a', 50, 3) > 0);
  assert.equal(hit('t', 'b', 50, 3), 0);
  assert.equal(hit('inny', 'a', 50, 3), 0);
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(hit('t', 'a', 50, 3), 0);
});
