import test from 'node:test';
import assert from 'node:assert/strict';
import { isCardImageUrl } from '../src/utils/cardImageGuard';

test('blokada obejmuje grafiki kart, a nie ikony, kody QR i grafiki do postów', () => {
  for (const url of [
    'https://cards.scryfall.io/normal/front/a/b/ab.jpg',
    'https://cards.lorcast.io/card/digital/normal/x.avif',
    'https://assets.tcgdex.net/en/base/base1/4/high.webp',
    '/api/scryfall/image-proxy?url=https%3A%2F%2Fcards.scryfall.io%2Fx.jpg'
  ]) assert.ok(isCardImageUrl(url), url);
  for (const url of ['https://svgs.scryfall.io/sets/cmr.svg', '/logo.webp', 'data:image/png;base64,AA', 'blob:https://manascrew.eu/1', 'https://zlyscryfall.io/x.jpg'])
    assert.ok(!isCardImageUrl(url), url);
});
