import { CollectionItem, DeckItem, ScryfallCard, CardCondition, CardLanguage } from '../types';
import { t } from '../i18n';

export interface ParsedCardLine {
  rawLine: string;
  quantity: number;
  name: string;
  set?: string;
  collectorNumber?: string;
  isFoil: boolean;
  isCommander: boolean;
  /** Dokładny print (Scryfall ID), np. z pliku CSV z ManaBox. */
  scryfallId?: string;
  /** Stan i język z pliku (gdy plik je podaje). */
  condition?: CardCondition;
  language?: CardLanguage;
  /** Nazwa i rodzaj klasera z ManaBox („binder”, „deck”, „list”). */
  binder?: string;
  binderType?: string;
}

export interface ParsedTextList {
  commanderLines: ParsedCardLine[];
  deckLines: ParsedCardLine[];
  allLines: ParsedCardLine[];
  totalCardsCount: number;
  invalidLines: string[];
}

export interface ResolvedImportItem {
  parsed: ParsedCardLine;
  card: ScryfallCard | null;
  error?: string;
}

/**
 * Formats a card to the standard string line:
 * e.g. '1x Talisman of Impulse (tdc) 332'
 */
export function formatCardToTxtLine(item: {
  name: string;
  set: string;
  collector_number: string;
  quantity?: number;
  isFoil?: boolean;
  isCommander?: boolean;
}): string {
  const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
  const setCode = (item.set || '').toLowerCase().trim();
  const collNum = (item.collector_number || '').trim();
  const foilTag = item.isFoil ? ' *F*' : '';
  const cmdrTag = item.isCommander ? ' *CMDR*' : '';

  if (setCode && collNum) {
    return `${qty}x ${item.name} (${setCode}) ${collNum}${cmdrTag}${foilTag}`;
  }
  return `${qty}x ${item.name}${cmdrTag}${foilTag}`;
}

/**
 * Oznaczenia foil w liniach list: `*F*`, `*FOIL*`, `[Foil]`, `(Foil)`, `#Foil`, etched z Moxfield
 * (`*E*`, `*ETCHED*`, aplikacja zapisuje je jako foil) oraz osobno stojąca gwiazdka `★`.
 * Gwiazdka przyklejona do numeru karty (np. `123★`) to część numeru kolekcjonerskiego, nie foil.
 */
const FOIL_TAG = /\*F\*|\*FOIL\*|\*E\*|\*ETCHED\*|\[Foil\]|\(Foil\)|\[Etched\]|\(Etched\)|#Foil|(?<!\S)★(?!\S)/i;

/**
 * Parses a single text line into structured card parameters:
 * Handles:
 * - '1x Talisman of Impulse (tdc) 332'
 * - '1x Talisman of Impulse (tdc) 332 *F*'
 * - '1 Talisman of Impulse (tdc) 332'
 * - '1x Sol Ring'
 * - '4 Counterspell'
 */
export function parseTxtCardLine(line: string): ParsedCardLine | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) {
    return null;
  }

  // Detect foil and commander indicators
  const isFoil = FOIL_TAG.test(trimmed);
  const isCommander = /\*CMDR\*|\*COMMANDER\*|\[Commander\]|\(Commander\)/i.test(trimmed);

  // Clean tags before regex matching
  const cleanLine = trimmed
    .replace(new RegExp(FOIL_TAG.source, 'gi'), ' ')
    .replace(/\*CMDR\*|\*COMMANDER\*|\[Commander\]|\(Commander\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Pattern with set and collector number:
  // e.g. "1x Talisman of Impulse (tdc) 332", "1 Talisman of Impulse (tdc) 332", or "Talisman of Impulse (tdc) 332"
  const withSetRegex = /^(\d+)?x?\s*(.+?)\s+\(([a-zA-Z0-9]{2,6})\)\s+([a-zA-Z0-9\-_★\/]+)$/;
  const withSetMatch = cleanLine.match(withSetRegex);

  if (withSetMatch) {
    const qty = withSetMatch[1] ? parseInt(withSetMatch[1], 10) : 1;
    return {
      rawLine: trimmed,
      quantity: Math.max(1, qty),
      name: withSetMatch[2].trim(),
      set: withSetMatch[3].toLowerCase().trim(),
      collectorNumber: withSetMatch[4].trim(),
      isFoil,
      isCommander,
    };
  }

  // Pattern without collector number (e.g. "1x Sol Ring (c21)" or "1 Sol Ring")
  const setOnlyRegex = /^(\d+)?x?\s*(.+?)\s+\(([a-zA-Z0-9]{2,6})\)$/;
  const setOnlyMatch = cleanLine.match(setOnlyRegex);
  if (setOnlyMatch) {
    const qty = setOnlyMatch[1] ? parseInt(setOnlyMatch[1], 10) : 1;
    return {
      rawLine: trimmed,
      quantity: Math.max(1, qty),
      name: setOnlyMatch[2].trim(),
      set: setOnlyMatch[3].toLowerCase().trim(),
      isFoil,
      isCommander,
    };
  }

  // Simple Name-only pattern (e.g. "1x Sol Ring", "4 Lightning Bolt", or simply "Sol Ring")
  const simpleRegex = /^(\d+)?x?\s*(.+)$/;
  const simpleMatch = cleanLine.match(simpleRegex);
  if (simpleMatch && simpleMatch[2].trim().length > 1) {
    const qty = simpleMatch[1] ? parseInt(simpleMatch[1], 10) : 1;
    return {
      rawLine: trimmed,
      quantity: Math.max(1, qty),
      name: simpleMatch[2].trim(),
      isFoil,
      isCommander,
    };
  }

  return null;
}

/**
 * Parses full deck or collection text content (supporting sections like // Commander)
 */
export function parseTxtDeckOrCollection(text: string): ParsedTextList {
  const lines = text.split(/\r?\n/);
  const commanderLines: ParsedCardLine[] = [];
  const deckLines: ParsedCardLine[] = [];
  const allLines: ParsedCardLine[] = [];
  const invalidLines: string[] = [];

  let currentSection: 'commander' | 'deck' = 'deck';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Detect section headers (e.g. "// Commander", "// General", "// Sideboard", "// Main")
    if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
      const lower = trimmed.toLowerCase();
      if (lower.includes('commander') || lower.includes('general') || lower.includes('dowódca')) {
        currentSection = 'commander';
      } else if (lower.includes('deck') || lower.includes('main') || lower.includes('karty') || lower.includes('talia')) {
        currentSection = 'deck';
      }
      continue;
    }

    // Nagłówki listy z MTG Arena („Commander”, „Deck”, „Sideboard”, „About”, „Name …”)
    if (/^(commander|deck|sideboard|companion|maybeboard|about)$/i.test(trimmed) || /^name\s+\S/i.test(trimmed)) {
      const lower = trimmed.toLowerCase();
      if (lower === 'commander') currentSection = 'commander';
      else if (lower === 'deck' || lower === 'sideboard' || lower === 'companion' || lower === 'maybeboard') currentSection = 'deck';
      continue;
    }

    const parsed = parseTxtCardLine(rawLine);
    if (!parsed) {
      invalidLines.push(rawLine);
      continue;
    }

    if (parsed.isCommander || currentSection === 'commander') {
      parsed.isCommander = true;
      commanderLines.push(parsed);
    } else {
      deckLines.push(parsed);
    }
    allLines.push(parsed);
  }

  const totalCardsCount = allLines.reduce((acc, item) => acc + item.quantity, 0);

  return {
    commanderLines,
    deckLines,
    allLines,
    totalCardsCount,
    invalidLines,
  };
}

type CollectionIdentifier =
  | { id: string }
  | { set: string; collector_number: string }
  | { name: string; set: string }
  | { name: string };

const cleanNum = (n: string | undefined) => (n || '').toLowerCase().replace(/^0+/, '');

function identifierOf(p: ParsedCardLine): CollectionIdentifier {
  if (p.scryfallId) return { id: p.scryfallId };
  if (p.set && p.collectorNumber) return { set: p.set.toLowerCase(), collector_number: p.collectorNumber };
  if (p.set && p.name) return { name: p.name, set: p.set.toLowerCase() };
  return { name: p.name };
}

const identKey = (i: CollectionIdentifier) => JSON.stringify(i).toLowerCase();

/** Indeks znalezionych kart: po id, secie i numerze, nazwie z setem i samej nazwie (pierwsza karta wygrywa). */
class CardPool {
  private byId = new Map<string, ScryfallCard>();
  private bySetNum = new Map<string, ScryfallCard>();
  private byNameSet = new Map<string, ScryfallCard>();
  private byName = new Map<string, ScryfallCard>();

  add(cards: ScryfallCard[]) {
    const setIfMissing = (m: Map<string, ScryfallCard>, k: string, c: ScryfallCard) => {
      if (!m.has(k)) m.set(k, c);
    };
    for (const c of cards) {
      if (!c) continue;
      if (c.id) setIfMissing(this.byId, c.id.toLowerCase(), c);
      const set = (c.set || '').toLowerCase();
      if (set && c.collector_number) setIfMissing(this.bySetNum, `${set}|${cleanNum(c.collector_number)}`, c);
      const full = (c.name || '').toLowerCase();
      if (!full) continue;
      const names = full.includes(' // ') ? [full, full.split(' // ')[0]] : [full];
      for (const n of names) {
        setIfMissing(this.byName, n, c);
        if (set) setIfMissing(this.byNameSet, `${n}|${set}`, c);
      }
    }
  }

  match(p: ParsedCardLine): ScryfallCard | undefined {
    const set = (p.set || '').toLowerCase();
    const name = p.name.toLowerCase();
    // 0: dokładny print (Scryfall ID)
    if (p.scryfallId) {
      const hit = this.byId.get(p.scryfallId.toLowerCase());
      if (hit) return hit;
    }
    // 1: set + numer kolekcjonerski (bez zer z przodu)
    if (set && p.collectorNumber) {
      const hit = this.bySetNum.get(`${set}|${cleanNum(p.collectorNumber)}`);
      if (hit) return hit;
    }
    if (!name) return undefined;
    // 2: nazwa + set, 3: sama nazwa
    return (set && this.byNameSet.get(`${name}|${set}`)) || this.byName.get(name);
  }
}

/**
 * Resolves an array of parsed card lines with Scryfall via batch /cards/collection API.
 * Do serwera trafiają tylko unikalne identyfikatory (np. ta sama karta w kilku stanach lub klaserach
 * pyta raz), a karty z pliku z Scryfall ID są dopasowywane do dokładnego printu.
 */
export async function resolveCardsFromScryfall(
  parsedLines: ParsedCardLine[],
  onProgress?: (processed: number, total: number, status: string) => void
): Promise<ResolvedImportItem[]> {
  if (parsedLines.length === 0) return [];

  const total = parsedLines.length;
  onProgress?.(0, total, t('Przygotowywanie zapytania do Scryfall...'));

  const pool = new CardPool();

  /** Wysyła unikalne identyfikatory paczkami i dokłada znalezione karty do puli. */
  const fetchIdentifiers = async (idents: CollectionIdentifier[], progressBase: number, progressSpan: number) => {
    const unique = new Map<string, CollectionIdentifier>();
    for (const i of idents) unique.set(identKey(i), i);
    const list = [...unique.values()];
    // Paczki po 500: przy dużych importach widać postęp, a pojedyncze zapytanie nie trwa długo
    const CHUNK = 500;
    for (let start = 0; start < list.length; start += CHUNK) {
      const done = progressBase + Math.round((start / list.length) * progressSpan);
      onProgress?.(done, total, t('Dopasowywanie kart: {n} z {total}', { n: done, total }));
      try {
        const res = await fetch('/api/scryfall/collection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifiers: list.slice(start, start + CHUNK) }),
        });
        if (res.status === 429) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error ? t(data.error) : t('Za dużo importów w krótkim czasie. Spróbuj za kilka minut.'));
        }
        if (res.ok) {
          const data = await res.json();
          pool.add(Array.isArray(data.data) ? data.data : []);
        }
      } catch (err: any) {
        if (/Spróbuj|limit|Za dużo|Try|Too many/i.test(String(err?.message))) throw err;
        console.error('Błąd pobierania zbiorczego ze Scryfall:', err);
      }
    }
  };

  await fetchIdentifiers(parsedLines.map(identifierOf), 0, total);
  const resolvedItems: ResolvedImportItem[] = parsedLines.map((p) => {
    const card = pool.match(p);
    return { parsed: p, card: card || null, error: card ? undefined : t('Nie znaleziono w Scryfall') };
  });

  // Nieznane Scryfall ID (np. print usunięty ze Scryfall): druga próba po secie i numerze
  const missingById = resolvedItems.filter((r) => !r.card && r.parsed.scryfallId && r.parsed.set && r.parsed.collectorNumber);
  if (missingById.length > 0) {
    await fetchIdentifiers(
      missingById.map((r) => ({ set: r.parsed.set!.toLowerCase(), collector_number: r.parsed.collectorNumber! })),
      total - missingById.length,
      missingById.length
    );
    for (const item of missingById) {
      const card = pool.match({ ...item.parsed, scryfallId: undefined });
      if (card) {
        item.card = card;
        item.error = undefined;
      }
    }
  }

  // Fallback for any cards not found in batch collection: try fuzzy named lookup
  const missingItems = resolvedItems.filter((r) => !r.card && r.parsed.name);
  if (missingItems.length > 0) {
    onProgress?.(
      total - missingItems.length,
      total,
      t('Wyszukiwanie uzupełniające dla {n} kart...', { n: missingItems.length })
    );

    // Ta sama nazwa i set szukane raz
    const fuzzyCache = new Map<string, ScryfallCard | null>();
    for (let i = 0; i < missingItems.length; i++) {
      const item = missingItems[i];
      if (i % 5 === 0) {
        onProgress?.(
          total - missingItems.length + i,
          total,
          t('Wyszukiwanie uzupełniające: {n} z {total} kart', { n: i, total: missingItems.length })
        );
      }
      const cacheKey = `${item.parsed.name.toLowerCase()}|${item.parsed.set || ''}`;
      if (!fuzzyCache.has(cacheKey)) {
        let found: ScryfallCard | null = null;
        try {
          const queryUrl = item.parsed.set
            ? `/api/scryfall/named?fuzzy=${encodeURIComponent(item.parsed.name)}&set=${encodeURIComponent(item.parsed.set)}`
            : `/api/scryfall/named?fuzzy=${encodeURIComponent(item.parsed.name)}`;

          const fuzzyRes = await fetch(queryUrl);
          if (fuzzyRes.ok) {
            found = await fuzzyRes.json();
          } else if (item.parsed.set) {
            // Fallback without set
            const nameOnlyRes = await fetch(`/api/scryfall/named?fuzzy=${encodeURIComponent(item.parsed.name)}`);
            if (nameOnlyRes.ok) found = await nameOnlyRes.json();
          }
        } catch (_) {}
        fuzzyCache.set(cacheKey, found);
      }
      const card = fuzzyCache.get(cacheKey);
      if (card) {
        item.card = card;
        item.error = undefined;
      }
    }
  }

  onProgress?.(total, total, t('Gotowe'));
  return resolvedItems;
}

/**
 * Exports entire collection to .txt file content in format:
 * '1x Talisman of Impulse (tdc) 332'
 */
export function exportCollectionToTxt(collection: CollectionItem[]): string {
  const header = [
    `// ==========================================`,
    `// ${t('Mana Screw - Kolekcja Kart Magic: The Gathering')}`,
    `// ${t('Liczba pozycji:')} ${collection.length}`,
    `// ${t('Wygenerowano:')} ${new Date().toISOString().slice(0, 10)}`,
    `// ${t('Format: [ilość]x [nazwa] ([kod_dodatku]) [numer_karty]')}`,
    `// ==========================================`,
    ``,
  ].join('\n');

  const lines: string[] = [];

  for (const item of collection) {
    if (item.quantity > 0) {
      lines.push(
        formatCardToTxtLine({
          name: item.card.name,
          set: item.card.set,
          collector_number: item.card.collector_number,
          quantity: item.quantity,
          isFoil: false,
        })
      );
    }
    if (item.quantityFoil > 0) {
      lines.push(
        formatCardToTxtLine({
          name: item.card.name,
          set: item.card.set,
          collector_number: item.card.collector_number,
          quantity: item.quantityFoil,
          isFoil: true,
        })
      );
    }
    if (item.quantity === 0 && item.quantityFoil === 0) {
      lines.push(
        formatCardToTxtLine({
          name: item.card.name,
          set: item.card.set,
          collector_number: item.card.collector_number,
          quantity: 1,
          isFoil: false,
        })
      );
    }
  }

  return header + lines.join('\n');
}

/**
 * Exports an EDH Commander deck to .txt file content in format:
 * '1x Talisman of Impulse (tdc) 332'
 */
export function exportDeckToTxt(deck: DeckItem): string {
  const header = [
    `// ==========================================`,
    `// ${t('Talia:')} ${deck.name}`,
    `// Format: ${deck.format || 'EDH Commander'}`,
    `// ${t('Wygenerowano:')} ${new Date().toISOString().slice(0, 10)}`,
    `// ${t('Format: [ilość]x [nazwa] ([kod_dodatku]) [numer_karty]')}`,
    `// ==========================================`,
    ``,
  ];

  const lines: string[] = [...header];

  // Commander section
  if (deck.commander) {
    lines.push(`// Commander`);
    lines.push(
      formatCardToTxtLine({
        name: deck.commander.name,
        set: deck.commander.set,
        collector_number: deck.commander.collector_number,
        quantity: 1,
        isFoil: Boolean(deck.commanderIsFoil),
        isCommander: true,
      })
    );
    lines.push(``);
  }

  // Deck cards section
  const count = deck.cards?.reduce((s, c) => s + c.quantity, 0) || 0;
  lines.push(`// Deck (${count} kart)`);
  if (Array.isArray(deck.cards)) {
    for (const entry of deck.cards) {
      lines.push(
        formatCardToTxtLine({
          name: entry.card.name,
          set: entry.card.set,
          collector_number: entry.card.collector_number,
          quantity: entry.quantity,
          isFoil: Boolean(entry.isFoil),
        })
      );
    }
  }

  return lines.join('\n');
}

/**
 * Triggers a browser file download for text content (.txt)
 */
export function downloadTxtFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.txt') ? filename : `${filename}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
