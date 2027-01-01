import { useEffect, useState } from 'react';
import { edhrecApi, type EdhrecCommanderData } from '../../services/api';

// Jedno zapytanie na dowódcę na czas sesji: asystent budowy i sugestie korzystają z tych samych danych
const cache = new Map<string, Promise<EdhrecCommanderData | null>>();

/** null = sugestie EDHREC wyłączone na serwerze. */
function load(name: string): Promise<EdhrecCommanderData | null> {
  const key = name.toLowerCase();
  let p = cache.get(key);
  if (!p) {
    p = edhrecApi.commander(name).then((d) => ('disabled' in d ? null : d));
    // Wyłączenia nie zapamiętujemy: po ponownym włączeniu sugestie wracają bez odświeżania strony
    p.then((d) => d || cache.delete(key), () => undefined);
    // Błąd (np. EDHREC chwilowo niedostępny) nie zostaje w pamięci, następna próba pyta ponownie
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Dane EDHREC dla dowódcy (najczęściej grane karty), wspólne dla wszystkich paneli talii. */
export function useEdhrecCommander(commanderName: string) {
  const [data, setData] = useState<EdhrecCommanderData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [disabled, setDisabled] = useState(false);

  useEffect(() => {
    if (!commanderName) {
      setData(null);
      setError(null);
      setDisabled(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    load(commanderName)
      .then((d) => !cancelled && (setData(d), setDisabled(!d)))
      .catch((e) => !cancelled && (setError(e.message), setData(null)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [commanderName]);

  return { data, error, loading, disabled };
}
