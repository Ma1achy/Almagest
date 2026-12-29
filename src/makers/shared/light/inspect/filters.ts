import { failed, succeeded, type Fault, type Result } from '../../../../core/result';
import { NATIVE_CURVES } from '../../../../core/physics/light/filters/cones';
import { bandMean } from '../../../../core/physics/light/gas/recombination';
import { bandFromUm, bandWidthHz, type SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import { sayLightFault, type GivesReading } from '../face';
import type { SpectrumFault } from '../inspect';

export function filterLegend() {
  return Object.entries(NATIVE_CURVES).filter(([, curve]) => !curve.ha).map(([id, curve]) => ({
    id, response: curve.response, umLo: curve.um[0]!, umHi: curve.um[curve.um.length - 1]!,
  }));
}

interface FilterPart {
  readonly name: string;
  readonly mechanism: string;
  readonly source: string;
  meanWattsPerHz: number;
}
interface Measurement {
  readonly id: string;
  readonly response: string;
  readonly meanWattsPerHz: number;
  readonly parts: readonly FilterPart[];
  readonly darkBecause?: string;
}

// source: Finite-volume mean L_nu around each native throughput knot, weighted by bandMean's photon or energy response.
export function measureFilter<E extends Fault>(id: string, gives: (band: SpectralBand) => Result<GivesReading, E>): Result<Measurement, E | SpectrumFault> {
  const curve = Object.hasOwn(NATIVE_CURVES, id) && NATIVE_CURVES[id];
  if (!curve || curve.ha) return failed({ kind: 'usage', say: 'Choose a measured response from spectrum filters.' });
  const parts = new Map<string, FilterPart>();
  let darkBecause: string | undefined;
  const wavelengths = curve.um;
  for (let i = 0; i < wavelengths.length; i++) {
    if (!curve.t[i]) continue;
    const centre = wavelengths[i]!;
    const lower = ((wavelengths[i - 1] ?? centre) + centre) / 2;
    const upper = ((wavelengths[i + 1] ?? centre) + centre) / 2;
    const band = bandFromUm(lower, upper, id);
    if (!band.ok) return failed({ kind: 'outside-law', law: 'Filter', says: sayLightFault(band.error) });
    const response = gives(band.value);
    if (!response.ok) return response;
    darkBecause ??= response.value.darkBecause;
    const weight = bandMean(id, um => Number(um === centre)) / bandWidthHz(band.value);
    for (const { name, mechanism, source, watts } of response.value.parts) {
      const key = JSON.stringify([name, mechanism, source]);
      const part = parts.get(key) ?? { name, mechanism, source, meanWattsPerHz: 0 };
      part.meanWattsPerHz += watts * weight;
      parts.set(key, part);
    }
  }
  const contributions = [...parts.values()];
  const meanWattsPerHz = contributions.reduce((total, part) => total + part.meanWattsPerHz, 0);
  return succeeded({ id, response: curve.response, meanWattsPerHz, parts: contributions, ...!meanWattsPerHz && { darkBecause } });
}
