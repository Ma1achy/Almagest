import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { apart } from '../../../src/observe/ours';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/observe-${name}.png`, png(r.dots)); } };
/** On the ground of a world with air and a moon, by night. */
function begun(on = true) {
  let r = rig(720, 450), id = '';
  for (let n = 1; n < 200 && !id; n++) { r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('system:' + n); r.run(1); const s = r.engine.record!; id = s.bodies.find(b => b.kind === 'planet' && b.make === 'sea' && !b.locked && s.bodies.some(m => m.about === b.id))?.id ?? ''; }
  expect(id).not.toBe(''); r.engine.observes = on; r.m.settings.first = false; r.m.wake(); r.engine.go(id); r.run(30); r.engine.land(20, 30, 1.7); r.run(40); r.m.wake(); return { r, id };
}
/** Turns the eye to a thing in the sky. */
function face(r: ReturnType<typeof rig>, id: string) { const c = r.session.camera; for (let i = 0; i < 60; i++) { const t = r.engine.targets().find(x => x.id === id)!; if (t.at && Math.hypot(t.at[0] - c.width / 2, t.at[1] - c.height / 2) < 40) return true; const k = r.engine.sky()!, l = k.lamps(0).find(x => x.id === id)!; if (l.altDeg < 5) return false; r.engine.look(t.at ? t.at[0] - c.width / 2 : 160, t.at ? t.at[1] - c.height / 2 : 0); r.run(.1); } return false; }
it('is off until it is asked for', () => { const { r } = begun(false); expect(rig().engine.observes).toBe(false); r.m.act('camera'); expect(r.engine.sky()).toBeNull(); expect(r.draw().zones.some(z => z.id.startsWith('sight-'))).toBe(false); expect(r.m.duty().up[0]).toBe(''); });
it('has the suns and moons where the picture has them', () => {
  const { r, id } = begun(), k = r.engine.sky()!, lamps = k.lamps(0), seen = r.engine.targets().filter(t => t.id !== id); expect(k.spot.world).toBe(id);
  const at = (x: string) => { const b = r.engine.sphere(x)!.position, w = whereEye(r), v = b.map((q, i) => q - w[i]!), n = Math.hypot(...v); return v.map(q => q / n); }, dot = (a: number[], b: number[]) => a.reduce((s, q, i) => s + q * b[i]!, 0), up = at(id).map(q => -q); let n = 0;
  for (const t of seen) { const l = lamps.find(x => x.id === t.id)!; expect(Math.asin(dot(at(t.id), up)) * 180 / Math.PI, t.name).toBeCloseTo(l.altDeg, 0); n++; for (const u of seen.slice(0, 3)) expect(Math.acos(Math.min(1, dot(at(t.id), at(u.id)))) * 180 / Math.PI).toBeCloseTo(apart(l, lamps.find(x => x.id === u.id)!), 0); }
  expect(n).toBeGreaterThan(1);
});
const whereEye = (r: ReturnType<typeof rig>) => (r.engine as unknown as { here(): { offset: number[] } }).here().offset;
it('goes to the best hour of the night, and says there what one would get', () => {
  const { r, id } = begun(), moon = r.engine.record!.bodies.find(b => b.about === id)!; r.m.observe!.id = moon.id; r.m.act('camera'); expect(r.m.duty().up[0]).toBe('Night'); r.m.press('up'); expect(r.m.mode).toBe('time');
  const d = r.m.duty(); expect([d.right[0], d.down[0]]).toEqual(['Later', 'Camera']); const was = r.engine.unix(); r.m.press('right'); expect(r.engine.unix() - was).toBeCloseTo(600000, -2);
  let best = false; for (let i = 0; i < 40 && !best; i++) { best = r.m.duty().set[0] === 'Best'; if (!best) { r.m.observe!.duty(r.engine.sky()!); r.engine.setMoment(r.session.clock.now + (86400n << 32n)); } }
  expect(best).toBe(true); r.m.press('set'); expect(r.engine.sky()!.lamps(0).find(l => l.id === moon.id)!.altDeg).toBeGreaterThan(3); face(r, moon.id); r.m.wake(); shot(r, 'night');
  r.m.press('down'); expect(r.m.mode).toBe('camera'); const zones = r.draw().zones; expect(zones.filter(z => z.id.startsWith('sight-')).map(z => z.label)).toEqual(['Eye', 'Likely', 'Ideal']); shot(r, 'camera');
  zones.find(z => z.id === 'sight-Eye')!.act(); expect(r.m.observe!.sight).toBe(0); shot(r, 'eye'); r.draw().zones.find(z => z.id === 'sight-Ideal')!.act(); expect(r.m.observe!.sight).toBe(2); r.draw().zones.find(z => z.id === 'sight-Likely')!.act(); expect(r.m.observe!.sight).toBe(1);
});
