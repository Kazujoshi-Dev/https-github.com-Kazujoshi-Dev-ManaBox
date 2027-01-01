import { CommunityDeckSummary, AdminUser, AdminStats, AdminAuditEntry, AdminActivityStats, SaleFolder, AuthUser, AppSettings, Catalog, CollectionItem, DeckItem, ScryfallCard, WishlistItem, SpellbookFindCombosResponse, SpellbookVariant, RegisteredUserSummary, UserMessage, UserProfile, CitySuggestion, MapCity, WishlistMatches, PriceMoversResponse, MTGSet, TopCardsResponse } from '../types';
import { noteResponseVersion } from '../utils/appVersion';
import { getActiveGame } from '../utils/activeGame';
import { GAME_HEADER } from '../games';
import type { CardSynergy } from '../utils/deckSynergy';
import { t, tServer, tk } from '../i18n';

const TOKEN_KEY = 'mtg_auth_token';
const USER_KEY = 'mtg_auth_user';

export const tokenStorage = {
  getToken: (): string | null => localStorage.getItem(TOKEN_KEY),
  setToken: (token: string): void => localStorage.setItem(TOKEN_KEY, token),
  removeToken: (): void => localStorage.removeItem(TOKEN_KEY),
  getUser: () => {
    try {
      const saved = localStorage.getItem(USER_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  },
  setUser: (user: unknown): void => localStorage.setItem(USER_KEY, JSON.stringify(user)),
  removeUser: (): void => localStorage.removeItem(USER_KEY),
  clear: (): void => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
};

export async function fetchWithAuth(
  url: string,
  options: RequestInit = {},
  onUnauthorized?: () => void
): Promise<Response> {
  const token = tokenStorage.getToken();
  const headers: Record<string, string> = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    // Wybrana gra: kolekcja, klasery, lista życzeń, talie i „Sprzedam” są osobne dla każdej gry
    [GAME_HEADER]: getActiveGame(),
    ...((options.headers as Record<string, string>) || {})
  };

  const response = await fetch(url, { ...options, headers });
  noteResponseVersion(response);
  if (response.status === 401) {
    tokenStorage.clear();
    onUnauthorized?.();
  }
  return response;
}

export const authApi = {
  verifySession: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/auth/me', {}, onUnauthorized),
  logout: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/auth/logout', { method: 'POST' }, onUnauthorized),
  logoutAll: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/auth/logout-all', { method: 'POST' }, onUnauthorized),
  deleteAccount: async (password: string): Promise<void> => {
    const res = await fetchWithAuth('/api/auth/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, confirm: 'USUŃ' })
    });
    await jsonOrThrow(res, tk('Nie udało się usunąć konta.'));
  },
  changePassword: async (newPassword: string, currentPassword?: string): Promise<{ token: string; user: AuthUser }> => {
    const res = await fetchWithAuth('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword, currentPassword })
    });
    return jsonOrThrow(res, tk('Nie udało się zmienić hasła.'));
  }
};

/** Zapytania bez logowania: linki z e-maili (potwierdzenie adresu, reset hasła). */
const publicAuthPost = async <T,>(url: string, body: unknown, fallback: string): Promise<T> => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return jsonOrThrow<T>(res, fallback);
};

export const emailAuthApi = {
  resendVerification: (email: string) =>
    publicAuthPost<{ success: true }>('/api/auth/resend-verification', { email }, tk('Nie udało się wysłać linku.')),
  verifyEmail: (token: string) =>
    publicAuthPost<{ success: true; token?: string; user?: AuthUser }>('/api/auth/verify-email', { token }, tk('Nie udało się potwierdzić adresu.')),
  forgotPassword: (email: string) =>
    publicAuthPost<{ success: true }>('/api/auth/forgot-password', { email }, tk('Nie udało się wysłać linku.')),
  checkResetToken: (token: string) =>
    publicAuthPost<{ valid: boolean }>('/api/auth/reset-password/check', { token }, tk('Nie udało się sprawdzić linku.')),
  resetPassword: (token: string, newPassword: string) =>
    publicAuthPost<{ success: true; token?: string; user?: AuthUser }>('/api/auth/reset-password', { token, newPassword }, tk('Nie udało się zmienić hasła.'))
};

/** Panel administratora — serwer sprawdza uprawnienia przy każdym zapytaniu. */
const adminPost = async (url: string, body: unknown = {}, method = 'POST') => {
  const res = await fetchWithAuth(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return jsonOrThrow<any>(res, tk('Operacja nie powiodła się.'));
};
export const adminApi = {
  stats: async (): Promise<AdminStats> => jsonOrThrow(await fetchWithAuth('/api/admin/stats'), tk('Błąd pobierania statystyk.')),
  users: async (q: string, offset = 0, limit = 50): Promise<{ users: AdminUser[]; total: number }> =>
    jsonOrThrow(
      await fetchWithAuth(`/api/admin/users?q=${encodeURIComponent(q)}&offset=${offset}&limit=${limit}`),
      tk('Błąd pobierania użytkowników.')
    ),
  activity: async (days: number): Promise<AdminActivityStats> =>
    jsonOrThrow(await fetchWithAuth(`/api/admin/activity?days=${days}`), tk('Błąd pobierania statystyk.')),
  audit: async (): Promise<AdminAuditEntry[]> => jsonOrThrow(await fetchWithAuth('/api/admin/audit'), tk('Błąd pobierania dziennika.')),
  rename: (id: string, username: string) => adminPost(`/api/admin/users/${encodeURIComponent(id)}/rename`, { username }),
  resetPassword: (id: string): Promise<{ tempPassword: string }> => adminPost(`/api/admin/users/${encodeURIComponent(id)}/reset-password`),
  ban: (id: string, body: { days?: number; until?: string; permanent?: boolean; reason?: string }) =>
    adminPost(`/api/admin/users/${encodeURIComponent(id)}/ban`, body),
  unban: (id: string) => adminPost(`/api/admin/users/${encodeURIComponent(id)}/unban`),
  logoutAll: (id: string) => adminPost(`/api/admin/users/${encodeURIComponent(id)}/logout-all`),
  verifyEmail: (id: string) => adminPost(`/api/admin/users/${encodeURIComponent(id)}/verify-email`),
  setSaleHidden: (id: string, hidden: boolean) => adminPost(`/api/admin/users/${encodeURIComponent(id)}/sale-hidden`, { hidden }),
  remove: (id: string, confirmUsername: string) => adminPost(`/api/admin/users/${encodeURIComponent(id)}`, { confirmUsername }, 'DELETE')
};

/** Foldery w zakładce „Sprzedam”. */
const saleFolderCall = async <T,>(url: string, method: string, body?: unknown): Promise<T> =>
  jsonOrThrow<T>(
    await fetchWithAuth(url, {
      method,
      ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
    }),
    tk('Operacja nie powiodła się.')
  );
export const saleFoldersApi = {
  list: async (): Promise<SaleFolder[]> => (await saleFolderCall<{ folders: SaleFolder[] }>('/api/sale-folders', 'GET')).folders,
  create: (name: string) => saleFolderCall<SaleFolder>('/api/sale-folders', 'POST', { name }),
  rename: (id: string, name: string) => saleFolderCall<SaleFolder>(`/api/sale-folders/${encodeURIComponent(id)}`, 'PUT', { name }),
  remove: (id: string) => saleFolderCall<{ success: boolean }>(`/api/sale-folders/${encodeURIComponent(id)}`, 'DELETE'),
  move: (itemIds: string[], folderId: string | null) =>
    saleFolderCall<{ moved: string[]; folderId: string | null }>('/api/sale-folders/move', 'POST', { itemIds, folderId }),
  /** Wycofuje karty ze sprzedaży (wracają do swoich katalogów). */
  withdraw: (itemIds: string[]) => saleFolderCall<{ withdrawn: string[] }>('/api/sale-folders/withdraw', 'POST', { itemIds })
};

export const collectionApi = {
  getAll: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/collection', {}, onUnauthorized),
  /** Dzienna historia wartości i liczby kart kolekcji. */
  history: async (days: number): Promise<{ currency: string; points: Array<{ day: string; value: number; cards: number; currency: string }> }> => {
    const res = await fetchWithAuth(`/api/collection/history?days=${days}`);
    if (!res.ok) throw new Error(t('Nie udało się pobrać historii kolekcji.'));
    return res.json();
  },
  create: (data: unknown, onUnauthorized?: () => void) =>
    fetchWithAuth('/api/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }, onUnauthorized),
  update: (id: string, data: unknown, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/collection/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }, onUnauthorized),
  delete: (id: string, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/collection/${id}`, { method: 'DELETE' }, onUnauthorized),
  /** Czyści cenę zakupu we wszystkich kartach użytkownika; zwraca liczbę zmienionych pozycji. */
  clearPurchasePrices: async (): Promise<number> => {
    const res = await fetchWithAuth('/api/collection/clear-purchase-prices', { method: 'POST' });
    if (!res.ok) throw new Error(t('Nie udało się wyczyścić cen zakupu. Spróbuj ponownie.'));
    const data = await res.json().catch(() => ({}));
    return Number(data?.count) || 0;
  },
  refreshPrices: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/collection/refresh-prices', { method: 'POST' }, onUnauthorized),
  bulkImport: (items: unknown[], onUnauthorized?: () => void) =>
    fetchWithAuth('/api/collection/bulk-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(items)
    }, onUnauthorized),
  bulkAdd: (items: unknown[], onUnauthorized?: () => void) =>
    fetchWithAuth('/api/collection/bulk-add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(items)
    }, onUnauthorized)
};

export interface BackupSummary {
  kind: 'daily' | 'before_restore';
  createdAt: string;
  cards: number;
  entries: number;
  catalogs: number;
  decks: number;
  wishlist: number;
}

/** Kopie zapasowe konta: kolekcja, klasery, talie i lista życzeń. */
export const backupsApi = {
  list: async (): Promise<BackupSummary[]> => {
    const res = await fetchWithAuth('/api/backups');
    const data = await jsonOrThrow<{ backups: BackupSummary[] }>(res, tk('Nie udało się pobrać kopii zapasowych.'));
    return data.backups || [];
  },
  restore: async (kind: BackupSummary['kind']): Promise<BackupSummary[]> => {
    const res = await fetchWithAuth(`/api/backups/${kind}/restore`, { method: 'POST' });
    const data = await jsonOrThrow<{ backups: BackupSummary[] }>(res, tk('Nie udało się przywrócić kopii zapasowej.'));
    return data.backups || [];
  },
  download: async (kind: BackupSummary['kind']): Promise<void> => {
    const res = await fetchWithAuth(`/api/backups/${kind}/download`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Nie udało się pobrać kopii zapasowej.'));
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'manascrew-kopia.json';
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
};

export const wishlistApi = {
  getAll: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/wishlist', {}, onUnauthorized),
  create: (data: { cardId: string; card: ScryfallCard; targetQuantity: number; isFoil: boolean }, onUnauthorized?: () => void) =>
    fetchWithAuth('/api/wishlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }, onUnauthorized),
  update: (id: string, data: { card?: ScryfallCard; isFoil?: boolean; targetQuantity?: number; notes?: string }, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/wishlist/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }, onUnauthorized),
  delete: (id: string, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/wishlist/${id}`, { method: 'DELETE' }, onUnauthorized)
};

export const catalogsApi = {
  getAll: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/catalogs', {}, onUnauthorized),
  create: (data: { name: string; description?: string; color?: string; isDefault?: boolean }, onUnauthorized?: () => void) =>
    fetchWithAuth('/api/catalogs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }, onUnauthorized),
  update: (id: string, updates: Partial<Catalog>, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/catalogs/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    }, onUnauthorized),
  empty: (id: string, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/catalogs/${encodeURIComponent(id)}/empty`, { method: 'POST' }, onUnauthorized),
  /** Wystawia na sprzedaż wszystkie karty katalogu (folderId: podkategoria „Sprzedam”, null = lista główna). */
  listForSale: (id: string, body: { folderId: string | null; includeDeckCards: boolean }, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/catalogs/${encodeURIComponent(id)}/list-for-sale`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }, onUnauthorized),
  setDefault: (id: string, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/catalogs/${id}/set-default`, { method: 'POST' }, onUnauthorized),
  delete: (id: string, onUnauthorized?: () => void, withCards = false) =>
    fetchWithAuth(`/api/catalogs/${encodeURIComponent(id)}${withCards ? '?withCards=1' : ''}`, { method: 'DELETE' }, onUnauthorized)
};

export const decksApi = {
  getAll: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/decks', {}, onUnauthorized),
  create: (data: { name: string; format: string; description: string; cardSource?: 'all' | 'collection'; commander?: ScryfallCard | null }, onUnauthorized?: () => void) =>
    fetchWithAuth('/api/decks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }, onUnauthorized),
  update: (deck: DeckItem, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/decks/${deck.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(deck)
    }, onUnauthorized),
  delete: (id: string, onUnauthorized?: () => void) =>
    fetchWithAuth(`/api/decks/${id}`, { method: 'DELETE' }, onUnauthorized),
  setVisibility: async (id: string, isPublic: boolean): Promise<void> => {
    const res = await fetchWithAuth(`/api/decks/${encodeURIComponent(id)}/visibility`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublic })
    });
    await jsonOrThrow(res, tk('Nie udało się zmienić udostępniania talii.'));
  }
};

export const publicDeckApi = {
  list: async (): Promise<CommunityDeckSummary[]> => {
    const res = await fetchWithAuth('/api/community/decks');
    const data = await jsonOrThrow<{ decks: CommunityDeckSummary[] }>(res, tk('Nie udało się pobrać talii społeczności.'));
    return Array.isArray(data.decks) ? data.decks : [];
  },
  /** Polubienie talii (liked = true) albo cofnięcie polubienia. */
  setLike: async (id: string, liked: boolean): Promise<{ likes: number; liked: boolean }> => {
    const res = await fetchWithAuth(`/api/community/decks/${encodeURIComponent(id)}/like`, { method: liked ? 'PUT' : 'DELETE' });
    return jsonOrThrow(res, tk('Nie udało się zapisać polubienia.'));
  },
  get: async (id: string): Promise<{ deck: DeckItem; owner: { username: string }; settings: AppSettings }> => {
    const res = await fetch(`/api/public/deck/${encodeURIComponent(id)}`);
    return jsonOrThrow(res, tk('Nie udało się pobrać talii.'));
  }
};

/** Ekran wyboru gry: ilustracja dnia i liczba kart oraz wartość kolekcji gracza w każdej grze. */
export interface GameOverview {
  id: import('../games').GameId;
  cards: number;
  value: number;
  art: { image: string; name: string; artist: string | null } | null;
}
export const gamesApi = {
  overview: async (): Promise<{ currency: CurrencyCodeLike; games: GameOverview[] }> =>
    jsonOrThrow(await fetchWithAuth('/api/games/overview'), tk('Nie udało się wczytać kolekcji.'))
};
type CurrencyCodeLike = 'PLN' | 'EUR' | 'USD';

export const settingsApi = {
  get: (onUnauthorized?: () => void) =>
    fetchWithAuth('/api/settings', {}, onUnauthorized),
  save: (settings: AppSettings, onUnauthorized?: () => void) =>
    fetchWithAuth('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    }, onUnauthorized)
};

export const nbpApi = {
  fetchRates: async (): Promise<{ eur?: number; usd?: number }> => {
    const [eurData, usdData] = await Promise.all([
      fetch('https://api.nbp.pl/api/exchangerates/rates/a/eur/?format=json')
        .then(res => res.json())
        .catch(() => null),
      fetch('https://api.nbp.pl/api/exchangerates/rates/a/usd/?format=json')
        .then(res => res.json())
        .catch(() => null)
    ]);

    return {
      eur: eurData?.rates?.[0]?.mid,
      usd: usdData?.rates?.[0]?.mid
    };
  }
};

export const spellbookApi = {
  findDeckCombos: async (
    commanders: string[],
    mainCards: string[]
  ): Promise<SpellbookFindCombosResponse> => {
    const res = await fetch('/api/spellbook/find-my-combos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commanders, main: mainCards })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: tk('Błąd pobierania combo') }));
      throw new Error(tServer(err.error) || t('Błąd serwera ({status})', { status: res.status }));
    }
    return res.json();
  },

  getCardCombos: async (cardName: string): Promise<{ results: SpellbookVariant[]; count: number }> => {
    const res = await fetch(`/api/spellbook/card-combos?cardName=${encodeURIComponent(cardName)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: tk('Błąd pobierania combosów dla karty') }));
      throw new Error(tServer(err.error) || t('Błąd serwera ({status})', { status: res.status }));
    }
    return res.json();
  },

  getStatus: async () => {
    const res = await fetch('/api/spellbook/status');
    return res.json();
  }
};

export const publicSaleApi = {
  getOffers: async (userRef: string, folderSlug?: string, game?: string): Promise<{
    seller: { id: string; username: string; email?: string; createdAt?: string };
    folder?: { name: string; slug: string } | null;
    folders?: Array<{ id: string; name: string; slug: string }>;
    cards: CollectionItem[];
    settings: AppSettings;
  }> => {
    const res = await fetch(`/api/public/sale/${encodeURIComponent(userRef)}${folderSlug ? `/${encodeURIComponent(folderSlug)}` : ''}${game && game !== 'mtg' ? `?gra=${encodeURIComponent(game)}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd pobierania oferty ({status})', { status: res.status }));
    }
    return res.json();
  }
};

export const usersApi = {
  getAll: async (): Promise<RegisteredUserSummary[]> => {
    const res = await fetchWithAuth('/api/users');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd pobierania listy użytkowników ({status})', { status: res.status }));
    }
    return res.json();
  },

  getWishlist: async (userRef: string, game?: string): Promise<{
    user: { id: string; username: string; email?: string; createdAt?: string };
    wishlist: WishlistItem[];
    settings: AppSettings;
  }> => {
    const res = await fetch(`/api/public/wishlist/${encodeURIComponent(userRef)}${game && game !== 'mtg' ? `?gra=${encodeURIComponent(game)}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd pobierania listy życzeń ({status})', { status: res.status }));
    }
    return res.json();
  }
};

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(tServer(err.error) || `${t(fallback)} (${res.status})`);
  }
  return res.json();
}

export interface EdhrecRecommendation {
  name: string;
  inclusion: number;
  numDecks: number;
  synergy: number;
  list: string;
  card: ScryfallCard | null;
  /** Karta z Twojej kolekcji w wersji foil (tylko gdy `card` to posiadane wydanie). */
  isFoil?: boolean;
}
export interface EdhrecCommanderData {
  commander: string;
  url: string;
  numDecks: number;
  cards: EdhrecRecommendation[];
}
/** Odpowiedź analizy synergii: postęp pobierania danych albo gotowy wynik. */
interface DeckSynergyProgress {
  done: false;
  total: number;
  ready: number;
  /** Szacowany czas do końca w sekundach. */
  eta: number;
}
export interface DeckSynergyResult {
  done: true;
  cards: CardSynergy[];
  /** Karty spoza talii i liczba ich mocnych powiązań z talią. */
  candidates: Array<{ name: string; strong: number }>;
}
export const edhrecApi = {
  deckSynergy: async (cards: string[], candidates: string[]): Promise<DeckSynergyProgress | DeckSynergyResult> =>
    jsonOrThrow(
      await fetchWithAuth('/api/edhrec/deck-synergy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cards, candidates })
      }),
      tk('Nie udało się sprawdzić synergii.')
    ),
  commander: async (name: string): Promise<EdhrecCommanderData> =>
    jsonOrThrow(await fetchWithAuth(`/api/edhrec/commander?name=${encodeURIComponent(name)}`), tk('Nie udało się pobrać rekomendacji EDHREC.'))
};

export const profileApi = {
  get: async (): Promise<UserProfile> =>
    jsonOrThrow(await fetchWithAuth('/api/profile'), tk('Błąd pobierania profilu')),
  /** Zapis miejscowości wybranej z podpowiedzi; null usuwa miejscowość. */
  saveCity: async (label: string | null): Promise<UserProfile> =>
    jsonOrThrow(
      await fetchWithAuth('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label })
      }),
      tk('Błąd zapisu miejscowości')
    ),
  searchCities: async (q: string): Promise<CitySuggestion[]> =>
    jsonOrThrow(await fetchWithAuth(`/api/geo/cities?q=${encodeURIComponent(q)}`), tk('Błąd wyszukiwania miejscowości'))
};

export const topCardsApi = {
  /** Papierowe dodatki MTG (od najnowszego). */
  sets: async (): Promise<MTGSet[]> => {
    const { data } = await jsonOrThrow<{ data: MTGSet[] }>(await fetch('/api/scryfall/sets'), tk('Nie udało się pobrać listy dodatków.'));
    if (!data?.length) throw new Error(t('Nie udało się pobrać listy dodatków.'));
    return data;
  },
  get: async (sets: string[], limit: number): Promise<TopCardsResponse> =>
    jsonOrThrow(await fetchWithAuth(`/api/cards/top?sets=${sets.join(',')}&limit=${limit}`), tk('Nie udało się pobrać kart z wybranych dodatków.'))
};

export const priceMoversApi = {
  get: async (q: { format: string; days: number; finish: 'normal' | 'foil'; min: number; pct: number }): Promise<PriceMoversResponse> =>
    jsonOrThrow(
      await fetchWithAuth(
        `/api/price-movers?format=${encodeURIComponent(q.format)}&days=${q.days}&finish=${q.finish}&min=${q.min}&pct=${q.pct}`
      ),
      tk('Nie udało się pobrać alertów cenowych.')
    ),
  /** Tylko wydania z kolekcji (edycja + numer kolekcjonerski). */
  owned: async (
    q: { format: string; days: number; finish: 'normal' | 'foil'; min: number; pct: number },
    printings: Array<{ set: string; cn: string }>
  ): Promise<PriceMoversResponse> =>
    jsonOrThrow(
      await fetchWithAuth('/api/price-movers/owned', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...q, printings })
      }),
      tk('Nie udało się pobrać alertów cenowych.')
    )
};

export const sellersApi = {
  getMap: async (): Promise<{ cities: MapCity[]; myCity: string | null }> =>
    jsonOrThrow(await fetchWithAuth('/api/sellers/map'), tk('Błąd pobierania mapy sprzedawców')),
  getWishlistMatches: async (): Promise<WishlistMatches> =>
    jsonOrThrow(await fetchWithAuth('/api/users/wishlist-matches'), tk('Błąd pobierania dopasowań'))
};

export const messagesApi = {
  getInbox: async (): Promise<UserMessage[]> => {
    const res = await fetchWithAuth('/api/messages/inbox');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd pobierania skrzynki odbiorczej ({status})', { status: res.status }));
    }
    return res.json();
  },

  getSent: async (): Promise<UserMessage[]> => {
    const res = await fetchWithAuth('/api/messages/sent');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd pobierania skrzynki nadawczej ({status})', { status: res.status }));
    }
    return res.json();
  },

  getUnreadCount: async (): Promise<{ unreadCount: number }> => {
    const res = await fetchWithAuth('/api/messages/unread-count');
    if (!res.ok) {
      return { unreadCount: 0 };
    }
    return res.json();
  },

  sendMessage: async (data: { recipientId?: string; recipientUsername?: string; subject: string; body: string }): Promise<UserMessage> => {
    const res = await fetchWithAuth('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd wysyłania wiadomości ({status})', { status: res.status }));
    }
    return res.json();
  },

  markAsRead: async (id: string): Promise<{ success: boolean }> => {
    const res = await fetchWithAuth(`/api/messages/${id}/read`, {
      method: 'PUT'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd aktualizacji statusu ({status})', { status: res.status }));
    }
    return res.json();
  },

  markAllAsRead: async (): Promise<{ success: boolean }> => {
    const res = await fetchWithAuth('/api/messages/mark-all-read', {
      method: 'PUT'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd aktualizacji wiadomości ({status})', { status: res.status }));
    }
    return res.json();
  },

  deleteMessage: async (id: string): Promise<{ success: boolean }> => {
    const res = await fetchWithAuth(`/api/messages/${id}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(tServer(err.error) || t('Błąd usuwania wiadomości ({status})', { status: res.status }));
    }
    return res.json();
  },

  /** Zablokowani użytkownicy (nie mogą do mnie pisać). */
  listBlocked: async (): Promise<Array<{ id: string; username: string; blockedAt: string }>> => {
    const res = await fetchWithAuth('/api/messages/blocked');
    if (!res.ok) throw new Error(t('Nie udało się pobrać listy zablokowanych.'));
    return res.json();
  },

  block: async (who: { userId?: string; username?: string }): Promise<{ id: string; username: string }> => {
    const res = await fetchWithAuth('/api/messages/block', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(who)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(tServer(data.error) || t('Nie udało się zablokować użytkownika.'));
    return data;
  },

  unblock: async (userId: string): Promise<void> => {
    const res = await fetchWithAuth(`/api/messages/block/${encodeURIComponent(userId)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(t('Nie udało się odblokować użytkownika.'));
  }
};



// --- Dziennik zmian ---
export type ChangelogType = 'new' | 'improved' | 'fixed';
export interface ChangelogItem {
  id: string;
  type: ChangelogType;
  area: string | null;
  text: string;
  /** Wersja angielska (null = brak tłumaczenia). */
  areaEn?: string | null;
  textEn?: string | null;
}
export interface ChangelogRelease {
  day: string;
  publishedAt: string;
  items: ChangelogItem[];
}
export interface ChangelogPendingDraft extends ChangelogItem {
  day: string;
  source: string;
}

export const changelogApi = {
  list: async (limit = 60): Promise<{ releases: ChangelogRelease[]; publishTime: string }> => {
    const res = await fetch(`/api/changelog?limit=${limit}`);
    return jsonOrThrow(res, tk('Nie udało się pobrać dziennika zmian.'));
  },
  pending: async (): Promise<{ drafts: ChangelogPendingDraft[]; cutoff: string }> =>
    jsonOrThrow(await fetchWithAuth('/api/admin/changelog/pending'), tk('Nie udało się pobrać zmian do publikacji.')),
  add: async (draft: { type: ChangelogType; area?: string; text: string; areaEn?: string; textEn?: string; day?: string }): Promise<{ id: string }> =>
    jsonOrThrow(
      await fetchWithAuth('/api/admin/changelog/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) }),
      tk('Nie udało się dodać zmiany.')
    ),
  remove: async (id: string): Promise<void> => {
    await jsonOrThrow(await fetchWithAuth(`/api/admin/changelog/drafts/${encodeURIComponent(id)}`, { method: 'DELETE' }), tk('Nie udało się usunąć wpisu.'));
  },
  publishNow: async (): Promise<{ published: number }> =>
    jsonOrThrow(await fetchWithAuth('/api/admin/changelog/publish', { method: 'POST' }), tk('Nie udało się opublikować zmian.'))
};

// --- Zgłoszenia błędów ---
export type BugReportStatus = 'new' | 'in_progress' | 'resolved' | 'rejected';
export interface BugReport {
  id: number;
  userId: string | null;
  username: string | null;
  description: string;
  page: string | null;
  userAgent: string | null;
  hasScreenshot: boolean;
  status: BugReportStatus;
  createdAt: string;
  updatedAt: string;
}

export const bugReportsApi = {
  send: async (data: { description: string; page?: string; screenshot?: string | null }): Promise<{ id: number }> =>
    jsonOrThrow(
      await fetchWithAuth('/api/bug-reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
      tk('Nie udało się wysłać zgłoszenia.')
    ),
  list: async (status: BugReportStatus | 'open' | 'all' = 'open'): Promise<{ reports: BugReport[]; newCount: number }> =>
    jsonOrThrow(await fetchWithAuth(`/api/admin/bug-reports?status=${status}`), tk('Nie udało się pobrać zgłoszeń.')),
  setStatus: async (id: number, status: BugReportStatus): Promise<void> => {
    await jsonOrThrow(
      await fetchWithAuth(`/api/admin/bug-reports/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }),
      tk('Nie udało się zmienić statusu.')
    );
  },
  remove: async (id: number): Promise<void> => {
    await jsonOrThrow(await fetchWithAuth(`/api/admin/bug-reports/${id}`, { method: 'DELETE' }), tk('Nie udało się usunąć zgłoszenia.'));
  },
  /** Zrzut ekranu jako adres blob: (wymaga nagłówka autoryzacji, więc nie da się go podać wprost w <img>). */
  screenshotUrl: async (id: number): Promise<string> => {
    const res = await fetchWithAuth(`/api/admin/bug-reports/${id}/screenshot`);
    if (!res.ok) throw new Error(t('Nie udało się wczytać zrzutu ekranu.'));
    return URL.createObjectURL(await res.blob());
  }
};

// ---------- Próbki skanera (panel admina) ----------

export interface ScanSampleCard {
  id: string;
  name: string;
  set: string;
  collectorNumber: string;
  image: string | null;
  distance?: number;
}

export type ScanSampleLabel = 'pending' | 'card' | 'not_card';

export interface ScanSample {
  id: number;
  createdAt: string;
  username: string | null;
  stage: 'quick' | 'full';
  reason: 'none' | 'uncertain' | 'random' | 'the_list';
  hintTitle: string;
  hintSet: string;
  hintCollector: string;
  glare: number | null;
  method: string | null;
  confidence: number;
  imageDistance: number | null;
  matched: ScanSampleCard | null;
  candidates: ScanSampleCard[];
  labelStatus: ScanSampleLabel;
  label: ScanSampleCard | null;
  /** Liczba klatek kamery wysłanych przy tym skanie. */
  frames: number;
}

export interface ScanEvalSummary {
  total: number;
  cards: number;
  notCards: number;
  correct: number;
  sameName: number;
  wrong: number;
  wrongUnsure: number;
  none: number;
  rejected: number;
  falseAlarm: number;
  quickPath: number;
  fusedQuick?: number;
  footerRefined?: number;
  multiFrame?: number;
  ms: number;
}

export interface ScanEvalFailure {
  id: number;
  outcome: 'same_name' | 'wrong' | 'wrong_unsure' | 'none' | 'false_alarm';
  expected: ScanSampleCard | null;
  got: ScanSampleCard | null;
  confidence: number;
  method: string | null;
}

export const scanSamplesApi = {
  list: async (
    status: ScanSampleLabel | 'labeled' | 'all',
    offset = 0
  ): Promise<{ samples: ScanSample[]; counts: Record<ScanSampleLabel, number>; lastEval: { summary: ScanEvalSummary; createdAt: string } | null }> =>
    jsonOrThrow(await fetchWithAuth(`/api/admin/scan-samples?status=${status}&offset=${offset}`), tk('Nie udało się pobrać próbek skanera.')),
  label: async (id: number, body: { status: ScanSampleLabel; cardId?: string; setNumber?: string }): Promise<{ label: ScanSampleCard | null }> =>
    jsonOrThrow(
      await fetchWithAuth(`/api/admin/scan-samples/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      tk('Nie udało się oznaczyć próbki.')
    ),
  remove: async (id: number): Promise<void> => {
    await jsonOrThrow(await fetchWithAuth(`/api/admin/scan-samples/${id}`, { method: 'DELETE' }), tk('Nie udało się usunąć próbki.'));
  },
  evaluate: async (): Promise<{ summary: ScanEvalSummary; previous: ScanEvalSummary | null; failures: ScanEvalFailure[] }> =>
    jsonOrThrow(await fetchWithAuth('/api/admin/scan-samples/evaluate', { method: 'POST' }), tk('Nie udało się ocenić skanera.')),
  /** Kadr próbki jako adres blob: (wymaga nagłówka autoryzacji). */
  imageUrl: async (id: number): Promise<string> => {
    const res = await fetchWithAuth(`/api/admin/scan-samples/${id}/image`);
    if (!res.ok) throw new Error(t('Nie udało się wczytać kadru.'));
    return URL.createObjectURL(await res.blob());
  }
};
