import { lazy, type ComponentType } from 'react';

const RELOAD_KEY = 'ms_chunk_reload_at';
/** Nie przeładowujemy częściej niż raz na tyle ms (ochrona przed pętlą przy realnej awarii sieci). */
const MIN_INTERVAL_MS = 30_000;

/**
 * Po wdrożeniu nowej wersji stare pliki JS (z hashem w nazwie) znikają z serwera.
 * Karta otwarta przed wdrożeniem nie doładuje wtedy modułu ładowanego leniwie
 * („Failed to fetch dynamically imported module”). W takiej sytuacji przeładowujemy
 * stronę, co pobiera nowy index.html i aktualne pliki.
 * Zwraca true, jeśli przeładowanie zostało wywołane.
 */
export function reloadAfterChunkError(): boolean {
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
  } catch {
    /* brak storage */
  }
  if (Date.now() - last < MIN_INTERVAL_MS) return false;
  try {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    /* brak storage */
  }
  window.location.reload();
  return true;
}

/** Moduły do pobrania w tle, w kolejności rejestracji. */
const preloadQueue: Array<() => Promise<unknown>> = [];
let preloadStarted = false;

/**
 * Pobiera w tle zakładki i okna oznaczone `preload`, po jednym, gdy przeglądarka jest wolna.
 * Start aplikacji pozostaje szybki, a późniejsze otwarcie zakładki nie czeka na sieć
 * i nie zależy od plików, które mogły zniknąć po wdrożeniu nowej wersji.
 */
export function preloadLazyModules(): void {
  if (preloadStarted) return;
  preloadStarted = true;
  // Oszczędzanie danych włączone w telefonie: moduły pobierzemy dopiero przy otwarciu
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const idle = (fn: () => void) =>
    typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(fn, { timeout: 5000 }) : window.setTimeout(fn, 300);
  const next = () => {
    const load = preloadQueue.shift();
    // Błąd pomijamy: moduł zostanie pobrany ponownie przy otwarciu
    if (load) load().catch(() => undefined).finally(() => idle(next));
  };
  idle(next);
}

/**
 * React.lazy, który po nieudanym doładowaniu modułu (np. po wdrożeniu) przeładowuje stronę.
 * `preload`: moduł jest też pobierany w tle po starcie aplikacji (preloadLazyModules).
 */
export function lazyWithReload<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>, opts: { preload?: boolean } = {}) {
  if (opts.preload) preloadQueue.push(factory);
  return lazy(() =>
    factory().catch((err) => {
      if (reloadAfterChunkError()) {
        // Strona się przeładowuje; nie pokazujemy błędu w międzyczasie.
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    })
  );
}
