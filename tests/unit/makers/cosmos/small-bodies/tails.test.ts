import { expect, it } from 'vitest';
import { add, len, scale, sub, type Vector3 } from '../../../../../src/core/math/vec';
import { gravityM3KgS2 } from '../../../../../src/core/physics/constants';
import { atTime, through } from '../../../../../src/core/physics/orbits/conic';
import { pushed } from '../../../../../src/core/physics/orbits/pushed';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { comesOff, DUST_DENSITY, dustLight, dustToGas, dustSpeedMs, dustTail, monoxideToWater } from '../../../../../src/makers/cosmos/small-bodies/comet';
import type { TailAsk } from '../../../../../src/makers/cosmos/small-bodies/tails/axes';
import { dustSteps, grainNumber, sizeIndex, turnAt } from '../../../../../src/makers/cosmos/small-bodies/tails/dust';
import { COARSEST_M, FINEST_M, grainKgM3, grainSteps } from '../../../../../src/makers/cosmos/small-bodies/tails/grains';
import { grainMake, HALE_BOPP } from '../../../../../src/makers/cosmos/small-bodies/tails/makes';
import { ionTail } from '../../../../../src/makers/cosmos/small-bodies/tails/ions';
import { opensBy, RAYS, raysAt } from '../../../../../src/makers/cosmos/small-bodies/tails/rays';
import { steps } from '../../../../../src/universe/time/clock';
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
  const ask: TailAsk = { ...cometAt(1), grains: HALE_BOPP }, { radii, turns, leastM, mostM, cells } = atOnce(dustSteps(ask)), step = Math.log(mostM / leastM) / radii;
  const make = HALE_BOPP, grains = Array.from({ length: 200 }, (_, k) => { const grainM = FINEST_M * (COARSEST_M / FINEST_M) ** ((k + .5) / 200); return { grainM, kgM3: grainKgM3(grainM, make.fractal), sends: atOnce(grainSteps([grainM], make.fractal))[0]!.sends }; });
  const path = through(mu, { r: ask.fromStarM, v: ask.velocityMs }, 0), perSpeed = (distanceM: number) => dustLight(ask.seed) * comesOff(ask, distanceM).waterKgS / 2.99e-26 / 1.36 / (2 * .04), givenM2S = (distanceM: number) => {
    const gives = comesOff(ask, distanceM);
    let area = 0, slow = 0;
    for (const { grainM, kgM3, sends } of grains) { const share = grainM ** 3 * grainNumber(grainM, sizeIndex(make, distanceM), make.peakM) * sends; area += share; slow += share / dustSpeedMs(gives, ask.radiusM, grainM, kgM3); }
    return perSpeed(distanceM) * area / slow;
  };
  let laidM2 = 0, givenM2 = 0;
  for (let a = 0; a < radii; a++) for (let b = 0; b < turns; b++) {
    const dense = Math.exp(cells[2 * (a * turns + b)]!), falls = Math.expm1(cells[2 * (a * turns + b) + 1]!), r = leastM * Math.exp((a + .5) * step);
    let high = 0;
    for (let k = 0; k < 400; k++) { const up = Math.PI / 2 * ((k + .5) / 400) ** 3; high += 2 * Math.exp(-falls * (1 - Math.cos(up))) * Math.cos(up) * Math.PI / 2 * 3 * ((k + .5) / 400) ** 2 / 400; }
    laidM2 += dense * high * r ** 3 * step * (turnAt((b + 1) / turns * 2 - 1) - turnAt(b / turns * 2 - 1));
  }
  for (let day = .5; day < 1.5e8 / DAY; day++) { const distanceM = len(atTime(path, -day * DAY).r); const day2 = givenM2S(distanceM) * DAY; if (day2 > 0) givenM2 += day2; }
  expect(laidM2 / givenM2).toBeGreaterThan(.75);
  expect(laidM2 / givenM2).toBeLessThan(1.1);
  const at = (rM: number, turn: number) => { let best = 0; for (let b = 0; b < turns; b++) if (Math.abs(turnAt((b + .5) / turns * 2 - 1) - turn) < Math.abs(turnAt((best + .5) / turns * 2 - 1) - turn)) best = b; return Math.exp(cells[2 * (Math.floor(Math.log(rM / leastM) / step) * turns + best)]!); };
  for (const rM of [1e7, 1e8, 1e9]) expect(at(rM, 3.1) / at(rM, -.05)).toBeLessThan(1e-3);
  // source: Haser 1957, dust that goes straight out at its speed
  const coma = perSpeed(AU) / (4 * Math.PI * 1.2e6 ** 2), mean = [0, 1, 2, -1, -2].reduce((sum, turn) => sum + at(1.2e6, turn), 0) / 5;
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
  const beta = (grainM: number) => atOnce(grainSteps([grainM], 2.5))[0]!.pushed * .57 / (grainM * 1e6 * grainKgM3(grainM, 2.5) / 1e3);
  expect(beta(2e-7)).toBeGreaterThan(1);
  expect(beta(1e-5)).toBeLessThan(.4);
  expect(atOnce(grainSteps([3e-5], 2.5))[0]!.pushed).toBeGreaterThan(.7);
  expect(atOnce(grainSteps([3e-5], 2.5))[0]!.pushed).toBeLessThan(1.5);
  expect(grainKgM3(1e-7, 2.5)).toBeGreaterThan(2500);
  expect(grainKgM3(1e-3, 2.5)).toBeCloseTo(grainKgM3(1e-4, 2.5), 9);
  // source: Harker, AAS 195 (2000) 58.03, most grains of Hale-Bopp at .2 um
  expect(grainNumber(2e-7, 3.7, 2e-7)).toBeGreaterThan(grainNumber(1.8e-7, 3.7, 2e-7));
  expect(grainNumber(2e-7, 3.7, 2e-7)).toBeGreaterThan(grainNumber(2.2e-7, 3.7, 2e-7));
});

it('gives comets as much dust beside their gas as is measured, and grains that were seen in some comet', () => {
  // source: arXiv:2409.13005, some 200 comets span more than two powers of ten, and Hale-Bopp, with 7.5 to 8.6, stands in the highest 5 per cent
  const ratios = Array.from({ length: 4000 }, (_, seed) => dustToGas(seed + 1)).sort((a, b) => a - b);
  expect(ratios.filter(x => x > 8).length / ratios.length).toBeGreaterThan(.03);
  expect(ratios.filter(x => x > 8).length / ratios.length).toBeLessThan(.07);
  expect(ratios[3980]! / ratios[20]!).toBeGreaterThan(100);
  // source: arXiv:1210.1228 and arXiv:2409.13005, 10^-25.43 cm s in the mean of all comets and 10^-24.2 in Hale-Bopp, which eight of some two hundred outshine
  const lights = Array.from({ length: 4000 }, (_, seed) => Math.log10(100 * dustLight(seed + 1)));
  expect(lights.reduce((sum, x) => sum + x, 0) / lights.length).toBeCloseTo(-25.43, 1);
  expect(lights.filter(x => x > -24.2).length / lights.length).toBeGreaterThan(.01);
  expect(lights.filter(x => x > -24.2).length / lights.length).toBeLessThan(.05);
  const makes = Array.from({ length: 400 }, (_, seed) => grainMake(seed + 1));
  expect(new Set(makes.map(make => make.fractal)).size).toBe(4);
  for (const { falls, peakM } of makes) { expect(falls).toBeGreaterThan(3); expect(peakM).toBeGreaterThan(1e-7); }
});

it('gives ions of CO from CO2 too, and fewer of water than are made, as in the tails that were measured', () => {
  // source: arXiv:1710.11117 and arXiv:2511.19737, comet Lovejoy gave CO 2.0 and CO2 some 7 per cent of its water, 6e29 molecules a second, and its tail was blue
  const lovejoy = { ...cometAt(1.3, 1.29), seed: 4, radiusM: 12800, monoxideToWater: .02, dioxideToWater: .067 }, tail = ionTail(lovejoy), bare = ionTail({ ...lovejoy, dioxideToWater: 0 });
  expect(tail.waterMoleculesPerS).toBeGreaterThan(4e29);
  expect(tail.waterMoleculesPerS).toBeLessThan(8e29);
  expect(tail.carbonMonoxidePerS / bare.carbonMonoxidePerS).toBeGreaterThan(2);
  expect(tail.waterPerS / tail.waterMoleculesPerS).toBeLessThan(.028);
  // source: arXiv:1901.00657 after Lutz et al. 1993, .6 to 5 ions of water to one of CO in five comets, and under .4 in one that is rich in CO
  const ratios = Array.from({ length: 400 }, (_, i) => { const { waterPerS, carbonMonoxidePerS } = ionTail({ ...cometAt(1), seed: i + 1 }); return waterPerS / carbonMonoxidePerS; }).sort((a, b) => a - b);
  expect(ratios[200]).toBeGreaterThan(.2);
  expect(ratios[200]).toBeLessThan(5);
});

it('turns the rays of a tail in toward its axis within a day, each to a line of its own, and lets none start or end at once', () => {
  const axis: Vector3 = [1, 0, 0], at = (hours: number) => raysAt(7, axis, 600, 1, 4e5, steps(hours * 3600)), off = (way: Readonly<Vector3>) => Math.acos(Math.min(1, way[0])) * 180 / Math.PI;
  const young = at(40.01)[0]!, day = at(64.01)[6]!;
  // source: Ershkovich, Niedner & Brandt 1982, ApJ 262, 396, some 50 degrees at first and merged after 15 to 25 hours, in a tail that opens by up to 4 degrees
  expect(off(young.way)).toBeGreaterThan(45);
  expect(off(young.way)).toBeLessThan(55);
  expect(off(day.way)).toBeLessThan(6);
  for (const { way, side } of at(40)) { expect(len(way)).toBeCloseTo(1, 9); expect(Math.abs(way[0] * side[0] + way[1] * side[1] + way[2] * side[2])).toBeLessThan(1e-9); }
  for (let hour = 0; hour < 48; hour += .5) {
    const before = at(hour), after = at(hour + .5), sum = (rays: typeof before) => rays.reduce((all, ray) => all + ray.share, 0);
    expect(Math.abs(sum(after) - sum(before))).toBeLessThan(.03);
    expect(sum(before)).toBeLessThan(.7);
  }
  expect(at(48)).toHaveLength(RAYS);
  const opens = Array.from({ length: 1000 }, (_, seed) => 2 * opensBy(seed + 1) * 180 / Math.PI).sort((a, b) => a - b);
  expect(opens[500]).toBeCloseTo(2.8, 0);
  expect(opens[999]).toBeLessThan(4.5);
});
