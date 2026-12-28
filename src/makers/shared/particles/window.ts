import { failed, succeeded, type Result } from '../../../core/result';
import { type ParticleFault } from './faults';
import { SECOND, steps, validMoment, words, type Moment } from '../../../universe/time/clock';
import type { ParticleSourceRecord } from './types';
import { validateParticleSource } from './validate';

const WIND_PERIOD_SECONDS = 65536n;
const WIND_PERIOD_TICKS = WIND_PERIOD_SECONDS * SECOND;

const floorDivBigInt = (numerator: bigint, denominator: bigint): bigint => {
  const quotient = numerator / denominator;
  return numerator < 0n && quotient * denominator !== numerator ? quotient - 1n : quotient;
};

const modPositiveBigInt = (value: bigint, modulus: bigint): bigint => {
  const rem = value % modulus;
  return rem < 0n ? rem + modulus : rem;
};

export interface SplitTicks {
  readonly wholeSeconds: number;
  readonly subTicks: number;
}

export function splitSignedTicks(ticks: bigint): SplitTicks {
  const whole = floorDivBigInt(ticks, SECOND);
  const sub = ticks - whole * SECOND;
  return { wholeSeconds: Number(whole), subTicks: Number(sub) };
}

export interface ParticleWindow {
  readonly firstNumber: bigint;
  readonly endNumber: bigint;
  readonly candidateCount: number;
  readonly slotStepTicks: bigint;
  readonly slotStepSplit: SplitTicks;
  readonly lifeBoundTicks: bigint;
  readonly gridStepExp: number;
  readonly gridStepTicks: bigint;
  readonly gridStepS: number;
  readonly firstNumberWords: readonly [low: number, high: number];
  readonly nowMinusFirstSlot: SplitTicks;
  readonly firstSlotGridRemainder: SplitTicks;
  readonly firstSlotWindRemainder: SplitTicks;
}

export function quantizeGridStepTicks(
  lifeBoundS: number,
  gridSteps: number,
): { readonly exp: number; readonly ticks: bigint; readonly stepS: number } {
  if (gridSteps <= 0) return { exp: 32, ticks: SECOND, stepS: 1 };
  const rawS = lifeBoundS / gridSteps;
  const rawExp = Math.ceil(Math.log2(Math.max(rawS, 2 ** -16))) + 32;
  const exp = Math.min(47, Math.max(16, rawExp));
  return { exp, ticks: 1n << BigInt(exp), stepS: 2 ** (exp - 32) };
}

export function slotStepTicksForRate(peakRatePerS: number): bigint {
  const raw = steps(1 / peakRatePerS);
  return raw >= 1n ? raw : 1n;
}

export function activeParticleWindow(
  source: ParticleSourceRecord,
  now: Moment,
  stride = 1,
): Result<ParticleWindow, ParticleFault> {
  const check = validateParticleSource(source);
  if (!check.ok) return check;
  const outside = [now, source.epoch].find(m => !validMoment(String(m)));
  if (outside !== undefined) return failed({ kind: 'moment-out-of-range', address: source.address, moment: outside });
  const slotStepTicks = slotStepTicksForRate(source.peakRatePerS);
  const lifeBoundS = source.parts.emission.maxLifeS * (1 + source.parts.emission.lifeJitter);
  const lifeBoundTicks = steps(lifeBoundS);
  const elapsedTicks = now - source.epoch;

  let firstNumber = floorDivBigInt(elapsedTicks - lifeBoundTicks, slotStepTicks);
  let endNumber = floorDivBigInt(elapsedTicks, slotStepTicks) + 1n;

  if (source.durationS !== null) {
    const durationLimit = source.durationS <= 0 ? 0n : floorDivBigInt(steps(source.durationS), slotStepTicks);
    if (firstNumber < 0n) firstNumber = 0n;
    if (endNumber > durationLimit) endNumber = durationLimit;
  }
  const every = BigInt(stride);
  firstNumber += modPositiveBigInt(-firstNumber, every);
  if (endNumber < firstNumber) endNumber = firstNumber;

  const firstSlotMoment = source.epoch + firstNumber * slotStepTicks;
  const { exp: gridStepExp, ticks: gridStepTicks, stepS: gridStepS } = quantizeGridStepTicks(
    lifeBoundS,
    source.parts.forces.gridSteps,
  );
  const gridRemTicks = modPositiveBigInt(firstSlotMoment, gridStepTicks);
  const windRemTicks = modPositiveBigInt(firstSlotMoment, WIND_PERIOD_TICKS);

  return succeeded({
    firstNumber,
    endNumber,
    candidateCount: Number((endNumber - firstNumber + every - 1n) / every),
    slotStepTicks,
    slotStepSplit: splitSignedTicks(slotStepTicks),
    lifeBoundTicks,
    gridStepExp,
    gridStepTicks,
    gridStepS,
    firstNumberWords: words(firstNumber),
    nowMinusFirstSlot: splitSignedTicks(now - firstSlotMoment),
    firstSlotGridRemainder: splitSignedTicks(gridRemTicks),
    firstSlotWindRemainder: splitSignedTicks(windRemTicks),
  });
}

export function singleParticleTiming(
  source: ParticleSourceRecord,
  particleNumber: bigint,
  now: Moment,
): Result<{
  readonly slotMoment: Moment;
  readonly slotStepTicks: bigint;
  readonly slotStepSplit: SplitTicks;
  readonly gridStepExp: number;
  readonly gridStepTicks: bigint;
  readonly gridStepS: number;
  readonly numberWords: readonly [low: number, high: number];
  readonly nowMinusSlot: SplitTicks;
  readonly slotGridRemainder: SplitTicks;
  readonly slotWindRemainder: SplitTicks;
  readonly withinDuration: boolean;
}, ParticleFault> {
  const check = validateParticleSource(source);
  if (!check.ok) return check;
  const outside = [now, source.epoch].find(m => !validMoment(String(m)));
  if (outside !== undefined) return failed({ kind: 'moment-out-of-range', address: source.address, moment: outside });
  const slotStepTicks = slotStepTicksForRate(source.peakRatePerS);
  const withinDuration = source.durationS === null || (
    particleNumber >= 0n && particleNumber < floorDivBigInt(steps(Math.max(0, source.durationS)), slotStepTicks)
  );
  const slotMoment = source.epoch + particleNumber * slotStepTicks;
  const lifeBoundS = source.parts.emission.maxLifeS * (1 + source.parts.emission.lifeJitter);
  const { exp: gridStepExp, ticks: gridStepTicks, stepS: gridStepS } = quantizeGridStepTicks(
    lifeBoundS,
    source.parts.forces.gridSteps,
  );
  return succeeded({
    slotMoment,
    slotStepTicks,
    slotStepSplit: splitSignedTicks(slotStepTicks),
    gridStepExp,
    gridStepTicks,
    gridStepS,
    numberWords: words(particleNumber),
    nowMinusSlot: splitSignedTicks(now - slotMoment),
    slotGridRemainder: splitSignedTicks(modPositiveBigInt(slotMoment, gridStepTicks)),
    slotWindRemainder: splitSignedTicks(modPositiveBigInt(slotMoment, WIND_PERIOD_TICKS)),
    withinDuration,
  });
}
