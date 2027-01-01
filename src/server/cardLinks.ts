/**
 * Powiązania kart z EDHREC (strony kart) do analizy synergii talii.
 *
 * - Każdą kartę pobieramy raz na 30 dni i trzymamy w bazie, wspólnie dla wszystkich graczy.
 * - Brakujące karty trafiają do kolejki (1 zapytanie na sekundę, za zapytaniami o dowódców),
 *   a aplikacja pyta co kilka sekund o postęp. Przerwane pobieranie wznawia się przy kolejnym pytaniu.
 * - Gdy EDHREC przestaje odpowiadać, robimy przerwę, zamiast dalej wysyłać zapytania.
 */
import { cardNameKey } from '../utils/cardAvailability';
import type { CardLinks } from '../utils/deckSynergy';
import { getCardsByNames, isCardDbReady } from './cards/cardStore';
import { getFreshCardLinkKeys, saveCardLinks } from './db/repositories/cardLinkRepository';
import { edhrecSlug, fetchEdhrecPage } from './edhrec';

const MAX_QUEUED = 600;
const RETRY_MS = 10 * 60_000;
const PAUSE_MS = 5 * 60_000;
/** Tyle kolejnych błędów albo nieznanych stron oznacza awarię lub blokadę, a nie pojedyncze braki. */
const MAX_ERRORS = 4;
const MAX_MISSES = 8;
/** Pary spotykane w pojedynczych taliach mają przypadkowy lift. */
const MIN_PAIR_DECKS = 5;

/** Błąd, którego treść pokazujemy graczowi. */
export class EdhrecLinksError extends Error {}

/** Kolejka: klucz karty → nazwa, w kolejności dodania. */
const queued = new Map<string, string>();
/** Karty chwilowo pomijane (błąd pobierania albo nieznana nazwa) → do kiedy. */
const skipUntil = new Map<string, number>();
let pausedUntil = 0;
let errors = 0;
let misses = 0;

export function parseCardLinks(json: any): CardLinks | null {
  const dict = json?.container?.json_dict;
  if (!Array.isArray(dict?.cardlists)) return null;
  const links: Record<string, number> = {};
  for (const list of dict.cardlists) {
    for (const v of Array.isArray(list?.cardviews) ? list.cardviews : []) {
      const lift = Number(v?.lift);
      if (typeof v?.name !== 'string' || !(lift > 0) || !(Number(v.num_decks) >= MIN_PAIR_DECKS)) continue;
      links[cardNameKey(v.name)] = Math.round(lift * 100) / 100;
    }
  }
  return { links, numDecks: Number(dict.card?.num_decks) || 0 };
}

function skip(key: string) {
  if (skipUntil.size > 5000) skipUntil.clear();
  skipUntil.set(key, Date.now() + RETRY_MS);
}

function pause(reason: string) {
  pausedUntil = Date.now() + PAUSE_MS;
  errors = 0;
  misses = 0;
  console.warn(`[Synergia] Przerwa w pobieraniu z EDHREC: ${reason}`);
}

async function load(name: string, key: string): Promise<void> {
  try {
    let json = await fetchEdhrecPage(`cards/${edhrecSlug(name)}`, 'background');
    // Karty dzielone (Fire // Ice) mają w adresie obie nazwy, a dwustronne tylko przednią
    if (!json && name.includes('//')) json = await fetchEdhrecPage(`cards/${edhrecSlug(name.replace('//', ' '))}`, 'background');
    errors = 0;
    misses = json ? 0 : misses + 1;
    if (misses >= MAX_MISSES) return pause('kolejne strony kart nie istnieją');
    await saveCardLinks(key, json && parseCardLinks(json));
  } catch (err: any) {
    skip(key);
    console.warn(`[Synergia] ${key}:`, err?.message || err);
    if (++errors >= MAX_ERRORS) pause('kolejne błędy');
  }
}

let working = false;
/** Pobiera karty po kolei, żeby przerwa zatrzymała też te, które już czekają. */
async function work(): Promise<void> {
  if (working) return;
  working = true;
  for (const [key, name] of queued) {
    if (pausedUntil > Date.now()) queued.clear();
    else await load(name, key);
    queued.delete(key);
  }
  working = false;
}

export interface LinksProgress {
  total: number;
  ready: number;
  /** Szacowany czas do końca w sekundach. */
  eta: number;
}

/** Zleca pobranie brakujących kart i zwraca postęp. */
export async function ensureCardLinks(names: string[]): Promise<LinksProgress> {
  const byKey = new Map(names.map((n) => [cardNameKey(n), n]));
  const fresh = await getFreshCardLinkKeys([...byKey.keys()]);
  const skipped = (k: string) => (skipUntil.get(k) ?? 0) > Date.now();
  const missing = () => [...byKey.keys()].filter((k) => !fresh.has(k) && !skipped(k));
  if (missing().length && pausedUntil > Date.now()) {
    throw new EdhrecLinksError('EDHREC jest chwilowo niedostępny. Spróbuj później.');
  }
  const toQueue = () => missing().filter((k) => !queued.has(k));
  toQueue().filter((k) => !edhrecSlug(k)).forEach(skip);
  if (toQueue().length && isCardDbReady()) {
    // Pytamy tylko o prawdziwe karty
    const asked = toQueue();
    const real = await getCardsByNames(asked);
    asked.filter((k) => !real.has(k)).forEach(skip);
  }
  const add = toQueue();
  if (queued.size + add.length > MAX_QUEUED) {
    throw new EdhrecLinksError('Trwa już analiza wielu talii. Spróbuj za kilka minut.');
  }
  add.forEach((k) => queued.set(k, byKey.get(k)!));
  void work();
  const left = missing().length;
  return { total: byKey.size, ready: byKey.size - left, eta: left ? Math.max(left, queued.size) : 0 };
}
