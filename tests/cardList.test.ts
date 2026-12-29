import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTxtCardLine, parseTxtDeckOrCollection } from '../src/utils/textCardList';

const pick = (line: string) => {
  const c = parseTxtCardLine(line);
  return c && [c.quantity, c.name, c.set, c.collectorNumber, Boolean(c.isFoil)];
};

test('linia listy: ilość, wydanie i foil', () => {
  assert.deepEqual(pick('2x Talisman of Impulse (TDC) 332'), [2, 'Talisman of Impulse', 'tdc', '332', false]);
  assert.deepEqual(pick('1 Talisman of Impulse (tdc) 332 *F*'), [1, 'Talisman of Impulse', 'tdc', '332', true]);
  assert.deepEqual(pick('1 Sol Ring (cmm) 410 *E*'), [1, 'Sol Ring', 'cmm', '410', true]);
  assert.deepEqual(pick('1 Sol Ring (sld) 133★'), [1, 'Sol Ring', 'sld', '133★', false]);
  assert.deepEqual(pick('4 Counterspell')?.slice(0, 2), [4, 'Counterspell']);
  assert.equal(parseTxtCardLine('// komentarz'), null);
});

test('lista z sekcjami: dowódca osobno od talii', () => {
  const list = parseTxtDeckOrCollection('Commander\n1 Rograkh, Son of Rohgahh\n\nDeck\n4 Lightning Bolt\n1 Sol Ring\n');
  assert.deepEqual(list.commanderLines.map((c) => c.name), ['Rograkh, Son of Rohgahh']);
  assert.deepEqual(list.deckLines.map((c) => c.name), ['Lightning Bolt', 'Sol Ring']);
  assert.equal(list.totalCardsCount, 6);
});
