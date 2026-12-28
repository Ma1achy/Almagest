import { expect, it } from 'vitest';
import { ATLAS } from '../../../../src/guide/atlas';
import bodies from '../../../../src/guide/atlas/data/bodies.json';
import { gravity, light } from '../../../../src/guide/atlas/laws';
import { all } from '../../../../src/guide/atlas/record';
import { bodiesOf, missing, planetOf } from '../../../../src/guide/atlas/world';
import { AU_M } from '../../../../src/engine/simulate/worlds/scene';
import { fromUnixMs } from '../../../../src/universe/time/clock';
import { GROUND } from '../../../../src/guide/atlas/colours';

const ws = all(), now = fromUnixMs(Date.UTC(2026, 11, 25));
it('keeps for the list exactly what the records say of every world that has a scene', () => {
  expect(bodies).toEqual(JSON.parse(JSON.stringify(ws.filter(w => !missing(w)).map(bodiesOf)))); expect(ATLAS.length).toBe(237); expect(ws.filter(w => missing(w)).length).toBe(19);
});
it('gives each world its size, weight, warmth and light', () => {
  for (const a of ATLAS) {
    const w = ws.find(x => 'atlas-' + x.id === a.id)!, s = a.make(now), world = s.spheres.find(x => x.id === 'world')!, p = planetOf(w);
    expect(s.frame.id).toBe(a.id); expect(world.radiusM / 6.371e6).toBeCloseTo(w.body.radius, 9); expect(world.gravity).toBeCloseTo(gravity(w.body.mass, w.body.radius), 9); expect(p.warmth).toBeCloseTo(w.T + 273.15, 9); if (w.body.kind === 'giant') expect(p.ground).toBeUndefined(); else for (const [i, c] of GROUND[w.look.ground]!.entries()) { const v = p.ground![i]!; expect(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toBeCloseTo(c, 3); }
    const sun = s.spheres[0]!, d = Math.hypot(...world.position.map((x, i) => x - sun.position[i]!)), lit = (sun.radiusM / 6.957e8) ** 2 * (sun.temperatureK / 5772) ** 4 / (d / AU_M) ** 2;
    if (w.stars.length === 1) expect(lit / light(w), a.id).toBeCloseTo(1, 6);
    expect(s.spheres.length, a.id).toBe(w.stars.length + 1 + w.moons.length + (w.host ? 1 : 0)); expect(new Set(s.spheres.map(x => x.id)).size).toBe(s.spheres.length);
    for (const b of s.spheres) if (b !== world) expect(Math.hypot(...b.position.map((x, i) => x - world.position[i]!)), `${a.id} ${b.id}`).toBeGreaterThan(world.radiusM + b.radiusM);
    expect(Object.values(p.gases).reduce((x, y) => x + y, 0), a.id).toBeLessThan(1.001);
  }
});
it('names a ground whose colour is known, in every record', () => { for (const w of ws) expect(GROUND[w.look.ground], w.id).toBeDefined(); });
