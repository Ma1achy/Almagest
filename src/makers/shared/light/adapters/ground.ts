import type { Result } from '../../../../core/result';
import { EV, H } from '../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../universe/time/clock';
import { integrateBandMean, integrateBandWatts, planckRadianceSiWPerM2SrHz } from '../../../../core/physics/light/spectrum/bands';
import type { SpectralBand, SpectralLine } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { starSpectralShapePerHz, surfaceReflectanceAtNu } from '../material-law';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../reading';
import type { GroundPatchRecord } from '../records';

const ICY_MATERIALS = new Set(['snow', 'oldSnow', 'blueIce', 'seaIce', 'oldIce', 'co2Ice']);

export function groundGives(
  r: GroundPatchRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  const wet = r.wetness ?? 0;
  const rough = r.roughness ?? 0.35;
  const parts: EmissionPart[] = [];

  const thermal = integrateBandWatts(band, nuHz => {
    const refl = surfaceReflectanceAtNu(r.material, nuHz, wet, rough).reflectance;
    const emissivity = Math.max(0, 1 - refl);
    return areaM2 * Math.PI * emissivity * planckRadianceSiWPerM2SrHz(nuHz, r.temperatureK);
  });

  if (thermal.watts > 0) {
    parts.push({
      name: `Thermal ground emission (${r.material})`,
      family: 'ground',
      mechanism: 'Kirchhoff thermal emission (1 - R(nu)) * pi * B_nu(T) across infrared, submm and radio',
      direction: 'hemisphere',
      watts: thermal.watts,
      temperatureK: r.temperatureK,
      basis: 'theory',
      source: 'makers/land/surfaces/materials.ts + Salisbury & D\'Aria 1992 + Ulaby et al. 1982',
    });
  }

  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  if (incidentWm2 > 0) {
    const starK = r.incidentStarK ?? 5772;
    const reflected = integrateBandWatts(band, nuHz => {
      const refl = surfaceReflectanceAtNu(r.material, nuHz, wet, rough).reflectance;
      return areaM2 * incidentWm2 * starSpectralShapePerHz(nuHz, starK) * refl;
    });
    if (reflected.watts > 0) {
      parts.push({
        name: `Reflected illumination (${r.material})`,
        family: 'ground',
        mechanism: 'Diffuse mineral/ice/metal surface reflectance',
        direction: 'hemisphere',
        watts: reflected.watts,
        basis: 'extrapolated',
        source: 'makers/land/surfaces/materials.ts SPECTRA + Lekner & Dorf 1988 wetness',
      });
    }
  }

  // source: Natural silicate crustal radiogenic gamma-ray lines (40K 1.461 MeV, 232Th/208Tl 2.615 MeV, 238U/214Bi 1.764 MeV; Prettyman et al. 2006 JGR 111, E12007, ~2e-10 W m^-2 escaping regolith).
  const hasRadiogenic = r.radioactiveCrust ?? (!ICY_MATERIALS.has(r.material) && !r.material.endsWith('-metal'));
  if (hasRadiogenic && areaM2 > 0) {
    const k40Hz = (1.4608e6 * EV) / H;
    const bi214Hz = (1.7645e6 * EV) / H;
    const tl208Hz = (2.6145e6 * EV) / H;
    const crustLines: SpectralLine[] = [
      { name: '40K 1.461 MeV crustal decay', nuCenterHz: k40Hz, sigmaHz: k40Hz * 1e-4, totalWatts: areaM2 * 1.1e-10 },
      { name: '214Bi (238U) 1.765 MeV decay', nuCenterHz: bi214Hz, sigmaHz: bi214Hz * 1e-4, totalWatts: areaM2 * 4.5e-11 },
      { name: '208Tl (232Th) 2.615 MeV decay', nuCenterHz: tl208Hz, sigmaHz: tl208Hz * 1e-4, totalWatts: areaM2 * 5.5e-11 },
    ];
    const radioGamma = integrateBandWatts(band, () => 0, crustLines);
    if (radioGamma.watts > 0) {
      parts.push({
        name: 'Crustal radiogenic gamma lines',
        family: 'ground',
        mechanism: 'Natural 40K, 238U and 232Th decay gamma lines escaping top ~30 cm of silicate rock',
        direction: 'hemisphere',
        watts: radioGamma.watts,
        basis: 'measured',
        source: 'Prettyman et al. 2006 planetary gamma-ray spectroscopy + UNSCEAR 2000',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'ground',
    band,
    moment,
    areaM2,
    parts,
    darkBecause: `Dark, because unilluminated ${r.material} ground at ${Math.round(r.temperatureK)} K has zero thermal photons in '${band.id}'`,
  });
}

export function groundTakes(
  r: GroundPatchRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const wet = r.wetness ?? 0;
  const rough = r.roughness ?? 0.35;
  const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const basis = surfaceReflectanceAtNu(r.material, nuMid, wet, rough).basis;
  const reflected = integrateBandMean(band, nuHz => surfaceReflectanceAtNu(r.material, nuHz, wet, rough).reflectance);

  return buildTakesReading({
    address: r.address,
    family: 'ground',
    band,
    reflected,
    letThrough: 0,
    swallowed: 1 - reflected,
    spread: 0,
    opticalDepth: 1e6,
    basis,
    source: 'makers/shared/light/material-law.ts + makers/land/surfaces/materials.ts',
    reason: `Opaque ${r.material} ground reflects ${(reflected * 100).toFixed(1)}% and absorbs ${((1 - reflected) * 100).toFixed(1)}% in '${band.id}'`,
  });
}
