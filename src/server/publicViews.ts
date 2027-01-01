/**
 * Dane pokazywane bez logowania: tylko pola potrzebne oglądającemu. Lista dozwolonych pól (a nie
 * zakazanych), żeby nowe prywatne pole w kolekcji lub talii nie trafiło samo do publicznego linku.
 */
import type { CollectionItem, DeckCardEntry, DeckItem } from '../types';

/** Karta z oferty „Sprzedam”: bez ceny zakupu, klasera, dat i powiązań z taliami. */
export function publicSaleItem(item: CollectionItem) {
  return {
    id: item.id,
    cardId: item.cardId,
    card: item.card,
    quantity: item.quantity,
    quantityFoil: item.quantityFoil,
    condition: item.condition,
    language: item.language,
    // Strona oferty pokazuje je jako „Uwagi sprzedawcy”
    notes: item.notes,
    isForSale: true,
    salePrice: item.salePrice ?? null,
    saleFolderId: item.saleFolderId ?? null
  };
}

function publicDeckCard(entry: DeckCardEntry): DeckCardEntry {
  return {
    card: entry.card,
    quantity: entry.quantity,
    isFoil: entry.isFoil,
    isCommander: entry.isCommander,
    isSideboard: entry.isSideboard
  };
}

/** Publiczna talia: karty bez ceny zakupu i powiązań z kolekcją właściciela. */
export function publicDeck(deck: DeckItem): DeckItem {
  return { ...deck, cards: deck.cards.map(publicDeckCard) };
}
