import { FOR_SALE_BINDER } from './constants';
import { useState, useMemo, useCallback, useEffect } from 'react';
import { CollectionItem, FilterOptions, AppSettings } from '../../types';
import { getCardPrice, OWNED_COPY } from '../../utils/formatters';
import { itemValue } from '../../utils/collectionValue';
import { DEFAULT_FILTERS } from './constants';
import { MAIN_BINDER } from '../../i18n';

/** Dodatek na liście filtra: ile różnych kart z niego masz i ile kart liczy cały dodatek. */
export interface SetOption {
  code: string;
  name: string;
  owned: number;
  total: number | null;
  /** Data premiery (RRRR-MM-DD), jeśli znana. */
  released?: string;
}

/** Kolejność kolorów many MTG. */
export const WUBRG = ['W', 'U', 'B', 'R', 'G'] as const;

/**
 * Wybrane kolory many z filtra (zapis „U” albo „U,B”), w kolejności WUBRG.
 * Null, gdy filtr nie jest wyborem kolorów many (ALL, C, MULTI, atrament Lorcany…).
 */
export function selectedManaColors(color: string): string[] | null {
  if (!color || color === 'ALL') return null;
  const parts = color.split(',');
  if (!parts.every((c) => (WUBRG as readonly string[]).includes(c))) return null;
  return WUBRG.filter((c) => parts.includes(c));
}

/** Nowa wartość filtra po kliknięciu koloru many: przełącza go w wyborze (pusty wybór = wszystkie). */
export function toggleManaColor(current: string, color: string): string {
  const selected = selectedManaColors(current) ?? [];
  const next = selected.includes(color) ? selected.filter((c) => c !== color) : [...selected, color];
  return next.length ? WUBRG.filter((c) => next.includes(c)).join(',') : 'ALL';
}

/** Kolory karty; przy kartach dwustronnych bez kolorów na górnym poziomie suma kolorów stron. */
function cardColors(card: NonNullable<CollectionItem['card']>): string[] {
  if (card.colors) return card.colors;
  const faces = card.card_faces?.flatMap((f) => f.colors ?? []) ?? [];
  return Array.from(new Set(faces));
}

/** Czy pozycja kolekcji pasuje do filtrów (bez sortowania). */
export function matchesFilters(item: CollectionItem, filters: FilterOptions): boolean {
  const card = item.card;
  if (!card) return false;

  // Search query
  if (filters.searchQuery) {
    const query = filters.searchQuery.toLowerCase();
    const matchName = card.name.toLowerCase().includes(query);
    const matchType = card.type_line?.toLowerCase().includes(query);
    const matchSet = card.set_name?.toLowerCase().includes(query) || card.set.toLowerCase().includes(query);
    const matchNotes = item.notes?.toLowerCase().includes(query);
    if (!matchName && !matchType && !matchSet && !matchNotes) return false;
  }

  // Color filter
  if (filters.color !== 'ALL') {
    const colors = cardColors(card);
    const mana = selectedManaColors(filters.color);
    if (mana) {
      // MTG: dokładnie wybrane kolory, np. „U” = tylko mononiebieskie, „U,B” = tylko niebiesko-czarne
      if (colors.length !== mana.length || !mana.every((c) => colors.includes(c))) return false;
    } else if (filters.color === 'MULTI') {
      if (colors.length < 2) return false;
    } else if (filters.color === 'C') {
      if (colors.length > 0) return false;
    } else if (!colors.includes(filters.color)) {
      // Disney Lorcana / Pokémon: filtr atramentu lub typu (np. „Amethyst”)
      return false;
    }
  }

  // Type filter
  if (filters.type !== 'ALL') {
    if (!card.type_line?.toLowerCase().includes(filters.type.toLowerCase())) return false;
  }

  // Rarity filter
  if (filters.rarity !== 'ALL') {
    if (card.rarity.toLowerCase() !== filters.rarity.toLowerCase()) return false;
  }

  // Set filter
  if (filters.set !== 'ALL') {
    if (card.set.toLowerCase() !== filters.set.toLowerCase()) return false;
  }

  // Klaser: karty na sprzedaż są tylko w kategorii „Sprzedam” (i w „Wszystkie karty”)
  if (filters.binder === FOR_SALE_BINDER) {
    if (!item.isForSale) return false;
  } else if (filters.binder !== 'ALL') {
    if (item.isForSale || (item.binder || MAIN_BINDER) !== filters.binder) return false;
  }

  // Język egzemplarza
  if (filters.language !== 'ALL' && (item.language || 'EN') !== filters.language) return false;

  // Only Foil filter
  if (filters.onlyFoil && item.quantityFoil <= 0) return false;

  // Bez ceny zakupu
  if (filters.onlyNoPurchasePrice && item.purchasePrice !== null && item.purchasePrice !== undefined) return false;

  return true;
}

/** Dodatki z podanych pozycji: ile różnych kart z dodatku jest i ile liczy cały dodatek; od najnowszej premiery. */
/** Język występujący w kolekcji i liczba kart w tym języku. */
export interface LanguageOption {
  code: string;
  count: number;
}

export function buildSetOptions(items: CollectionItem[], setSizes: Record<string, number>): SetOption[] {
  const list = new Map<string, { name: string; numbers: Set<string>; released: string }>();
  items.forEach(item => {
    if (!item.card || !item.card.set || (item.quantity || 0) + (item.quantityFoil || 0) <= 0) return;
    const code = item.card.set;
    let cur = list.get(code);
    if (!cur) list.set(code, (cur = { name: item.card.set_name || code.toUpperCase(), numbers: new Set(), released: '' }));
    cur.numbers.add(String(item.card.collector_number || item.card.name).toLowerCase());
    // Data premiery dodatku: najwcześniejsza data wydania kart z tego dodatku w kolekcji
    const released = item.card.released_at || '';
    if (released && (!cur.released || released < cur.released)) cur.released = released;
  });
  return Array.from(list.entries())
    .sort(([, a], [, b]) => (b.released || '').localeCompare(a.released || '') || a.name.localeCompare(b.name))
    .map(([code, { name, numbers, released }]) => {
      const total = setSizes[code.toLowerCase()] || null;
      // Gdy baza zna mniej kart niż masz (np. niepełne dane), nie pokazujemy mylącego procentu
      return { code, name, owned: numbers.size, total: total && total >= numbers.size ? total : null, released: released || undefined };
    });
}

let setSizesMemo: Record<string, number> | null = null;

interface UseCollectionFiltersProps {
  collection: CollectionItem[];
  settings: AppSettings;
}

export function useCollectionFilters({ collection, settings }: UseCollectionFiltersProps) {
  const [filters, setFilters] = useState<FilterOptions>(DEFAULT_FILTERS);

  // Liczba kart w dodatkach (z bazy kart, raz na sesję)
  const [setSizes, setSetSizes] = useState<Record<string, number>>(() => setSizesMemo || {});
  useEffect(() => {
    if (setSizesMemo) return;
    let cancelled = false;
    fetch('/api/cards/set-sizes')
      .then((r) => (r.ok ? r.json() : { sizes: {} }))
      .then((d) => {
        const sizes = d?.sizes && typeof d.sizes === 'object' ? d.sizes : {};
        if (Object.keys(sizes).length) setSizesMemo = sizes;
        if (!cancelled) setSetSizes(sizes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Dodatki do listy filtra: skompletowanie w całej kolekcji, od najnowszej premiery
  const sets = useMemo(() => buildSetOptions(collection, setSizes), [collection, setSizes]);

  // Widok „Dodatki”: te same dodatki, ale tylko z kart pasujących do pozostałych filtrów (np. wybranego klasera)
  const viewSets = useMemo(() => {
    const noSetFilter = { ...filters, set: 'ALL' };
    return buildSetOptions(collection.filter((item) => matchesFilters(item, noSetFilter)), setSizes);
  }, [collection, filters, setSizes]);

  // Języki występujące w kolekcji (do filtra), od najczęstszego, z liczbą kart
  const languages = useMemo<LanguageOption[]>(() => {
    const counts = new Map<string, number>();
    for (const item of collection) {
      const n = (item.quantity || 0) + (item.quantityFoil || 0);
      if (n <= 0) continue;
      const lang = item.language || 'EN';
      counts.set(lang, (counts.get(lang) || 0) + n);
    }
    return [...counts.entries()].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count);
  }, [collection]);

  // Filter & Sort Logic
  const filteredCollection = useMemo(() => {
    return collection.filter(item => matchesFilters(item, filters)).sort((a, b) => {
      const cardA = a.card;
      const cardB = b.card;
      
      const priceA = (a.quantity * getCardPrice(cardA, false, settings, OWNED_COPY)) + (a.quantityFoil * getCardPrice(cardA, true, settings, OWNED_COPY));
      const priceB = (b.quantity * getCardPrice(cardB, false, settings, OWNED_COPY)) + (b.quantityFoil * getCardPrice(cardB, true, settings, OWNED_COPY));

      switch (filters.sortBy) {
        case 'price_desc':
          return priceB - priceA;
        case 'price_asc':
          return priceA - priceB;
        case 'name':
          return cardA.name.localeCompare(cardB.name);
        case 'cmc_desc':
          return (cardB.cmc || 0) - (cardA.cmc || 0);
        case 'cmc_asc':
          return (cardA.cmc || 0) - (cardB.cmc || 0);
        case 'added_desc':
          return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
        default:
          return 0;
      }
    });
  }, [collection, filters, settings]);

  // Subtotal metrics for filtered results
  const filteredMetrics = useMemo(() => {
    let cardsCount = 0;
    let totalValue = 0;

    filteredCollection.forEach(item => {
      cardsCount += item.quantity + item.quantityFoil;
      // ta sama wycena co łączna wartość kolekcji (bez zwykłych lądów podstawowych)
      totalValue += itemValue(item, settings);
    });

    return { cardsCount, totalValue };
  }, [filteredCollection, settings]);

  const hasActiveFilters = useMemo(() => {
    return Boolean(
      filters.searchQuery ||
      filters.color !== 'ALL' ||
      filters.type !== 'ALL' ||
      filters.rarity !== 'ALL' ||
      filters.binder !== 'ALL' ||
      filters.set !== 'ALL' ||
      filters.language !== 'ALL' ||
      filters.onlyFoil ||
      Boolean(filters.onlyNoPurchasePrice)
    );
  }, [filters]);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  const updateFilters = useCallback((updates: Partial<FilterOptions>) => {
    setFilters(prev => ({ ...prev, ...updates }));
  }, []);

  return {
    filters,
    setFilters,
    updateFilters,
    sets,
    languages,
    viewSets,
    filteredCollection,
    filteredMetrics,
    hasActiveFilters,
    handleResetFilters,
  };
}
