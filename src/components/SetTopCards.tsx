import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, ChevronDown, ExternalLink, Info, Loader2, X } from 'lucide-react';
import { AppSettings, MTGSet, ScryfallCard, TopCardsResponse } from '../types';
import { topCardsApi } from '../services/api';
import { formatCurrency } from '../utils/formatters';
import {
  MAX_TOP_LIMIT,
  SET_KINDS,
  TOP_LIMITS,
  TOP_RARITIES,
  clampTopLimit,
  kindOf,
  normalizeSelection,
  recentMainSets,
  recentRange,
  selectedSets,
  setsInRange,
  type SetKind,
  type SetSelection,
  type TopRarity
} from '../utils/setSelection';
import { locale, plural, tk, useT } from '../i18n';
import { PageHeader } from './ui/PageHeader';
import { SetIcon } from './set-top/SetIcon';
import { SetPicker } from './set-top/SetPicker';
import { TopCardsTable } from './set-top/TopCardsTable';

interface SetTopCardsProps {
  settings: AppSettings;
  onSelectCard: (card: ScryfallCard) => void;
  onAddToCollection?: (card: ScryfallCard) => void;
  onAddToWishlist?: (card: ScryfallCard) => void;
}

const STORAGE_KEY = 'mtg_set_top_selection';
const FETCH_DELAY_MS = 250; // kilka szybkich kliknięć = jedno zapytanie

const KIND_LABELS: Record<SetKind, string> = {
  main: tk('Dodatki główne'),
  masters: tk('Masters i specjalne'),
  commander: 'Commander',
  other: tk('Zestawy i inne'),
  promo: tk('Promki'),
  extras: tk('Tokeny i art series')
};
const RANGE_PRESETS: Array<{ years: number | null; label: string }> = [
  { years: 1, label: tk('Ostatni rok') },
  { years: 3, label: tk('Ostatnie 3 lata') },
  { years: 10, label: tk('Ostatnie 10 lat') },
  { years: null, label: tk('Cała historia') }
];
const RARITIES: Record<TopRarity, { label: string; dot: string }> = {
  mythic: { label: 'Mythic', dot: 'bg-orange-500' },
  rare: { label: 'Rare', dot: 'bg-amber-400' },
  uncommon: { label: 'Uncommon', dot: 'bg-slate-300' },
  common: { label: 'Common', dot: 'bg-stone-500' },
  special: { label: 'Special', dot: 'bg-violet-400' }
};
/** Szybki wybór: na telefonie jeden przewijany rząd, żeby wyniki były bliżej. */
const QUICK_ROW = 'flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap';

type View = 'split' | 'overall' | TopRarity;

/** Pole własnej liczby jest puste, gdy wybrano gotową wartość obok. */
const draftOf = (limit: number) => (TOP_LIMITS.includes(limit) ? '' : String(limit));
const priceOf = (c: ScryfallCard) => Number(c.prices?.eur || c.prices?.eur_foil) || 0;
const setsCount = (n: number) => plural(n, ['{n} dodatek', '{n} dodatki', '{n} dodatków'], ['{n} set', '{n} sets']);

function readSaved(): unknown {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

/** Przycisk opcji: `solid` dla jednego wyboru z kilku, bez niego dla opcji włączanych niezależnie. */
const Chip: React.FC<{ active: boolean; solid?: boolean; onClick: () => void; children: React.ReactNode; title?: string }> = ({ active, solid, onClick, children, title }) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    title={title}
    className={`min-h-9 px-3 rounded-xl border text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      active
        ? solid
          ? 'bg-amber-500 text-stone-950 border-amber-400'
          : 'bg-amber-500/10 text-amber-200 border-amber-500/40'
        : 'bg-stone-900 border-stone-700/80 text-stone-300 hover:border-stone-600 hover:text-stone-100'
    }`}
  >
    {children}
  </button>
);

export const SetTopCards: React.FC<SetTopCardsProps> = ({ settings, onSelectCard, onAddToCollection, onAddToWishlist }) => {
  const t = useT();
  const today = useMemo(() => new Date().toLocaleDateString('sv-SE'), []);
  const [sets, setSets] = useState<MTGSet[]>([]);
  const [setsError, setSetsError] = useState(false);
  const [selection, setSelection] = useState<SetSelection | null>(null);
  const [view, setView] = useState<View>('split');
  const [showRangeList, setShowRangeList] = useState(false);
  const [limitDraft, setLimitDraft] = useState('');
  const [result, setResult] = useState<{ key: string; limit: number; data: TopCardsResponse } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setSetsError(false);
    topCardsApi
      .sets()
      .then((list) => {
        if (!alive) return;
        const initial = normalizeSelection(readSaved(), list, today);
        setSets(list);
        setSelection(initial);
        setLimitDraft(draftOf(initial.limit));
      })
      .catch(() => alive && setSetsError(true));
    return () => {
      alive = false;
    };
  }, [reloadKey, today]);

  const update = (patch: Partial<SetSelection>) => {
    if (patch.limit) setLimitDraft(draftOf(patch.limit));
    setSelection((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* brak dostępu do localStorage: wybór działa do odświeżenia strony */
      }
      return next;
    });
  };
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  const setsByCode = useMemo(() => new Map(sets.map((s) => [s.code, s])), [sets]);
  const recent = useMemo(() => recentMainSets(sets, today, 8), [sets, today]);
  const chosen = useMemo(() => (selection ? selectedSets(sets, selection) : []), [sets, selection]);
  const inRange = useMemo(() => (selection?.mode === 'range' ? setsInRange(sets, selection.from, selection.to, SET_KINDS) : []), [sets, selection]);
  const rangeList = inRange.filter((s) => selection?.kinds.includes(kindOf(s)));
  const limit = selection?.limit || 5;
  const key = chosen.map((s) => s.code).join(',');

  // Mniejszą liczbę kart pokazujemy z już pobranych danych
  const fresh = Boolean(result && result.key === key && result.limit >= limit);
  useEffect(() => {
    if (!key || fresh) {
      setError(null);
      return;
    }
    let alive = true;
    setError(null);
    const timer = window.setTimeout(() => {
      topCardsApi
        .get(key.split(','), limit)
        .then((data) => alive && setResult({ key, limit, data }))
        .catch((err) => alive && setError(err?.message || t('Nie udało się pobrać kart z wybranych dodatków.')));
    }, FETCH_DELAY_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [key, limit, fresh, reloadKey]);

  const loading = Boolean(key) && !fresh && !error;
  const lists = useMemo(() => {
    const out = {} as Record<TopRarity, ScryfallCard[]>;
    for (const r of TOP_RARITIES) out[r] = (result?.data.topCards[r] || []).slice(0, limit);
    return out;
  }, [result, limit]);
  const overall = useMemo(() => TOP_RARITIES.flatMap((r) => lists[r]).sort((a, b) => priceOf(b) - priceOf(a)).slice(0, limit), [lists, limit]);
  // Special mają tylko nieliczne dodatki, więc bez takich kart nie pokazujemy tej rzadkości
  const rarities = TOP_RARITIES.filter((r) => r !== 'special' || lists.special.length > 0);
  const activeView: View = view === 'special' && lists.special.length === 0 ? 'split' : view;

  if (setsError || !selection) {
    return (
      <div className="space-y-6 pb-12">
        <PageHeader title={t('Top z dodatku')} />
        {setsError ? (
          <div className="bg-stone-900 border border-stone-800 rounded-2xl p-10 text-center space-y-4">
            <p className="text-sm text-stone-300">{t('Nie udało się pobrać listy dodatków.')}</p>
            <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((k) => k + 1)}>{t('Spróbuj ponownie')}</button>
          </div>
        ) : (
          <div className="flex justify-center py-20" role="status" aria-label={t('Ładowanie...')}><Loader2 className="w-8 h-8 text-amber-400 animate-spin" /></div>
        )}
      </div>
    );
  }

  const isRange = selection.mode === 'range';
  const setEnd = (end: 'from' | 'to', code: string) => {
    const next = { from: selection.from, to: selection.to, [end]: code };
    const date = (c: string) => setsByCode.get(c)?.released_at || '';
    // Odwrotna kolejność: zamieniamy końce miejscami, żeby pola zawsze czytało się od starszego
    update(date(next.from) > date(next.to) ? { from: next.to, to: next.from, excluded: [] } : { ...next, excluded: [] });
  };
  const monthOf = (s?: MTGSet) => (s?.released_at ? new Date(`${s.released_at}T12:00:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) : '');
  const single = chosen.length === 1 ? chosen[0] : null;
  const sum = (r: TopRarity) => lists[r].reduce((acc, c) => acc + priceOf(c), 0) * settings.eurToPlnRate;
  const table = (cards: ScryfallCard[], showRarity = false) => (
    <TopCardsTable
      cards={cards}
      setsByCode={setsByCode}
      showSet={!single}
      showRarity={showRarity}
      eurToPln={settings.eurToPlnRate}
      onSelectCard={onSelectCard}
      onAddToCollection={onAddToCollection}
      onAddToWishlist={onAddToWishlist}
    />
  );

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        title={t('Top z dodatku')}
        description={t('Najdroższe karty każdej rzadkości z wybranych dodatków, według Cardmarket Trend. Każda karta liczy się w dodatku raz, w zwykłym wydaniu.')}
        meta={<span className="tabular-nums">1 EUR = {settings.eurToPlnRate.toFixed(2)} PLN (NBP)</span>}
      />

      {/* Wybór dodatków i liczby kart */}
      <section aria-label={t('Wybór dodatków')} className="bg-stone-900 border border-stone-800 rounded-2xl p-4 sm:p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div>
            <p id="set-top-mode" className="text-xs font-medium text-stone-400 mb-1.5">{t('Dodatki')}</p>
            <div role="group" aria-labelledby="set-top-mode" className="grid grid-cols-2 sm:inline-grid p-1 rounded-xl bg-stone-950 border border-stone-800">
              {([['picked', t('Wybrane')], ['range', t('Zakres od-do')]] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={selection.mode === mode}
                  onClick={() => update({ mode })}
                  className={`h-9 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${selection.mode === mode ? 'bg-stone-800 text-stone-50' : 'text-stone-400 hover:text-stone-200'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p id="set-top-limit" className="text-xs font-medium text-stone-400 mb-1.5">{t('Ile kart każdej rzadkości')}</p>
            <div role="group" aria-labelledby="set-top-limit" className="flex flex-wrap items-center gap-1.5">
              {TOP_LIMITS.map((n) => (
                <Chip key={n} solid active={limit === n} onClick={() => update({ limit: n })}><span className="tabular-nums">{n}</span></Chip>
              ))}
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_TOP_LIMIT}
                value={limitDraft}
                placeholder={t('Inna')}
                aria-label={t('Własna liczba kart, od 1 do {max}', { max: MAX_TOP_LIMIT })}
                title={t('Własna liczba kart, od 1 do {max}', { max: MAX_TOP_LIMIT })}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isInteger(n) && n >= 1 && n <= MAX_TOP_LIMIT) update({ limit: n });
                  // Po update: w trakcie pisania pole pokazuje wpisaną wartość, także 5 czy 10
                  setLimitDraft(e.target.value);
                }}
                onBlur={() => update({ limit: clampTopLimit(limitDraft, limit) })}
                className="w-[4.5rem] h-9 px-2 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded-xl bg-stone-950 border border-stone-700 text-sm text-stone-100 placeholder-stone-500 tabular-nums focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
        </div>

        {isRange ? (
          <>
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <SetPicker label={t('Od dodatku')} sets={sets} selected={[selection.from]} onSelect={(code) => setEnd('from', code)} />
                <SetPicker label={t('Do dodatku')} sets={sets} selected={[selection.to]} onSelect={(code) => setEnd('to', code)} />
              </div>
              <div className={QUICK_ROW}>
                {RANGE_PRESETS.map((p) => {
                  const range = recentRange(sets, today, p.years);
                  return range && (
                    <Chip key={p.label} active={range.from === selection.from && range.to === selection.to} onClick={() => update({ ...range, excluded: [] })}>
                      {t(p.label)}
                    </Chip>
                  );
                })}
              </div>
            </div>
            <div>
              <p id="set-top-kinds" className="text-xs font-medium text-stone-400 mb-1.5">{t('Uwzględnij w zakresie')}</p>
              <div role="group" aria-labelledby="set-top-kinds" className="flex flex-wrap gap-1.5">
                {SET_KINDS.map((k) => {
                  const on = selection.kinds.includes(k);
                  return (
                    <Chip key={k} active={on} onClick={() => update({ kinds: toggle(selection.kinds, k) })}>
                      {on && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      {t(KIND_LABELS[k])}
                      <span className="text-xs opacity-70 tabular-nums">{inRange.filter((s) => kindOf(s) === k).length}</span>
                    </Chip>
                  );
                })}
              </div>
            </div>
            {rangeList.length > 0 && (
              <div className="border-t border-stone-800 pt-4">
                <button type="button" aria-expanded={showRangeList} onClick={() => setShowRangeList((v) => !v)} className="flex items-center gap-2 text-sm text-stone-300 hover:text-stone-50 cursor-pointer">
                  <ChevronDown className={`w-4 h-4 transition-transform ${showRangeList ? 'rotate-180' : ''}`} />
                  <span>
                    {t('W zakresie:')} <strong className="font-semibold text-stone-50 tabular-nums">{setsCount(chosen.length)}</strong>
                    {rangeList.length > chosen.length && <span className="text-stone-400">, {t('pominięte: {n}', { n: rangeList.length - chosen.length })}</span>}
                  </span>
                </button>
                {showRangeList && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs text-stone-400">{t('Kliknij dodatek, żeby go pominąć lub przywrócić.')}</p>
                    <div className="flex flex-wrap gap-1.5 max-h-64 overflow-y-auto overscroll-contain">
                      {rangeList.map((s) => {
                        const off = selection.excluded.includes(s.code);
                        return (
                          <button
                            key={s.code}
                            type="button"
                            aria-pressed={!off}
                            onClick={() => update({ excluded: toggle(selection.excluded, s.code) })}
                            title={`${s.code.toUpperCase()}, ${s.released_at}`}
                            className={`min-h-9 sm:min-h-8 px-2.5 rounded-lg border text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${off ? 'border-stone-800 text-stone-500 line-through' : 'border-stone-700 bg-stone-950 text-stone-200 hover:border-stone-500'}`}
                          >
                            <SetIcon set={s} className={`w-3.5 h-3.5 ${off ? 'opacity-30' : ''}`} />
                            {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <SetPicker label={t('Dodaj dodatki do porównania')} sets={sets} selected={selection.picked} multiple onSelect={(code) => update({ picked: toggle(selection.picked, code) })} />
            {chosen.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {chosen.map((s) => (
                  <span key={s.code} className="h-9 pl-3 pr-1 rounded-xl border border-amber-500/40 bg-amber-500/10 text-sm text-amber-100 inline-flex items-center gap-2 max-w-full">
                    <SetIcon set={s} />
                    <span className="truncate">{s.name}</span>
                    <button type="button" onClick={() => update({ picked: toggle(selection.picked, s.code) })} aria-label={t('Usuń dodatek {name}', { name: s.name })} className="p-1.5 rounded-lg text-amber-200/70 hover:text-amber-50 hover:bg-amber-500/20 cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
                {chosen.length > 1 && <button type="button" className="btn btn-ghost" onClick={() => update({ picked: [] })}>{t('Wyczyść')}</button>}
              </div>
            )}
            <div>
              <p id="set-top-recent" className="text-xs font-medium text-stone-400 mb-1.5">{t('Najnowsze dodatki')}</p>
              <div role="group" aria-labelledby="set-top-recent" className={QUICK_ROW}>
                {recent.map((s) => (
                  <Chip key={s.code} active={selection.picked.includes(s.code)} onClick={() => update({ picked: toggle(selection.picked, s.code) })}>
                    <SetIcon set={s} className="w-3.5 h-3.5" />
                    {s.name}
                  </Chip>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      {chosen.length === 0 ? (
        <div className="bg-stone-900 border border-stone-800 rounded-2xl p-10 text-center space-y-1.5">
          <Info className="w-7 h-7 text-amber-400 mx-auto" />
          <p className="text-sm font-semibold text-stone-200">{t('Wybierz co najmniej jeden dodatek')}</p>
          <p className="text-sm text-stone-400">{isRange ? t('Włącz któryś rodzaj dodatków albo zmień zakres.') : t('Wyszukaj dodatek po nazwie, kodzie lub roku albo kliknij jeden z najnowszych.')}</p>
        </div>
      ) : error ? (
        <div className="bg-stone-900 border border-rose-900/50 rounded-2xl p-10 text-center space-y-4">
          <AlertCircle className="w-7 h-7 text-rose-400 mx-auto" />
          <p className="text-sm text-stone-200">{error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((k) => k + 1)}>{t('Spróbuj ponownie')}</button>
        </div>
      ) : !result ? (
        <div className="flex justify-center py-20" role="status" aria-label={t('Ładowanie...')}><Loader2 className="w-8 h-8 text-amber-400 animate-spin" /></div>
      ) : (
        <div className="space-y-4" aria-busy={loading}>
          {/* Podsumowanie wyboru */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {single && <SetIcon set={single} className="w-9 h-9" />}
              <div className="min-w-0">
                <h3 className="text-lg font-semibold text-stone-50 flex items-center gap-2">
                  <span className="truncate">{single ? single.name : setsCount(chosen.length)}</span>
                  {loading && <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" aria-label={t('Ładowanie...')} />}
                </h3>
                <p className="text-sm text-stone-400">
                  {single ? (
                    <>
                      {single.code.toUpperCase()}, {monthOf(single)}
                      {single.scryfall_uri && (
                        <a href={single.scryfall_uri} target="_blank" rel="noopener noreferrer" className="ml-2 text-amber-400 hover:text-amber-300 inline-flex items-center gap-1">
                          Scryfall <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </>
                  ) : (
                    t('od: {from}, do: {to}', { from: monthOf(chosen[0]), to: monthOf(chosen[chosen.length - 1]) })
                  )}
                </p>
              </div>
            </div>
            {overall.length > 0 && (
              <dl className={`grid grid-cols-2 sm:flex gap-x-8 gap-y-3 transition-opacity ${loading ? 'opacity-50' : ''}`}>
                <div className="col-span-2 min-w-0">
                  <dt className="text-xs text-stone-400">{t('Najdroższa karta')}</dt>
                  <dd className="text-sm font-semibold text-stone-50 truncate">
                    {overall[0].name}, <span className="tabular-nums text-emerald-400">{formatCurrency(priceOf(overall[0]) * settings.eurToPlnRate, 'PLN')}</span>
                  </dd>
                </div>
                {(['mythic', 'rare'] as const).filter((r) => lists[r].length > 0).map((r) => (
                  <div key={r}>
                    <dt className="text-xs text-stone-400">{t('Suma top {n} {rarity}', { n: lists[r].length, rarity: RARITIES[r].label })}</dt>
                    <dd className="text-sm font-semibold text-emerald-400 tabular-nums">{formatCurrency(sum(r), 'PLN')}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {/* Widok wyników */}
          <div role="group" aria-label={t('Widok wyników')} className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <Chip solid active={activeView === 'split'} onClick={() => setView('split')}>{t('Według rzadkości')}</Chip>
            <Chip solid active={activeView === 'overall'} onClick={() => setView('overall')}>{t('Łączny ranking')}</Chip>
            <span className="w-px h-6 bg-stone-800 shrink-0 mx-1" aria-hidden="true" />
            {rarities.map((r) => (
              <Chip key={r} solid active={activeView === r} onClick={() => setView(r)}>
                <span className={`w-2 h-2 rounded-full ${RARITIES[r].dot}`} aria-hidden="true" />
                {RARITIES[r].label}
              </Chip>
            ))}
          </div>

          {result.data.incomplete && (
            <p className="text-sm text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3">{t('Części dodatków nie udało się teraz pobrać ze Scryfall, więc ranking może być niepełny.')}</p>
          )}

          <div className={`space-y-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            {overall.length === 0 ? (
              <div className="bg-stone-900 border border-stone-800 rounded-2xl p-10 text-center space-y-1.5">
                <Info className="w-7 h-7 text-amber-400 mx-auto" />
                <p className="text-sm font-semibold text-stone-200">{t('Brak cen dla wybranych dodatków')}</p>
                <p className="text-sm text-stone-400">{t('Cardmarket nie podaje jeszcze cen tych kart. Wybierz inny dodatek.')}</p>
              </div>
            ) : activeView === 'overall' ? (
              <section className="bg-stone-900 border border-stone-800 rounded-2xl overflow-hidden">
                <h4 className="px-4 py-3 border-b border-stone-800 text-sm font-semibold text-stone-100">{t('Top {n}', { n: overall.length })}, {t('wszystkie rzadkości razem')}</h4>
                {table(overall, true)}
              </section>
            ) : (
              rarities
                .filter((r) => activeView === 'split' || activeView === r)
                .map((r) => (
                  <section key={r} className="bg-stone-900 border border-stone-800 rounded-2xl overflow-hidden">
                    <h4 className="px-4 py-3 border-b border-stone-800 text-sm font-semibold text-stone-100 flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${RARITIES[r].dot}`} aria-hidden="true" />
                      {RARITIES[r].label}
                      <span className="text-stone-400 font-normal tabular-nums">{t('Top {n}', { n: lists[r].length })}</span>
                    </h4>
                    {lists[r].length > 0 ? table(lists[r]) : <p className="px-4 py-5 text-sm text-stone-400">{t('Brak kart tej rzadkości z ceną.')}</p>}
                  </section>
                ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
