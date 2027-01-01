import { expect, it } from 'vitest';
import { add, len, scale, sub, type Vector3 } from '../../../../../src/core/math/vec';
import { gravityM3KgS2 } from '../../../../../src/core/physics/constants';
import { atTime, through } from '../../../../../src/core/physics/orbits/conic';
import { pushed } from '../../../../../src/core/physics/orbits/pushed';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { comesOff, DUST_DENSITY, dustSpeedMs, dustTail, monoxideToWater } from '../../../../../src/makers/cosmos/small-bodies/comet';
import type { TailAsk } from '../../../../../src/makers/cosmos/small-bodies/tails/axes';
import { dustSteps, grainNumber, sizeIndex, turnAt } from '../../../../../src/makers/cosmos/small-bodies/tails/dust';
import { COARSEST_M, FINEST_M, grainKgM3, grainSteps } from '../../../../../src/makers/cosmos/small-bodies/tails/grains';
import { ionTail } from '../../../../../src/makers/cosmos/small-bodies/tails/ions';
import { AU } from '../../../../../src/universe/systems/record';

const SUN_KG = 1.989e30, mu = gravityM3KgS2 * SUN_KG, DAY = 86400;
export function cometAt(distanceAu: number, leastAu = .6): TailAsk {
  const r = distanceAu * AU, speed = Math.sqrt(2 * mu / r), along = Math.sqrt(2 * mu * leastAu * AU) / r;
  return { seed: 7, radiusM: 3000, starWatts: 3.828e26, starKg: SUN_KG, fromStarM: [r, 0, 0], velocityMs: [Math.sqrt(speed * speed - along * along), along, 0] };
}

it('carries a grain as gravity and light do: on the conic without light, straight on where they cancel, outward where light wins', () => {
  const { fromStarM: r, velocityMs: v } = cometAt(1), from = { r, v }, forS = 60 * DAY;
  const fallen = atTime(through(mu, from, 0), forS).r;
  expect(len(sub(pushed(mu, 0, from, forS).r, fallen)) / len(fallen)).toBeLessThan(1e-6);
  const straight = add(r, v, forS);
  expect(len(sub(pushed(mu, 1, from, forS).r, straight)) / len(straight)).toBeLessThan(1e-12);
  // source: energy is kept under any central force of 1/r^2
  const out = pushed(mu, 1.4, from, forS), energy = ({ r: at, v: speed }: { r: Vector3; v: Vector3 }) => len(speed) ** 2 / 2 - mu * (1 - 1.4) / len(at);
  expect(Math.abs(energy(out) / energy(from) - 1)).toBeLessThan(1e-6);
  // source: Finson & Probstein 1968, to third order in the age, good for a young grain
  const grainM = 1e-5, young = pushed(mu, 3 * 3.828e26 / (16 * Math.PI * 299792458 * mu * DUST_DENSITY * grainM), from, 4 * DAY).r, near = sub(young, atTime(through(mu, from, 0), 4 * DAY).r);
  expect(len(sub(near, dustTail({ fromStarM: r, velocityMs: v, starWatts: 3.828e26, starKg: SUN_KG }, grainM, 4 * DAY))) / len(near)).toBeLessThan(.15);
});

it('lays all the dust of a comet in its tail, none of it farther toward the star than its light lets it come', () => {
  const ask = cometAt(1), { radii, turns, leastM, mostM, cells } = atOnce(dustSteps(ask)), step = Math.log(mostM / leastM) / radii;
  const grains = Array.from({ length: 200 }, (_, k) => { const grainM = FINEST_M * (COARSEST_M / FINEST_M) ** ((k + .5) / 200); return { grainM, kgM3: grainKgM3(grainM), sends: atOnce(grainSteps(grainM)).sends }; });
  const path = through(mu, { r: ask.fromStarM, v: ask.velocityMs }, 0), perKg = (distanceM: number, each = (_grainM: number, _kgM3: number) => 1) => {
    let mass = 0, area = 0;
    for (const { grainM, kgM3, sends } of grains) { const share = kgM3 * grainM ** 4 * grainNumber(grainM, sizeIndex(distanceM)); mass += share; area += share * sends * 3 / (4 * kgM3 * grainM) * each(grainM, kgM3); }
    return area / mass;
  };
  let laidM2 = 0, givenM2 = 0;
  for (let a = 0; a < radii; a++) for (let b = 0; b < turns; b++) {
    const dense = Math.exp(cells[2 * (a * turns + b)]!), falls = Math.expm1(cells[2 * (a * turns + b) + 1]!), r = leastM * Math.exp((a + .5) * step);
    let high = 0;
    for (let k = 0; k < 400; k++) { const up = Math.PI / 2 * ((k + .5) / 400) ** 3; high += 2 * Math.exp(-falls * (1 - Math.cos(up))) * Math.cos(up) * Math.PI / 2 * 3 * ((k + .5) / 400) ** 2 / 400; }
    laidM2 += dense * high * r ** 3 * step * (turnAt((b + 1) / turns * 2 - 1) - turnAt(b / turns * 2 - 1));
  }
  for (let day = .5; day < 1.5e8 / DAY; day++) { const distanceM = len(atTime(path, -day * DAY).r); givenM2 += comesOff(ask, distanceM).dustKgS * DAY * perKg(distanceM); }
  expect(laidM2 / givenM2).toBeGreaterThan(.75);
  expect(laidM2 / givenM2).toBeLessThan(1.1);
  const at = (rM: number, turn: number) => { let best = 0; for (let b = 0; b < turns; b++) if (Math.abs(turnAt((b + .5) / turns * 2 - 1) - turn) < Math.abs(turnAt((best + .5) / turns * 2 - 1) - turn)) best = b; return Math.exp(cells[2 * (Math.floor(Math.log(rM / leastM) / step) * turns + best)]!); };
  for (const rM of [1e7, 1e8, 1e9]) expect(at(rM, 3.1) / at(rM, -.05)).toBeLessThan(1e-3);
  // source: Haser 1957, dust that goes straight out at its speed
  const gives = comesOff(ask, AU), coma = gives.dustKgS * perKg(AU, (grainM, kgM3) => 1 / dustSpeedMs(gives, ask.radiusM, grainM, kgM3)) / (4 * Math.PI * 1.2e6 ** 2), mean = [0, 1, 2, -1, -2].reduce((sum, turn) => sum + at(1.2e6, turn), 0) / 5;
  expect(mean / coma).toBeGreaterThan(.3);
  expect(mean / coma).toBeLessThan(5);
}, 120_000);

it('gives an ion tail that leans behind the comet by its speed over that of the wind, and less of it far from the star', () => {
  const near = ionTail(cometAt(1)), far = ionTail(cometAt(3));
  expect(near.axis[0]).toBeGreaterThan(.99);
  expect(near.axis[1] / near.axis[0]).toBeCloseTo(-cometAt(1).velocityMs[1] / 4e5, 6);
  expect(far.waterPerS).toBeLessThan(.2 * near.waterPerS);
  expect(far.carbonMonoxidePerS).toBeLessThan(near.carbonMonoxidePerS);
  expect(len(scale(near.axis, 1))).toBeCloseTo(1, 9);
});

it('gives comets the carbon monoxide that is measured in them, and grains the speeds that tails were fitted with', () => {
  // source: arXiv:2209.09985, .3 to 26 per cent of the water, 3.3 in the middle and 6.4 in the mean
  const shares = Array.from({ length: 4000 }, (_, seed) => monoxideToWater(seed + 1)).sort((a, b) => a - b), mean = shares.reduce((sum, x) => sum + x, 0) / shares.length;
  expect(shares[2000]).toBeCloseTo(.033, 2);
  expect(mean).toBeGreaterThan(.045);
  expect(mean).toBeLessThan(.075);
  const { gasKgS, composition: { co, h2o } } = comesOff({ seed: 7, radiusM: 3000, starWatts: 3.828e26, monoxideToWater: .1 }, AU);
  expect(gasKgS).toBeGreaterThan(0);
  expect(co / 28.01 / (h2o / 18.015)).toBeCloseTo(.1, 2);
  // source: arXiv:2503.10121, .5 to 1 km/s times beta^.25 in two bright comets
  const bright = comesOff({ seed: 7, radiusM: 30000, starWatts: 3.828e26, monoxideToWater: .276 }, .914 * AU), small = comesOff({ seed: 7, radiusM: 2000, starWatts: 3.828e26 }, 1.3 * AU);
  expect(dustSpeedMs(bright, 30000, 1e-6)).toBeGreaterThan(250);
  expect(dustSpeedMs(bright, 30000, 1e-6)).toBeLessThan(1000);
  expect(dustSpeedMs(small, 2000, 1e-5)).toBeLessThan(100);
});

it('makes grains that are emptier the larger they are, and pushes the finest harder than the Sun pulls them', () => {
  // source: Burns, Lamy & Soter 1979, sunlight pushes a grain of these sizes with .57 / (a rho) of its weight where it takes all the light, a in um and rho in g a cubic cm
  const beta = (grainM: number) => atOnce(grainSteps(grainM)).pushed * .57 / (grainM * 1e6 * grainKgM3(grainM) / 1e3);
  expect(beta(2e-7)).toBeGreaterThan(1);
  expect(beta(1e-5)).toBeLessThan(.4);
  expect(atOnce(grainSteps(3e-5)).pushed).toBeGreaterThan(.7);
  expect(atOnce(grainSteps(3e-5)).pushed).toBeLessThan(1.5);
  expect(grainKgM3(1e-7)).toBeGreaterThan(2500);
  expect(grainKgM3(1e-3)).toBeCloseTo(grainKgM3(1e-4), 9);
  // source: Harker, AAS 195 (2000) 58.03, most grains of Hale-Bopp at .2 um
  expect(grainNumber(2e-7, 3.7)).toBeGreaterThan(grainNumber(1.8e-7, 3.7));
  expect(grainNumber(2e-7, 3.7)).toBeGreaterThan(grainNumber(2.2e-7, 3.7));
});
