import test from 'node:test';
import assert from 'node:assert/strict';
import { landHelperWeight, recommendLands } from '../src/components/deck-builder/landCount';
import { analyzeMana, buildLibrary } from '../src/components/deck-builder/deckAnalysis';
import { cardRoles, deckProgress } from '../src/components/deck-builder/buildAssistant';

const card = (cmc: number, oracle_text = '', type_line = 'Creature', extra: object = {}): any => ({ id: `${cmc}${oracle_text}`, name: 'Karta', cmc, type_line, oracle_text, prices: {}, ...extra });
const times = (n: number, c: any) => Array.from({ length: n }, () => c);
const LAND = card(0, '{T}: Add {G}.', 'Basic Land — Forest');
const ROCK = card(2, '{T}: Add {C}{C}.', 'Artifact');
/** 99 kart o średnim koszcie 3,0, w tym n sztuk taniej rampy. */
const library = (n: number) => [...times(38, LAND), ...times(n, ROCK), ...times(n, card(4)), ...times(61 - 2 * n, card(3))];
const lands = (lib: any[]) => recommendLands(lib, 99)!.lands;

test('zalecana liczba lądów maleje wraz z liczbą tanich kart rampy i dobierania', () => {
  assert.deepEqual([0, 10, 20].map((n) => lands(library(n))), [41, 38, 35]);
});

test('koszt do 2 liczy się w całości, 3 za pół, droższe wcale', () => {
  const draw = (cmc: number) => landHelperWeight(card(cmc, 'Draw two cards.', 'Sorcery'));
  assert.deepEqual([1, 2, 3, 4].map(draw), [1, 1, 0.5, 0]);
});

test('liczą się rampa, rytuały i szukanie lądów, a nie warunki i przypomnienia zasad', () => {
  const w = (text: string, type = 'Creature') => landHelperWeight(card(2, text, type));
  assert.equal(w('Add {B}{B}{B}.', 'Instant'), 1);
  assert.equal(w('Search your library for a land card, reveal it, put it into your hand, then shuffle.', 'Sorcery'), 1);
  assert.equal(w('Whenever enchanted Forest is tapped for mana, its controller adds an additional {G}.', 'Enchantment — Aura'), 1);
  assert.equal(w('Whenever an opponent draws a card, this creature deals 1 damage to that player.'), 0);
  assert.equal(w('Whenever a player casts a spell, you draw a card.'), 1);
  assert.equal(w("Investigate. (Create a Clue token. It's an artifact with \"{2}, Sacrifice this token: Draw a card.\")"), 0);
  assert.equal(landHelperWeight(LAND), 0);
});

test('karta dwustronna z lądem na odwrocie zastępuje część lądu, ale nie jest rampą', () => {
  const mdfc = card(3, '', 'Creature // Land', {
    layout: 'modal_dfc', rarity: 'uncommon',
    card_faces: [{ type_line: 'Creature — Shapeshifter', oracle_text: 'Flying' }, { type_line: 'Land', oracle_text: '{T}: Add {U}.' }]
  });
  assert.equal(landHelperWeight(mdfc), 0);
  assert.deepEqual(cardRoles(mdfc), []);
  const rec = recommendLands([...times(38, LAND), ...times(8, mdfc), ...times(53, card(3))], 99)!;
  assert.equal(rec.mdfcCut.toFixed(2), '3.04');
  assert.equal(rec.lands, 38);
});

test('statystyki talii i asystent podają tę samą liczbę', () => {
  const entries = (cards: any[]) => cards.map((c) => ({ card: c, quantity: 1 }));
  for (const lib of [library(0), library(10), library(20), library(10).slice(6)]) {
    const deck: any = { commander: card(4, '', 'Legendary Creature'), cards: entries(lib) };
    assert.equal(analyzeMana(deck, buildLibrary(deck)).recommendedLands, deckProgress(deck).roles[0].target);
  }
});

test('pusta talia dostaje rozsądny cel, a nietypowa wielkość żadnego', () => {
  assert.equal(lands([]), 37);
  assert.equal(recommendLands(times(40, card(2)), 40)!.lands, 17);
  assert.equal(recommendLands(times(20, card(2)), 20), null);
});
