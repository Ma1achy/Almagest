import { expect, it } from 'vitest';
import { bentAt, unevenAt } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/uneven';
import { findScenario } from '../../../../../../../../src/makers/cosmos/galaxy/presets';
import { buildGalaxyStructureContext, evalDiscWarpZ } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { armState } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/arms/state';
import { withFrame } from '../../../../../../../../src/makers/cosmos/galaxy/presets/procedural/placements';

const TURN = 2 * Math.PI;
const made = (seed: number, uneven: number) => withFrame(buildGalaxyStructureContext({ ...findScenario('spiral')!.params, seed, uneven }));

it('keeps the light and the births of every ring while its arms differ', () => {
  const ctx = made(5, 1), n = 384;
  for (const r of [.5, 1.2, 2.4]) {
    let stars = 0, births = 0, least = Infinity, most = 0;
    for (let j = 0; j < n; j++) {
      const phi = TURN * (j + .5) / n, own = unevenAt(ctx.uneven!, r * Math.cos(phi), r * Math.sin(phi));
      stars += own.stars / n; births += own.births / n; least = Math.min(least, own.births); most = Math.max(most, own.births);
    }
    expect(stars).toBeCloseTo(1, 2);
    expect(births).toBeCloseTo(1, 2);
    expect(most / least).toBeGreaterThan(1.5);
  }
});

it('gives the heavy side of the discs the stronger arms', () => {
  let told = 0, n = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const { uneven } = made(seed, 2);
    let x = 0, y = 0, bx = 0, by = 0;
    for (let j = 0; j < 96; j++) {
      const phi = TURN * j / 96, own = unevenAt(uneven!, 2 * Math.cos(phi), 2 * Math.sin(phi));
      x += own.stars * Math.cos(phi); y += own.stars * Math.sin(phi); bx += own.births * Math.cos(phi); by += own.births * Math.sin(phi);
    }
    told += (x * bx + y * by) / Math.hypot(x, y) / Math.hypot(bx, by); n++;
  }
  expect(told / n).toBeGreaterThan(.7);
});

it('bends an arm along its length only in an uneven disc, never past the bound, and keeps its start', () => {
  const plain = made(5, 0), bent = made(5, 1);
  expect(plain.arms.every(arm => !arm.bent)).toBe(true);
  for (const { bent: row } of bent.arms) {
    expect(bentAt(row, 0)).toBe(0);
    const slopes = Array.from({ length: 30 }, (_, i) => bentAt(row, .1 * (i + 1)) - bentAt(row, .1 * i));
    expect(Math.max(...slopes) - Math.min(...slopes)).toBeGreaterThan(.01);
    const least = 1 / Math.tan(Math.atan(bent.tanPitch) * Math.exp(.35)) - 1 / bent.tanPitch, most = 1 / Math.tan(Math.atan(bent.tanPitch) * Math.exp(-.35)) - 1 / bent.tanPitch;
    for (const slope of slopes) { expect(slope / .1).toBeGreaterThan(least - 1e-9); expect(slope / .1).toBeLessThan(most + 1e-9); }
  }
});

it('lifts one side of a warp higher than the other', () => {
  const warp = { warpStart: 1, warpLimit: .45, warpAngleRad: 0, warpSide: .4, warpWind: 0, params: { warpStrength: .1 } };
  expect(evalDiscWarpZ(warp, 3, Math.PI / 2)).toBeGreaterThan(-evalDiscWarpZ(warp, 3, -Math.PI / 2) * 2);
  expect(evalDiscWarpZ({ ...warp, warpSide: undefined }, 3, 1)).toBeCloseTo(-evalDiscWarpZ({ ...warp, warpSide: undefined }, 3, -1), 12);
});

it('makes an arm weak and strong along its length in the gas itself, and an even disc not at all', () => {
  const even = made(5, 0), own = made(5, 1), along = Array.from({ length: 40 }, (_, i) => armState(own, 0, 1 + .25 * i).gain);
  expect(armState(even, 0, 5)).toEqual({ gain: 1, width: 1 });
  expect(Math.max(...along) / Math.min(...along)).toBeGreaterThan(2);
  expect(armState(own, 1, 5).gain).not.toBeCloseTo(armState(own, 0, 5).gain, 3);
});

it('keeps the arms of a disc that is not askew unbent and the disc on its centre, though each arm has its own strength', () => {
  const ctx = withFrame(buildGalaxyStructureContext({ ...findScenario('spiral')!.params, seed: 5, uneven: 1, askew: 0 }));
  expect(ctx.arms.map(({ phase, pitchMult }) => [phase, pitchMult])).toEqual(made(5, 0).arms.map(({ phase, pitchMult }) => [phase, pitchMult]));
  for (const { bent } of ctx.arms) for (let u = 0; u < 3; u += .2) expect(bentAt(bent, u)).toBeCloseTo(0, 12);
  expect(Math.max(...ctx.uneven!.shift.map(Math.abs))).toBe(0);
  expect(unevenAt(ctx.uneven!, 2, 0).gas).toBeCloseTo(1, 6);
  expect(armState(ctx, 0, 5).gain).not.toBe(1);
});
