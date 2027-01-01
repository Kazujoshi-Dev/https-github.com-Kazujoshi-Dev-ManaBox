/**
 * Synergia kart w talii na podstawie wskaźnika „lift” z EDHREC: ile razy częściej dwie karty są grane
 * razem, niż wynikałoby to z ich popularności (1 = przypadek, 1,5 = wyraźne powiązanie).
 * Wynik karty to liczba mocnych powiązań z resztą talii. Bez zależności od przeglądarki i bazy.
 */
import { cardNameKey } from './cardAvailability';

/** Od tej wartości „lift” dwie karty uznajemy za mocno powiązane. */
export const STRONG_LIFT = 1.5;
/** Przy mniejszej liczbie talii z kartą powiązania bywają przypadkowe, więc karty nie oceniamy. */
export const MIN_DECKS = 500;

export interface CardLinks {
  /** Klucz karty (cardNameKey) → lift. Tylko karty z list na stronie EDHREC. */
  links: Record<string, number>;
  numDecks: number;
}
/** Dane kart talii: null albo brak wpisu = EDHREC nie zna karty. */
export type LinkData = Map<string, CardLinks | null>;

export interface CardSynergy {
  name: string;
  /** Z iloma innymi kartami talii jest mocno powiązana. */
  strong: number;
  /** Z iloma kartami ją porównaliśmy. */
  compared: number;
  /** Najmocniej powiązane karty z talii. */
  best: string[];
  /** Czy danych wystarcza do oceny. */
  enough: boolean;
}

/** Powiązanie dwóch kart: EDHREC pokazuje na stronie karty tylko część par, więc sprawdzamy obie strony. */
function liftOf(a: string, b: string, data: LinkData): number {
  return Math.max(data.get(a)?.links[b] ?? 0, data.get(b)?.links[a] ?? 0);
}

export function analyzeDeckLinks(names: string[], data: LinkData): CardSynergy[] {
  const cards = names.map((name) => ({ name, key: cardNameKey(name) }));
  const known = cards.filter((c) => data.get(c.key));
  return cards.map(({ name, key }) => {
    const partners = known
      .filter((o) => o.key !== key)
      .map((o) => ({ name: o.name, lift: liftOf(key, o.key, data) }));
    const strong = partners.filter((p) => p.lift >= STRONG_LIFT).sort((a, b) => b.lift - a.lift);
    return {
      name,
      strong: strong.length,
      compared: partners.length,
      best: strong.slice(0, 3).map((p) => p.name),
      enough: (data.get(key)?.numDecks ?? 0) >= MIN_DECKS
    };
  });
}

/** Ile mocnych powiązań z talią mają karty spoza niej (według danych kart z talii). */
export function candidateLinks(deck: string[], candidates: string[], data: LinkData): Array<{ name: string; strong: number }> {
  const keys = deck.map(cardNameKey);
  return candidates.map((name) => {
    const key = cardNameKey(name);
    return { name, strong: keys.filter((k) => k !== key && (data.get(k)?.links[key] ?? 0) >= STRONG_LIFT).length };
  });
}
