import React, { useState } from 'react';
import { Check, ExternalLink, FolderHeart, Plus, Sparkles } from 'lucide-react';
import type { MTGSet, ScryfallCard } from '../../types';
import { formatCurrency, getCardEdhrecRank, getCardImageUri, getCardmarketUrl, getRarityLabel, handleCardImageError } from '../../utils/formatters';
import { useT } from '../../i18n';
import { EdhrecBadge } from '../EdhrecBadge';
import { ManaSymbol } from '../ManaSymbol';
import { SetIcon } from './SetIcon';

interface TopCardsTableProps {
  cards: ScryfallCard[];
  setsByCode: Map<string, MTGSet>;
  /** Kilka dodatków naraz: przy karcie widać, z którego pochodzi. */
  showSet: boolean;
  showRarity: boolean;
  eurToPln: number;
  onSelectCard: (card: ScryfallCard) => void;
  onAddToCollection?: (card: ScryfallCard) => void;
  onAddToWishlist?: (card: ScryfallCard) => void;
}

const MEDALS = ['bg-amber-500/20 text-amber-300 border-amber-500/40', 'bg-stone-300/20 text-stone-200 border-stone-400/40', 'bg-amber-700/20 text-amber-600 border-amber-700/40'];
const ACTION = 'p-2 rounded-lg text-stone-400 hover:bg-stone-800 hover:text-stone-100 transition-colors cursor-pointer';

const Price: React.FC<{ eur?: string | null; rate: number; foil?: boolean }> = ({ eur, rate, foil }) => {
  const value = Number(eur) || 0;
  if (value <= 0) return <span className="text-stone-600">-</span>;
  return (
    <>
      <span className={`flex items-center justify-end gap-1 tabular-nums whitespace-nowrap ${foil ? 'text-sm text-stone-300' : 'text-sm font-semibold text-stone-50'}`}>
        {foil && <Sparkles className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />}
        {formatCurrency(value * rate, 'PLN')}
      </span>
      <span className="block text-[11px] text-stone-500 tabular-nums">€{value.toFixed(2)}</span>
    </>
  );
};

export const TopCardsTable: React.FC<TopCardsTableProps> = ({ cards, setsByCode, showSet, showRarity, eurToPln, onSelectCard, onAddToCollection, onAddToWishlist }) => {
  const t = useT();
  const [added, setAdded] = useState<string | null>(null);

  const quickAdd = (card: ScryfallCard, type: 'col' | 'wish') => {
    (type === 'col' ? onAddToCollection : onAddToWishlist)?.(card);
    const key = `${type}:${card.id}`;
    setAdded(key);
    window.setTimeout(() => setAdded((prev) => (prev === key ? null : prev)), 1800);
  };

  return (
    <table className="w-full text-left border-collapse">
      <thead>
        <tr className="border-b border-stone-800 text-[11px] text-stone-400">
          <th scope="col" className="py-2.5 pl-3 sm:pl-4 pr-1 w-11 text-center font-medium">#</th>
          <th scope="col" className="py-2.5 px-2 sm:px-3 font-medium">{t('Karta')}</th>
          <th scope="col" className="py-2.5 px-3 font-medium hidden lg:table-cell">{t('Typ')}</th>
          <th scope="col" className="py-2.5 pl-2 pr-3 sm:px-3 text-right font-medium">{t('Cena')}</th>
          <th scope="col" className="py-2.5 px-3 text-right font-medium hidden sm:table-cell">{t('Cena Foil')}</th>
          <th scope="col" className="py-2.5 px-3 text-right font-medium hidden md:table-cell">{t('Akcje')}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-stone-800/60">
        {cards.map((card, i) => {
          const img = getCardImageUri(card, 'small');
          const set = setsByCode.get(card.set);
          const rank = getCardEdhrecRank(card);
          return (
            <tr key={card.id} className="hover:bg-stone-800/40 transition-colors">
              <td className="py-2 pl-3 sm:pl-4 pr-1 text-center">
                <span className={`inline-flex min-w-7 h-7 px-1 rounded-full items-center justify-center text-xs font-semibold tabular-nums border ${MEDALS[i] || 'border-transparent text-stone-400'}`}>
                  {i + 1}
                </span>
              </td>
              <td className="py-2 px-2 sm:px-3">
                <button type="button" onClick={() => onSelectCard(card)} className="group flex items-center gap-3 text-left cursor-pointer min-w-0">
                  <img
                    src={img}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => handleCardImageError(e, img)}
                    className="w-10 h-14 rounded-md object-cover bg-stone-950 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-x-2 flex-wrap">
                      <span className="text-sm font-semibold text-stone-100 group-hover:text-amber-300 transition-colors [overflow-wrap:anywhere]">{card.name}</span>
                      {card.mana_cost && <span className="hidden sm:inline-flex"><ManaSymbol cost={card.mana_cost} size="sm" /></span>}
                    </span>
                    <span className="flex items-center gap-x-2 gap-y-0.5 flex-wrap mt-0.5 text-[11px] text-stone-400 tabular-nums">
                      {showSet && (
                        <span className="inline-flex items-center gap-1 text-stone-300" title={card.set_name}>
                          <SetIcon set={set} className="w-3.5 h-3.5" />
                          <span className="font-semibold">{card.set.toUpperCase()}</span>
                          <span className="hidden sm:inline text-stone-400 truncate max-w-[14rem]">{card.set_name}</span>
                        </span>
                      )}
                      <span>#{card.collector_number}</span>
                      {showRarity && <span>{getRarityLabel(card.rarity)}</span>}
                      {rank != null && <EdhrecBadge rank={rank} size="xs" />}
                    </span>
                  </span>
                </button>
              </td>
              <td className="py-2 px-3 text-xs text-stone-400 hidden lg:table-cell"><span className="line-clamp-2">{card.type_line}</span></td>
              <td className="py-2 pl-2 pr-3 sm:px-3 text-right align-middle">
                {card.prices?.eur ? (
                  <Price eur={card.prices.eur} rate={eurToPln} />
                ) : (
                  <>
                    <span className="sm:hidden"><Price eur={card.prices?.eur_foil} rate={eurToPln} foil /></span>
                    <span className="hidden sm:inline text-[11px] text-stone-400 whitespace-nowrap">{t('Tylko Foil')}</span>
                  </>
                )}
              </td>
              <td className="py-2 px-3 text-right hidden sm:table-cell"><Price eur={card.prices?.eur_foil} rate={eurToPln} foil /></td>
              <td className="py-2 px-3 hidden md:table-cell">
                <div className="flex items-center justify-end">
                  {onAddToCollection && (
                    <button type="button" onClick={() => quickAdd(card, 'col')} title={t('Dodaj do Mojej Kolekcji')} aria-label={t('Dodaj do Mojej Kolekcji')} className={ACTION}>
                      {added === `col:${card.id}` ? <Check className="w-4 h-4 text-amber-400" /> : <Plus className="w-4 h-4" />}
                    </button>
                  )}
                  {onAddToWishlist && (
                    <button type="button" onClick={() => quickAdd(card, 'wish')} title={t('Dodaj do Listy Życzeń')} aria-label={t('Dodaj do Listy Życzeń')} className={ACTION}>
                      {added === `wish:${card.id}` ? <Check className="w-4 h-4 text-amber-400" /> : <FolderHeart className="w-4 h-4" />}
                    </button>
                  )}
                  <a
                    href={getCardmarketUrl(card) || `https://www.cardmarket.com/en/Magic/Products/Search?searchString=${encodeURIComponent(card.name)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t('Otwórz ofertę na Cardmarket.com')}
                    aria-label={t('Otwórz ofertę na Cardmarket.com')}
                    className={ACTION}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};
