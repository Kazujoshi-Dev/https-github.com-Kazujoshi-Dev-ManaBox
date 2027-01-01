import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Loader2, Network, Repeat } from 'lucide-react';
import type { CollectionItem, DeckItem, ScryfallCard } from '../../types';
import type { EdhrecRecommendation } from '../../services/api';
import { cardNameKey, computeCardAvailability, ownedPrintings } from '../../utils/cardAvailability';
import { useT } from '../../i18n';
import { ROLE_LABELS } from './buildAssistant';
import { MIN_SYNERGY_CARDS, pickReplacements, synergyCards, synergyReport, type SynergyItem } from './synergyReport';
import { useCardHoverPreview } from './useCardHoverPreview';
import { useDeckSynergy } from './useDeckSynergy';
import { useEdhrecCommander } from './useEdhrecCommander';

interface DeckSynergyProps {
  deck: DeckItem;
  collection: CollectionItem[];
  decks?: DeckItem[];
  onViewCardDetails: (card: ScryfallCard) => void;
  onReplaceCard: (oldCard: ScryfallCard, rec: EdhrecRecommendation) => void;
}

/** Synergia kart w talii: karty słabo powiązane z resztą, powód i proponowana zamiana. */
export const DeckSynergy: React.FC<DeckSynergyProps> = ({ deck, collection, decks, onViewCardDetails, onReplaceCard }) => {
  const t = useT();
  const { previewProps, previewPortal } = useCardHoverPreview();
  const [attempt, setAttempt] = useState(0);
  const commander = deck.commander?.name || '';
  const { data: edhrec } = useEdhrecCommander(commander);

  const cards = useMemo(() => synergyCards(deck.cards), [deck.cards]);
  const names = useMemo(() => cards.map((c) => c.name), [cards]);
  const enoughCards = cards.length >= MIN_SYNERGY_CARDS;

  // Zamienniki: karty grane z tym dowódcą, których nie ma w talii, w posiadanym wydaniu, jeśli je masz
  const availability = useMemo(() => computeCardAvailability(collection, decks || [], deck.id), [collection, decks, deck.id]);
  const recs = useMemo(() => {
    const inDeck = new Set(deck.cards.map((e) => cardNameKey(e.card.name)));
    const printings = ownedPrintings(collection, availability);
    return (edhrec?.cards || [])
      .filter((r) => !inDeck.has(cardNameKey(r.name)))
      .map((r) => {
        const own = printings.get(cardNameKey(r.name));
        return own ? { ...r, card: own.card, isFoil: own.isFoil } : r;
      });
  }, [edhrec, deck.cards, collection, availability]);
  const candidates = useMemo(() => recs.map((r) => r.name), [recs]);

  const { result, inCombo, progress, error } = useDeckSynergy(commander, names, candidates, enoughCards ? attempt : 0);

  const report = useMemo(() => {
    if (!result) return null;
    const inclusion = new Map<string, number>((edhrec?.cards || []).map((r) => [cardNameKey(r.name), r.inclusion] as [string, number]));
    return synergyReport({ cards, synergy: result.cards, inclusion, inCombo });
  }, [result, cards, edhrec, inCombo]);

  const replacements = useMemo(() => {
    if (!report || !result) return new Map();
    const collectionOnly = (deck.cardSource || 'collection') === 'collection';
    return pickReplacements(report.weak, result.candidates, recs, (r) => !collectionOnly || (availability.get(cardNameKey(r.name))?.free || 0) > 0);
  }, [report, result, recs, deck.cardSource, availability]);

  const cardButton = (card: ScryfallCard, className: string) => (
    <button type="button" onClick={() => onViewCardDetails(card)} {...previewProps(card.name, card)} className={`${className} hover:text-amber-300 cursor-pointer text-left`}>
      {card.name}
    </button>
  );

  const reason = (item: SynergyItem) =>
    item.synergy.strong === 0
      ? t('Brak mocnych powiązań z {total} innymi kartami talii.', { total: item.synergy.compared })
      : t('Mocne powiązania: {n} z {total}, najbliżej: {best}.', { n: item.synergy.strong, total: item.synergy.compared, best: item.synergy.best.join('; ') });

  return (
    <section className="bg-stone-900 border border-stone-800 rounded-xl p-4 sm:p-5" aria-label={t('Synergia kart w talii')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-[70ch]">
          <h3 className="text-base font-semibold text-stone-50 flex items-center gap-2">
            <Network className="w-4 h-4 text-stone-400" />
            {t('Synergia kart w talii')}
          </h3>
          <p className="text-sm text-stone-400 mt-0.5">
            {t('Sprawdza, które karty inni gracze często grają razem, i wskazuje te, które słabo łączą się z resztą Twojej talii, a nie tylko z dowódcą.')}
          </p>
        </div>
        {!result && !progress && (
          <button type="button" className="btn btn-primary" disabled={!enoughCards} onClick={() => setAttempt((n) => n + 1)}>
            {error ? t('Spróbuj ponownie') : t('Sprawdź synergię')}
          </button>
        )}
      </div>

      {!enoughCards && !result && (
        <p className="text-sm text-stone-400 mt-3">{t('Dodaj co najmniej {n} kart bez Lands, aby sprawdzić synergię.', { n: MIN_SYNERGY_CARDS })}</p>
      )}

      {error && (
        <p className="mt-3 flex items-start gap-2 text-sm text-stone-300" role="alert">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" /> {error}
        </p>
      )}

      {progress && (
        <div className="mt-4" role="status">
          <div className="flex items-center justify-between gap-3 text-sm text-stone-300 mb-1.5">
            <span className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              {t('Pobieranie danych kart')}
            </span>
            <span className="tabular-nums text-stone-400">{progress.ready} / {progress.total}</span>
          </div>
          <div className="h-1.5 rounded-full bg-stone-800 overflow-hidden" aria-hidden="true">
            <div className="h-full rounded-full bg-amber-500 transition-[width]" style={{ width: `${progress.total ? (progress.ready / progress.total) * 100 : 0}%` }} />
          </div>
          {progress.eta > 5 && (
            <p className="text-xs text-stone-500 mt-1.5 tabular-nums">
              {t('Zostało ok. {n} s. Dane kart zapisujemy, więc następnym razem będzie szybciej.', { n: progress.eta })}
            </p>
          )}
        </div>
      )}

      {report && (
        <div className="mt-4 space-y-5">
          <div>
            <h4 className="text-sm font-semibold text-stone-100">
              {t('Karty do rozważenia')} <span className="font-normal text-stone-500 tabular-nums">{report.weak.length}</span>
            </h4>
            <p className="text-sm text-stone-400 mt-0.5">
              {report.weak.length > 0
                ? t('Słabo łączą się z resztą. Mocne powiązania typowej karty tej talii: {n}.', { n: report.typical })
                : t('Żadna karta nie odstaje wyraźnie od reszty. Mocne powiązania typowej karty tej talii: {n}.', { n: report.typical })}
            </p>
            {report.weak.length > 0 && (
              <ul className="divide-y divide-stone-800 mt-2">
                {report.weak.map((item) => {
                  const swap = replacements.get(item.card.id);
                  return (
                    <li key={item.card.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                      <div className="min-w-0 sm:flex-1">
                        {cardButton(item.card, 'text-sm font-semibold text-stone-100')}
                        <p className="text-xs text-stone-400 mt-0.5 tabular-nums">{reason(item)}</p>
                      </div>
                      {swap?.rec.card && (
                        <div className="flex items-center gap-3 sm:flex-1 min-w-0">
                          <ArrowRight className="w-4 h-4 text-stone-500 shrink-0" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            {cardButton(swap.rec.card, 'text-sm text-stone-200')}
                            <p className="text-xs text-stone-400 mt-0.5 tabular-nums">{t('Mocne powiązania: {n}', { n: swap.strong })}</p>
                          </div>
                          <button type="button" onClick={() => onReplaceCard(item.card, swap.rec)} className="btn btn-secondary shrink-0">
                            <Repeat className="w-4 h-4" /> {t('Zamień')}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {report.weakWithRole.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-stone-200">
                {t('Słabo powiązane, ale pełnią ważną rolę')} <span className="font-normal text-stone-500 tabular-nums">{report.weakWithRole.length}</span>
              </summary>
              <p className="text-stone-400 mt-1">{t('Rampa, dobieranie i usuwanie przydają się w każdej talii. Te karty są jednak rzadko grane z tym dowódcą.')}</p>
              <ul className="mt-2 space-y-1.5">
                {report.weakWithRole.map((item) => (
                  <li key={item.card.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {cardButton(item.card, 'text-stone-200')}
                    {item.roles.map((r) => (
                      <span key={r} className="text-[11px] px-1.5 py-0.5 rounded bg-stone-800 text-stone-300">{t(ROLE_LABELS[r])}</span>
                    ))}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {report.core.length > 0 && (
            <div className="text-sm">
              <h4 className="font-semibold text-stone-100">{t('Najmocniej powiązane karty')}</h4>
              <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                {report.core.map((item) => (
                  <li key={item.card.id}>{cardButton(item.card, 'text-stone-300')}</li>
                ))}
              </ul>
            </div>
          )}

          {report.unknown.length > 0 && (
            <p className="text-sm text-stone-400">
              {t('Za mało danych do oceny: {cards}.', { cards: report.unknown.map((c) => c.name).join('; ') })}
            </p>
          )}

          <p className="text-xs text-stone-500 max-w-[90ch]">
            {t('Dane z')}{' '}
            <a href="https://edhrec.com" target="_blank" rel="noopener noreferrer" className="text-amber-300 hover:text-amber-200">EDHREC</a>
            {'. '}
            {t('Mocne powiązanie: karty są grane razem co najmniej 1,5 raza częściej, niż wynika z ich popularności. Nietypowy pomysł na talię też może dać niski wynik, więc to podpowiedź, a nie wyrok. Nie oceniamy Lands, a kart z pełnych combo i najpopularniejszych kart nie wskazujemy.')}
          </p>
        </div>
      )}
      {previewPortal}
    </section>
  );
};
