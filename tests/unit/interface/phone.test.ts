/** On a phone nothing falls off the line, nothing stands in the system's edges, and a list can be pushed past its lit line. */
import { expect, it } from 'vitest';
import { frameOf } from '../../../src/ui/paint';
import { rig } from './rig';

const EDGES = { l: 0, t: 28, r: 0, b: 21 }, SIDE = { l: 28, t: 0, r: 28, b: 13 };
const held = (w: number, h: number, scene?: string) => { const r = rig(w, h); r.m.attach(r.engine); r.m.settings.first = false; if (scene) { r.engine.loadScene(scene); r.run(20); } r.m.wake(); r.m.hands.use('touch'); return r; };
it('leaves every frame without edges as it was', () => { for (const [w, h] of [[720, 450], [234, 507], [507, 234]] as const) { const f = frameOf(w, h); expect([f.W, f.H, f.from]).toEqual([w, h, 0]); } });
it('says every word: none falls off a narrow line', () => {
  for (const [w, h] of [[234, 507], [242, 396], [507, 234]] as const) for (const go of ['orbit', 'fly', 'light', 'look', 'map'] as const) {
    const r = held(w, h, 'system:1719'); if (go === 'look' || go === 'map') { r.m.turn('orbit'); r.m.act(go); r.run(go === 'map' ? 20 : .1); r.m.wake(); } else r.m.turn(go); r.m.told = null; const ids = r.draw().zones.map(z => z.id);
    for (const [d, [text, deed]] of Object.entries(r.m.duty())) if (text && deed) expect(ids, `${w} ${go}`).toContain('line-' + d);
    if (go === 'look') expect(ids).toContain('line-stopEsc'); if (go === 'map') expect(ids).toContain('line-map');
  }
});
it('keeps the edges of the system free', () => {
  for (const [w, h, i] of [[234, 507, EDGES], [507, 234, SIDE]] as const) for (const go of ['orbit', 'camera', 'settings'] as const) {
    const r = held(w, h); r.m.inset = i; if (go === 'settings') r.m.act(go); else r.m.turn(go); r.m.told = null; const z = r.draw().zones;
    for (const q of z) { expect(q.y + q.h, go + q.id).toBeLessThanOrEqual(h - i.b + 4); expect(q.y, go + q.id).toBeGreaterThanOrEqual(i.t - 2); expect(q.x, go + q.id).toBeGreaterThanOrEqual(i.l - 4); expect(q.x + q.w, go + q.id).toBeLessThanOrEqual(w - i.r + 4); }
  }
});
it('lets a finger push the lit line out of view, and an arrow brings it back', () => {
  const r = held(234, 507); r.m.act('settings'); r.m.tab(0, 1); r.draw(); const p = r.m.page!; p.row = 1; p.top = 4; p.loose = true; r.m.touch(); r.draw(); expect(p.top).toBe(4); r.m.press('down'); r.draw(); expect(p.top).toBeLessThan(4);
});
