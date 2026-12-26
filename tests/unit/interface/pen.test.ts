import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/pen-${name}.png`, png(r.dots)); } };
const begun = (w = 720, h = 450) => { const r = rig(w, h); r.m.attach(r.engine); r.m.settings.first = false; r.m.wake(); r.m.hands.use('pad'); r.m.open('find'); return r; };
it('writes with the buttons of a pad, and goes on to what was found', () => {
  const r = begun(), m = r.m, go = (id: 'left' | 'right' | 'up' | 'down', n = 1) => { for (let i = 0; i < n; i++) m.press(id); }; expect(r.draw().zones.some(z => z.id.startsWith('letter-'))).toBe(false); r.hold('pad:3'); expect(m.page!.letter).toBe(0); expect(r.draw().zones.filter(z => z.id.startsWith('letter-'))).toHaveLength(41);
  go('right', 4); r.hold('pad:0'); go('left', 5); r.hold('pad:0'); expect(m.page!.q).toBe('ez'); r.hold('pad:2'); expect(m.page!.q).toBe('e'); go('right', 24); r.hold('pad:0'); go('left', 8); r.hold('pad:0'); expect(m.page!.q).toBe('exp'); shot(r, 'letters');
  go('down'); expect(m.page!.letter).toBe(26 + 14); r.hold('pad:0'); expect(m.page!.q).toBe('exp '); r.hold('pad:2'); go('down'); expect(m.page!.letter).toBeUndefined(); expect(m.page!.id).toBe('find'); expect(m.rows().length).toBeGreaterThan(0); shot(r, 'found');
});
it('fits a narrow window, and is not offered to a keyboard', () => {
  const r = begun(234, 506); r.hold('pad:3'); const z = r.draw().zones.filter(x => x.id.startsWith('letter-')); expect(Math.min(...z.map(x => x.x))).toBeGreaterThanOrEqual(0); shot(r, 'narrow'); r.hold('pad:3'); expect(r.m.page!.letter).toBeUndefined();
  r.m.hands.use('keys'); expect(r.draw().zones.some(x => x.id === 'line-several')).toBe(false);
});
