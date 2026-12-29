import React, { Suspense } from 'react';

const Spinner: React.FC = () => (
  <div role="status" className="w-10 h-10 rounded-full border-4 border-amber-500/20 border-t-amber-500 animate-spin" />
);

/** Zakładka ładowana dopiero przy otwarciu: do tego czasu kółko w miejscu treści. */
export const TabBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={<div className="flex justify-center py-20"><Spinner /></div>}>{children}</Suspense>
);

/** Cała strona ładowana dopiero przy otwarciu (publiczna oferta, lista życzeń, talia). */
export const PageBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={<div className="min-h-dvh bg-stone-950 flex items-center justify-center"><Spinner /></div>}>{children}</Suspense>
);

/**
 * Okno ładowane dopiero przy otwarciu. Każde okno ma osobną granicę,
 * żeby otwieranie kolejnego nie chowało na chwilę tego, które już jest na ekranie.
 */
export const ModalBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={<div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center"><Spinner /></div>}>{children}</Suspense>
);
