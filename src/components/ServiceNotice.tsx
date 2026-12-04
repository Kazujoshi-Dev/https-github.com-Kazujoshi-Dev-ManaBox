import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useT } from '../i18n';

/**
 * Ogłoszenie dla użytkowników (awaria serwera i utrata danych, grudzień 2026).
 * Wyświetlane na stronie logowania i na górze aplikacji, dopóki użytkownik go nie zamknie.
 * Zamknięcie zapamiętujemy w przeglądarce. Nowe ogłoszenie = nowy NOTICE_ID.
 */
const NOTICE_ID = '2026-12-server-failure';
const STORAGE_KEY = `ms_notice_dismissed_${NOTICE_ID}`;

function isDismissed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

interface ServiceNoticeProps {
  className?: string;
}

export const ServiceNotice: React.FC<ServiceNoticeProps> = ({ className = '' }) => {
  const t = useT();
  const [hidden, setHidden] = useState(isDismissed);

  if (hidden) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* brak dostępu do localStorage: ukrywamy tylko do odświeżenia strony */
    }
    setHidden(true);
  };

  return (
    <section
      role="region"
      aria-labelledby="service-notice-title"
      className={`relative border-l-2 border-amber-400 bg-stone-900/95 border-y border-r border-y-stone-800 border-r-stone-800 rounded-r-xl pl-4 pr-11 py-4 text-stone-300 ${className}`}
    >
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('Zamknij')}
        title={t('Zamknij')}
        className="absolute top-2.5 right-2.5 w-8 h-8 inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
      <h2 id="service-notice-title" className="text-sm font-semibold text-amber-300">
        {t('Ważna informacja dla użytkowników')}
      </h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed max-w-[75ch]">
        <p>
          {t('Z przykrością informujemy, że w wyniku poważnej awarii serwera, na którym działał Mana Screw, utraciliśmy dane zapisane w serwisie. Mimo wielu prób nie udało się ich odzyskać. Oznacza to, że konta, kolekcje, talie i inne zapisane informacje trzeba niestety utworzyć od nowa.')}
        </p>
        <p>
          {t('Bardzo przepraszamy za tę sytuację i wszelkie utrudnienia, jakie spowodowała. Wiemy, ile czasu i pracy wielu z Was włożyło w budowanie swoich kolekcji.')}
        </p>
        <p>
          {t('Serwis działa już na nowym serwerze, a baza danych jest regularnie i automatycznie kopiowana. Dzięki temu w razie podobnej awarii w przyszłości dane będzie można przywrócić.')}
        </p>
        <p>{t('Dziękujemy za wyrozumiałość i za to, że jesteście z nami.')}</p>
        <p className="text-stone-400">{t('Zespół Mana Screw')}</p>
      </div>
    </section>
  );
};
