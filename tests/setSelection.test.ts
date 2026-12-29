import test from 'node:test';
import assert from 'node:assert/strict';
import { clampTopLimit, normalizeSelection, recentRange, searchSets, selectedSets, setsInRange, SET_KINDS, topRarityOf, type SetSelection } from '../src/utils/setSelection';

const set = (code: string, name: string, released_at: string, set_type = 'expansion'): any => ({ id: code, code, name, released_at, set_type, card_count: 10 });
const SETS = [
  set('fut', 'Przyszły', '2027-02-05'),
  set('fra', 'Reality Fracture', '2026-10-02'),
  set('frc', 'Reality Fracture Commander', '2026-10-02', 'commander'),
  set('tfra', 'Reality Fracture Tokens', '2026-10-02', 'token'),
  set('afra', 'Reality Fracture Art Series', '2026-10-02', 'memorabilia'),
  set('msh', 'Marvel Super Heroes', '2026-06-26'),
  set('pfra', 'Promos', '2026-07-01', 'promo'),
  set('blb', 'Bloomburrow', '2024-08-02'),
  set('new', 'Nowy rodzaj', '2026-08-01', 'nieznany'),
  set('lea', 'Alpha', '1993-08-05', 'core')
];
const TODAY = '2026-12-29';
const codes = (list: any[]) => list.map((s) => s.code);
const sel = (patch: Partial<SetSelection>) => ({ ...normalizeSelection(null, SETS, TODAY), ...patch });

test('na start: najnowszy wydany dodatek główny, bez promek, tokenów i art series', () => {
  const s = sel({});
  assert.deepEqual([s.mode, s.picked, s.limit], ['picked', ['fra'], 5]);
  assert.ok(!s.kinds.includes('promo') && !s.kinds.includes('extras'));
});

test('zakres: włącznie, chronologicznie, także z odwróconymi końcami', () => {
  const kinds = ['main', 'commander', 'other'] as const;
  assert.deepEqual(codes(setsInRange(SETS, 'msh', 'fra', kinds)), ['msh', 'new', 'fra', 'frc']);
  assert.deepEqual(codes(setsInRange(SETS, 'fra', 'msh', kinds)), ['msh', 'new', 'fra', 'frc']);
  assert.equal(setsInRange(SETS, 'msh', 'fra', SET_KINDS).length, 7);
  assert.deepEqual(setsInRange(SETS, 'brak', 'brak', SET_KINDS), []);
});

test('pominięte dodatki i rodzaje nie wchodzą do rankingu', () => {
  const range = sel({ mode: 'range', from: 'msh', to: 'fra', excluded: ['new'] });
  assert.deepEqual(codes(selectedSets(SETS, range)), ['msh', 'fra', 'frc']);
  assert.deepEqual(codes(selectedSets(SETS, { ...range, kinds: ['extras'] })), ['afra', 'tfra']);
  assert.deepEqual(codes(selectedSets(SETS, sel({ picked: ['fra', 'lea', 'tfra'] }))), ['lea', 'fra', 'tfra']);
});

test('gotowe zakresy sięgają od dodatku sprzed podanej liczby lat do najnowszego wydanego', () => {
  assert.deepEqual(recentRange(SETS, TODAY, 1), { from: 'msh', to: 'fra' });
  assert.deepEqual(recentRange(SETS, TODAY, null), { from: 'lea', to: 'fra' });
});

test('zapisany wybór: śmieci i nieistniejące dodatki są odrzucane, pusty wybór zostaje pusty', () => {
  const s = normalizeSelection({ mode: 'x', picked: ['blb', 'zzz', 5], from: 'zzz', kinds: ['promo', 'x'], limit: 900 }, SETS, TODAY);
  assert.deepEqual([s.mode, s.picked, s.from, s.to, s.kinds, s.limit], ['picked', ['blb'], 'lea', 'fra', ['promo'], 100]);
  assert.deepEqual(normalizeSelection({ picked: [] }, SETS, TODAY).picked, []);
});

test('wyszukiwarka: tokeny ukryte, a po wpisaniu frazy na końcu', () => {
  assert.ok(!codes(searchSets(SETS, '')).includes('tfra'));
  assert.deepEqual(codes(searchSets(SETS, 'fracture')), ['fra', 'frc', 'tfra', 'afra']);
  assert.deepEqual(codes(searchSets(SETS, '2024')), ['blb']);
  assert.equal(searchSets(SETS, 'FRA')[0].code, 'fra');
});

test('liczba kart od 1 do 100, bonus razem ze special', () => {
  assert.deepEqual([clampTopLimit('50'), clampTopLimit(1000), clampTopLimit(0), clampTopLimit('abc')], [50, 100, 5, 5]);
  assert.deepEqual([topRarityOf('bonus'), topRarityOf('rare'), topRarityOf('x')], ['special', 'rare', null]);
});
