import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Dots, EDGE, WHITE } from '../../../src/ui/screen';
import { png, rig } from './rig';

const BRIGHT = [205, 190, 170];
const begun = (w = 720, h = 450) => { const r = rig(w, h); r.m.attach(r.engine); r.m.wake(); return r; };
const shot = (r: ReturnType<typeof rig>, name: string) => { const l = r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/live-${name}.png`, png(r.dots, BRIGHT)); } return l; };
const zone = (r: ReturnType<typeof rig>, id: string) => r.draw().zones.find(z => z.id === id);

it('has a bar beside a long list, dragged from where it is taken and pressed beside to be there', () => {
  const r = begun(); r.m.open('settings', { tab: 0 }); const p = r.m.page!, n = r.m.rows().length, bar = zone(r, 'scroll')!, fits = r.draw().zones.filter(z => /^row-/.test(z.id)).length; shot(r, 'settings');
  expect(n).toBeGreaterThan(fits); expect(p.top).toBe(0); const row = p.row;
  // Beside the handle: the middle of it comes under the hand.
  bar.slide!(0, .5, false); expect(Math.abs(p.top - (n - fits) / 2)).toBeLessThan(4); const mid = p.top; shot(r, 'settings-half');
  // On it: nothing jumps, and it goes with the hand.
  zone(r, 'scroll')!.slide!(0, .5, false); expect(Math.abs(p.top - mid)).toBeLessThanOrEqual(1); zone(r, 'scroll')!.slide!(0, 1, true); r.draw(); expect(r.m.page!.top).toBeGreaterThan(mid); const end = p.top;
  expect(zone(r, 'scroll-down')).toBeUndefined(); zone(r, 'scroll-up')!.act(); r.draw(); expect(p.top).toBe(end - 1); expect(zone(r, 'scroll-up')!.again).toBe(true);
  // What the keys have lit stays; the next key brings the view back to it.
  expect(p.row).toBe(row); r.m.press('down'); r.draw(); expect(p.top).toBeLessThanOrEqual(p.row);
});
it('has none where everything is in view, and one for the wheel of the mouse too', () => {
  const r = begun(); r.m.open('settings', { tab: 2 }); if (r.m.rows().length < 8) expect(zone(r, 'scroll')).toBeUndefined();
  r.m.open('settings', { tab: 0 }); r.draw().scroll!(3); r.draw(); expect(r.m.page!.top).toBe(3); r.draw().scroll!(-9); r.draw(); expect(r.m.page!.top).toBe(0);
});
it('stands inside the picture on every long page, wide, upright and low', () => {
  for (const [w, h] of [[720, 450], [234, 506], [506, 234]] as const) for (const id of ['settings', 'devices', 'colours', 'keys', 'path'] as const) {
    const r = begun(w, h); r.m.open(id); const l = r.draw(), b = l.zones.find(z => z.id === 'scroll'); if (!b) continue; shot(r, `${id}-${w}`);
    expect(b.x + 9, id).toBeLessThanOrEqual(w); expect(b.y + b.h, id).toBeLessThanOrEqual(h);
    b.slide!(0, 1, false); const top = r.m.page!.top; r.draw(); expect(top, id).toBeGreaterThan(0); expect(r.m.page!.top, id).toBe(top);
  }
});
it('keeps Find and Places at hand with a mouse and keys, the wheel lit or not', () => {
  const r = begun(); expect(zone(r, 'tool-find')).toBeDefined(); expect(zone(r, 'tool-places')).toBeDefined(); shot(r, 'rest');
  r.m.ring = false; r.m.touch(); expect(zone(r, 'tool-find')).toBeDefined(); expect(zone(r, 'tool-measure')).toBeUndefined(); shot(r, 'signs'); r.press('tool-places'); expect(r.m.page?.id).toBe('places');
});
it('looks about without a press in flight: the pointer is caught, let go for a page, and told of once', () => {
  const r = begun(), asked: boolean[] = []; r.m.out.holdPointer = on => { asked.push(on); }; r.m.hands.use('mouse');
  expect(r.m.steers).toBe(false); r.m.catchPointer(); expect(asked).toEqual([]);
  r.m.turn('fly'); expect(r.m.steers).toBe(true); expect(asked).toEqual([true]);
  r.m.caught(true); expect(r.m.told?.text).toBe('Mouse looks about, Esc frees it'); r.m.told = null; r.m.caught(false); r.m.caught(true); expect(r.m.told).toBeNull();
  r.m.open('find'); expect(r.m.pointed).toBe(true); expect(r.m.steers).toBe(false); r.m.esc(); expect(r.m.steers).toBe(true);
  r.m.hands.use('touch'); r.m.catchPointer(); expect(asked).toEqual([true]);
  r.m.hands.use('mouse'); r.m.turn('orbit'); expect(asked).toEqual([true, false]); expect(r.m.steers).toBe(false);
});
it('has the edge of the approved drawings: one dot all round, nearly black, and behind it a shade that ends within six more', () => {
  const d = new Dots(60, 40), at = (x: number, y: number) => d.data[y * 60 + x]!; d.glow = 0; d.rect(30, 20, 1, 1, WHITE); d.finish();
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]] as const) expect(at(30 + a, 20 + b)).toBe(EDGE);
  const s = [2, 3, 4, 5, 6, 7].map(k => at(30 + k, 20) >>> 24); expect(s[0]).toBeGreaterThan(0); expect(s[0]).toBeLessThan(120); for (let i = 1; i < s.length; i++) expect(s[i]!).toBeLessThanOrEqual(s[i - 1]!); expect(at(39, 20)).toBe(0);
  d.clear(); expect(d.data.every(c => c === 0)).toBe(true);
});
