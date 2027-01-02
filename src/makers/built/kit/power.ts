import type { Fitting, Slots, Source } from './parts';
import { lightSpeedMS } from '../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../core/result';

export interface Power {
  readonly inputW: number;
  readonly workW: number;
  readonly heatW: number;
}

export type PowerFault = { readonly kind: 'power' | 'heat'; readonly actualW: number; readonly limitW: number };

// source: conservation of energy for a steady drive including the auxiliary load.
export function powerBalance(
  workW: number, supply: { inputW: number } | { efficiency: number; servicesW: number },
  inputLimitW: number, maxHeatW: number,
): Result<Power, PowerFault> {
  if ('efficiency' in supply && (!(supply.efficiency > 0 && supply.efficiency <= 1) || !(supply.servicesW >= 0)))
    return failed({ kind: 'power', actualW: workW, limitW: inputLimitW });
  const inputW = 'inputW' in supply ? supply.inputW : workW / supply.efficiency + supply.servicesW;
  if (!Number.isFinite(inputW) || !(workW >= 0 && inputW >= workW && inputW <= inputLimitW))
    return failed({ kind: 'power', actualW: inputW, limitW: inputLimitW });
  const heatW = inputW - workW;
  if (!(heatW <= maxHeatW)) return failed({ kind: 'heat', actualW: heatW, limitW: maxHeatW });
  return succeeded({ inputW, workW, heatW });
}

// source: power transferred along the line of motion, plus power spent holding the load aloft.
export const tractiveWorkW = (thrustN: number, speedMps: number, liftWorkW = 0) => thrustN * speedMps + liftWorkW;

// source: momentum thrust times half the exhaust speed gives kinetic power.
export const jetPowerW = (thrustN: number, exhaustMps: number) => 0.5 * thrustN * exhaustMps;

// source: McInnes 1999, Solar Sailing, normal incidence on a reflecting film.
export const reflectedPowerW = (thrustN: number) => 0.5 * thrustN * lightSpeedMS;
export const sailPressurePa = (fluxWm2: number, reflectedShare: number) => 2 * reflectedShare * fluxWm2 / lightSpeedMS;


export interface Motor {
  readonly kind: Source;
  readonly inputLimitW: number;
  readonly maxHeatW: number;
  readonly efficiency: number;
}

export function runDrive(motor: Motor, workW: number, servicesW: number) {
  const balance = powerBalance(workW, { efficiency: motor.efficiency, servicesW }, motor.inputLimitW, motor.maxHeatW);
  if (!balance.ok) return balance;
  const drive: Fitting = {
    id: 'drive', role: 'drive', count: 1, source: motor.kind,
    motor, needs: {}, gives: { shaftW: workW, powerW: servicesW },
  };
  return succeeded({ ...balance.value, drive });
}

// source: parallel drives at equal fractions of their respective rated shaft and auxiliary capacities.
export function operatingLosses(
  parts: readonly Fitting[], needs: Slots, gives: Slots, accountedW: number,
): Result<{ readonly heatW: number; readonly thermalisedW: number }, { readonly kind: 'invalid-fitting'; readonly part: string; readonly why: string }> {
  const fraction = (loadW: number, ratingW: number) => ratingW > 0 ? Math.min(1, loadW / ratingW) : 0;
  const shaft = fraction(needs.shaftW ?? 0, gives.shaftW ?? 0);
  const power = fraction(needs.powerW ?? 0, gives.powerW ?? 0);
  const used = fraction(accountedW, needs.powerW ?? 0);
  let thermalisedW = 0, heatW = 0;
  for (const part of parts) {
    if (!part.motor) continue;
    const servicesW = power * (part.gives.powerW ?? 0);
    const load = { efficiency: part.motor.efficiency, servicesW };
    const duty = powerBalance(shaft * (part.gives.shaftW ?? 0), load, part.motor.inputLimitW, part.motor.maxHeatW);
    if (!duty.ok) return failed({ kind: 'invalid-fitting', part: part.id,
      why: 'Reduce the ' + duty.error.kind + ' load to ' + duty.error.limitW + ' W or less.' });
    heatW += duty.value.heatW - servicesW * used;
    thermalisedW += servicesW * (1 - used);
  }
  return succeeded({ heatW, thermalisedW });
}
