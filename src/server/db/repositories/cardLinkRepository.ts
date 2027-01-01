import { withDb } from '../storage';
import { cardNameKey } from '../../../utils/cardAvailability';
import type { CardLinks, LinkData } from '../../../utils/deckSynergy';

const DAY_MS = 24 * 60 * 60 * 1000;
const FRESH_DAYS = 30;
/** Kart, których EDHREC nie znał, szukamy ponownie szybciej (np. nowości). */
const MISSING_FRESH_DAYS = 7;
const PURGE_DAYS = 120;

// Bez bazy (lokalne uruchomienie) dane są tylko w pamięci
const MEMORY_MAX = 500;
const memory = new Map<string, { data: CardLinks | null; at: number }>();

/** Które karty mają aktualne dane (także „EDHREC nie zna tej karty”). */
export async function getFreshCardLinkKeys(keys: string[]): Promise<Set<string>> {
  return withDb(
    async (p) => {
      const res = await p.query(
        `SELECT card_key FROM edhrec_card_links
          WHERE card_key = ANY($1)
            AND fetched_at > NOW() - (CASE WHEN links IS NULL THEN $3::int ELSE $2::int END) * INTERVAL '1 day'`,
        [keys, FRESH_DAYS, MISSING_FRESH_DAYS]
      );
      return new Set<string>(res.rows.map((r: any) => r.card_key));
    },
    () =>
      new Set(
        keys.filter((k) => {
          const hit = memory.get(k);
          return hit && Date.now() - hit.at < (hit.data ? FRESH_DAYS : MISSING_FRESH_DAYS) * DAY_MS;
        })
      )
  );
}

export async function getCardLinks(names: string[]): Promise<LinkData> {
  const keys = [...new Set(names.map(cardNameKey))];
  return withDb(
    async (p) => {
      const res = await p.query('SELECT card_key, links, num_decks FROM edhrec_card_links WHERE card_key = ANY($1)', [keys]);
      return new Map(res.rows.map((r: any) => [r.card_key, r.links ? { links: r.links, numDecks: r.num_decks } : null]));
    },
    () => new Map(keys.map((k) => [k, memory.get(k)?.data ?? null]))
  );
}

export async function saveCardLinks(key: string, data: CardLinks | null): Promise<void> {
  await withDb(
    async (p) => {
      await p.query(
        `INSERT INTO edhrec_card_links (card_key, links, num_decks, fetched_at) VALUES ($1, $2, $3, NOW())
         ON CONFLICT (card_key) DO UPDATE SET links = EXCLUDED.links, num_decks = EXCLUDED.num_decks, fetched_at = NOW()`,
        [key, data ? JSON.stringify(data.links) : null, data?.numDecks ?? 0]
      );
    },
    () => {
      if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value as string);
      memory.set(key, { data, at: Date.now() });
    }
  );
}

export async function purgeOldCardLinks(): Promise<void> {
  await withDb(
    async (p) => {
      await p.query(`DELETE FROM edhrec_card_links WHERE fetched_at < NOW() - $1::int * INTERVAL '1 day'`, [PURGE_DAYS]);
    },
    () => undefined
  );
}
