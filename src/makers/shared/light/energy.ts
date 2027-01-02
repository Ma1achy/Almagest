import { failed, succeeded, type Result } from '../../../core/result';
import {
  FULL_SPECTRUM_BAND,
  TWELVE_BANDS,
  bandFromHz,
  blackBodySurfaceWatts,
  type SpectralBand,
} from '../../../core/physics/light/spectrum/bands';
import { takes, type LightAddress, type ResolveOptions } from './face';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import type { TakesReading } from './reading';

export interface IncidentBandPower {
  readonly band: SpectralBand;
  readonly incidentWatts: number;
}

export interface BandEnergyFlow {
  readonly band: SpectralBand;
  readonly incidentWatts: number;
  readonly reflectedWatts: number;
  readonly letThroughWatts: number;
  readonly spreadWatts: number;
  readonly sentOnWatts: number;
  readonly swallowedWatts: number;
  readonly thermalGivenOffWatts: number;
  readonly totalOutgoingWatts: number;
}

export interface EnergyBalanceReading {
  readonly address: string;
  readonly radiatingAreaM2: number;
  readonly internalWatts: number;
  readonly totalIncidentWatts: number;
  readonly totalSentOnWatts: number;
  readonly totalSwallowedWatts: number;
  readonly totalThermalGivenOffWatts: number;
  readonly totalEnergyInWatts: number;
  readonly totalEnergyOutWatts: number;
  readonly equilibriumTemperatureK: number;
  readonly byBand: readonly BandEnergyFlow[];
}

export interface EnergyBalanceOptions extends ResolveOptions {
  readonly moment: import('../../../universe/time/clock').Moment;
  readonly radiatingAreaM2?: number;
  readonly internalWatts?: number;
  readonly outputBands?: readonly SpectralBand[];
}

// source: First-Law & Kirchhoff radiative balance: incident power splits into sentOn + swallowed; total swallowed + internal power is re-radiated thermally as epsilon(band) * pi * B_nu(T_eq) * A_rad.
export function keepEnergy(
  address: LightAddress,
  incident: readonly IncidentBandPower[],
  options: EnergyBalanceOptions,
): Result<EnergyBalanceReading, LightFault> {
  const areaM2 = options.radiatingAreaM2 ?? 1.0;
  const internalWatts = options.internalWatts ?? 0;
  if (!Number.isFinite(areaM2) || areaM2 <= 0) {
    return failed({
      kind: 'unphysical-parameter',
      parameter: 'radiatingAreaM2',
      value: areaM2,
      expected: 'positive finite radiating area in m^2',
    });
  }
  if (!Number.isFinite(internalWatts) || internalWatts < 0) {
    return failed({
      kind: 'unphysical-parameter',
      parameter: 'internalWatts',
      value: internalWatts,
      expected: 'non-negative finite internal power in W',
    });
  }

  const outputBands = options.outputBands ?? TWELVE_BANDS;
  const takesCache = new Map<string, TakesReading>();
  const getTakes = (b: SpectralBand): Result<TakesReading, LightFault> => {
    const key = `${b.nuLoHz}:${b.nuHiHz}`;
    const hit = takesCache.get(key);
    if (hit) return succeeded(hit);
    const res = takes(address, options.moment, b, options);
    if (res.ok) takesCache.set(key, res.value);
    return res;
  };

  const outTakes: TakesReading[] = [];
  for (const b of outputBands) {
    const t = getTakes(b);
    if (!t.ok) return t;
    outTakes.push(t.value);
  }

  let totalIncidentWatts = 0;
  let totalSentOnWatts = 0;
  let totalSwallowedWatts = 0;

  const incMap = new Map<string, number>();
  for (const item of incident) {
    if (!Number.isFinite(item.incidentWatts) || item.incidentWatts < 0) {
      return failed({
        kind: 'unphysical-parameter',
        parameter: 'incidentWatts',
        value: item.incidentWatts,
        expected: 'non-negative finite incident watts',
      });
    }
    const key = `${item.band.nuLoHz}:${item.band.nuHiHz}`;
    incMap.set(key, (incMap.get(key) ?? 0) + item.incidentWatts);
    const tRes = getTakes(item.band);
    if (!tRes.ok) return tRes;
    totalIncidentWatts += item.incidentWatts;
    totalSentOnWatts += item.incidentWatts * tRes.value.sentOn;
    totalSwallowedWatts += item.incidentWatts * tRes.value.swallowed;
  }

  const targetThermalWatts = totalSwallowedWatts + internalWatts;
  const resolvedAddress = outTakes[0]?.address ?? (typeof address === 'string' ? address : address.address);

  const emissivityByHz = new Map<number, number>();
  let hasThermalAbsorption = false;
  const thermalWatts = (band: SpectralBand, temperatureK: number): Result<number, LightFault> => {
    let fault: LightFault | undefined;
    const { watts } = blackBodySurfaceWatts(band, temperatureK, areaM2, frequencyHz => {
      if (fault) return 0;
      const cached = emissivityByHz.get(frequencyHz);
      if (cached !== undefined) return cached;
      const point = bandFromHz(frequencyHz, frequencyHz);
      if (!point.ok) { fault = point.error; return 0; }
      const optics = getTakes(point.value);
      if (!optics.ok) { fault = optics.error; return 0; }
      const emissivity = optics.value.swallowed;
      emissivityByHz.set(frequencyHz, emissivity);
      if (emissivity > 0) hasThermalAbsorption = true;
      return emissivity;
    });
    return fault ? failed(fault) : succeeded(watts);
  };

  let equilibriumTemperatureK = 0;
  let totalThermalGivenOffWatts = 0;

  if (targetThermalWatts > 0) {
    let loK = 0;
    let hiK = 500;
    const initial = thermalWatts(FULL_SPECTRUM_BAND, hiK);
    if (!initial.ok) return initial;
    let atHighWatts = initial.value;
    while (hasThermalAbsorption && atHighWatts < targetThermalWatts && hiK < Number.MAX_VALUE / 4) {
      loK = hiK;
      hiK *= 4;
      const atHigh = thermalWatts(FULL_SPECTRUM_BAND, hiK);
      if (!atHigh.ok) return atHigh;
      atHighWatts = atHigh.value;
    }
    if (!hasThermalAbsorption || atHighWatts < targetThermalWatts) {
      return failed({ kind: 'energy-unbalanced', address: resolvedAddress,
        wattsIn: totalIncidentWatts + internalWatts, wattsOut: totalSentOnWatts + atHighWatts });
    }
    for (let iter = 0; iter < 60; iter++) {
      const midK = loK + (hiK - loK) / 2;
      if (midK === loK || midK === hiK) break;
      const atMiddle = thermalWatts(FULL_SPECTRUM_BAND, midK);
      if (!atMiddle.ok) return atMiddle;
      if (atMiddle.value < targetThermalWatts) loK = midK;
      else hiK = midK;
    }
    equilibriumTemperatureK = loK + (hiK - loK) / 2;
    const atBalance = thermalWatts(FULL_SPECTRUM_BAND, equilibriumTemperatureK);
    if (!atBalance.ok) return atBalance;
    totalThermalGivenOffWatts = atBalance.value;
  }

  const byBand: BandEnergyFlow[] = [];
  for (const [idx, b] of outputBands.entries()) {
    const key = `${b.nuLoHz}:${b.nuHiHz}`;
    const incW = incMap.get(key) ?? 0;
    const t = outTakes[idx]!;
    const reflectedWatts = incW * t.reflected;
    const letThroughWatts = incW * t.letThrough;
    const spreadWatts = incW * t.spread;
    const sentOnWatts = reflectedWatts + letThroughWatts + spreadWatts;
    const swallowedWatts = incW * t.swallowed;
    const thermal = thermalWatts(b, equilibriumTemperatureK);
    if (!thermal.ok) return thermal;
    const thermalGivenOffWatts = thermal.value;
    byBand.push({
      band: b,
      incidentWatts: incW,
      reflectedWatts,
      letThroughWatts,
      spreadWatts,
      sentOnWatts,
      swallowedWatts,
      thermalGivenOffWatts,
      totalOutgoingWatts: sentOnWatts + thermalGivenOffWatts,
    });
  }

  const totalEnergyInWatts = totalIncidentWatts + internalWatts;
  const totalEnergyOutWatts = totalSentOnWatts + totalThermalGivenOffWatts;

  const scaleRef = Math.max(1e-30, totalEnergyInWatts);
  if (Math.abs(totalEnergyInWatts - totalEnergyOutWatts) / scaleRef > 1e-6) {
    return failed({
      kind: 'energy-unbalanced',
      address: resolvedAddress,
      wattsIn: totalEnergyInWatts,
      wattsOut: totalEnergyOutWatts,
    });
  }

  return succeeded({
    address: resolvedAddress,
    radiatingAreaM2: areaM2,
    internalWatts,
    totalIncidentWatts,
    totalSentOnWatts,
    totalSwallowedWatts,
    totalThermalGivenOffWatts,
    totalEnergyInWatts,
    totalEnergyOutWatts,
    equilibriumTemperatureK,
    byBand,
  });
}
