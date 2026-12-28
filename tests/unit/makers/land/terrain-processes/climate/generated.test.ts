import { describe, expect, it } from 'vitest';
import { buildWorldClimate, gridOf, seasonStateAt, skyOf, type WorldClimate } from '../../../../../../src/makers/land/terrain-processes/climate';
import { atan2, dot3, unit3 } from '../../../../../../src/makers/land/terrain-processes/climate/math';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { steps } from '../../../../../../src/universe/time/clock';
import { places, turnOf } from '../../../../../../src/universe/systems/orbits/orbit';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { luminosity, starsUnder, type Body, type StarSystem } from '../../../../../../src/universe/systems/record';
import { globe, level } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { wet } from '../../../../../../src/makers/land/planet-sites/living/record';
import { keyOf } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { livingPlanet } from '../../../../../../src/makers/land/planet-sites/living/of-body';
import { CLIMATES } from './worlds';

const gridIn = (c: WorldClimate) => gridOf(c.solution.cellsAFace);

const turned = (from: number, to: number) => { const d = to - from; return Math.abs(d - Math.round(d)); };
function sunOverGround(s: StarSystem, b: Body, seconds: number): Vector3 {
  const t = steps(seconds), at = places(s, t), here = at.get(b.id)!, axes = turnOf(s, b, t);
  const host = b.kind === 'moon' ? s.bodies.find(x => x.id === b.about)! : b;
  const sun = starsUnder(s, host.about!).reduce((p, q) => luminosity(q) > luminosity(p) ? q : p);
  const way = unit3(at.get(sun.id)!.map((x, i) => x - here[i]!));
  return [dot3(way, axes[0]), -dot3(way, axes[1]), dot3(way, axes[2])];
}
const systems = Array.from({ length: 60 }, (_, i) => makeSystem({ seed: i + 1, mass: i % 3 ? 0.9 : 0.35, age: 4.5, metals: 0 }));
const wetBodies = systems.flatMap(s => s.bodies.filter(b => b.make === 'sea' && wet(livingPlanet(s, b))).map(b => ({ s, b, planet: livingPlanet(s, b) })));
const breath = () => new Promise<void>(r => setImmediate(r));

describe('generated worlds', () => {
  it('have the sun where the system has it, at any date, on planets and moons', () => {
    let free = 0, moons = 0;
    for (const s of systems.slice(0, 25)) for (const b of s.bodies) {
      const about = s.bodies.find(x => x.id === b.about), host = b.kind === 'moon' ? about : b;
      if (b.kind !== 'planet' && b.kind !== 'moon' || !host?.about || starsUnder(s, host.about).length !== 1) continue;
      const sky = skyOf(s, b)!;
      if (b.kind === 'moon') moons++; else if (!sky.locked) free++;
      const off = 2e-3 + (b.kind === 'moon' ? 4 * b.orbit!.a / host.orbit!.a : 0);
      for (const at of [0, 3.3e6, 7.7e8]) {
        const sun = sunOverGround(s, b, at), state = seasonStateAt(sky, steps(at));
        expect(Math.abs(state.sinDeclination - sun[2])).toBeLessThan(off);
        if (!sky.locked) expect(turned(-sky.spinWay * state.noonTurn, atan2(sun[1], sun[0]) / (2 * Math.PI)), `${s.spec.seed} ${b.id}`).toBeLessThan(off);
        else expect(sun[0]).toBeGreaterThan(Math.cos(2 * sky.eccentricity + 0.02));
      }
    }
    expect(free).toBeGreaterThan(10);
    expect(moons).toBeGreaterThan(10);
  });

  it('keep the mean warmth of their record, boil no sea and run no river backwards', async () => {
    const some = wetBodies.slice(0, 8);
    expect(some.length).toBe(8);
    for (const { b, planet } of some) {
      await breath();
      const { solution } = globe(planet, b.radius).seasonal, grid = gridOf(solution.cellsAFace);
      expect(Math.abs(grid.mean(solution.meanSeaLevelK) - planet.warmth), b.id).toBeLessThan(1.5);
      expect(Math.max(...solution.meanSeaLevelK)).toBeLessThan(350);
      expect(Math.min(...solution.runoffKgM2S.flatMap(m => [...m]))).toBeGreaterThanOrEqual(0);
      expect(Math.abs(solution.radiationBalanceWm2) < 8 || solution.greenhouse === 0, b.id).toBe(true);
    }
  }, 240000);

  it('are told from afar as they are found near, band by band', async () => {
    const off: number[] = [];
    for (const { b, planet } of wetBodies.slice(0, 10)) {
      await breath();
      const { solution } = globe(planet, b.radius).seasonal, grid = gridOf(solution.cellsAFace), near = Array.from({ length: 8 }, () => [0, 0] as [number, number]);
      for (let i = 0; i < grid.c; i++) {
        const x = planet.still ? grid.dir[3 * i]! : grid.dir[3 * i + 2]!, band = near[Math.min(7, Math.floor((x + 1) * 4))]!;
        band[0] += solution.meanSeaLevelK[i]! * grid.area[i]!; band[1] += grid.area[i]!;
      }
      const wrong = near.map(([sum, area], k) => level(planet, (k + 0.5) / 4 - 1) - sum / area);
      off.push(...wrong.map(Math.abs));
    }
    expect(off.reduce((a, x) => a + x, 0) / off.length).toBeLessThan(6);
  }, 240000);

  it('have trade winds that blow against the turning, whichever way they turn', () => {
    const trades = (spinWay: 1 | -1) => {
      const c = buildWorldClimate({ ...CLIMATES.terra, sky: { ...CLIMATES.terra.sky, spinWay } }, () => -4000), g = gridIn(c);
      let sum = 0, n = 0;
      for (let i = 0; i < g.c; i++) if (Math.abs(Math.abs(g.lat[i]!) - 0.26) < 0.1) { sum += c.solution.meanWindEastMS[i]!; n++; }
      return sum / n;
    };
    expect(trades(1)).toBeLessThan(-2);
    expect(trades(-1)).toBeGreaterThan(2);
  });

  it('are another map under another sun or year', () => {
    const { b, planet } = wetBodies[0]!, sky = planet.sky!;
    expect(keyOf({ ...planet, sky: { ...sky, yearS: 2 * sky.yearS } }, b.radius)).not.toBe(keyOf(planet, b.radius));
  });
});
