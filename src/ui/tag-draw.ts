/**
 * Words of a search as chips (sift.ts): the chosen ones in the field, the offered ones under it or, for a thumb, in one sliding line at the foot, and all of them by their sorts in
 * columns. It draws and says where to press; what a word means is the page's affair. One press puts a word on or takes it off, a held one denies it.
 */
import type { Zone } from './paint';
import { AMBER, BLACK, FAINT, GREEN, GREY, WHITE, fit, measure, type Box, type Dots } from './screen';

export interface Chip { id: string; name: string; /** Said after the name, where it is known. */ count?: string; on?: boolean; not?: boolean; /** The arrows are at it. */ lit?: boolean }
export interface Hand { press(id: string): void; deny(id: string): void }
/** A zone that a held press asks something else of (glass.ts). */
type Held = Zone & { held?: () => void };
const GAP = 5, HIGH = 12, STEP = 16;
const said = (c: Chip) => c.not ? 'not ' + c.name : c.name;
export const wideOf = (c: Chip): number => measure(said(c)) + (c.count ? measure(c.count) + 4 : 0) + (c.on || c.not ? 17 : 8);

/** One chip, its upper left corner at x, y. `finger`: least height of what is pressed. */
export function drawChip(d: Dots, c: Chip, x: number, y: number, z: Zone[], hand: Hand, finger = 0): number {
  const w = wideOf(c), set = c.on || c.not, high = Math.max(STEP, finger);
  if (set) d.rect(x, y, w, HIGH, c.not ? AMBER : GREEN); else d.frame(x, y, w, HIGH, c.lit ? WHITE : FAINT);
  if (c.lit && set) d.frame(x - 1, y - 1, w + 2, HIGH + 2, WHITE);
  const end = d.text(said(c), x + 4, y + 2, set ? BLACK : WHITE); if (c.count) d.text(c.count, end + 3, y + 2, set ? BLACK : GREY);
  if (set) for (let i = 0; i < 5; i++) { d.dot(x + w - 9 + i, y + 4 + i, BLACK); d.dot(x + w - 5 - i, y + 4 + i, BLACK); }
  const zone: Held = { id: 'tag-' + c.id, label: said(c) + (c.count ? ', ' + c.count : '') + (set ? ', take off' : ''), x: x - 2, y: y + Math.round((HIGH - high) / 2), w: w + 4, h: high, on: !!set, act: () => hand.press(c.id), held: () => hand.deny(c.id) };
  z.push(zone); return w;
}
/** Chips in at most so many lines of this width. The last line never holds a single one where the line before can give it company. */
export function laid(chips: readonly Chip[], most: number, lines: number): Chip[][] {
  const out: Chip[][] = [[]]; let x = 0;
  for (const c of chips) { const w = wideOf(c); if (x && x + w > most) { if (out.length === lines) break; out.push([]); x = 0; } out[out.length - 1]!.push(c); x += w + GAP; }
  const last = out[out.length - 1]!, before = out[out.length - 2]; if (last.length === 1 && before && before.length > 2) last.unshift(before.pop()!);
  return out.filter(l => l.length);
}
const across = (l: readonly Chip[]) => l.reduce((a, c) => a + wideOf(c) + GAP, -GAP);
/** Lines that end at `right`. Returns where the next thing may begin. */
export function drawLines(d: Dots, chips: readonly Chip[], right: number, y: number, most: number, lines: number, z: Zone[], hand: Hand, finger = 0): number {
  const step = Math.max(STEP, finger), all = laid(chips, most, lines);
  all.forEach((l, k) => { let x = right - across(l); for (const c of l) x += drawChip(d, c, x, y + k * step, z, hand, finger) + GAP; });
  return y + all.length * step;
}
/** The field: the chosen words, then what is typed. Where they do not all fit, the last ones stand and a mark says that there are more. */
export function drawField(d: Dots, chips: readonly Chip[], typed: string, right: number, y: number, most: number, z: Zone[], hand: Hand, hint: string, finger = 0): number {
  const text = measure(typed || ' ') + 14, room = most - Math.min(text, most * .6); let from = 0; while (from < chips.length - 1 && across(chips.slice(from)) + GAP > room - (from ? 10 : 0)) from++;
  const shown = chips.slice(from), chipsWide = shown.length ? Math.min(across(shown) + GAP, room) + (from ? 10 : 0) : 0, w = Math.min(most, Math.max(150, chipsWide + text)), x0 = right - w; let x = x0 + 1;
  // The field to type in lies beside the chips, so that those can be pressed.
  z.push({ id: 'find-field', label: hint, x: x0 + chipsWide, y: y - 3, w: w - chipsWide, h: Math.max(18, finger), act: () => {}, field: { text: typed, hint } });
  if (from) { d.icon('tri-left', x, y + 3, GREY); x += 10; }
  for (const c of shown) x += drawChip(d, c, x, y, z, hand, finger) + GAP;
  let part = typed; while (part && measure(part) > right - x - 9) part = part.slice(1);
  const at = part ? d.text(part, x + 1, y + 2) : x + 1; d.rect(at + 1, y + 1, 4, 9, GREEN); d.rect(x0, y + 15, w, 1, WHITE);
  return y + (finger ? 26 : 22);
}
/** One line in a box that slides sideways. `from`: how far it has slid; given back within its ends. */
export function drawSlide(d: Dots, chips: readonly Chip[], box: Box, from: number, z: Zone[], hand: Hand): number {
  const whole = across(chips), at = Math.min(Math.max(0, whole - box.w), Math.max(0, from)); let x = box.x - at + (whole < box.w ? box.w - whole : 0);
  // Only whole chips are drawn: half a word says nothing. The marks at the ends say that there are more.
  const y = box.y + Math.round((box.h - HIGH) / 2); for (const c of chips) { const w = wideOf(c); if (x >= box.x && x + w <= box.x + box.w) drawChip(d, c, x, y, z, hand, box.h); x += w + GAP; }
  if (at > 0) d.icon('tri-left', box.x - 8, y + 3, GREY); if (at < whole - box.w) d.icon('tri-right', box.x + box.w + 2, y + 3, GREY);
  return at;
}
export interface Sort { name: string; chips: readonly Chip[] }
/** All words by their sorts, in as many columns as stand side by side, the shortest filled next. Returns those that found no room. */
export function drawSorts(d: Dots, sorts: readonly Sort[], box: Box, z: Zone[], hand: Hand, finger = 0): Sort[] {
  const n = Math.max(1, Math.min(3, Math.floor((box.w + 16) / 186))), wide = Math.floor((box.w - 16 * (n - 1)) / n), step = Math.max(STEP, finger), foot = Array.from({ length: n }, () => box.y), left: Sort[] = [];
  for (const s of sorts) {
    if (!s.chips.length) continue; const lines = laid(s.chips, wide, 9), high = 13 + lines.length * step + 6, k = foot.indexOf(Math.min(...foot));
    if (foot[k]! + high > box.y + box.h) { left.push(s); continue; }
    // The first column is at the right, where the field already is.
    const right = box.x + box.w - k * (wide + 16); d.textEnd(fit(s.name, wide), right, foot[k]!, GREY); drawLines(d, s.chips, right, foot[k]! + 13, wide, 9, z, hand, finger); foot[k] = foot[k]! + high;
  }
  return left;
}
