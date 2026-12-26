import { expect, it } from 'vitest';
import { LANDINGS, WILD_LANDINGS } from '../../../src/ui/places';
import { alienWild, wildOn } from '../../../src/kinds/alien-wild/index';
import { inTheWay, plants } from '../../../src/makers/alien/wild/stand';
import { taken } from '../../../src/makers/alien/wild/claim';
import { growthOf } from '../../../src/makers/flora/sites/grown';
import { faceOf } from '../../../src/core/cube';
import { globeOf } from '../../../src/kinds/planet/living/relief';
import { commonIn } from '../../../src/universe/common';
import { rig } from './rig';

const LANDS: Readonly<Record<string, string>> = { 'land-wild-fungi': 'fungus', 'land-wild-roofs': 'pane', 'land-wild-lamps': 'tethra', 'land-wild-dusk': 'limn' };
it.each(WILD_LANDINGS.map(p => p.id))('%s: one comes down among the plants of an alien land, in low sun or, among lamps, at dusk, and the universe stays without imagined life', async id => {
  const p = WILD_LANDINGS.find(x => x.id === id)!, r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene(id);
  const e = r.engine as unknown as { trip: unknown; landing: unknown };
  for (let k = 0, still = 0; k < 120 && still < 4; k++) { r.run(1); await new Promise(ok => { setImmediate(ok); }); still = e.trip || e.landing ? 0 : still + 1; }
  expect(commonIn(r.engine.session.obs).imagined).toBe(0);
  const w = r.engine.system!.spheres.find(s => s.id === p.ground!.world)!, at = r.engine.over(w), rad = Math.PI / 180, here = [Math.cos(at.lat * rad) * Math.cos(at.lon * rad), Math.cos(at.lat * rad) * Math.sin(at.lon * rad), Math.sin(at.lat * rad)] as [number, number, number], land = wildOn(w.land)!;
  // The clock runs while one comes down: some minutes more or less are nothing here.
  const job = r.engine.standJob(true, 1)!, sun = Math.asin(job.near.reduce((n, v, i) => n + v * job.ways[0]![0]![i]!, 0)) / rad; console.log(`${id}: sun ${sun.toFixed(1)}`); if (id === 'land-wild-lamps') { expect(sun).toBeLessThan(-2); expect(sun).toBeGreaterThan(-9); } else { expect(sun).toBeGreaterThan(10); expect(sun).toBeLessThan(25); }
  expect(at.height).toBeCloseTo(1.7, 1); expect(land.name).toBe(LANDS[id]); expect(alienWild.wanted!(r.engine.system!)).toEqual({});
  const c = growthOf({ planet: w.planet!, radiusM: w.radiusM, globe: globeOf(w.planet!, w.radiusM), grown: true }).causes, f = faceOf([...here]), [x, y] = c.onFace(f.face, f.u, f.v), h = c.at(f.face, x, y), box = [x - 60, y - 60, x + 60, y + 60] as const;
  const near = land.sorts.map((s, q) => ({ s, n: [...plants(land, q, f.face, box, (a, b) => c.at(f.face, a, b), (a, b) => c.dir(f.face, a, b), (a, b) => c.crowds(f.face, a, b))].length })).filter(k => k.n);
  console.log(`${id}: ${at.lat.toFixed(4)} ${at.lon.toFixed(4)}, ${h.T.toFixed(0)} C, wet ${h.wet.toFixed(2)}, taken ${taken(land, h, here).toFixed(2)}; within 60 m: ${near.map(k => `${k.n} of ${k.s.g.size.toFixed(1)} m`).join(', ')}`);
  expect(h.bank).toBeGreaterThan(2); expect(taken(land, h, here)).toBeGreaterThan(0.3); expect(near.length).toBeGreaterThan(1);
  for (const t of inTheWay(land, c, f.face, x - 12, y - 12, x + 12, y + 12)) expect(Math.hypot(t.x - x, t.y - y)).toBeGreaterThan(t.R);
}, 600_000);
it('no other landing has any', () => { for (const p of LANDINGS) expect(p.system.imagined).toBeUndefined(); });
