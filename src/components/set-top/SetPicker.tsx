import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { MTGSet } from '../../types';
import { searchSets } from '../../utils/setSelection';
import { useT } from '../../i18n';
import { SetIcon } from './SetIcon';

const MAX_VISIBLE = 80;

interface SetPickerProps {
  label: string;
  sets: MTGSet[];
  selected: string[];
  /** Wybór wielu: lista zostaje otwarta, a kliknięcie włącza i wyłącza dodatek. */
  multiple?: boolean;
  onSelect: (code: string) => void;
}

/** Wyszukiwarka dodatków z listą (nazwa, kod lub rok). Działa też z klawiatury: strzałki, Enter, Escape. */
export const SetPicker: React.FC<SetPickerProps> = ({ label, sets, selected, multiple = false, onSelect }) => {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const found = useMemo(() => (open ? searchSets(sets, term) : []), [open, sets, term]);
  const visible = found.slice(0, MAX_VISIBLE);
  const current = multiple ? undefined : sets.find((s) => s.code === selected[0]);

  const close = () => {
    setOpen(false);
    setTerm('');
    setActive(0);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (code: string) => {
    onSelect(code);
    if (!multiple) close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      setActive((i) => Math.max(0, Math.min(visible.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' && open && visible[active]) {
      e.preventDefault();
      choose(visible[active].code);
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      close();
    }
  };

  return (
    <div
      ref={rootRef}
      className="relative min-w-0"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close();
      }}
    >
      <label htmlFor={`${id}-input`} className="block text-xs font-medium text-stone-400 mb-1.5">{label}</label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none flex">
          {current && !open ? <SetIcon set={current} /> : <Search className="w-4 h-4 text-stone-500" />}
        </span>
        <input
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && visible[active] ? `${id}-${visible[active].code}` : undefined}
          autoComplete="off"
          value={open ? term : current ? `${current.name} (${current.code.toUpperCase()})` : ''}
          placeholder={current?.name || t('Nazwa, kod lub rok, np. Bloomburrow, blb, 2024')}
          onChange={(e) => {
            setTerm(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="w-full h-11 bg-stone-950 border border-stone-700 hover:border-stone-600 focus:border-amber-500 text-stone-100 placeholder-stone-500 text-sm rounded-xl pl-10 pr-10 focus:outline-none focus:ring-1 focus:ring-amber-500 transition-colors truncate"
        />
        <ChevronDown className={`absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none transition-transform ${open ? 'rotate-180' : ''}`} />
      </div>

      {open && (
        <div className="absolute inset-x-0 mt-1.5 bg-stone-900 border border-stone-700 rounded-xl shadow-2xl z-40 overflow-hidden">
          {visible.length === 0 ? (
            <p className="p-4 text-center text-sm text-stone-400">{t('Nie znaleziono dodatku pasującego do "{term}"', { term })}</p>
          ) : (
            <ul ref={listRef} id={`${id}-list`} role="listbox" aria-label={label} aria-multiselectable={multiple} className="max-h-72 overflow-y-auto overscroll-contain p-1">
              {visible.map((s, i) => {
                const isSelected = selected.includes(s.code);
                return (
                  <li
                    key={s.code}
                    id={`${id}-${s.code}`}
                    role="option"
                    aria-selected={isSelected}
                    // Fokus zostaje w polu, więc można od razu pisać dalej
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => setActive(i)}
                    onClick={() => choose(s.code)}
                    className={`flex items-center gap-2.5 px-2.5 py-2.5 sm:py-2 rounded-lg text-sm cursor-pointer ${i === active ? 'bg-stone-800' : ''} ${isSelected ? 'text-amber-300' : 'text-stone-200'}`}
                  >
                    {multiple && (
                      <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${isSelected ? 'bg-amber-500 border-amber-400 text-stone-950' : 'border-stone-600'}`}>
                        {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                      </span>
                    )}
                    <SetIcon set={s} />
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span className="text-[11px] text-stone-400 tabular-nums shrink-0">
                      {s.code.toUpperCase()} · {s.released_at?.slice(0, 4)}
                    </span>
                    {!multiple && isSelected && <Check className="w-4 h-4 shrink-0" />}
                  </li>
                );
              })}
            </ul>
          )}
          {found.length > MAX_VISIBLE && (
            <p className="px-3 py-2 border-t border-stone-800 text-[11px] text-stone-400">{t('Wpisz nazwę, kod lub rok, żeby zobaczyć starsze dodatki.')}</p>
          )}
        </div>
      )}
    </div>
  );
};
