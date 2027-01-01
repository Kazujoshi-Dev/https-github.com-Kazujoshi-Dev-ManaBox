import test from 'node:test';
import assert from 'node:assert/strict';
import { publicDeck, publicSaleItem } from '../src/server/publicViews';

test('publiczna oferta nie zawiera ceny zakupu, klasera ani danych kolekcji', () => {
  const item: any = {
    id: 'i', cardId: 'k', card: { name: 'Karta' }, quantity: 1, quantityFoil: 0, condition: 'NM', language: 'EN', notes: 'Lekko zagięta',
    isForSale: true, salePrice: 12, saleFolderId: 'f',
    purchasePrice: 3, binder: 'Prywatny', addedAt: '2026-01-01', sourceDeckId: 'd', previousPrices: {}, pricesChangedAt: 'x', nowePole: 1
  };
  assert.deepEqual(Object.keys(publicSaleItem(item)).sort(), [
    'card', 'cardId', 'condition', 'id', 'isForSale', 'language', 'notes', 'quantity', 'quantityFoil', 'saleFolderId', 'salePrice'
  ]);
});

test('publiczna talia zachowuje karty, ale bez ceny zakupu i powiązań z kolekcją', () => {
  const entry = { card: { name: 'Karta' }, quantity: 2, isFoil: true, isSideboard: true };
  const deck: any = { id: 't', name: 'Talia', commander: null, cards: [{ ...entry, purchasePrice: 9, collectionItemId: 'i' }] };
  const shown = JSON.parse(JSON.stringify(publicDeck(deck)));
  assert.deepEqual(shown, { ...deck, cards: [entry] });
  assert.equal(deck.cards[0].purchasePrice, 9); // oryginał bez zmian
});
