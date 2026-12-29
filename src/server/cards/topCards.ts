/**
 * Najdroższe karty z wybranych dodatków (zakładka „Top z dodatku”).
 *
 * - Ceny pochodzą z lokalnej bazy kart (Cardmarket Trend; gdy karta ma tylko cenę foil, liczy się ona).
 * - Każda karta liczy się w dodatku raz, w zwykłym wydaniu: bez tego czołówkę zajmowałyby
 *   kolekcjonerskie wersje tej samej karty. Karta z kilku dodatków może wystąpić w każdym z nich.
 * - Ranking każdego dodatku układamy raz na synchronizację i trzymamy w pamięci (tylko id i cena),
 *   więc zapytanie o całą historię Magica jest równie lekkie jak o jeden dodatek.
 * - Dodatków, których nie ma w lokalnej bazie (np. art series), szukamy w API Scryfall.
 */
import { getPool, isPostgresActive, slowQuery } from '../db/storage';
import { cardDataVersion, getCardsByIds } from './cardStore';
import { MAX_TOP_LIMIT, TOP_RARITIES, topRarityOf, type TopRarity } from '../../utils/setSelection';

interface Ranked {
  id: string;
  price: number;
}
type ByRarity<T> = Record<TopRarity, T[]>;
type SetRanking = ByRarity<Ranked>;

export interface TopCardsResult {
  topCards: ByRarity<any>;
  /** Części danych nie udało się pobrać (np. Scryfall nie odpowiada). */
  incomplete: boolean;
}

export class TopCardsError extends Error {}

const emptyByRarity = <T>(): ByRarity<T> => ({ mythic: [], rare: [], uncommon: [], common: [], special: [] });
const byPrice = (a: Ranked, b: Ranked) => b.price - a.price || (a.id < b.id ? -1 : 1);

let ranking: { version: number; sets: Map<string, SetRanking> } | null = null;
let building: Promise<void> | null = null;

async function buildRanking(): Promise<void> {
  const p = getPool();
  const version = cardDataVersion();
  if (!p || !isPostgresActive() || version === 0) return;
  // Jedno wydanie karty na dodatek: angielskie, z ceną zwykłej wersji, o najniższym numerze.
  // Wszystkie pola z jsonb_to_record, żeby dane karty rozpakować tylko raz.
  const res = await slowQuery(
    p,
    `SELECT DISTINCT ON (c.set_code, COALESCE(c.oracle_id::text, c.name))
            c.id::text AS id, c.set_code, d.rarity, COALESCE(d.prices->>'eur', d.prices->>'eur_foil') AS price
       FROM scryfall_cards c, LATERAL jsonb_to_record(c.data) AS d(rarity text, prices jsonb)
      WHERE NOT c.digital
      ORDER BY c.set_code, COALESCE(c.oracle_id::text, c.name), (c.lang = 'en') DESC,
               (d.prices->>'eur') IS NULL, (d.prices->>'eur_foil') IS NULL,
               COALESCE(substring(c.collector_number from '[0-9]{1,8}')::int, 2147483647), c.collector_number`
  );
  const sets = new Map<string, SetRanking>();
  for (const r of res.rows) {
    let set = sets.get(r.set_code);
    if (!set) sets.set(r.set_code, (set = emptyByRarity<Ranked>()));
    const price = Number(r.price) || 0;
    const rarity = topRarityOf(r.rarity);
    if (price > 0 && rarity) set[rarity].push({ id: r.id, price });
  }
  for (const set of sets.values()) {
    for (const r of TOP_RARITIES) set[r] = set[r].sort(byPrice).slice(0, MAX_TOP_LIMIT);
  }
  ranking = { version, sets };
}

function ensureRanking(): Promise<void> {
  if (ranking && ranking.version === cardDataVersion()) return Promise.resolve();
  building ??= buildRanking().finally(() => { building = null; });
  // Po dobowej synchronizacji: do czasu przeliczenia podajemy poprzedni ranking
  if (ranking) {
    building.catch((err) => console.warn('[Top kart] Przeliczenie nieudane:', err?.message || err));
    return Promise.resolve();
  }
  return building;
}

/** Układa ranking w tle, żeby pierwsza osoba w zakładce nie czekała. */
export const warmUpTopCards = () =>
  ensureRanking().catch((err) => console.warn('[Top kart] Przygotowanie nieudane:', err?.message || err));

type Search = (path: string) => Promise<any>;
const SETS_PER_QUERY = 40; // limit długości zapytania Scryfall
const MAX_SETS_WITHOUT_DB = 40;

const cardPrice = (c: any) => Number(c?.prices?.eur || c?.prices?.eur_foil) || 0;

/** Najdroższe karty dodatków spoza lokalnej bazy. Zapytanie zwraca do 175 najdroższych kart. */
async function searchScryfall(sets: string[], perRarity: boolean, search: Search): Promise<{ cards: any[]; failed: boolean }> {
  const cards: any[] = [];
  let failed = false;
  for (let i = 0; i < sets.length; i += SETS_PER_QUERY) {
    const codes = sets.slice(i, i + SETS_PER_QUERY).map((s) => `e:${s}`).join(' or ');
    for (const rarity of perRarity ? TOP_RARITIES : [null]) {
      const q = `(${codes}) -is:digital${rarity ? ` r:${rarity}` : ''}`;
      try {
        const res = await search(`/cards/search?q=${encodeURIComponent(q)}&unique=cards&order=eur&dir=desc`);
        if (Array.isArray(res?.data)) cards.push(...res.data);
      } catch (err: any) {
        failed = true;
        console.warn('[Top kart] Scryfall:', err?.message || err);
      }
    }
  }
  return { cards, failed };
}

export async function getTopCards(setCodes: string[], limit: number, search: Search): Promise<TopCardsResult> {
  await ensureRanking().catch((err) => console.warn('[Top kart] Ranking niedostępny:', err?.message || err));
  const known = ranking?.sets;
  const missing = setCodes.filter((s) => !known?.has(s));
  if (!known && missing.length > MAX_SETS_WITHOUT_DB) {
    throw new TopCardsError('Baza kart jeszcze się wczytuje. Spróbuj za kilka minut albo wybierz mniej dodatków.');
  }

  const merged = emptyByRarity<Ranked>();
  for (const code of setCodes) {
    const set = known?.get(code);
    if (set) for (const r of TOP_RARITIES) merged[r].push(...set[r].slice(0, limit));
  }

  const external = new Map<string, any>();
  let incomplete = false;
  if (missing.length) {
    const found = await searchScryfall(missing, !known, search);
    incomplete = found.failed;
    for (const card of found.cards) {
      const rarity = topRarityOf(card.rarity);
      if (!rarity || external.has(card.id) || cardPrice(card) <= 0) continue;
      external.set(card.id, card);
      merged[rarity].push({ id: card.id, price: cardPrice(card) });
    }
  }

  for (const r of TOP_RARITIES) merged[r] = merged[r].sort(byPrice).slice(0, limit);
  const localIds = TOP_RARITIES.flatMap((r) => merged[r].map((x) => x.id)).filter((id) => !external.has(id));
  const local = new Map((await getCardsByIds(localIds)).map((c) => [c.id, c]));
  const topCards = emptyByRarity<any>();
  for (const r of TOP_RARITIES) topCards[r] = merged[r].map((x) => external.get(x.id) || local.get(x.id)).filter(Boolean);
  return { topCards, incomplete };
}
