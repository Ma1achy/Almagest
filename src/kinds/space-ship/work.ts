/**
 * A ship that never lands, worked out from its task: the speed it needs gives the fuel, the time under push the engine, the engine's lost heat the coolers, and all of them weigh
 * something, so it goes round until it stands. From spacecraft/src/ship.rs and size.rs on cloud/spacecraft b4b2229cd: the drive that heats hydrogen in a reactor. Their weights
 * are partly from papers and partly guesses that move with the year (photoreal/docs/objects/spacecraft.md there). SI units.
 */
import { sentOut } from '../../makers/craft/budget';

export interface Ship {
  seed: number;
  /** Year whose skill built it. */
  year: number;
  /** Goods, kg; people; days away. */
  loadKg: number; crew: number; days: number;
  /** Change of speed it must be able to make, m/s, and for how long it pushes, days. */
  speed: number; burnDays: number;
  /** Weight wanted at the floor of the cabins, m/s2, and how fast they turn, turns a minute. */
  gravity: number; spinRpm: number;
  /** Sides that parts are counted by. */
  sides: number;
  /** How warm its surroundings seem, K. */
  sinkK: number;
  /** The drive is on: its coolers are hot. */
  pushing: boolean;
}
/** Speed of the gas, m/s; W a kilogram of engine gives; share of the jet's power left aboard as heat; kg/m3 of its fuel. */
const JET = 8900, ALPHA = 9e5, LOST = 0.002, FUEL = 71, G0 = 9.80665;
/** By year: hull mass against that of the 1980s, kg/m2 and K of a cooler, kg of cabin a person. Between two rows by equal shares of the logarithm. */
const SKILL = [[2015, 0.85, 8, 320, 2600], [2025, 0.8, 6, 500, 2500], [2050, 0.65, 3, 900, 6000], [2100, 0.45, 1.5, 1500, 12000], [2200, 0.3, 0.8, 1900, 20000]] as const;
function skill(year: number) {
  let i = SKILL.length - 2; while (i > 0 && year < SKILL[i]![0]) i--;
  const a = SKILL[i]!, b = SKILL[i + 1]!, t = Math.min(Math.max((year - a[0]) / (b[0] - a[0]), 0), 1), q = (k: 1 | 2 | 3 | 4) => Math.exp(Math.log(a[k]) * (1 - t) + Math.log(b[k]) * t);
  return { hull: q(1), coolerKgM2: q(2), coolerK: q(3), cabinKg: q(4) };
}

export interface Worked { startKg: number; emptyKg: number; fuelKg: number; fuelM3: number; pushN: number; jetW: number; coolerM2: number; coolerK: number; ratio: number; armM: number; turnS: number }
export function work(s: Ship): Worked {
  const t = skill(s.year), home = s.crew * (Math.max(t.cabinKg * 2.2, 4000) + s.days * 5 * (s.days > 3000 ? 0.02 : 1)), ratio = Math.exp(s.speed / JET), burnS = s.burnDays * 86400, flux = sentOut(t.coolerK, s.sinkK), given = home + s.loadKg;
  let dry = given, w: Omit<Worked, 'armM' | 'turnS'> | undefined;
  for (let i = 0; i < 200; i++) {
    const fuelKg = dry * (ratio - 1), startKg = dry + fuelKg, pushN = fuelKg / burnS * JET, jetW = 0.5 * pushN * JET, engine = Math.max(jetW / ALPHA, pushN / G0 / 4), coolerM2 = jetW * LOST / (2 * flux);
    const want = given + fuelKg * 0.12 * t.hull + engine * 1.5 + coolerM2 * 2 * t.coolerKgM2 + 0.02 * startKg;
    if (!(want < 1e12)) throw new RangeError(`No ship does ${s.speed} m/s in ${s.burnDays} days with this drive`);
    dry = 0.5 * (dry + want); w = { startKg, emptyKg: dry, fuelKg, fuelM3: fuelKg / FUEL / 0.96, pushN, jetW, coolerM2, coolerK: t.coolerK, ratio };
  }
  const turn = s.spinRpm * 2 * Math.PI / 60; return { ...w!, armM: s.gravity / turn ** 2, turnS: 60 / s.spinRpm };
}
