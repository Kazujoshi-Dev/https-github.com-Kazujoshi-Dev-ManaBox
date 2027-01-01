/**
 * Zalecana liczba Lands według wzoru Franka Karstena („How Many Lands Do You Need in Your Deck?
 * An Updated Analysis”), razem z poprawką na tanią rampę i dobieranie:
 *
 *   99 kart: 31,42 + 3,13 × średni koszt − 0,28 × (tanie karty rampy i dobierania)
 *   60 kart: 19,59 + 1,90 × średni koszt − 0,28 × (jw.)
 *
 * „Tania” karta kosztuje najwyżej 2 many. Karty za 3 many (np. Cultivate) liczymy za pół: to nasze
 * rozszerzenie wzoru. Droższe pomijamy, bo nie pomagają zagrać pierwszych Lands na czas.
 * Karty dwustronne z Land na odwrocie zastępują część Land (0,38, a mythic 0,74).
 */
import type { ScryfallCard } from '../../types';
import { DRAW_PATTERNS, MANA_ABILITY, RAMP_PATTERNS, cardText, hasLandBack, isLand } from './cardRoles';

/** Biblioteka talii Commander: 100 kart bez dowódcy. */
export const COMMANDER_LIBRARY_SIZE = 99;

const HELPER_VALUE = 0.28;
const MID_COST_WEIGHT = 0.5;
/** Typowa liczba tanich kart rampy i dobierania: tyle zakładamy dla jeszcze pustej talii Commander. */
const PLANNED_HELPERS = 11;
/** Średni koszt zakładany, dopóki w talii jest za mało kart, żeby go policzyć. */
const PLANNED_AVG_MV = 2.8;
const MIN_SPELLS_FOR_AVG = 10;

const SEARCH_LAND = /\bsearch your library for [^.]*?\b(?:land|forest|plains|island|swamp|mountain)\b/;
const EXTRA_MANA_PATTERNS = [
  /\badds? (?:an additional|x mana|that much)\b/, // Wild Growth, Sanctum Weaver
  /\buntap (?:another )?target (?:land|forest|island|swamp|mountain|plains)\b/, // Arbor Elf
  /^(?:when [^.]* enters, )?create (?:a|two|three) treasure tokens?\b/m, // Strike It Rich
];
const CHEAP_CYCLING = /\bcycling \{[^}]+\}(?!\{)/;

/** Czy karta pomaga dojść do Lands albo many: rampa, rytuał, szukanie Land lub dobieranie. */
function isManaHelper(card: ScryfallCard): boolean {
  const text = cardText(card)
    // Treść w nawiasach to przypomnienia zasad (np. Clue albo Treasure), a nie efekt karty
    .replace(/\([^)]*\)/g, ' ')
    // „Whenever an opponent draws a card, …” to warunek, a nie dobieranie
    .replace(/\b(?:when|whenever|if)\b[^.,]*\bdraws?\b[^.,]*,/g, ' ')
    // Karty dobiera przeciwnik
    .replace(/\b(?:target opponent|each opponent|its controller|that player|an opponent) draws?\b/g, ' ');
  return (
    MANA_ABILITY.test(text) ||
    SEARCH_LAND.test(text) ||
    EXTRA_MANA_PATTERNS.some((r) => r.test(text)) ||
    RAMP_PATTERNS.some((r) => r.test(text)) ||
    DRAW_PATTERNS.some((r) => r.test(text)) ||
    CHEAP_CYCLING.test(text)
  );
}

/** Ile karta jest warta przy zmniejszaniu liczby Lands: 1 (koszt do 2), 0,5 (koszt 3) albo 0. */
export function landHelperWeight(card: ScryfallCard): number {
  const mv = card.cmc || 0;
  if (isLand(card) || mv > 3 || !isManaHelper(card)) return 0;
  return mv <= 2 ? 1 : MID_COST_WEIGHT;
}

/** Część Land, którą zastępuje karta dwustronna z Land na odwrocie. */
function backLandValue(card: ScryfallCard): number {
  if (!hasLandBack(card)) return 0;
  return card.rarity === 'mythic' ? 0.74 : 0.38;
}

export interface LandRecommendation {
  /** Zalecana liczba prawdziwych Lands. */
  lands: number;
  /** Liczba Lands z samego średniego kosztu. */
  base: number;
  /** O ile mniej Lands dzięki rampie i dobieraniu (także jeszcze niedodanym, gdy talia jest niepełna). */
  helperCut: number;
  /** O ile mniej Lands dzięki kartom dwustronnym z Land na odwrocie. */
  mdfcCut: number;
  /** Rampa i dobieranie o koszcie do 2. */
  cheap: ScryfallCard[];
  /** Rampa i dobieranie o koszcie 3 (liczone za pół). */
  mid: ScryfallCard[];
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * @param library karty talii bez dowódcy i sideboardu (każda kopia osobno)
 * @param targetSize docelowa liczba kart w bibliotece (99 dla Commandera)
 */
export function recommendLands(library: ScryfallCard[], targetSize: number): LandRecommendation | null {
  const big = targetSize >= 89;
  const constructed = targetSize >= 54 && targetSize <= 70;
  const limited = targetSize >= 38 && targetSize <= 45;
  if (!big && !constructed && !limited) return null;

  const spells = library.filter((c) => !isLand(c));
  const weights = spells.map(landHelperWeight);
  const cheap = spells.filter((_, i) => weights[i] === 1);
  const mid = spells.filter((_, i) => weights[i] === MID_COST_WEIGHT);
  if (limited) return { lands: 17, base: 17, helperCut: 0, mdfcCut: 0, cheap, mid };

  const avgMv =
    spells.length >= MIN_SPELLS_FOR_AVG ? spells.reduce((s, c) => s + (c.cmc || 0), 0) / spells.length : PLANNED_AVG_MV;
  const base = big ? 31.42 + 3.13 * avgMv : 19.59 + 1.9 * avgMv;
  // W niepełnej talii Commander wolne miejsca liczymy jak przeciętną talię, żeby cel nie skakał na początku budowy
  const planned = big ? (PLANNED_HELPERS * Math.max(0, targetSize - library.length)) / targetSize : 0;
  const helperCut = HELPER_VALUE * (cheap.length + mid.length * MID_COST_WEIGHT + planned);
  const mdfcCut = spells.reduce((s, c) => s + backLandValue(c), 0);
  const exact = base - helperCut - mdfcCut;
  const lands = Math.round(big ? clamp(exact, 28, 45) : clamp(exact, 16, 28));
  return { lands, base, helperCut, mdfcCut, cheap, mid };
}
