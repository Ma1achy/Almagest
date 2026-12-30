import { each } from '../../../core/math/geometry/components';
import { add, clamp, dot, scale, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { interpolateAt, mean3, type Bands } from '../../../core/physics/light/emission/bands';
import { absorbingShare } from '../../../core/physics/light/front.twin';
import { stuffById, STUFF_SUBSTANCES } from '../../../core/physics/matter/substances/face';
import { failed, succeeded, type Result } from '../../../core/result';
import { bandOpticsPerM, VISIBLE_BAND_COUNT, type DissolvedMatter } from '../../../makers/land/waters/light/optics';
import type { LiquidRecord } from '../../../makers/land/waters/liquids';
import type { ClearOpticalRecord } from './contract';

export type OpticsFault = { readonly kind: 'unknown-substance'; readonly id: string };

export interface BendResult {
  readonly direction: Vector3;
  readonly cosTransmitted: number;
  readonly totalInternalReflection: boolean;
}

const DEFAULT_BAND_UM: Vec3 = [0.62, 0.54, 0.45];

export function bandWavelengthsUm(bands: Bands): Vec3 {
  return each(c => {
    const samples = bands.channels[c];
    if (!samples || !samples.length) return DEFAULT_BAND_UM[c]!;
    let weighted = 0;
    let total = 0;
    for (const [um, w] of samples) {
      weighted += um * w;
      total += w;
    }
    return total > 0 ? weighted / total : DEFAULT_BAND_UM[c]!;
  });
}

// source: Snell's law in vector form, Born & Wolf §1.5; eta = n_incident / n_transmitted.
export function snellBend(incidentDir: Vector3, normalOut: Vector3, eta: number): BendResult {
  const cosI = clamp(-dot(incidentDir, normalOut), 0, 1);
  const sin2T = eta * eta * Math.max(0, 1 - cosI * cosI);
  if (sin2T >= 1) {
    const reflected = unit(add(incidentDir, normalOut, 2 * cosI));
    return { direction: reflected, cosTransmitted: 0, totalInternalReflection: true };
  }
  const cosT = Math.sqrt(Math.max(0, 1 - sin2T));
  const refracted = unit(add(scale(incidentDir, eta), normalOut, eta * cosI - cosT));
  return { direction: refracted, cosTransmitted: cosT, totalInternalReflection: false };
}

export function opticalRecordFromSubstance(
  id: string,
  bands: Bands,
  overrides: Partial<ClearOpticalRecord> = {},
): Result<ClearOpticalRecord, OpticsFault> {
  const found = stuffById(id);
  if (!found.ok) return failed({ kind: 'unknown-substance', id });
  const sub = STUFF_SUBSTANCES[found.value.row]!;
  const isMetal = !!sub.metal;
  const sent: Vec3 = isMetal ? [0, 0, 0] : mean3(bands, um => interpolateAt(sub.um, sub.sent, um));
  const metallic: Vec3 = isMetal
    ? mean3(bands, um => absorbingShare(interpolateAt(sub.um, sub.metal!.n, um), interpolateAt(sub.um, sub.metal!.k, um)))
    : [0, 0, 0];
  const loss: Vec3 = sub.lossPerM
    ? mean3(bands, um => interpolateAt(sub.um, sub.lossPerM!, um))
    : [0, 0, 0];
  const scatter = sub.scatterPerM ?? 0;

  return succeeded({
    refractiveIndex: sub.index,
    absorptionPerM: loss,
    scatteringPerM: [scatter, scatter, scatter],
    asymmetryG: 0.65,
    thicknessM: 0,
    roughness: isMetal ? 0.15 : 0.35,
    albedo: sent,
    metallic,
    emissionWm2Sr: [0, 0, 0],
    doubleSided: false,
    dielectricBoundary: false,
    subsurfaceScaleM: 0,
    ...overrides,
  });
}

// source: Pope & Fry (1997) + Morel/Bricaud via src/makers/land/waters/light/optics.ts bandOpticsPerM.
export function liquidOpticsInBands(
  liquid: LiquidRecord,
  matter: DissolvedMatter,
  bands: Bands,
): {
  readonly refractiveIndex: number;
  readonly absorptionPerM: Vec3;
  readonly molecularScatteringPerM: Vec3;
  readonly particulateScatteringPerM: Vec3;
  readonly beamExtinctionPerM: Vec3;
} {
  const wavelengthsNm = Array.from({ length: VISIBLE_BAND_COUNT }, (_, i) => 400 + 10 * i);
  const absTable = new Array<number>(VISIBLE_BAND_COUNT);
  const molTable = new Array<number>(VISIBLE_BAND_COUNT);
  const partTable = new Array<number>(VISIBLE_BAND_COUNT);
  for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
    const nm = wavelengthsNm[i]!;
    const opt = bandOpticsPerM(liquid, matter, i);
    const bMol = liquid.opticalBase === 'water'
      ? 1.93e-3 * Math.pow(550 / nm, 4.32)
      : liquid.opticalBase === 'hydrocarbon'
        ? 2.5e-3 * Math.pow(550 / nm, 4.0)
        : 0;
    absTable[i] = opt.absorptionPerM;
    molTable[i] = bMol;
    partTable[i] = Math.max(0, opt.scatteringPerM - bMol);
  }
  const wavelengthsUm = wavelengthsNm.map(nm => nm * 1e-3);
  const absorptionPerM: Vec3 = mean3(bands, um => interpolateAt(wavelengthsUm, absTable, um));
  const molecularScatteringPerM: Vec3 = mean3(bands, um => interpolateAt(wavelengthsUm, molTable, um));
  const particulateScatteringPerM: Vec3 = mean3(bands, um => interpolateAt(wavelengthsUm, partTable, um));
  const beamExtinctionPerM: Vec3 = each(c => absorptionPerM[c]! + molecularScatteringPerM[c]! + particulateScatteringPerM[c]!);
  return {
    refractiveIndex: liquid.refractiveIndex,
    absorptionPerM,
    molecularScatteringPerM,
    particulateScatteringPerM,
    beamExtinctionPerM,
  };
}
