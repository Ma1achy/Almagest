import { expect, it } from 'vitest';
import type { Sphere } from '../../../../../../src/engine/simulate/worlds/scene';
import { spotsSeen } from '../../../../../../src/kinds/cosmos/star/flares';
import { FlareRows } from '../../../../../../src/kinds/cosmos/star/flares';
import { flaresAt, nextFlare } from '../../../../../../src/kinds/cosmos/star/flare-law';
import { LAM, ANGLE_COSINES } from '../../../../../../src/kinds/cosmos/star/atmosphere';
import { surfacesOf } from '../../../../../../src/kinds/cosmos/star/sun/light';
import { sunFlares } from '../../../../../../src/kinds/cosmos/star/corona/active-regions';
import { sunLike, sunPart, SunRows, sunRows, sunSpots, sunStar } from '../../../../../../src/kinds/cosmos/star/sun';
import { sunNow } from '../../../../../../src/kinds/cosmos/star/sun/sunspots';
import { sunLaws } from '../../../../../../src/makers/cosmos/magnetism/star/sun-rows';
import { PLACES } from '../../../../../../src/ui/place/index';
import { steps } from '../../../../../../src/universe/time/clock';
import { makeSystem } from '../../../../../../src/universe/systems/make';

const placed = (id: string): Sphere => { const spec = PLACES.find(p => p.id === id)!.system, b = makeSystem(spec as never).bodies[0]!; return { id: b.id, position: [0, 0, 0], radiusM: b.radius, temperatureK: b.temperature, star: { seed: (spec.seed ^ Math.imul(b.id.charCodeAt(0), 0x9e3779b1)) >>> 0, gravity: 6.6743e-11 * b.mass / b.radius ** 2, day: Math.abs(b.day), axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }; };
const sun = placed('sun-like-star'), bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, light = new Float32Array(4 * 14 * ANGLE_COSINES.length);
const cycle = sunLaws(sunStar(sun)).cycle, days = Array.from({ length: 80 }, (_, i) => steps(Math.round(86400 * cycle * i / 80)));
const busy = days.find(t => sunSpots(sun, t).length > 0)!, quiet = days.find(t => sunSpots(sun, t).length === 0)!;
const flare = nextFlare(sun.star!, sun.temperatureK, busy, t => sunSpots(sun, t))!;
it('has days with groups and days without in one cycle of its own', () => { expect(busy).toBeDefined(); expect(quiet).toBeDefined(); });
it('stays quiet while it carries no group, through every window in which the older surface burns', () => {
  let burns = 0; for (let i = 0; i < 4000; i++) { const t = quiet + steps(1800 * i), now = sunNow(sun, t); if (now.pairs.length) continue; expect(sunFlares(sun, now, t)).toEqual([]); burns += flaresAt(sun.star!, sun.temperatureK, spotsSeen(sun.star!, sun.temperatureK, t).spots, t).length; }
  expect(burns).toBeGreaterThan(0);
});
it('finds a flare on the Sun-like star of the page, over a spot that is drawn', () => {
  expect(LAM.length).toBe(249); expect(sunLike(sun)).toBe(true); expect(flare).not.toBeNull(); const f = sunFlares(sun, sunNow(sun, flare.time), flare.time);
  expect(f.length).toBeGreaterThan(0); expect(f[0]!.share).toBeGreaterThan(.5); expect(sunSpots(sun, flare.time).some(s => s.at.every((x, i) => x === f[0]!.at[i]))).toBe(true);
});
it('burns, while it has groups, when the older surface burns, as long and as bright: only the place is the drawn spots\'', () => {
  let seen = 0; for (let i = 0; i < 4000; i++) { const t = busy + steps(1800 * i), now = sunNow(sun, t), mine = sunFlares(sun, now, t); if (!now.pairs.length) continue; const old = flaresAt(sun.star!, sun.temperatureK, spotsSeen(sun.star!, sun.temperatureK, t).spots, t); expect(mine.map(f => f.share)).toEqual(old.map(f => f.share)); seen += mine.length; }
  const at = flare.time, old = flaresAt(sun.star!, sun.temperatureK, spotsSeen(sun.star!, sun.temperatureK, at).spots, at); expect(old.map(f => f.share)).toEqual(sunFlares(sun, sunNow(sun, at), at).map(f => f.share)); expect(seen + old.length).toBeGreaterThan(0);
});
it('hands the shader the flare, its light above the star\'s own, and the shader draws it', () => {
  const rows = (t: bigint) => sunRows(sun, sunNow(sun, t), t, 0, v => [v[0]!, v[1]!, v[2]!], surfacesOf(sunLaws(sunStar(sun)), sunStar(sun).logg), light, bands), on = rows(flare.time), hot = SunRows.float('hot'), f = sunFlares(sun, sunNow(sun, flare.time), flare.time)[0]!, o = SunRows.float('flare');
  expect(on[hot + 3]).toBe(sunFlares(sun, sunNow(sun, flare.time), flare.time).length); expect(on[o + 3]).toBeCloseTo(f.size, 6); expect(on[o + 4 * (FlareRows.rows - 1) + 3]).toBeCloseTo(f.share, 6); for (const c of [0, 1, 2]) expect(on[hot + c]).toBeGreaterThan(2);
  expect(rows(flare.time - steps(40 * 86400)).length).toBe(on.length);
  expect(SunRows.at.flare).toBe(1713); expect(SunRows.at.pole).toBe(177); expect(SunRows.at.light).toBe(9); expect(sunPart.module).toContain('const SUN_FLARES = 1713u;'); expect(sunPart.module).toMatch(/let burning = sun_burning\(n, foot\);/);
});
