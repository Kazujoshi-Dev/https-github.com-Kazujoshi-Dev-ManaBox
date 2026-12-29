import React from 'react';
import { CardCondition, ScryfallCard, AppSettings, CurrencyCode } from '../types';
import { locale } from '../i18n';

export const DEFAULT_SETTINGS: AppSettings = {
  pricingSource: 'CARDMARKET',
  currency: 'PLN',
  eurToPlnRate: 4.31,
  usdToPlnRate: 3.96,
  autoNbpRate: true,
  deckCardPreviewScale: 100,
  collectionRowsPerPage: 12,
  showBinderBadge: true,
  showEdhrecRank: true,
  showPriceTag: true,
  showFoilBadge: true,
};

/** Przelicza kwotę w EUR (np. Cardmarket Trend) na walutę z ustawień. */
export function convertEur(amount: number, settings: AppSettings): number {
  const eurRate = settings.eurToPlnRate > 0 ? settings.eurToPlnRate : 4.31;
  const usdRate = settings.usdToPlnRate > 0 ? settings.usdToPlnRate : 3.96;
  if (settings.currency === 'EUR') return amount;
  if (settings.currency === 'USD') return (amount * eurRate) / usdRate;
  return amount * eurRate;
}

/** Dozwolony zakres korekty ceny sprzedaży względem Cardmarket Trend (w procentach). */
export const SALE_ADJUST_MIN = -90;
export const SALE_ADJUST_MAX = 200;

/** Korekta ceny sprzedaży z ustawień, przycięta do dozwolonego zakresu (0 = bez korekty). */
export function getSaleAdjustPct(settings?: Partial<AppSettings> | null): number {
  const n = Number(settings?.saleTrendAdjustPct);
  if (!Number.isFinite(n) || n === 0) return 0;
  return Math.min(SALE_ADJUST_MAX, Math.max(SALE_ADJUST_MIN, n));
}

/** Korekta w czytelnej postaci, np. „+10%” lub „-5,5%”. */
export function formatSaleAdjustPct(pct: number): string {
  const abs = Math.abs(pct).toLocaleString(locale(), { maximumFractionDigits: 2 });
  return `${pct > 0 ? '+' : '-'}${abs}%`;
}

/**
 * Domyślna cena sprzedaży karty (gdy sprzedawca nie ustawił własnej).
 * Bez korekty to zwykła cena rynkowa; z korektą liczymy ją od Cardmarket Trend (MCM)
 * powiększonego lub pomniejszonego o ustawiony procent.
 */
export function getSaleMarketPrice(card: ScryfallCard, preferFoil: boolean, settings: AppSettings): number {
  const pct = getSaleAdjustPct(settings);
  if (!pct) return getCardPrice(card, preferFoil, settings);
  const trend = getCardPrice(card, preferFoil, { ...settings, pricingSource: 'CARDMARKET' });
  if (!trend) return 0;
  return Math.round(trend * (1 + pct / 100) * 100) / 100;
}

/** Cena ofertowa pozycji: własna cena sprzedawcy albo cena rynkowa z korektą. */
export function getItemSalePrice(
  item: { salePrice?: number | null; card: ScryfallCard },
  preferFoil: boolean,
  settings: AppSettings
): number {
  return item.salePrice !== undefined && item.salePrice !== null ? item.salePrice : getSaleMarketPrice(item.card, preferFoil, settings);
}

export function formatCurrency(
  amount: number | string | null | undefined, 
  currency: CurrencyCode = 'PLN'
): string {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '—';

  return new Intl.NumberFormat(locale(), {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/** Opcja `getCardPrice` do wyceny posiadanych sztuk: bez podstawiania ceny drugiej wersji. */
export const OWNED_COPY = { exactFinish: true } as const;

/** Ceny tylko jednej wersji karty MTG: zwykłej albo foil (foil obejmuje też etched). */
function pricesOfFinish(prices: ScryfallCard['prices'], foil: boolean): ScryfallCard['prices'] {
  return foil
    ? { ...prices, eur: null, usd: null }
    : { ...prices, eur_foil: null, usd_foil: null, usd_etched: null };
}

/**
 * Cena karty w walucie ustawień. Domyślnie, gdy brak ceny wybranej wersji, bierze cenę drugiej
 * (zwykła ↔ foil), co wystarcza do orientacyjnej ceny karty w wyszukiwarce czy talii.
 * `exactFinish: true` (wycena posiadanych sztuk MTG) nigdy nie podstawia ceny drugiej wersji:
 * zwykła karta bez ceny zwykłej ma cenę 0 (brak ceny), a nie cenę foil.
 */
export function getCardPrice(
  card: ScryfallCard,
  preferFoil: boolean = false,
  settingsOrCurrency: AppSettings | CurrencyCode = DEFAULT_SETTINGS,
  options?: { exactFinish?: boolean }
): number {
  if (!card || !card.prices) return 0;
  // Pokémon i Lorcana mają własne znaczenie „foil” (np. reverse holo), więc dotyczy to tylko MTG
  if (options?.exactFinish && (!card.game || card.game === 'mtg')) {
    card = { ...card, prices: pricesOfFinish(card.prices, preferFoil) };
  }

  let settings: AppSettings;
  if (typeof settingsOrCurrency === 'string') {
    settings = {
      ...DEFAULT_SETTINGS,
      currency: settingsOrCurrency
    };
  } else {
    settings = settingsOrCurrency || DEFAULT_SETTINGS;
  }

  const { pricingSource, currency, eurToPlnRate, usdToPlnRate } = settings;

  let basePrice = 0;
  let baseCurrency: 'EUR' | 'USD' = 'EUR';

  if (pricingSource === 'CARDMARKET') {
    if (preferFoil) {
      if (card.prices.eur_foil) {
        basePrice = parseFloat(card.prices.eur_foil) || 0;
        baseCurrency = 'EUR';
      } else if (card.prices.usd_foil) {
        basePrice = parseFloat(card.prices.usd_foil) || 0;
        baseCurrency = 'USD';
      } else if (card.prices.usd_etched) {
        basePrice = parseFloat(card.prices.usd_etched) || 0;
        baseCurrency = 'USD';
      } else if (card.prices.eur) {
        basePrice = parseFloat(card.prices.eur) || 0;
        baseCurrency = 'EUR';
      } else if (card.prices.usd) {
        basePrice = parseFloat(card.prices.usd) || 0;
        baseCurrency = 'USD';
      }
    } else {
      if (card.prices.eur) {
        basePrice = parseFloat(card.prices.eur) || 0;
        baseCurrency = 'EUR';
      } else if (card.prices.usd) {
        basePrice = parseFloat(card.prices.usd) || 0;
        baseCurrency = 'USD';
      } else if (card.prices.eur_foil) {
        basePrice = parseFloat(card.prices.eur_foil) || 0;
        baseCurrency = 'EUR';
      } else if (card.prices.usd_foil) {
        basePrice = parseFloat(card.prices.usd_foil) || 0;
        baseCurrency = 'USD';
      }
    }
  } else {
    // TCGPLAYER
    if (preferFoil) {
      if (card.prices.usd_foil) {
        basePrice = parseFloat(card.prices.usd_foil) || 0;
        baseCurrency = 'USD';
      } else if (card.prices.eur_foil) {
        basePrice = parseFloat(card.prices.eur_foil) || 0;
        baseCurrency = 'EUR';
      } else if (card.prices.usd_etched) {
        basePrice = parseFloat(card.prices.usd_etched) || 0;
        baseCurrency = 'USD';
      } else if (card.prices.usd) {
        basePrice = parseFloat(card.prices.usd) || 0;
        baseCurrency = 'USD';
      } else if (card.prices.eur) {
        basePrice = parseFloat(card.prices.eur) || 0;
        baseCurrency = 'EUR';
      }
    } else {
      if (card.prices.usd) {
        basePrice = parseFloat(card.prices.usd) || 0;
        baseCurrency = 'USD';
      } else if (card.prices.eur) {
        basePrice = parseFloat(card.prices.eur) || 0;
        baseCurrency = 'EUR';
      } else if (card.prices.usd_foil) {
        basePrice = parseFloat(card.prices.usd_foil) || 0;
        baseCurrency = 'USD';
      } else if (card.prices.eur_foil) {
        basePrice = parseFloat(card.prices.eur_foil) || 0;
        baseCurrency = 'EUR';
      }
    }
  }

  if (basePrice === 0) return 0;

  // Convert base price according to display currency
  const eurRate = eurToPlnRate > 0 ? eurToPlnRate : 4.31;
  const usdRate = usdToPlnRate > 0 ? usdToPlnRate : 3.96;

  if (baseCurrency === 'EUR') {
    if (currency === 'PLN') return basePrice * eurRate;
    if (currency === 'EUR') return basePrice;
    if (currency === 'USD') return (basePrice * eurRate) / usdRate;
  } else {
    // baseCurrency === 'USD'
    if (currency === 'PLN') return basePrice * usdRate;
    if (currency === 'USD') return basePrice;
    if (currency === 'EUR') return (basePrice * usdRate) / eurRate;
  }

  return basePrice;
}

export function getRarityColor(rarity: string): string {
  switch (rarity.toLowerCase()) {
    case 'mythic':
      return 'text-amber-500 bg-amber-500/10 border-amber-500/30';
    case 'rare':
      return 'text-yellow-400 bg-yellow-400/10 border-yellow-400/30';
    case 'uncommon':
      return 'text-slate-300 bg-slate-300/10 border-slate-300/30';
    case 'common':
      return 'text-stone-400 bg-stone-400/10 border-stone-400/30';
    // Disney Lorcana
    case 'super_rare':
      return 'text-amber-300 bg-amber-300/10 border-amber-300/30';
    case 'legendary':
      return 'text-amber-500 bg-amber-500/10 border-amber-500/30';
    case 'enchanted':
    case 'iconic':
    case 'epic':
      return 'text-purple-300 bg-purple-400/10 border-purple-400/30';
    default:
      return 'text-purple-400 bg-purple-400/10 border-purple-400/30';
  }
}

export function getRarityLabel(rarity: string): string {
  switch (rarity.toLowerCase()) {
    case 'mythic': return 'Mythic';
    case 'rare': return 'Rare';
    case 'uncommon': return 'Uncommon';
    case 'common': return 'Common';
    case 'special': return 'Special';
    case 'bonus': return 'Bonus';
    case 'super_rare': return 'Super Rare';
    // pozostałe (np. Pokémon „rare holo v”, „special illustration rare”): każde słowo wielką literą
    default: return rarity ? rarity.replace(/_/g, ' ').replace(/\b\p{L}/gu, (ch) => ch.toUpperCase()) : rarity;
  }
}

export function getConditionLabel(condition: CardCondition): string {
  switch (condition) {
    case 'NM': return 'Near Mint (NM)';
    case 'EX': return 'Excellent (EX)';
    case 'GD': return 'Good (GD)';
    case 'LP': return 'Lightly Played (LP)';
    case 'PL': return 'Played (PL)';
    default: return condition;
  }
}

/**
 * Zastępnik grafiki dla kart Lorcany i Pokémon bez obrazu (np. nowe promki, których TCGdex jeszcze nie ma).
 * Neutralna karta w kolorach aplikacji; rewers MTG byłby tu mylący.
 */
export const CARD_IMAGE_PLACEHOLDER =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 488 680">' +
      '<rect x="4" y="4" width="480" height="672" rx="26" fill="#1c1917" stroke="#44403c" stroke-width="8"/>' +
      '<rect x="164" y="250" width="160" height="180" rx="14" fill="none" stroke="#57534e" stroke-width="10"/>' +
      '<circle cx="214" cy="305" r="16" fill="#57534e"/>' +
      '<path d="M176 415 L230 350 L262 385 L284 362 L312 415 Z" fill="#57534e"/>' +
    '</svg>'
  );

/** Grafika z innego źródła niż Scryfall (Lorcast, TCGdex): nie przechodzi przez nasze proxy Scryfall. */
const isScryfallImage = (uri: string) => /^https:\/\/([a-z0-9-]+\.)*scryfall\.(io|com)\//i.test(uri);

/** Adres grafiki karty. Celowo bez rozmiaru „large”: interfejs nie wczytuje grafik w pełnym rozmiarze. */
export function getCardImageUri(card: ScryfallCard, size: 'small' | 'normal' | 'art_crop' = 'normal'): string {
  if (!card) return 'https://svgs.scryfall.io/card-back.svg';

  if (card.image_uris) {
    if (card.image_uris[size]) return card.image_uris[size]!;
    if (card.image_uris.normal) return card.image_uris.normal;
    if (card.image_uris.small) return card.image_uris.small;
  }

  if (card.card_faces && card.card_faces.length > 0) {
    const face = card.card_faces[0];
    if (face && face.image_uris) {
      return face.image_uris[size] || face.image_uris.normal || face.image_uris.small || '';
    }
  }

  if (card.game && card.game !== 'mtg') return CARD_IMAGE_PLACEHOLDER;
  return 'https://svgs.scryfall.io/card-back.svg';
}

/**
 * Obraz karty po nazwie (API Scryfall, format=image).
 * Idzie przez nasz serwer: Scryfall wymaga nagłówka User-Agent, którego przeglądarka nie może ustawić.
 */
export function scryfallNamedImageUrl(name: string, version: 'small' | 'normal' = 'normal'): string {
  const api = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=${version}`;
  return `/api/scryfall/image-proxy?url=${encodeURIComponent(api)}`;
}

/**
 * Artysta ilustracji, którą zwraca getCardImageUri: przy kartach dwustronnych bez wspólnego
 * obrazu bierzemy artystę pierwszej strony.
 */
export function getCardArtist(card: ScryfallCard | null | undefined): string | undefined {
  if (!card) return undefined;
  const face = card.card_faces?.[0];
  if (!card.image_uris && face?.image_uris) return face.artist || card.artist;
  return card.artist || face?.artist;
}

export function handleCardImageError(e: React.SyntheticEvent<HTMLImageElement, Event>, originalUri: string) {
  const target = e.currentTarget;
  // Lorcast, TCGdex: brak pliku po ich stronie, proxy Scryfall nic tu nie pomoże
  if (originalUri && originalUri.startsWith('http') && !isScryfallImage(originalUri)) {
    if (target.src !== CARD_IMAGE_PLACEHOLDER) target.src = CARD_IMAGE_PLACEHOLDER;
    return;
  }
  if (!target.dataset.proxied && originalUri && originalUri.startsWith('http')) {
    target.dataset.proxied = 'true';
    target.src = `/api/scryfall/image-proxy?url=${encodeURIComponent(originalUri)}`;
  } else {
    target.src = 'https://svgs.scryfall.io/card-back.svg';
  }
}

const KNOWN_EDHREC_RANKS: Record<string, number> = {
  "sol ring": 1,
  "arcane signet": 2,
  "swords to plowshares": 3,
  "command tower": 4,
  "beast within": 7,
  "counterspell": 8,
  "cyclonic rift": 9,
  "cultivate": 11,
  "chaos warp": 12,
  "rhystic study": 14,
  "path to exile": 15,
  "kodama's reach": 18,
  "demonic tutor": 22,
  "heroic intervention": 28,
  "teferi's protection": 31,
  "esper sentinel": 42,
  "lightning bolt": 64,
  "the one ring": 124,
  "animar, soul of elements": 2371,
  "pestermite": 10922,
};

export function getCardEdhrecRank(card?: ScryfallCard | null): number | null {
  // Ranking EDHREC dotyczy tylko Magic: The Gathering (format Commander)
  if (!card || (card.game && card.game !== 'mtg')) return null;
  if (card.edhrec_rank !== undefined && card.edhrec_rank !== null) {
    const num = typeof card.edhrec_rank === 'number' ? card.edhrec_rank : parseInt(String(card.edhrec_rank), 10);
    if (!isNaN(num) && num > 0) return num;
  }
  const cleanName = (card.name || '').toLowerCase().trim();
  if (KNOWN_EDHREC_RANKS[cleanName]) {
    return KNOWN_EDHREC_RANKS[cleanName];
  }
  return null;
}



/**
 * Strona karty na Cardmarket (MCM). Scryfall podaje link do konkretnego wydania;
 * bez niego (np. stara karta zapisana w kolekcji) szukamy karty po nazwie.
 * Karty istniejące tylko w grach cyfrowych nie mają strony na Cardmarket (null).
 */
export function getCardmarketUrl(card: Pick<ScryfallCard, 'name' | 'purchase_uris' | 'digital' | 'games' | 'game'> | null | undefined): string | null {
  if (!card?.name) return null;
  // Disney Lorcana i Pokémon: wyszukiwarka Cardmarket w kategorii gry (API nie podają bezpośrednich linków)
  if (card.game === 'lorcana') {
    return `https://www.cardmarket.com/en/Lorcana/Products/Search?searchString=${encodeURIComponent(card.name.split(' - ')[0])}`;
  }
  if (card.game === 'pokemon') {
    return `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${encodeURIComponent(card.name)}`;
  }
  const direct = card.purchase_uris?.cardmarket;
  if (direct) {
    try {
      const url = new URL(direct);
      // Bez parametrów śledzących Scryfall
      [...url.searchParams.keys()].filter((k) => k.startsWith('utm_')).forEach((k) => url.searchParams.delete(k));
      return url.toString();
    } catch {
      return direct;
    }
  }
  const digitalOnly = card.digital || (Array.isArray(card.games) && card.games.length > 0 && !card.games.includes('paper'));
  if (digitalOnly) return null;
  return `https://www.cardmarket.com/en/Magic/Products/Search?searchString=${encodeURIComponent(card.name.split(' // ')[0])}`;
}

/** Język karty w kolekcji na podstawie wydania Scryfall (np. "ja" → JP). */
export function langFromCard(card: { lang?: string } | null | undefined): import('../types').CardLanguage {
  const map: Record<string, import('../types').CardLanguage> = { en: 'EN', ja: 'JP', de: 'DE', fr: 'FR', it: 'IT', es: 'ES', pl: 'PL', ph: 'PH' };
  const l = (card?.lang || 'en').toLowerCase();
  return map[l] || 'OTHER';
}
