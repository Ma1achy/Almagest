import { expect, it } from 'vitest';
import { rig } from './rig';

/** At a ball, so many of its radii over its ground, ready for the arrows. */
function over(scene: string, radii: number, pick: (r: ReturnType<typeof rig>) => string | undefined = () => undefined) {
  const r = rig(720, 450), { m, engine: e } = r; m.attach(e); m.settings.first = false; e.loadScene(scene); r.run(20); const id = pick(r) ?? e.targets().find(t => !t.sun)!.id; e.go(id); r.run(60); e.halt();
  const c = e.sphere(id)!, put = e as unknown as { pose(): { at: number[]; rows: unknown }; put(p: unknown): void }, p = put.pose(), d = p.at.map((x, i) => x - c.position[i]!), l = Math.hypot(...d); put.put({ ...p, at: d.map((x, i) => c.position[i]! + x / l * c.radiusM * (1 + radii)) });
  m.wake(); m.mode = 'orbit'; m.touch(); return { ...r, id, high: () => { const s = e.sphere(id)!, q = put.pose().at; return Math.hypot(...q.map((x, i) => x - s.position[i]!)) - s.radiusM; } };
}
const solid = (r: ReturnType<typeof rig>) => r.engine.record?.bodies.find(b => ['rock', 'sea', 'ice'].includes(b.make) && b.kind === 'planet')?.id;
const down = (r: ReturnType<typeof over>) => { r.m.press('up'); for (let i = 0; i < 4000 && r.engine.trip; i++) r.run(.1); };

it.each([['a globe', 2.1], ['a fifth of the radius and a little', .21], ['a low orbit', .05]])('flies down when Land is pressed from %s', (_, radii) => {
  for (const scene of ['two-suns', 'wet-world']) { const r = over(scene, radii), was = r.high(); expect(r.m.duty().up[0], scene).toBe('Land'); r.m.press('up'); expect(r.engine.trip, scene).not.toBeNull(); expect(r.m.mode).toBe('walk'); r.run(30); expect(r.high(), scene).toBeLessThan(was / 2); }
});
it('comes to the ground of the ball one is at, not of another', () => {
  let r: ReturnType<typeof over> | null = null; for (let n = 1; n < 60 && !r; n++) { const x = rig(720, 450); x.m.attach(x.engine); x.engine.loadScene('system:' + n); x.run(5); if (solid(x) && x.engine.record!.bodies.filter(b => b.kind === 'planet').length > 2) r = over('system:' + n, 2.1, solid); }
  // Without a way on its orbit it is straight down.
  r!.engine.travels = false; expect(r!.m.duty().up[0]).toBe('Land'); down(r!); expect(r!.engine.nearest()!.id).toBe(r!.id); expect(r!.high()).toBeLessThan(5e4);
});
it('stays where it stands on the ground, and is not offered where there is none', () => {
  const r = over('two-suns', .05); r.engine.land(); r.run(60); r.engine.walk(); r.run(20); const at = r.high(); expect(r.engine.walking).toBe(true); r.m.mode = 'orbit'; r.m.wake(); r.m.press('up'); r.run(10); expect(Math.abs(r.high() - at)).toBeLessThan(20); expect(r.engine.walking).toBe(true);
  let g: ReturnType<typeof over> | null = null; for (let n = 1; n < 60 && !g; n++) { const x = rig(720, 450); x.m.attach(x.engine); x.engine.loadScene('system:' + n); x.run(5); const gas = x.engine.record!.bodies.find(b => b.make === 'giant' && b.kind === 'planet')?.id; if (gas) g = over('system:' + n, 1, () => gas); }
  expect(g!.m.duty().up).toEqual(['', null]); g!.m.press('up'); expect(g!.engine.trip).toBeNull(); expect(g!.engine.comeDown()).toBe(false); expect(g!.m.mode).toBe('orbit');
});
