import { expect, it } from 'vitest';
import { rig } from './rig';

/** In a star system, with a ball in the picture. */
function begun() {
  const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('two-suns'); r.m.wake(); r.m.mode = 'orbit';
  const near = r.engine.nearest()!.id, t = r.engine.targets().find(x => x.at && x.id !== near) ?? r.engine.targets().find(x => x.at)!; expect(t).toBeTruthy(); return { ...r, t };
}
it('chooses what is clicked in the scene, says what it is, and goes there with the second click', () => {
  const { m, engine, draw, t } = begun(); m.pick(t.at!); expect(m.aim).toBe(t.id); expect(engine.trip).toBeFalsy(); expect(m.duty().set[0]).toBe('Go');
  expect(draw().zones.some(z => z.id === 'aim-go')).toBe(true); m.pick(t.at!); expect(engine.trip).toBeTruthy(); expect(m.aim).toBeNull();
});
it('goes by the button and by the middle', () => {
  for (const by of ['button', 'middle']) { const { m, engine, press, t } = begun(); m.pick(t.at!); if (by === 'button') press('aim-go'); else m.press('set'); expect(engine.trip, by).toBeTruthy(); }
});
it('lets go with Back, or with a click beside everything', () => {
  const a = begun(); a.m.pick(a.t.at!); a.m.act('back'); expect(a.m.aim).toBeNull(); expect(a.m.awake).toBe(true);
  const b = begun(); b.m.pick(b.t.at!); const all = b.engine.targets().filter(t => t.at).map(t => ({ at: t.at!, r: Math.max(16, b.engine.size(t.id) * 900) }));
  const free = [[5, 5], [1435, 5], [5, 895], [1435, 895], [720, 20]].find(p => all.every(t => Math.hypot(t.at[0] - p[0]!, t.at[1] - p[1]!) > t.r)) as [number, number]; expect(free).toBeTruthy();
  b.m.pick(free); expect(b.m.aim).toBeNull(); expect(b.engine.trip).toBeFalsy();
});
