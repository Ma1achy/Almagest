import { describe, expect, it } from 'vitest';
import {
  CATALOGUE_V, POPULATION_REDDEST, ageForColour, catalogueStars, meanExtinctionV, ownedByCatalogue,
} from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/solar-neighbourhood';
import { makeGalaxyPopulation, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { generateBaseStars } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { STELLAR_POINT_FLOATS, Word } from '../../../../../../src/makers/cosmos/galaxy/types';
import { MILKY_WAY_KPC_PER_UNIT, MILKY_WAY_STRUCTURE, SUN_POSITION, galacticDirection, sunPose } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { discPattern } from '../../../../../../src/makers/cosmos/galaxy/subsystems/disc/pattern';
import { evalYoungMidplaneZ } from '../../../../../../src/makers/cosmos/galaxy/subsystems/disc/warp';
import { localParents } from '../../../../../../src/makers/cosmos/galaxy/subsystems/local-ism';
import { projectPoint3DToScreen, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { scenarioState } from '../../../../engine/run/config/scenario-state';
import { attenuationKLambda } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';

const kpc = MILKY_WAY_KPC_PER_UNIT;
const apparent = (s: { x: number; y: number; z: number; lum1e6LsunR: number }) => {
  const d = Math.hypot(s.x - SUN_POSITION[0], s.y - SUN_POSITION[1], s.z - SUN_POSITION[2]) * kpc;
  return 4.65 - 2.5 * Math.log10(s.lum1e6LsunR * 1e6) + 5 * Math.log10(d * 100) +
    meanExtinctionV(d, (s.z - SUN_POSITION[2]) * kpc / d);
};

describe('solar-neighbourhood catalogue', () => {
  const stars = catalogueStars(kpc);
  it('holds the naked-eye sky', () => {
    expect(stars.length).toBeGreaterThan(8000);
    // source: Sirius, V = -1.46, at 2.6 pc; r is about 0.1 mag fainter for an A1 star.
    const sirius = stars.reduce((a, b) => apparent(b) < apparent(a) ? b : a);
    expect(apparent(sirius)).toBeGreaterThan(-1.8);
    expect(apparent(sirius)).toBeLessThan(-1.0);
    expect(Math.hypot(sirius.x - SUN_POSITION[0], sirius.y - SUN_POSITION[1], sirius.z - SUN_POSITION[2]) * kpc)
      .toBeCloseTo(.0026, 3);
  });
  it('owns every catalogue star and nothing the Sun sees fainter', () => {
    let owned = 0;
    for (const s of stars) {
      expect(apparent(s)).toBeLessThan(CATALOGUE_V + .5);
      owned += +ownedByCatalogue(s.x, s.y, s.z, s.lum1e6LsunR, kpc);
    }
    expect(owned / stars.length).toBeGreaterThan(.85);
    const at = [SUN_POSITION[0] + .1 / kpc, SUN_POSITION[1], SUN_POSITION[2]] as const;
    expect(ownedByCatalogue(...at, 1e-6, kpc)).toBe(false);
    expect(ownedByCatalogue(...at, 50e-6, kpc)).toBe(true);
  });
  it('packs retained procedural stars without holes before appending the catalogue', () => {
    const data = makeGalaxyPopulation({...PRESETS.spiral, ...MILKY_WAY_STRUCTURE});
    const ctx = data.structureCtx;
    const {buf, count} = generateBaseStars(ctx, data.resolvedStarLum1e6LsunR, ctx.params.nStellar, 1);
    expect(count).toBeGreaterThan(stars.length);
    let holes = 0;
    for (let i = 0; i < count; i++) {
      if (!buf[i * STELLAR_POINT_FLOATS + Word.scale]) holes++;
    }
    expect(holes).toBe(0);
  });
  it('extinction grows with distance and saturates off the plane', () => {
    expect(meanExtinctionV(0, 0)).toBe(0);
    expect(meanExtinctionV(1, 0)).toBeCloseTo(1, 1);
    expect(meanExtinctionV(2, 1)).toBeLessThan(.11);
    expect(meanExtinctionV(2, .1)).toBeGreaterThan(meanExtinctionV(1, .1));
  });
  it('maps colour to a monotonic population age', () => {
    let last = 0;
    for (let gr = -.6; gr <= 1; gr += .05) {
      const age = ageForColour(gr);
      expect(age).toBeGreaterThanOrEqual(last);
      last = age;
    }
  });
});

it('shows Sirius, Betelgeuse and Rigel the way round they stand in our sky', () => {
  // source: Hipparcos (ESA 1997), right ascension and declination in degrees, J2000
  const sky = { sirius: [101.2872, -16.7161], betelgeuse: [88.7929, 7.4071], rigel: [78.6345, -8.2016] } as const;
  const apart = (a: readonly number[], b: readonly number[]) => a.reduce((sum, x, i) => sum + x * b[i]!, 0) / Math.hypot(...a) / Math.hypot(...b);
  const way = ([ra, dec]: readonly [number, number]) => { const a = ra * Math.PI / 180, d = dec * Math.PI / 180; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };
  const stars = catalogueStars(kpc).filter(s => apparent(s) < 1.5), from = (s: { x: number; y: number; z: number }) => [s.x - SUN_POSITION[0], s.y - SUN_POSITION[1], s.z - SUN_POSITION[2]];
  const sirius = stars.reduce((a, b) => apparent(b) < apparent(a) ? b : a);
  const beside = (star: readonly [number, number]) => stars.reduce((a, b) => Math.abs(apart(from(b), from(sirius)) - apart(way(star), way(sky.sirius))) < Math.abs(apart(from(a), from(sirius)) - apart(way(star), way(sky.sirius))) ? b : a);
  const betelgeuse = beside(sky.betelgeuse), rigel = beside(sky.rigel);
  expect(Math.acos(apart(from(betelgeuse), from(rigel)))).toBeCloseTo(Math.acos(apart(way(sky.betelgeuse), way(sky.rigel))), 3);
  const camera = { ...scenarioState(960, 640).camera, ...sunPose(212, -12), nearClip: 1e-9 } as CameraState;
  const turn = (a: readonly number[], b: readonly number[], c: readonly number[]) => Math.sign((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!));
  const shown = [sirius, betelgeuse, rigel].map(s => projectPoint3DToScreen(camera, s.x, s.y, s.z)!);
  // seen from inside with north up, east is to the left; the screen counts downward
  const chart = [sky.sirius, sky.betelgeuse, sky.rigel].map(([ra, dec]) => [-ra, -dec]);
  expect(turn(shown[0]!, shown[1]!, shown[2]!)).toBe(turn(chart[0]!, chart[1]!, chart[2]!));
});

it('bends the plane near the Sun up where the named clouds stand high, and down where they lie low', () => {
  const { ctx } = discPattern(findScenario('milky_way')!.params, true), clouds = localParents(kpc);
  const apart = (side: 1 | -1) => clouds.reduce((sum, { centre: [x, y, z], mass }) =>
    sum + mass * (z - evalYoungMidplaneZ(ctx, Math.hypot(x, y), Math.atan2(side * y, x), x, side * y)) ** 2, 0);
  expect(apart(1)).toBeLessThan(.8 * apart(-1));
});

describe('catalogue colours', () => {
  const stars = catalogueStars(kpc);
  const toward = (l: number, b: number) => {
    const d = galacticDirection(l, b);
    return stars.reduce((best, s) => {
      const v = [s.x - SUN_POSITION[0], s.y - SUN_POSITION[1], s.z - SUN_POSITION[2]];
      const c = (v[0]! * d[0]! + v[1]! * d[1]! + v[2]! * d[2]!) / Math.hypot(...v);
      return c > best.c ? {c, s} : best;
    }, {c: -2, s: stars[0]!}).s;
  };
  // Hipparcos B - V, Jester et al. 2005 g - r = 1.02 (B - V) - 0.22, de-reddened.
  it.each([
    ['Antares', 351.95, 15.06, 1.83],
    ['Betelgeuse', 199.79, -8.96, 1.85],
    ['Aldebaran', 180.97, -20.25, 1.54],
    ['Arcturus', 15.18, 69.11, 1.23],
  ] as const)('%s renders at its catalogue colour', (_, l, b, bv) => {
    const s = toward(l, b);
    expect(s.gr).toBeCloseTo(1.02 * bv - .22, 0);
    expect(s.gr).toBeGreaterThan(1);
    const rendered = Math.min(s.gr, POPULATION_REDDEST) + 1.0857 * s.depth * (attenuationKLambda(.4686) - attenuationKLambda(.6166));
    expect(rendered).toBeCloseTo(s.gr, 3);
  });
});
