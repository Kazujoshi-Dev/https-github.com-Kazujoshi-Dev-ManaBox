import { useEffect, useState } from 'react';
import { edhrecApi, spellbookApi, type DeckSynergyResult } from '../../services/api';
import { cardNameKey } from '../../utils/cardAvailability';
import { t } from '../../i18n';

const POLL_MS = 2500;
/** Po zmianie talii chwila na kolejne zmiany, zanim policzymy od nowa. */
const SETTLE_MS = 800;

export interface DeckSynergyState {
  result: DeckSynergyResult | null;
  /** Karty w pełnych combo talii (klucze kart). */
  inCombo: Set<string>;
  progress: { ready: number; total: number; eta: number } | null;
  error: string | null;
}

const EMPTY: DeckSynergyState = { result: null, inCombo: new Set(), progress: null, error: null };

async function comboCards(commander: string, names: string[]): Promise<Set<string>> {
  try {
    const res = await spellbookApi.findDeckCombos(commander ? [commander] : [], names);
    return new Set((res.results?.included || []).flatMap((v) => (v.uses || []).map((u) => cardNameKey(u.card?.name || ''))));
  } catch {
    return new Set(); // bez danych o combo analiza działa dalej
  }
}

/**
 * Analiza synergii talii. Rusza dopiero po włączeniu (`attempt` > 0), bo pierwsze sprawdzenie pobiera
 * dane wielu kart. Po zmianie talii liczy się od nowa, a do tego czasu zostaje poprzedni wynik.
 */
export function useDeckSynergy(commander: string, names: string[], candidates: string[], attempt: number): DeckSynergyState {
  const [state, setState] = useState<DeckSynergyState>(EMPTY);
  const key = JSON.stringify([commander, names, candidates]);

  useEffect(() => {
    if (!attempt) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    setState((s) => ({ ...s, error: null, progress: s.result ? null : { ready: 0, total: names.length, eta: 0 } }));
    const combos = comboCards(commander, names);
    const ask = async () => {
      try {
        const res = await edhrecApi.deckSynergy(names, candidates);
        if (cancelled) return;
        if (res.done === false) {
          setState((s) => ({ ...s, progress: { ready: res.ready, total: res.total, eta: res.eta } }));
          timer = setTimeout(ask, POLL_MS);
          return;
        }
        const inCombo = await combos;
        if (!cancelled) setState({ result: res, inCombo, progress: null, error: null });
      } catch (err: any) {
        if (!cancelled) setState((s) => ({ ...s, progress: null, error: err?.message || t('Nie udało się sprawdzić synergii.') }));
      }
    };
    timer = setTimeout(ask, SETTLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // `key` zastępuje listy nazw, które powstają na nowo przy każdym rysowaniu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  return state;
}
