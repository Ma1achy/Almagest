import { failed, succeeded, type Result } from '../../../core/result';
import {
  TWELVE_BANDS,
  integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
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

  const bandEmissivities = outTakes.map(t => (t.swallowed > 0 ? t.swallowed : 0));
  const maxEps = Math.max(...bandEmissivities, 0);
  const effectiveEmissivities = maxEps > 0 ? bandEmissivities : outTakes.map(() => 1e-4);

  const thermalAtTemp = (tempK: number): number[] =>
    outputBands.map((b, idx) => {
      const eps = effectiveEmissivities[idx]!;
      if (!(eps > 0) || !(tempK > 0)) return 0;
      return integrateBandWatts(b, nuHz => areaM2 * Math.PI * eps * planckRadianceSiWPerM2SrHz(nuHz, tempK)).watts;
    });

  let equilibriumTemperatureK = 0;
  let thermalByBand = outputBands.map(() => 0);

  if (targetThermalWatts > 0) {
    let loK = 1e-3;
    let hiK = 500;
    const sumOf = (arr: readonly number[]) => arr.reduce((a, b) => a + b, 0);
    while (sumOf(thermalAtTemp(hiK)) < targetThermalWatts && hiK < 1e9) {
      hiK *= 4;
    }
    for (let iter = 0; iter < 60; iter++) {
      const midK = 0.5 * (loK + hiK);
      const val = sumOf(thermalAtTemp(midK));
      if (val < targetThermalWatts) loK = midK;
      else hiK = midK;
    }
    equilibriumTemperatureK = 0.5 * (loK + hiK);
    const rawThermal = thermalAtTemp(equilibriumTemperatureK);
    const rawSum = sumOf(rawThermal);
    const exactScale = rawSum > 0 ? targetThermalWatts / rawSum : 0;
    thermalByBand = rawThermal.map(w => w * exactScale);
  }

  const byBand: BandEnergyFlow[] = outputBands.map((b, idx) => {
    const key = `${b.nuLoHz}:${b.nuHiHz}`;
    const incW = incMap.get(key) ?? 0;
    const t = outTakes[idx]!;
    const reflectedWatts = incW * t.reflected;
    const letThroughWatts = incW * t.letThrough;
    const spreadWatts = incW * t.spread;
    const sentOnWatts = reflectedWatts + letThroughWatts + spreadWatts;
    const swallowedWatts = incW * t.swallowed;
    const thermalGivenOffWatts = thermalByBand[idx]!;
    return {
      band: b,
      incidentWatts: incW,
      reflectedWatts,
      letThroughWatts,
      spreadWatts,
      sentOnWatts,
      swallowedWatts,
      thermalGivenOffWatts,
      totalOutgoingWatts: sentOnWatts + thermalGivenOffWatts,
    };
  });

  const totalThermalGivenOffWatts = thermalByBand.reduce((a, b) => a + b, 0);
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
