import { expect, it } from 'vitest';
import { rig } from './rig';

it.each([[378, 236], [506, 234], [400, 330], [720, 450]])('on %i by %i with a mouse the focal strip covers neither the wheel nor the tools', (w, h) => {
  const r = rig(w, h); r.m.attach(r.engine); r.m.settings.first = false; r.m.hands.use('keys'); r.m.turn('camera'); r.m.wake(); r.m.told = null; r.draw();
  const zones = r.draw().zones, strips = zones.filter(z => /^(strip|value|self)-/.test(z.id)), buttons = zones.filter(z => /^(mode|tool)-|^pad-set$/.test(z.id));
  expect(strips.length).toBeGreaterThan(0); expect(buttons.map(z => z.id)).toContain('mode-make');
  for (const a of strips) for (const b of buttons) expect(Math.min(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)), `${a.id} over ${b.id}`).toBeLessThanOrEqual(0);
});
