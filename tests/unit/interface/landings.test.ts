import { expect, it } from 'vitest';
import { LANDINGS } from '../../../src/ui/places';
import { KINDS } from '../../../src/kinds/index';
import { heightsOf } from '../../../src/engine/body/arrive';
import { world } from '../../../src/kinds/planet/land/relief';
import { STEEP, growthOf, slopeAt } from '../../../src/makers/flora/sites/grown';
import { faceOf } from '../../../src/core/cube';
import { globeOf } from '../../../src/kinds/planet/living/relief';
import { rig } from './rig';

it.each(LANDINGS.map(p => p.id))('%s: a seed, about where, and an hour bring one down among what grows, on dry ground and clear of the trunks', async id => {
  const p = LANDINGS.find(x => x.id === id)!, r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene(id);
  const e = r.engine as unknown as { trip: unknown; landing: unknown };
  // The chooser answers beside the frames: some must pass before it has set out.
  for (let k = 0, still = 0; k < 120 && still < 4; k++) { r.run(1); await new Promise(ok => { setImmediate(ok); }); still = e.trip || e.landing ? 0 : still + 1; }
  const w = r.engine.system!.spheres.find(s => s.id === p.ground!.world)!, at = r.engine.over(w), rad = Math.PI / 180, way = (lat: number, lon: number) => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)] as [number, number, number], here = way(at.lat, at.lon), aimed = way(p.ground!.lat, p.ground!.lon);
  console.log(`LANDING ${id}: eye ${at.height.toFixed(3)} m, ${(Math.hypot(...here.map((x, i) => x - aimed[i]!)) * w.radiusM).toFixed(0)} m from where one aimed`);
  // Of the star that lights this world most, as the engine has it at the hour the landing's own record sets.
  const job = r.engine.standJob(true, 1)!, sun = Math.asin(job.near.reduce((n, v, i) => n + v * job.ways[0]![0]![i]!, 0)) / rad; console.log(`LANDING ${id}: sun ${sun.toFixed(1)}`); expect(sun).toBeGreaterThan(5); expect(sun).toBeLessThan(25);
  expect(w.land!.grown).toBe(true); expect(at.height).toBeCloseTo(1.7, 1); expect(Math.hypot(...here.map((x, i) => x - aimed[i]!)) * w.radiusM).toBeLessThan(1100);
  const g = growthOf({ planet: w.planet!, radiusM: w.radiusM, globe: globeOf(w.planet!, w.radiusM) }), f = faceOf([...here]), [x, y] = g.causes.onFace(f.face, f.u, f.v);
  const spot = g.causes.at(f.face, x, y); expect(spot.bank).toBeGreaterThan(2); expect(slopeAt(g, here, heightsOf(world(w.land!, w.radiusM), w.radiusM))).toBeLessThan(STEEP);
  expect(Math.min(9, ...g.stand(f.face).in(x - 9, y - 9, x + 9, y + 9).filter(s => !s.bush).map(s => Math.hypot(s.x - x, s.y - y) - 0.5 * s.S.D * Math.min(1, s.age)))).toBeGreaterThan(0.5);
  expect(KINDS.filter(k => k.wanted?.(r.engine.system!)).map(k => k.id)).toEqual(expect.arrayContaining(['tree', 'herb']));
}, 240000);
