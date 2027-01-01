/**
 * Asystent budowy talii Commander: liczy role kart w talii (Lands, rampa, dobieranie, usuwanie,
 * czyszczenie planszy) i wybiera kolejne karty do dodania z rekomendacji EDHREC oraz z wolnych
 * kart z kolekcji. Wszystko liczone lokalnie, bez płatnych usług.
 */
import type { CollectionItem, DeckItem, ScryfallCard } from '../../types';
import type { EdhrecRecommendation } from '../../services/api';
import type { CardAvailability, OwnedPrinting } from '../../utils/cardAvailability';
import { cardNameKey } from '../../utils/cardAvailability';
import { cardRoles, frontType } from './cardRoles';
import { COMMANDER_LIBRARY_SIZE, recommendLands } from './landCount';
import { tk } from '../../i18n';
import { ROLES, type AssistantTargets, type Role } from '../../utils/assistantTargets';

export { ROLES, cardRoles, type Role };

export const ROLE_LABELS: Record<Role, string> = {
  lands: 'Lands',
  ramp: tk('Rampa'),
  draw: tk('Dobieranie'),
  removal: tk('Usuwanie'),
  wipe: tk('Czyszczenie planszy'),
};

export const ROLE_HINTS: Record<Role, string> = {
  lands: tk('Lądy, z których płacisz za karty. Cel zależy od średniego kosztu oraz liczby tanich kart rampy i dobierania.'),
  ramp: tk('Karty dające dodatkową manę albo dodatkowe Lands, np. Sol Ring, Cultivate.'),
  draw: tk('Karty, które dobierają lub odkrywają nowe karty.'),
  removal: tk('Karty usuwające jedno zagrożenie: niszczenie, wygnanie, obrażenia, kontrowanie.'),
  wipe: tk('Karty usuwające wiele stworów lub permanentów naraz.'),
};

/** Stałe cele dla 100-kartowej talii Commander (Lands liczymy osobno, patrz landCount.ts). */
const BASE_TARGETS: Omit<Record<Role, number>, 'lands'> = { ramp: 10, draw: 10, removal: 8, wipe: 3 };

export const COMMANDER_DECK_SIZE = 100;

const isBasic = (card: ScryfallCard) => /\bbasic\b/.test(frontType(card)) && /\bland\b/.test(frontType(card));

/** Role z listy EDHREC, gdy nie mamy danych karty. */
function listRoles(list: string): Role[] {
  if (list === 'lands' || list === 'utilitylands') return ['lands'];
  if (list === 'manaartifacts') return ['ramp'];
  return [];
}

export interface RoleStatus {
  role: Role;
  have: number;
  target: number;
  /** Cel wyliczony automatycznie (do porównania z własnym). */
  autoTarget: number;
  /** Cel ustawiony przez gracza. */
  custom: boolean;
}

export interface DeckProgress {
  /** Karty w talii razem z dowódcą (bez sideboardu). */
  size: number;
  full: boolean;
  roles: RoleStatus[];
  /** Brakujący odsetek celu dla roli (0 = cel osiągnięty, 1 = nic z tej roli). */
  need: Record<Role, number>;
}

/** Liczy role w talii i cele dla 100 kart (własne cele gracza mają pierwszeństwo). */
export function deckProgress(deck: DeckItem, overrides: AssistantTargets = deck.assistantTargets || {}): DeckProgress {
  const have: Record<Role, number> = { lands: 0, ramp: 0, draw: 0, removal: 0, wipe: 0 };
  let size = deck.commander ? 1 : 0;
  const library: ScryfallCard[] = [];
  for (const e of deck.cards) {
    if (e.isCommander || e.isSideboard) continue;
    const qty = Math.max(0, e.quantity || 0);
    size += qty;
    const roles = cardRoles(e.card);
    roles.forEach((r) => (have[r] += qty));
    for (let i = 0; i < qty; i++) library.push(e.card);
  }
  const landTarget = recommendLands(library, COMMANDER_LIBRARY_SIZE)!.lands;
  const auto: Record<Role, number> = { lands: landTarget, ...BASE_TARGETS };
  const targets = {} as Record<Role, number>;
  ROLES.forEach((r) => (targets[r] = overrides[r] ?? auto[r]));
  const need = {} as Record<Role, number>;
  ROLES.forEach((r) => (need[r] = targets[r] > 0 ? Math.max(0, targets[r] - have[r]) / targets[r] : 0));
  return {
    size,
    full: size >= COMMANDER_DECK_SIZE,
    roles: ROLES.map((role) => ({ role, have: have[role], target: targets[role], autoTarget: auto[role], custom: overrides[role] != null })),
    need,
  };
}

export interface AssistantPick {
  name: string;
  card: ScryfallCard | null;
  roles: Role[];
  /** Odsetek talii z tym dowódcą grających kartę (tylko dla rekomendacji EDHREC). */
  inclusion: number | null;
  free: number;
  rec: EdhrecRecommendation;
}

interface PickOptions {
  deck: DeckItem;
  progress: DeckProgress;
  recommendations: EdhrecRecommendation[];
  availability: Map<string, CardAvailability>;
  /** Talia tylko z kolekcji: proponujemy wyłącznie wolne karty. */
  collectionOnly: boolean;
  preferFree: boolean;
  limit: number;
}

const ROLE_WEIGHT = 35;

function deckNameSet(deck: DeckItem): Set<string> {
  const s = new Set<string>();
  deck.cards.forEach((e) => s.add(cardNameKey(e.card.name)));
  if (deck.commander) s.add(cardNameKey(deck.commander.name));
  return s;
}

/** Następne karty z EDHREC: popularność + synergia + uzupełnianie brakujących ról + wolne egzemplarze. */
export function nextPicks({ deck, progress, recommendations, availability, collectionOnly, preferFree, limit }: PickOptions): AssistantPick[] {
  if (progress.full) return [];
  const inDeck = deckNameSet(deck);
  const landsFull = progress.need.lands === 0;
  const scored: Array<AssistantPick & { score: number }> = [];
  for (const rec of recommendations) {
    const key = cardNameKey(rec.name);
    if (inDeck.has(key)) continue;
    if (rec.card && isBasic(rec.card)) continue;
    const free = availability.get(key)?.free || 0;
    if (collectionOnly && free === 0) continue;
    const roles = rec.card ? cardRoles(rec.card) : listRoles(rec.list);
    if (landsFull && roles.includes('lands')) continue;
    const roleBonus = roles.reduce((s, r) => s + progress.need[r] * ROLE_WEIGHT, 0);
    const score = rec.inclusion * 100 + Math.max(0, rec.synergy) * 40 + roleBonus + (preferFree && free > 0 ? 25 : 0);
    scored.push({ name: rec.name, card: rec.card, roles, inclusion: rec.inclusion, free, rec, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Wolne karty z kolekcji spoza rekomendacji EDHREC, które uzupełniają brakujące role
 * (w kolorach dowódcy i dozwolone w Commanderze), od najpopularniejszych w ogóle (ranking EDHREC).
 */
export function collectionPicks(opts: {
  deck: DeckItem;
  progress: DeckProgress;
  collection: CollectionItem[];
  availability: Map<string, CardAvailability>;
  exclude: Set<string>;
  limit: number;
  /** Najlepszy posiadany egzemplarz każdej karty (wydanie i foil). */
  printings?: Map<string, OwnedPrinting>;
}): AssistantPick[] {
  const { deck, progress, collection, availability, exclude, limit, printings } = opts;
  if (progress.full || !deck.commander) return [];
  const identity = new Set(deck.commander.color_identity || []);
  const inDeck = deckNameSet(deck);
  const seen = new Set<string>();
  const out: Array<AssistantPick & { rank: number; gain: number }> = [];
  for (const item of collection) {
    const card = item.card;
    if (!card) continue;
    const key = cardNameKey(card.name);
    if (seen.has(key) || inDeck.has(key) || exclude.has(key)) continue;
    seen.add(key);
    if (isBasic(card)) continue;
    if (card.legalities && card.legalities.commander !== 'legal') continue;
    if (!(card.color_identity || []).every((c) => identity.has(c))) continue;
    const free = availability.get(key)?.free || 0;
    if (free === 0) continue;
    const roles = cardRoles(card);
    const gain = roles.reduce((s, r) => s + progress.need[r], 0);
    if (gain === 0) continue;
    const own = printings?.get(key);
    const shown = own?.card ?? card;
    const rec: EdhrecRecommendation = { name: card.name, inclusion: 0, numDecks: 0, synergy: 0, list: '', card: shown, isFoil: own?.isFoil };
    out.push({ name: card.name, card: shown, roles, inclusion: null, free, rec, rank: card.edhrec_rank ?? Number.MAX_SAFE_INTEGER, gain });
  }
  return out.sort((a, b) => b.gain - a.gain || a.rank - b.rank).slice(0, limit);
}
