/**
 * Wybór dodatków w zakładce „Top z dodatku”: kilka wskazanych albo wszystkie wydane od–do.
 * Wspólny plik dla przeglądarki i serwera (rzadkości i limity), bez zależności od interfejsu.
 */
import type { MTGSet } from '../types';

export const TOP_RARITIES = ['mythic', 'rare', 'uncommon', 'common', 'special'] as const;
export type TopRarity = (typeof TOP_RARITIES)[number];

/** „Bonus” (np. Power Nine w Vintage Masters) pokazujemy razem ze „Special”. */
export function topRarityOf(rarity: unknown): TopRarity | null {
  if (rarity === 'bonus') return 'special';
  return (TOP_RARITIES as readonly unknown[]).includes(rarity) ? (rarity as TopRarity) : null;
}

export const MAX_TOP_LIMIT = 100;
export const TOP_LIMITS = [5, 10, 20, 50, 100];
export const clampTopLimit = (value: unknown, fallback = 5): number => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_TOP_LIMIT) : fallback;
};

/** Grupy rodzajów dodatków, które można włączać i wyłączać w zakresie. */
export const SET_KINDS = ['main', 'masters', 'commander', 'other', 'promo', 'extras'] as const;
export type SetKind = (typeof SET_KINDS)[number];

const KIND_BY_TYPE: Record<string, SetKind> = {
  expansion: 'main',
  core: 'main',
  masters: 'masters',
  draft_innovation: 'masters',
  masterpiece: 'masters',
  eternal: 'masters',
  commander: 'commander',
  promo: 'promo',
  token: 'extras',
  memorabilia: 'extras',
  minigame: 'extras'
};
/** Nieznany rodzaj (nowy w Scryfall) trafia do „Zestawy i inne”, więc nie znika z listy. */
export const kindOf = (set: Pick<MTGSet, 'set_type'>): SetKind => KIND_BY_TYPE[set.set_type] || 'other';

export type SelectionMode = 'picked' | 'range';

export interface SetSelection {
  mode: SelectionMode;
  /** Kody wskazanych dodatków (tryb „Wybrane dodatki”). */
  picked: string[];
  /** Kody dodatków na końcach zakresu; kolejność nie ma znaczenia. */
  from: string;
  to: string;
  kinds: SetKind[];
  /** Dodatki ręcznie pominięte w zakresie. */
  excluded: string[];
  limit: number;
}

/** Promki powtarzają karty z dodatków w droższych wersjach, więc na start są wyłączone razem z tokenami. */
export const DEFAULT_KINDS: SetKind[] = SET_KINDS.filter((k) => k !== 'extras' && k !== 'promo');

const byRelease = (a: MTGSet, b: MTGSet) => (a.released_at || '').localeCompare(b.released_at || '') || a.name.localeCompare(b.name);

/** Dodatki w kolejności wydania, od najstarszego. */
export const chronological = (sets: MTGSet[]): MTGSet[] => [...sets].sort(byRelease);

/** Główne dodatki już wydane, od najnowszego (szybki wybór i wartości początkowe). */
export function recentMainSets(sets: MTGSet[], today: string, count: number): MTGSet[] {
  return chronological(sets.filter((s) => kindOf(s) === 'main' && s.released_at && s.released_at <= today))
    .reverse()
    .slice(0, count);
}

/**
 * Dodatki wydane między dwoma wskazanymi (włącznie, także te z tego samego dnia, np. talie Commander),
 * chronologicznie. Zamiana „od” i „do” miejscami daje ten sam wynik.
 */
export function setsInRange(sets: MTGSet[], from: string, to: string, kinds: readonly SetKind[]): MTGSet[] {
  const dates = [from, to].map((code) => sets.find((s) => s.code === code)?.released_at || '').sort();
  if (!dates[0]) return [];
  return chronological(sets.filter((s) => s.released_at && s.released_at >= dates[0] && s.released_at <= dates[1] && kinds.includes(kindOf(s))));
}

/** Dodatki, z których liczymy ranking. */
export function selectedSets(sets: MTGSet[], sel: SetSelection): MTGSet[] {
  if (sel.mode === 'range') {
    const skip = new Set(sel.excluded);
    return setsInRange(sets, sel.from, sel.to, sel.kinds).filter((s) => !skip.has(s.code));
  }
  const wanted = new Set(sel.picked);
  return chronological(sets.filter((s) => wanted.has(s.code)));
}

/** Zapisany wybór sprowadzony do poprawnego: nieznane dodatki znikają, puste pola dostają najnowsze dodatki. */
export function normalizeSelection(saved: unknown, sets: MTGSet[], today: string): SetSelection {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof SetSelection, unknown>>;
  const known = new Set(sets.map((x) => x.code));
  const codes = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((c): c is string => known.has(c)))] : []);
  const recent = recentMainSets(sets, today, 4).map((x) => x.code);
  const code = (v: unknown, fallback: string) => (typeof v === 'string' && known.has(v) ? v : fallback);
  return {
    mode: s.mode === 'range' ? 'range' : 'picked',
    picked: Array.isArray(s.picked) ? codes(s.picked) : recent.slice(0, 1),
    from: code(s.from, recent[recent.length - 1] || ''),
    to: code(s.to, recent[0] || ''),
    kinds: Array.isArray(s.kinds) ? SET_KINDS.filter((k) => (s.kinds as unknown[]).includes(k)) : DEFAULT_KINDS,
    excluded: codes(s.excluded),
    limit: clampTopLimit(s.limit)
  };
}

/**
 * Lista do wyszukiwarki dodatków, od najnowszych. Bez wpisanej frazy tokeny i art series są ukryte
 * (jest ich kilkaset), a po wpisaniu pojawiają się na końcu wyników.
 */
export function searchSets(sets: MTGSet[], term: string): MTGSet[] {
  const q = term.trim().toLowerCase();
  const newest = chronological(sets).reverse();
  if (!q) return newest.filter((s) => kindOf(s) !== 'extras');
  // Dokładny kod, potem nazwy zaczynające się od frazy; w każdej grupie dodatki główne przed resztą
  const score = (s: MTGSet) =>
    (s.code.toLowerCase() === q ? 0 : s.name.toLowerCase().startsWith(q) ? 10 : 20) +
    (kindOf(s) === 'extras' ? 100 : kindOf(s) === 'promo' ? 5 : kindOf(s) === 'main' ? 0 : 1);
  return newest
    .filter((s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q) || (s.released_at || '').startsWith(q))
    .sort((a, b) => score(a) - score(b));
}

/** Zakres od pierwszego głównego dodatku z ostatnich `years` lat (null = od początku Magica) do najnowszego. */
export function recentRange(sets: MTGSet[], today: string, years: number | null): { from: string; to: string } | null {
  const main = recentMainSets(sets, today, Infinity);
  if (!main.length) return null;
  const since = years === null ? '' : `${Number(today.slice(0, 4)) - years}${today.slice(4)}`;
  const inside = main.filter((s) => (s.released_at || '') >= since);
  return { from: (inside[inside.length - 1] || main[0]).code, to: main[0].code };
}
