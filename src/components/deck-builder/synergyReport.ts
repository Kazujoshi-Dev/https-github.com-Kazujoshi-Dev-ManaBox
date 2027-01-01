/**
 * Ocena kart talii na podstawie powiązań z EDHREC: które karty słabo łączą się z resztą.
 *
 * Kartę porównujemy z typową kartą tej samej talii, a nie ze stałą normą, bo talie tematyczne
 * mają dużo mocnych powiązań, a talie z uniwersalnych kart niewiele.
 * Rampa, dobieranie, usuwanie i bardzo popularne karty pasują do każdej talii, więc ich
 * „lift” jest bliski 1 i niska synergia nic o nich nie mówi: nie nazywamy ich słabymi.
 */
import type { ScryfallCard } from '../../types';
import type { Role } from '../../utils/assistantTargets';
import type { CardSynergy } from '../../utils/deckSynergy';
import type { EdhrecRecommendation } from '../../services/api';
import { cardNameKey } from '../../utils/cardAvailability';
import { cardRoles, isLand } from './cardRoles';
import { getCardCategory } from './constants';

/** Karta jest słabo powiązana poniżej połowy wyniku typowej karty talii, ale najwyżej poniżej 30% talii. */
const WEAK_SHARE = 0.3;
const WEAK_VS_TYPICAL = 0.5;
/** Najpopularniejsze karty Commandera (ranking EDHREC), np. Lightning Greaves. */
const STAPLE_RANK = 300;
/** Od tej popularności z dowódcą karta z rolą jest normalnym wyborem. */
const USUAL_WITH_COMMANDER = 0.05;
/** Przy mniejszej talii nie ma jeszcze z czym porównywać. */
export const MIN_SYNERGY_CARDS = 20;

export interface SynergyItem {
  card: ScryfallCard;
  synergy: CardSynergy;
  roles: Role[];
}

export interface SynergyReport {
  /** Liczba mocnych powiązań typowej (środkowej) karty talii. */
  typical: number;
  /** Słabo powiązane karty bez wyraźnej roli, od najsłabszej. */
  weak: SynergyItem[];
  /** Słabo powiązane, ale z rolą w talii (rampa, usuwanie…), rzadko grane z tym dowódcą. */
  weakWithRole: SynergyItem[];
  /** Karty najmocniej powiązane z resztą. */
  core: SynergyItem[];
  /** Za mało danych do oceny. */
  unknown: ScryfallCard[];
}

const share = (s: CardSynergy) => (s.compared ? s.strong / s.compared : 0);

/** Karty talii, które oceniamy: każda raz, bez Lands, dowódcy i sideboardu. */
export function synergyCards(entries: Array<{ card: ScryfallCard; quantity: number; isCommander?: boolean; isSideboard?: boolean }>): ScryfallCard[] {
  const byKey = new Map<string, ScryfallCard>();
  for (const e of entries) {
    if (e.isCommander || e.isSideboard || e.quantity <= 0 || isLand(e.card)) continue;
    const key = cardNameKey(e.card.name);
    if (!byKey.has(key)) byKey.set(key, e.card);
  }
  return [...byKey.values()];
}

export function synergyReport(opts: {
  cards: ScryfallCard[];
  synergy: CardSynergy[];
  /** Popularność kart z tym dowódcą (klucz karty → 0..1). */
  inclusion: Map<string, number>;
  /** Karty będące częścią pełnego combo w talii (klucze). */
  inCombo: Set<string>;
}): SynergyReport {
  const { cards, synergy, inclusion, inCombo } = opts;
  const byKey = new Map(cards.map((c) => [cardNameKey(c.name), c]));
  const all: SynergyItem[] = [];
  const unknown: ScryfallCard[] = [];
  for (const s of synergy) {
    const card = byKey.get(cardNameKey(s.name));
    if (!card) continue;
    if (s.enough) all.push({ card, synergy: s, roles: cardRoles(card) });
    else unknown.push(card);
  }
  all.sort((a, b) => share(a.synergy) - share(b.synergy) || a.card.name.localeCompare(b.card.name));
  const middle = all[Math.floor((all.length - 1) / 2)];
  const limit = middle ? Math.min(WEAK_SHARE, share(middle.synergy) * WEAK_VS_TYPICAL) : 0;
  const low = all.filter((i) => {
    const key = cardNameKey(i.card.name);
    return share(i.synergy) < limit && (i.card.edhrec_rank ?? Infinity) > STAPLE_RANK && !inCombo.has(key);
  });
  return {
    typical: middle?.synergy.strong ?? 0,
    weak: low.filter((i) => i.roles.length === 0),
    weakWithRole: low.filter((i) => i.roles.length > 0 && (inclusion.get(cardNameKey(i.card.name)) ?? 0) < USUAL_WITH_COMMANDER),
    core: all.slice(-6).reverse().filter((i) => i.synergy.strong > 0),
    unknown
  };
}

export interface Replacement {
  rec: EdhrecRecommendation;
  strong: number;
}

/**
 * Zamienniki słabych kart: najmocniej powiązane z talią karty tego samego typu i podobnego kosztu
 * spośród granych z tym dowódcą. Każda propozycja najwyżej raz.
 */
export function pickReplacements(
  weak: SynergyItem[],
  candidates: Array<{ name: string; strong: number }>,
  recs: EdhrecRecommendation[],
  allowed: (rec: EdhrecRecommendation) => boolean
): Map<string, Replacement> {
  const byName = new Map(recs.map((r) => [cardNameKey(r.name), r]));
  const pool = candidates
    .map((c) => ({ rec: byName.get(cardNameKey(c.name)), strong: c.strong }))
    .filter((c): c is Replacement => Boolean(c.rec?.card) && !isLand(c.rec!.card!) && allowed(c.rec!))
    .sort((a, b) => b.strong - a.strong || b.rec.inclusion - a.rec.inclusion);
  const used = new Set<Replacement>();
  const out = new Map<string, Replacement>();
  for (const item of weak) {
    const type = getCardCategory(item.card);
    const found = pool.find(
      (c) =>
        !used.has(c) &&
        c.strong > item.synergy.strong * 1.5 &&
        getCardCategory(c.rec.card!) === type &&
        (c.rec.card!.cmc || 0) <= (item.card.cmc || 0) + 1
    );
    if (!found) continue;
    used.add(found);
    out.set(item.card.id, found);
  }
  return out;
}
