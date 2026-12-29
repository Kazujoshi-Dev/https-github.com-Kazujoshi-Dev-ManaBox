/**
 * Blokada otwierania i zapisywania grafik kart z poziomu przeglądarki: menu prawego przycisku
 * („Otwórz grafikę w nowej karcie”), przytrzymanie palcem na telefonie i przeciąganie obrazka
 * na pasek kart. Część dla iPhone'a jest w index.css (Safari nie wysyła tam zdarzenia `contextmenu`).
 *
 * To utrudnienie, a nie zabezpieczenie: obrazek, który przeglądarka wyświetla, zawsze da się
 * wydobyć jej narzędziami. Kody QR, zrzuty ekranu i grafiki do postów działają jak dotąd.
 */

/** Czy adres prowadzi do grafiki karty (Scryfall, Lorcast, TCGdex albo nasze proxy), a nie do ikony dodatku. */
export function isCardImageUrl(raw: string, base = 'https://manascrew.eu'): boolean {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return false;
  }
  if (url.pathname === '/api/scryfall/image-proxy') return true;
  const host = url.hostname.toLowerCase();
  if (host === 'svgs.scryfall.io') return false;
  return ['scryfall.io', 'lorcast.io', 'assets.tcgdex.net'].some((d) => host === d || host.endsWith(`.${d}`));
}

const isCardImage = (el: unknown): boolean => el instanceof HTMLImageElement && isCardImageUrl(el.currentSrc || el.src);

/**
 * Czy pod kursorem jest grafika karty. Sprawdzamy też elementy pod spodem, bo na kartach leżą
 * plakietki i przyciski, a Chrome potrafi pokazać menu obrazka znajdującego się pod nimi.
 * Szukanie kończy się na otwartym oknie, żeby nie reagować na karty zasłonięte przez nie w tle.
 */
function cardImageAt(event: MouseEvent): boolean {
  if (isCardImage(event.target)) return true;
  if (event.target instanceof Element && event.target.closest('a[href], input, textarea, select, [contenteditable="true"]')) return false;
  for (const el of document.elementsFromPoint(event.clientX, event.clientY)) {
    if (isCardImage(el)) return true;
    if (getComputedStyle(el).position === 'fixed') return false;
  }
  return false;
}

export function installCardImageGuard(): void {
  document.addEventListener('contextmenu', (e) => { if (cardImageAt(e)) e.preventDefault(); }, true);
  // Tylko sam obrazek: przeciąganie całych kart między podkategoriami w „Sprzedam” działa dalej
  document.addEventListener('dragstart', (e) => { if (isCardImage(e.target)) e.preventDefault(); }, true);
}
