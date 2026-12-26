import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/letters-${name}.png`, png(r.dots)); } };
const begun = (w = 720, h = 450) => { const r = rig(w, h); r.m.attach(r.engine); r.m.settings.first = false; r.m.wake(); return r; }, zones = (r: ReturnType<typeof rig>) => r.draw().zones.map(z => z.id);
it('puts the keys at their places, on the wheel and at the lower left, and takes them away again', () => {
  const r = begun(); r.m.act('keys'); expect(r.m.page!.id).toBe('keys'); const z = zones(r); expect(z.filter(x => x.startsWith('mode-'))).toHaveLength(8); expect(z.some(x => x.startsWith('row-'))).toBe(false); expect(Object.values(r.m.duty()).every(d => !d[1])).toBe(true); shot(r, 'keys');
  r.m.act('keys'); expect(r.m.page).toBeNull(); r.m.act('keys'); r.draw(); r.m.act('fly'); expect(r.m.mode).toBe('fly'); r.m.act('keys'); shot(r, 'fly');
  r.m.hands.use('pad'); shot(r, 'pad');
});
it('keeps the list where there is no room for them, and for fingers', () => {
  for (const [w, h] of [[234, 506], [480, 300]] as const) { const r = begun(w, h); r.m.act('keys'); expect(zones(r).some(x => x.startsWith('row-')), `${w}`).toBe(true); expect(r.m.duty().down[1]).not.toBeNull(); }
  const r = begun(); r.m.hands.use('touch'); r.m.act('keys'); expect(zones(r).some(x => x.startsWith('row-'))).toBe(true);
});
it('leads from the strip down to the places', () => {
  const r = begun(); r.m.pictures = [{ ...r.engine.saved(), id: 3 }]; r.m.open('strip', { row: 0 }); expect(r.m.duty().down[0]).toBe('Places'); r.m.press('down'); expect(r.m.page!.id).toBe('places'); expect(r.m.tabs()[r.m.page!.tab]).toBe('Scenes'); r.draw();
});
it('keeps one value on the bottom line when the list of a galaxy is shut', () => {
  const r = begun(); r.m.turn('make'); r.m.esc(); expect(r.m.page).toBeNull(); expect(r.m.mode).toBe('make'); expect(r.m.state()[0]).toMatch(/^Mass .* suns$/); const d = r.m.duty(); expect([d.left[0], d.right[0], d.down[0], d.set[0]]).toEqual(['Less', 'More', 'Gas', 'New']);
  for (let i = 0; i < 3; i++) r.m.press('down'); expect(r.m.state()[0]).toMatch(/^Bar /); const bar = r.session.params.bar; r.m.press('right'); expect(r.session.params.bar).toBeGreaterThan(bar); shot(r, 'one'); const seed = r.session.params.seed; r.m.press('set'); expect(r.session.params.seed).not.toBe(seed);
});
