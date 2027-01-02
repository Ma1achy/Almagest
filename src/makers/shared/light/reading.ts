import { dot as dotVec, unitOr } from '../../../core/math/vec';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { Basis } from '../../../core/physics/light/spectrum/domain';
import { bandWidthHz, type SpectralBand } from '../../../core/physics/light/spectrum/bands';
import { DIRECTION_CLASSES, type DirectionClass, type FamilyId } from './faults';
import type { Vec3 } from './records';
import type { Moment } from '../../../universe/time/clock';

export interface EmissionPart {
  readonly name: string;
  readonly family: FamilyId;
  readonly mechanism: string;
  readonly direction: DirectionClass;
  readonly watts: number;
  readonly temperatureK?: number;
  readonly axis?: Vec3;
  readonly halfAngleRad?: number;
  readonly bipolar?: boolean;
  readonly reflected?: true;
  readonly basis: Basis;
  readonly source: string;
}

export interface GivesReading {
  readonly address: string;
  readonly family: FamilyId;
  readonly band: SpectralBand;
  readonly moment: Moment;
  readonly totalWatts: number;
  readonly meanWattsPerHz: number;
  readonly byDirection: Readonly<Record<DirectionClass, number>>;
  readonly areaM2: number;
  readonly parts: readonly EmissionPart[];
  readonly status: 'shining' | 'dark';
  readonly darkBecause?: string;
}

export interface TakesInput {
  readonly address: string;
  readonly family: FamilyId;
  readonly band: SpectralBand;
  readonly reflected: number;
  readonly letThrough: number;
  readonly swallowed: number;
  readonly spread: number;
  readonly opticalDepth: number;
  readonly asymmetryG?: number;
  readonly basis: Basis;
  readonly source: string;
  readonly reason: string;
}

export interface TakesReading extends TakesInput {
  readonly sentOn: number;
}

export function emptyByDirection(): Record<DirectionClass, number> {
  return {
    isotropic: 0,
    dayside: 0,
    nightside: 0,
    disc: 0,
    beamed: 0,
    hemisphere: 0,
  };
}

export function buildGivesReading(input: {
  readonly address: string;
  readonly family: FamilyId;
  readonly band: SpectralBand;
  readonly moment: Moment;
  readonly areaM2: number;
  readonly parts: readonly EmissionPart[];
  readonly darkBecause?: string;
  readonly monochromaticWattsPerHz?: number;
}): Result<GivesReading, LightFault> {
  const byDir = emptyByDirection();
  const activeParts: EmissionPart[] = [];
  for (const part of input.parts) {
    if (!Number.isFinite(part.watts) || part.watts < 0) {
      return failed({
        kind: 'unphysical-parameter',
        parameter: `${part.name}.watts`,
        value: part.watts,
        expected: 'finite non-negative power in watts',
      });
    }
    if (part.watts > 0) {
      byDir[part.direction] += part.watts;
      activeParts.push(part);
    }
  }
  let totalWatts = 0;
  for (const dir of DIRECTION_CLASSES) totalWatts += byDir[dir];
  const widthHz = bandWidthHz(input.band);
  const meanWattsPerHz =
    widthHz > 0
      ? totalWatts / widthHz
      : Math.max(0, input.monochromaticWattsPerHz ?? 0);
  const isShining = totalWatts > 0 || (widthHz === 0 && meanWattsPerHz > 0);
  if (!isShining) {
    const reason = input.darkBecause?.trim() ?? '';
    if (!reason.startsWith('Dark, because ')) {
      return failed({ kind: 'silent-dark', address: input.address, bandId: input.band.id });
    }
    return succeeded({
      address: input.address,
      family: input.family,
      band: input.band,
      moment: input.moment,
      totalWatts: 0,
      meanWattsPerHz: 0,
      byDirection: byDir,
      areaM2: Math.max(0, input.areaM2),
      parts: [],
      status: 'dark',
      darkBecause: reason,
    });
  }
  return succeeded({
    address: input.address,
    family: input.family,
    band: input.band,
    moment: input.moment,
    totalWatts,
    meanWattsPerHz,
    byDirection: byDir,
    areaM2: Math.max(0, input.areaM2),
    parts: activeParts,
    status: 'shining',
  });
}

export function buildTakesReading(input: TakesInput): Result<TakesReading, LightFault> {
  const shares = [input.reflected, input.letThrough, input.swallowed, input.spread];
  for (const val of shares) {
    if (!Number.isFinite(val) || val < -1e-9 || val > 1 + 1e-9) {
      return failed({
        kind: 'unphysical-parameter',
        parameter: 'takes.share',
        value: val,
        expected: 'share in [0, 1]',
      });
    }
  }
  const r = Math.max(0, input.reflected);
  const t = Math.max(0, input.letThrough);
  const a = Math.max(0, input.swallowed);
  const s = Math.max(0, input.spread);
  const sum = r + t + a + s;
  if (Math.abs(sum - 1) > 1e-6) {
    return failed({ kind: 'broken-partition', address: input.address, bandId: input.band.id, sum });
  }
  const inv = sum > 0 ? 1 / sum : 1;
  const reflected = r * inv;
  const letThrough = t * inv;
  const swallowed = a * inv;
  const spread = s * inv;
  return succeeded({
    address: input.address,
    family: input.family,
    band: input.band,
    reflected,
    letThrough,
    swallowed,
    spread,
    sentOn: reflected + letThrough + spread,
    asymmetryG: input.asymmetryG,
    opticalDepth: Math.max(0, input.opticalDepth),
    basis: input.basis,
    source: input.source,
    reason: input.reason,
  });
}

export function validateGivesReading(reading: GivesReading): Result<GivesReading, LightFault> {
  const partsWatts = reading.parts.reduce((sum, part) => sum + part.watts, 0);
  // source: Forward rounding error of positive sums (Higham, Accuracy and Stability of Numerical Algorithms, ch. 4), by part and by direction.
  const roundoffW = (reading.parts.length + DIRECTION_CLASSES.length) * Number.EPSILON * Math.max(partsWatts, reading.totalWatts);
  if (!Number.isFinite(partsWatts) || !Number.isFinite(reading.totalWatts) || Math.abs(partsWatts - reading.totalWatts) > roundoffW) {
    return failed({ kind: 'unattributed-power', address: reading.address, bandId: reading.band.id, totalWatts: reading.totalWatts, partsWatts });
  }
  if (reading.status === 'dark' || reading.totalWatts === 0) {
    if (reading.band.nuHiHz > reading.band.nuLoHz && !reading.darkBecause?.startsWith('Dark, because ')) {
      return failed({ kind: 'silent-dark', address: reading.address, bandId: reading.band.id });
    }
  }
  return succeeded(reading);
}

export function validateTakesReading(reading: TakesReading): Result<TakesReading, LightFault> {
  const vals = [reading.reflected, reading.letThrough, reading.swallowed, reading.spread];
  if (vals.some(v => !Number.isFinite(v) || v < -1e-9 || v > 1 + 1e-9)) {
    return failed({
      kind: 'unphysical-parameter',
      parameter: 'takes.share',
      value: vals.find(v => !Number.isFinite(v) || v < -1e-9 || v > 1 + 1e-9) ?? NaN,
      expected: 'share in [0, 1]',
    });
  }
  const sum = reading.reflected + reading.letThrough + reading.swallowed + reading.spread;
  if (Math.abs(sum - 1) > 1e-6) {
    return failed({ kind: 'broken-partition', address: reading.address, bandId: reading.band.id, sum });
  }
  return succeeded(reading);
}

const unitVec = (v: Vec3) => unitOr(v, [0, 0, 1]);

export interface DirectionAxes {
  readonly sunDir?: Vec3;
  readonly surfaceNormal?: Vec3;
  readonly discPole?: Vec3;
  readonly beamAxis?: Vec3;
  readonly beamHalfAngleRad?: number;
  readonly bipolarBeam?: boolean;
}

// source: Radiant intensity I (W sr^-1) normalized per direction class so integral over 4*pi sr equals totalWatts.
export function directionalIntensityWPerSr(
  reading: GivesReading,
  toObserverDir: Vec3,
  axes?: DirectionAxes,
): number {
  const d = unitVec(toObserverDir);
  const sun = unitVec(axes?.sunDir ?? [1, 0, 0]);
  const normal = unitVec(axes?.surfaceNormal ?? [0, 0, 1]);
  const pole = unitVec(axes?.discPole ?? [0, 0, 1]);
  if (reading.parts.length > 0) {
    let total = 0;
    for (const part of reading.parts) {
      total += partIntensityWPerSr(part.watts, part.direction, d, {
        sun,
        normal,
        pole: part.axis ? unitVec(part.axis) : pole,
        beamAxis: part.axis ? unitVec(part.axis) : unitVec(axes?.beamAxis ?? [0, 0, 1]),
        beamHalfAngleRad: part.halfAngleRad ?? axes?.beamHalfAngleRad ?? 0.15,
        bipolarBeam: part.bipolar ?? axes?.bipolarBeam ?? true,
      });
    }
    return total;
  }
  let sum = 0;
  for (const dir of DIRECTION_CLASSES) {
    const w = reading.byDirection[dir];
    if (w > 0) {
      sum += partIntensityWPerSr(w, dir, d, {
        sun,
        normal,
        pole,
        beamAxis: unitVec(axes?.beamAxis ?? [0, 0, 1]),
        beamHalfAngleRad: axes?.beamHalfAngleRad ?? 0.15,
        bipolarBeam: axes?.bipolarBeam ?? true,
      });
    }
  }
  return sum;
}

// source: Lambert cosine law normalised over the emitting hemisphere.
export const diffusePerSr = (cosine: number) => Math.max(0, cosine) / Math.PI;

// source: The solid angle of a spherical cap, doubled for opposite jets.
export function beamSolidAngleSr(cosEdge: number, bipolar: boolean): number {
  return (bipolar ? 4 : 2) * Math.PI * Math.max(1e-9, 1 - cosEdge);
}

function partIntensityWPerSr(
  watts: number,
  direction: DirectionClass,
  d: Vec3,
  frame: {
    readonly sun: Vec3;
    readonly normal: Vec3;
    readonly pole: Vec3;
    readonly beamAxis: Vec3;
    readonly beamHalfAngleRad: number;
    readonly bipolarBeam: boolean;
  },
): number {
  switch (direction) {
    case 'isotropic':
      return watts / (4 * Math.PI);
    case 'dayside':
      return watts * diffusePerSr(dotVec(d, frame.sun));
    case 'nightside':
      return watts * diffusePerSr(-dotVec(d, frame.sun));
    case 'hemisphere':
      return watts * diffusePerSr(dotVec(d, frame.normal));
    case 'disc':
      return (watts / (2 * Math.PI)) * Math.abs(dotVec(d, frame.pole));
    case 'beamed': {
      const half = Math.max(1e-4, Math.min(Math.PI / 2, frame.beamHalfAngleRad));
      const cosEdge = Math.cos(half);
      const c = dotVec(d, frame.beamAxis);
      const inside = frame.bipolarBeam ? Math.abs(c) >= cosEdge : c >= cosEdge;
      if (!inside) return 0;
      const solidAngle = beamSolidAngleSr(cosEdge, frame.bipolarBeam);
      return watts / solidAngle;
    }
    default:
      return unhandled(direction);
  }
}

// source: Two-stream slab radiative partition: unscattered beam exp(-tau), diffuse forward escape attenuated by absorption exp(-tau_abs), and top-skin diffuse reflection.
export function partitionVolumeSlab(
  tauExt: number,
  singleScatterAlbedo: number,
  asymmetryG = 0,
): {
  readonly reflected: number;
  readonly letThrough: number;
  readonly swallowed: number;
  readonly spread: number;
  readonly asymmetryG: number;
} {
  const tau = Math.max(0, tauExt);
  const albedo = Math.min(1, Math.max(0, singleScatterAlbedo));
  const g = Math.min(1, Math.max(-1, asymmetryG));
  const tauAbs = (1 - albedo) * tau;
  const letThrough = tau > 700 ? 0 : Math.exp(-tau);
  const interacted = 1 - letThrough;
  const backShare = 0.5 * (1 - g);
  const forwardSurvival = tauAbs > 700 ? 0 : Math.exp(-tauAbs);
  const backEscape = 1 / (1 + 2 * tauAbs);
  const spread = albedo * (1 - backShare) * interacted * forwardSurvival;
  const reflected = albedo * backShare * interacted * backEscape;
  const swallowed = Math.max(0, interacted - spread - reflected);
  return {
    asymmetryG: g,
    reflected,
    letThrough,
    swallowed,
    spread,
  };
}
