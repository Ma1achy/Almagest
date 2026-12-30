import { lightSpeedKmS } from '../../../../../core/physics/constants';
import type { Result } from '../../../../../core/result';
import { freeFreeOpacity, plasmaFrequency, plasmaPropagation } from '../../../../../core/physics/light/gas/freefree';
import { H21, gaussianProfile, h21OpacityPerColumn } from '../../../../../core/physics/light/gas/lines';
import { gasCrossSection, type GasState } from '../../../../../core/physics/light/spectrum/opacity';
import { integrateBandMean, type SpectralBand } from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import { buildTakesReading, partitionVolumeSlab, type TakesReading } from '../../reading';
import type { GasCloudRecord } from '../../records';
import { electronDensityOf } from './electrons';

function gasStateOf(r: GasCloudRecord): GasState {
  const oh = r.oxygenOh ?? 8.69;
  switch (r.gasKind) {
    case 'cold-atomic':
      return { h2: 0, hii: 0, oh };
    case 'molecular':
      return { h2: 1, hii: 0, oh };
    case 'ionised':
    case 'hot-halo':
      return { h2: 0, hii: 1, oh };
    case 'shocked':
      return { h2: 0, hii: 0.7, oh };
  }
}

function gasDepth(r: GasCloudRecord, band: SpectralBand) {
  const thickCm = Math.max(0, r.thicknessM) * 100;
  const nH = Math.max(0, r.hydrogenDensityCm3);
  const nE = electronDensityOf(r);
  const columnHCm2 = nH * thickCm;
  const state = gasStateOf(r);
  const tClamped = Math.min(1.5e9, Math.max(20, r.temperatureK));

  const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const prop = plasmaPropagation(nuMid, nE);
  if (prop.index === 0 && prop.cutoffPerCm * thickCm > 1) {
    return { cutoff: true, depth: prop.cutoffPerCm * thickCm, frequencyHz: plasmaFrequency(nE) } as const;
  }

  const meanTau = integrateBandMean(band, nuHz => {
    const cs = gasCrossSection(nuHz, state);
    const ff = nE > 0 ? nE * nH * thickCm * freeFreeOpacity(nuHz, tClamped) : 0;
    let lineTau = 0;
    if (r.gasKind === 'cold-atomic' && Math.abs(nuHz - H21.nu) < H21.nu * 1e-3) {
      lineTau = columnHCm2 * h21OpacityPerColumn(Math.max(10, r.temperatureK), gaussianProfile((lightSpeedKmS * (nuHz - H21.nu)) / H21.nu, 8));
    }
    return columnHCm2 * cs.total + ff + lineTau;
  });

  const csMid = gasCrossSection(nuMid, state);
  const ffMid = nE > 0 ? nE * nH * thickCm * freeFreeOpacity(nuMid, tClamped) : 0;
  const totalMid = columnHCm2 * csMid.total + ffMid;
  const singleAlbedo = totalMid > 0 ? (columnHCm2 * csMid.scatter) / totalMid : 0;
  return { cutoff: false, depth: meanTau, singleAlbedo, basis: csMid.basis } as const;
}

export function gasTakes(
  r: GasCloudRecord, band: SpectralBand, phases: readonly GasCloudRecord[] = [r],
): Result<TakesReading, LightFault> {
  // source: Extinction and scattering optical depths add for the constituents of a homogeneous mixture.
  let meanTau = 0, scattering = 0;
  const optics = phases.map(phase => gasDepth(phase, band));
  for (const gas of optics) {
    if (gas.cutoff) {
      return buildTakesReading({
        address: r.address, family: 'gas-by-kind', band, reflected: 1, letThrough: 0, swallowed: 0, spread: 0,
        opticalDepth: gas.depth, basis: 'theory', source: 'core/physics/light/gas/freefree.ts plasmaPropagation',
        reason: `Evanescent total reflection below plasma frequency (${gas.frequencyHz.toExponential(2)} Hz)`,
      });
    }
    meanTau += gas.depth;
    scattering += gas.singleAlbedo * gas.depth;
  }
  const singleAlbedo = meanTau ? scattering / meanTau : 0;
  const mixture = phases.map(phase => phase.gasKind).join(' + ');
  const part = partitionVolumeSlab(meanTau, singleAlbedo, 0);

  return buildTakesReading({
    address: r.address,
    family: 'gas-by-kind',
    band,
    ...part,
    opticalDepth: meanTau,
    basis: optics.length === 1 ? optics[0]!.basis! : 'theory',
    source: 'core/physics/light/spectrum/opacity.ts gasCrossSection + freefree.ts',
    reason:
      meanTau > 3
        ? `Opaque ${mixture} column (tau = ${meanTau.toExponential(2)}) via photoionisation, Compton or free-free opacity`
        : meanTau < 1e-3
          ? `Optically thin ${mixture} gas (tau = ${meanTau.toExponential(2)}) transmits nearly all incident light`
          : `Partially attenuating ${mixture} gas (tau = ${meanTau.toFixed(3)})`,
  });
}
