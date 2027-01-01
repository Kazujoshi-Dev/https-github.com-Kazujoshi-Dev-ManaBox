/**
 * Rozpoznawanie roli karty z typu i tekstu reguł (Lands, rampa, dobieranie, usuwanie, czyszczenie planszy).
 * Wspólne dla asystenta budowy, statystyk talii i zalecanej liczby Lands.
 */
import type { ScryfallCard } from '../../types';
import type { Role } from '../../utils/assistantTargets';

export function isLand(card: ScryfallCard): boolean {
  const front = card.card_faces?.[0]?.type_line || card.type_line || '';
  return /\bland\b/i.test(front);
}

const TARGET = String.raw`(?:creature|artifact|enchantment|planeswalker|battle|permanent|nonland permanent|spell)`;
const REMOVAL_PATTERNS = [
  new RegExp(String.raw`\b(?:destroy|exile) (?:up to (?:one|two|three|x) )?(?:another )?target (?:[\w-]+ )*?${TARGET}s?\b(?! you control)`),
  /\bdeals? (?:\d+|x|that much) damage to (?:any target|(?:up to one )?target (?:creature|planeswalker|player or planeswalker|battle))/,
  new RegExp(String.raw`\breturn (?:up to one )?target (?:[\w-]+ )*?(?:creature|permanent|nonland permanent)s?(?! you control)[^.]* to (?:its|their) owner(?:'s|s') hands?`),
  /\bcounter target (?:[\w-]+ )*?spell/,
  /\btarget (?:player|opponent) sacrifices\b/,
  /\bfights? (?:up to one )?(?:another )?target creature/,
  /\btarget creature(?! you control)[^.]* gets -(?:\d+|x)\/-(?:\d+|x)/,
  /\bowner of target (?:[\w-]+ )*?permanent shuffles it into\b/,
  /\bput target (?:[\w-]+ )*?(?:creature|permanent|nonland permanent)(?! you control)[^.]* (?:on the bottom|on top|into) (?:of )?its owner's library/,
];
const WIPE_PATTERNS = [
  /\b(?:destroy|exile) all (?:other )?(?:[\w-]+ )*?(?:creatures|nonland permanents|permanents|artifacts|enchantments|planeswalkers)/,
  /\ball (?:other )?creatures get -(?:\d+|x)\/-(?:\d+|x)/,
  /\bdeals? (?:\d+|x) damage to each (?:other )?creature/,
  /\beach (?:player|opponent) sacrifices (?:all|a|two|three)\b/,
  /\breturn all (?:other )?(?:[\w-]+ )*?(?:creatures|nonland permanents|permanents) to (?:their|its) owners?'? hands?/,
];
export const DRAW_PATTERNS = [
  /\bdraws? (?:a|an|one|two|three|four|five|six|seven|x|that many|\d+) (?:additional )?cards?\b/,
  /\bdraws? cards equal to\b/,
  /\bexile the top [^.]*?cards? of your library[^.]*\.[^.]*\byou may (?:play|cast)\b/,
];
export const RAMP_PATTERNS = [
  /\bsearch your library for [^.]*?\b(?:land|forest|plains|island|swamp|mountain)s?\b[^.]*?onto the battlefield/,
  /\bput (?:up to (?:one|two) )?(?:a )?land cards? from your hand onto the battlefield/,
  /\byou may play (?:an|two) additional lands?\b/,
];
// Zdolność many na permanencie („{T}: Add {G}”, „Add one mana of any color”)
export const MANA_ABILITY = /\badd (?:\{[wubrgcs0-9x]\}|one mana|two mana|three mana|an amount of)/;

/** Karta dwustronna z Land na odwrocie (np. Malakir Rebirth). */
export function hasLandBack(card: ScryfallCard): boolean {
  return card.layout === 'modal_dfc' && !isLand(card) && /\bland\b/i.test(card.card_faces?.[1]?.type_line || '');
}

/**
 * Tekst reguł karty małymi literami. Przy Land na odwrocie tylko przód:
 * „{T}: Add {B}” z tylnej strony nie robi z karty rampy.
 */
export function cardText(card: ScryfallCard): string {
  const faces = (hasLandBack(card) ? card.card_faces?.slice(0, 1) : card.card_faces) ?? [];
  const parts = [card.oracle_text || '', ...faces.map((f) => f.oracle_text || '')];
  return parts.join('\n').toLowerCase();
}

export function frontType(card: ScryfallCard): string {
  return (card.card_faces?.[0]?.type_line || card.type_line || '').toLowerCase();
}

/** Role karty rozpoznane z typu i tekstu reguł. */
export function cardRoles(card: ScryfallCard): Role[] {
  if (isLand(card)) return ['lands'];
  const text = cardText(card);
  const type = frontType(card);
  const roles: Role[] = [];
  const permanent = !/\b(?:instant|sorcery)\b/.test(type);
  if (RAMP_PATTERNS.some((r) => r.test(text)) || (permanent && MANA_ABILITY.test(text))) roles.push('ramp');
  if (DRAW_PATTERNS.some((r) => r.test(text))) roles.push('draw');
  if (WIPE_PATTERNS.some((r) => r.test(text))) roles.push('wipe');
  if (REMOVAL_PATTERNS.some((r) => r.test(text))) roles.push('removal');
  return roles;
}
