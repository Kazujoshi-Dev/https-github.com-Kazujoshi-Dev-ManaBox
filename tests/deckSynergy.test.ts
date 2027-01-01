import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDeckLinks, candidateLinks, type LinkData } from '../src/utils/deckSynergy';
import { pickReplacements, synergyCards, synergyReport } from '../src/components/deck-builder/synergyReport';

const card = (name: string, extra: object = {}): any => ({ id: name, name, cmc: 2, type_line: 'Creature', oracle_text: '', edhrec_rank: 5000, prices: {}, ...extra });
/** 20 kart tematu mocno powiązanych między sobą i karty spoza niego. */
const THEME = Array.from({ length: 20 }, (_, i) => `Temat ${i}`);
const themeLinks = Object.fromEntries([...THEME, 'Zamiennik', 'Inny typ'].map((n) => [n.toLowerCase(), 3]));
const data = (): LinkData =>
  new Map<string, any>([
    ...THEME.map((n) => [n.toLowerCase(), { links: themeLinks, numDecks: 9000 }] as [string, any]),
    ['obca', { links: { 'temat 0': 1.2, 'temat 1': 1.9 }, numDecks: 9000 }],
    ['rzadka', { links: {}, numDecks: 40 }]
  ]);
const report = (extra: any[], opts: { inclusion?: Map<string, number>; inCombo?: Set<string> } = {}) => {
  const cards = [...THEME.map((n) => card(n)), ...extra];
  const d = data();
  extra.forEach((c) => d.has(c.name.toLowerCase()) || d.set(c.name.toLowerCase(), { links: {}, numDecks: 9000 }));
  return synergyReport({ cards, synergy: analyzeDeckLinks(cards.map((c) => c.name), d), inclusion: opts.inclusion ?? new Map(), inCombo: opts.inCombo ?? new Set() });
};
const names = (items: any[]) => items.map((i) => i.card.name);

test('powiązanie liczy się, gdy widać je na stronie którejkolwiek z dwóch kart', () => {
  const d: LinkData = new Map([
    ['a', { links: { 'b': 2 }, numDecks: 900 }],
    ['b', { links: {}, numDecks: 900 }],
    ['c', null]
  ]);
  const [a, b, c] = analyzeDeckLinks(['A', 'B // Tył', 'C'], d);
  assert.deepEqual([a.strong, a.compared, a.best], [1, 1, ['B // Tył']]);
  assert.deepEqual([b.strong, b.enough], [1, true]);
  assert.deepEqual([c.strong, c.compared, c.enough], [0, 2, false]);
});

test('karta spoza tematu talii trafia do rozważenia, a karty tematu nie', () => {
  const r = report([card('Obca')]);
  assert.deepEqual(names(r.weak), ['Obca']);
  assert.equal(r.weak[0].synergy.strong, 1);
  assert.equal(r.typical, 19);
});

test('nie nazywamy słabymi kart z rolą, z combo, najpopularniejszych i z małą liczbą danych', () => {
  const ramp = card('Mana', { type_line: 'Artifact', oracle_text: '{T}: Add {C}.' });
  const r = report([ramp, card('Hit', { edhrec_rank: 5 }), card('Combo'), card('Rzadka')], { inCombo: new Set(['combo']) });
  assert.deepEqual(names(r.weak), []);
  assert.deepEqual(names(r.weakWithRole), ['Mana']);
  assert.deepEqual(r.unknown.map((c) => c.name), ['Rzadka']);
  assert.deepEqual(names(report([ramp], { inclusion: new Map([['mana', 0.3]]) }).weakWithRole), []);
});

test('w talii bez mocnych powiązań nie ma słabych kart', () => {
  const cards = Array.from({ length: 30 }, (_, i) => card(`K${i}`));
  const d: LinkData = new Map(cards.map((c) => [c.name.toLowerCase(), { links: {}, numDecks: 9000 }]));
  const r = synergyReport({ cards, synergy: analyzeDeckLinks(cards.map((c) => c.name), d), inclusion: new Map(), inCombo: new Set() });
  assert.deepEqual([r.weak.length, r.core.length, r.typical], [0, 0, 0]);
});

test('zamiennik: ten sam typ, podobny koszt, lepsze powiązania, tylko dozwolone karty', () => {
  const { weak } = report([card('Obca')]);
  const rec = (name: string, extra: object = {}): any => ({ name, inclusion: 0.2, numDecks: 1, synergy: 0, list: '', card: card(name, extra) });
  const recs = [rec('Zamiennik'), rec('Inny typ', { type_line: 'Instant' }), rec('Nieznany')];
  const candidates = candidateLinks(THEME, recs.map((r) => r.name), data());
  assert.deepEqual(candidates.map((c) => c.strong), [20, 20, 0]);
  assert.equal(pickReplacements(weak, candidates, recs, () => true).get('Obca')!.rec.name, 'Zamiennik');
  assert.equal(pickReplacements(weak, candidates, recs, () => false).size, 0);
  assert.equal(pickReplacements(weak, candidates, [rec('Zamiennik', { cmc: 7 })], () => true).size, 0);
});

test('oceniamy każdą kartę raz, bez lądów, dowódcy i sideboardu', () => {
  const entries = [
    { card: card('A'), quantity: 1 }, { card: card('A'), quantity: 1 }, { card: card('Las', { type_line: 'Basic Land' }), quantity: 9 },
    { card: card('D'), quantity: 1, isCommander: true }, { card: card('S'), quantity: 1, isSideboard: true }
  ];
  assert.deepEqual(synergyCards(entries).map((c) => c.name), ['A']);
});
