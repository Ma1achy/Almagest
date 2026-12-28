import { broken, failed, succeeded, type Result } from '../../../core/result';
// source: cloud/spacecraft b4b2229cd (ship.rs, size.rs); SI
import { sentOut } from '../../../makers/built/craft/budget';

type MetresPerS = number;
type MetresPerS2 = number;

export interface Ship {
  seed: number;
  year: number;
  loadKg: number;
  crew: number;
  days: number;
  speed: MetresPerS;
  burnDays: number;
  gravity: MetresPerS2;
  spinRpm: number;
  sides: number;
  sinkK: number;
  pushing: boolean;
}
const JET_MS = 8900, ALPHA_W_PER_KG = 9e5, LOST_SHARE = 0.002, FUEL_KG_M3 = 71, G0 = 9.80665;
const SKILL = [
  [2015, 0.85, 8, 320, 2600],
  [2025, 0.8, 6, 500, 2500],
  [2050, 0.65, 3, 900, 6000],
  [2100, 0.45, 1.5, 1500, 12000],
  [2200, 0.3, 0.8, 1900, 20000],
] as const;
function skill(year: number) {
  let i = SKILL.length - 2;
  while (i > 0 && year < SKILL[i]![0]) i--;
  const a = SKILL[i]!, b = SKILL[i + 1]!;
  const t = Math.min(Math.max((year - a[0]) / (b[0] - a[0]), 0), 1);
  const q = (k: 1 | 2 | 3 | 4) => Math.exp(Math.log(a[k]) * (1 - t) + Math.log(b[k]) * t);
  return { hull: q(1), coolerKgM2: q(2), coolerK: q(3), cabinKg: q(4) };
}

export interface Worked {
  startKg: number;
  emptyKg: number;
  fuelKg: number;
  fuelM3: number;
  pushN: number;
  jetW: number;
  coolerM2: number;
  coolerK: number;
  ratio: number;
  armM: number;
  turnS: number;
}
export type DriveFault = { kind: 'drive'; speedMs: number; burnDays: number };
export function work(s: Ship): Result<Worked, DriveFault> {
  const t = skill(s.year);
  const home = s.crew * (Math.max(t.cabinKg * 2.2, 4000) + s.days * 5 * (s.days > 3000 ? 0.02 : 1));
  const ratio = Math.exp(s.speed / JET_MS);
  const burnS = s.burnDays * 86400;
  const flux = sentOut(t.coolerK, s.sinkK);
  const given = home + s.loadKg;
  let dry = given, w: Omit<Worked, 'armM' | 'turnS'> | undefined;
  for (let i = 0; i < 200; i++) {
    const fuelKg = dry * (ratio - 1);
    const startKg = dry + fuelKg;
    const pushN = fuelKg / burnS * JET_MS;
    const jetW = 0.5 * pushN * JET_MS;
    const engine = Math.max(jetW / ALPHA_W_PER_KG, pushN / G0 / 4);
    const coolerM2 = jetW * LOST_SHARE / (2 * flux);
    const want = given + fuelKg * 0.12 * t.hull + engine * 1.5 + coolerM2 * 2 * t.coolerKgM2 + 0.02 * startKg;
    if (!(want < 1e12)) return failed({ kind: 'drive', speedMs: s.speed, burnDays: s.burnDays });
    dry = 0.5 * (dry + want);
    w = { startKg, emptyKg: dry, fuelKg, fuelM3: fuelKg / FUEL_KG_M3 / 0.96, pushN, jetW, coolerM2, coolerK: t.coolerK, ratio };
  }
  const turn = s.spinRpm * 2 * Math.PI / 60;
  return succeeded({ ...w!, armM: s.gravity / turn ** 2, turnS: 60 / s.spinRpm });
}
export function placedDrive(s: Ship): Worked {
  const drive = work(s);
  return drive.ok ? drive.value : broken('An unworkable ship reached the builder', RangeError);
}
