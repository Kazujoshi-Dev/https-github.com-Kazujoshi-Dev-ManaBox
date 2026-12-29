import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionTotals } from '../src/utils/collectionValue';

const settings: any = { pricingSource: 'CARDMARKET', currency: 'EUR', eurToPlnRate: 4, usdToPlnRate: 4 };
const item = (quantity: number, quantityFoil: number, prices: object, card: object = {}): any => ({
  quantity, quantityFoil, card: { name: 'Karta', type_line: 'Instant', prices, ...card }
});
const totals = (...items: any[]) => {
  const { cards, value } = collectionTotals(items, settings);
  return [cards, Math.round(value * 100) / 100];
};

test('wartość: zwykłe i foil według własnych cen', () => {
  assert.deepEqual(totals(item(2, 1, { eur: '1.50', eur_foil: '10.00' })), [3, 13]);
});

test('brak ceny wersji nie jest zastępowany ceną drugiej wersji', () => {
  assert.deepEqual(totals(item(1, 0, { eur: null, eur_foil: '10.00' })), [1, 0]);
  assert.deepEqual(totals(item(0, 1, { eur: '1.50', eur_foil: null })), [1, 0]);
});

test('zwykłe lądy podstawowe liczą się do kart, ale nie do wartości', () => {
  assert.deepEqual(totals(item(10, 0, { eur: '0.20' }, { type_line: 'Basic Land — Forest' })), [10, 0]);
});
