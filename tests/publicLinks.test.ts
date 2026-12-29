import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePublicLink, publicPath } from '../src/utils/publicLinks';

const parse = (url: string) => {
  const u = new URL(url, 'https://manascrew.eu');
  return parsePublicLink({ pathname: u.pathname, search: u.search });
};

test('publiczne linki: nowe, stare i z podkategorią', () => {
  assert.deepEqual(parse('/sprzedam/Kazujoshi'), { kind: 'sale', ref: 'Kazujoshi', game: 'mtg' });
  assert.deepEqual(parse('/sprzedam/Kazujoshi/abc123'), { kind: 'sale', ref: 'Kazujoshi', folder: 'abc123', game: 'mtg' });
  assert.deepEqual(parse('/?sale=Kazujoshi'), { kind: 'sale', ref: 'Kazujoshi', game: 'mtg' });
  assert.deepEqual(parse('/szukam/Kazujoshi?gra=lorcana'), { kind: 'wishlist', ref: 'Kazujoshi', game: 'lorcana' });
  assert.equal(parse('/'), null);
});

test('link utworzony przez aplikację prowadzi do tego samego gracza', () => {
  const ref = 'Zażółć & Spółka';
  assert.deepEqual(parse(publicPath('sale', ref, 'pokemon')), { kind: 'sale', ref, game: 'pokemon' });
});
