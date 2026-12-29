import test from 'node:test';
import assert from 'node:assert/strict';
import { CHANGELOG_AREAS_EN, CHANGELOG_DRAFTS } from '../changelog/drafts';

test('dziennik zmian: wpisy zgodne z zasadami z CLAUDE.md', () => {
  const ids = new Set<string>();
  for (const e of CHANGELOG_DRAFTS) {
    assert.ok(!ids.has(e.id), `powtórzone id: ${e.id}`);
    ids.add(e.id);
    assert.match(e.day, /^\d{4}-\d{2}-\d{2}$/, e.id);
    assert.ok(['new', 'improved', 'fixed'].includes(e.type), `${e.id}: type`);
    assert.ok(e.text.trim() && e.textEn.trim(), `${e.id}: brak tekstu PL lub EN`);
    if (e.area) assert.ok(CHANGELOG_AREAS_EN[e.area], `${e.id}: obszar „${e.area}” bez angielskiej nazwy`);
  }
});
