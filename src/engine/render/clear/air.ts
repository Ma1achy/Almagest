import { earthMeanRadiusM, solarTemperatureK } from '../../../core/physics/constants';
import { clamp, dot, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { phaseCs } from '../../../core/physics/light/phase.twin';
import { gamutPullRgb, starEyeWeights31 } from './spectral-water';

export interface AirRecord {
  readonly radiusM: number;
  readonly topM: number;
  readonly rayleigh550PerM: number;
  readonly rayleighScaleM: number;
  readonly mie550PerM: number;
  readonly mieScaleM: number;
  readonly mieSlope: number;
  readonly mieSsaBlueRed: readonly [number, number];
  readonly asymmetryG: number;
  readonly ozoneScale: number;
  readonly starKelvin: number;
}

// source: ocean-2/planet-ocean/src/air.rs EARTH and TITAN records.
export const EARTH_AIR: AirRecord = {
  radiusM: earthMeanRadiusM,
  topM: 9e4,
  rayleigh550PerM: 1.16e-5,
  rayleighScaleM: 8000,
  mie550PerM: 1.1e-5,
  mieScaleM: 1500,
  mieSlope: 1.1,
  mieSsaBlueRed: [0.96, 0.95],
  asymmetryG: 0.76,
  ozoneScale: 1.0,
  starKelvin: solarTemperatureK,
};

export const TITAN_AIR: AirRecord = {
  radiusM: 2.575e6,
  topM: 2.2e5,
  rayleigh550PerM: 1.2e-6,
  rayleighScaleM: 2e4,
  mie550PerM: 4.5e-5,
  mieScaleM: 5.5e4,
  mieSlope: 1.4,
  mieSsaBlueRed: [0.60, 0.97],
  asymmetryG: 0.62,
  ozoneScale: 0.0,
  starKelvin: solarTemperatureK,
};

const AIR_BANDS = 10;

// source: 10-band curved-Earth Rayleigh+Mie+ozone clear-sky solver; ocean-2/planet-ocean/src/air.rs Air.
export class AtmosphericAir {
  readonly spec: AirRecord;
  readonly sunDirUpZ: Vector3;
  readonly directSunRgb: Vec3;
  readonly skyAmbientRgb: Vec3;
  private readonly weights: readonly [Float32Array, Float32Array, Float32Array];
  private readonly rayleighPerM: Float32Array;
  private readonly miePerM: Float32Array;
  private readonly mieSsa: Float32Array;
  private readonly ozonePerM: Float32Array;
  private readonly multiScatter: Float32Array;

  constructor(spec: AirRecord, sunDirUpZ: Vector3) {
    this.spec = spec;
    this.sunDirUpZ = unit(sunDirUpZ);
    const full = starEyeWeights31(spec.starKelvin);
    this.weights = [new Float32Array(AIR_BANDS), new Float32Array(AIR_BANDS), new Float32Array(AIR_BANDS)];
    this.rayleighPerM = new Float32Array(AIR_BANDS);
    this.miePerM = new Float32Array(AIR_BANDS);
    this.mieSsa = new Float32Array(AIR_BANDS);
    this.ozonePerM = new Float32Array(AIR_BANDS);
    this.multiScatter = new Float32Array(AIR_BANDS);

    for (let m = 0; m < AIR_BANDS; m++) {
      const i0 = Math.floor((m * 31) / AIR_BANDS);
      const i1 = Math.floor(((m + 1) * 31) / AIR_BANDS);
      const nm = 400 + 10 * ((i0 + i1) >> 1);
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let i = i0; i < i1; i++) sum += full[c]![i]!;
        this.weights[c]![m] = sum;
      }
      this.rayleighPerM[m] = spec.rayleigh550PerM * Math.pow(550 / nm, 4.08);
      this.miePerM[m] = spec.mie550PerM * Math.pow(550 / nm, spec.mieSlope);
      const t = clamp((nm - 450) / 200, 0, 1);
      this.mieSsa[m] = spec.mieSsaBlueRed[0] + (spec.mieSsaBlueRed[1] - spec.mieSsaBlueRed[0]) * t;
      this.ozonePerM[m] = spec.ozoneScale * 1.9e-6 * (Math.exp(-(((nm - 602) / 62) ** 2)) * 1.05 + 0.02);
    }

    const sunTrans = this.transmittanceAt(2, this.sunDirUpZ[2]);
    this.directSunRgb = this.toRgb(sunTrans);

    const mu = Math.max(0.02, this.sunDirUpZ[2]);
    for (let m = 0; m < AIR_BANDS; m++) {
      const od = this.rayleighPerM[m]! * spec.rayleighScaleM + this.miePerM[m]! * spec.mieScaleM;
      const one = 1 - Math.exp(-od / mu);
      this.multiScatter[m] = (0.5 * one * mu * Math.pow(this.mieSsa[m]!, 1 + od) * (1 - Math.exp(-od * 1.6))) / Math.PI;
    }

    const na = 12;
    const ne = 8;
    const amb: Vec3 = [0, 0, 0];
    const dEl = (0.5 * Math.PI) / ne;
    const dAz = (2 * Math.PI) / na;
    for (let j = 0; j < ne; j++) {
      const el = (j + 0.5) * dEl;
      const weight = Math.sin(el) * Math.cos(el) * dEl * dAz;
      for (let i = 0; i < na; i++) {
        const az = (i + 0.5) * dAz;
        const dir: Vector3 = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
        const seg = this.segment(2, dir, 1e9, 24);
        amb[0]! += seg.radianceRgb[0]! * weight;
        amb[1]! += seg.radianceRgb[1]! * weight;
        amb[2]! += seg.radianceRgb[2]! * weight;
      }
    }
    this.skyAmbientRgb = amb;
  }

  get rayleighRgbPerM(): Vec3 { return this.toRgb(this.rayleighPerM); }
  get mieRgbPerM(): Vec3 { return this.toRgb(this.miePerM); }

  private toRgb(bands: Float32Array): Vec3 {
    const raw: Vec3 = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      const w = this.weights[c]!;
      for (let m = 0; m < AIR_BANDS; m++) sum += w[m]! * bands[m]!;
      raw[c] = sum;
    }
    return gamutPullRgb(raw);
  }

  private columns(heightM: number, mu: number): readonly [number, number, number] {
    const r0 = this.spec.radiusM;
    const chapman = (scaleH: number): number => {
      const x = (r0 + heightM) / scaleH;
      const c = Math.sqrt(1.5708 * x);
      const d = Math.exp(-heightM / scaleH) * scaleH;
      if (mu >= 0) return (d * c) / ((c - 1) * mu + 1);
      const sn = Math.sqrt(Math.max(0, 1 - mu * mu));
      const low = (r0 + heightM) * sn - r0;
      if (low < 0) return 1e9;
      return 2 * c * scaleH * Math.min(1e6, Math.exp(-low / scaleH)) - (d * c) / ((c - 1) * -mu + 1);
    };
    const mz = Math.max(0, mu);
    const rOz = r0 + 22000;
    const oz = 15000 / Math.sqrt(Math.max(1e-3, 1 - (((r0 + heightM) / rOz) ** 2) * (1 - mz * mz)));
    return [chapman(this.spec.rayleighScaleM), chapman(this.spec.mieScaleM), this.spec.ozoneScale > 0 ? oz : 0];
  }

  private transmittanceAt(heightM: number, mu: number): Float32Array {
    const [colR, colM, colO] = this.columns(heightM, mu);
    const out = new Float32Array(AIR_BANDS);
    for (let m = 0; m < AIR_BANDS; m++) {
      out[m] = Math.exp(-Math.min(80, this.rayleighPerM[m]! * colR + this.miePerM[m]! * colM + this.ozonePerM[m]! * colO));
    }
    return out;
  }

  segment(heightM: number, dirUpZ: Vector3, maxDistM: number, steps = 28): { readonly radianceRgb: Vec3; readonly transmittanceRgb: Vec3 } {
    const r0 = this.spec.radiusM;
    const b = (r0 + heightM) * dirUpZ[2];
    const hitDisc = (altM: number) => b * b - ((r0 + heightM) * (r0 + heightM) - (r0 + altM) * (r0 + altM));
    const dt = hitDisc(this.spec.topM);
    if (dt < 0) return { radianceRgb: [0, 0, 0], transmittanceRgb: [1, 1, 1] };
    let t0 = Math.max(0, -b - Math.sqrt(dt));
    let t1 = -b + Math.sqrt(dt);
    const dg = hitDisc(0);
    if (dirUpZ[2] < 0 && dg > 0) t1 = -b - Math.sqrt(dg);
    t1 = Math.min(t1, maxDistM);
    if (t1 <= t0) return { radianceRgb: [0, 0, 0], transmittanceRgb: [1, 1, 1] };

    const cs = clamp(dot(dirUpZ, this.sunDirUpZ), -1, 1);
    const pr = 0.0596831 * (1 + cs * cs);
    const pm = phaseCs(cs, this.spec.asymmetryG);
    const rad = new Float32Array(AIR_BANDS);
    const tr = new Float32Array(AIR_BANDS).fill(1);
    const first = t0;
    const span = t1 - t0;
    const power = heightM < 2 * this.spec.rayleighScaleM ? 2.2 : 1.0;

    for (let i = 0; i < steps; i++) {
      const e = first + span * Math.pow((i + 1) / steps, power);
      const hStep = e - t0;
      const mid = 0.5 * (e + t0);
      t0 = e;
      const rz = r0 + heightM;
      const hh = Math.max(0, Math.sqrt(rz * rz + mid * mid + 2 * rz * mid * dirUpZ[2]) - r0);
      const mu = (rz * this.sunDirUpZ[2] + mid * cs) / (r0 + hh);
      const dr = Math.exp(-hh / this.spec.rayleighScaleM);
      const dm = Math.exp(-hh / this.spec.mieScaleM);
      const oz = this.spec.ozoneScale > 0 ? Math.max(0, 1 - Math.abs(hh - 25000) / 15000) : 0;
      const s = this.transmittanceAt(hh, mu);
      for (let k = 0; k < AIR_BANDS; k++) {
        const a = this.rayleighPerM[k]! * dr;
        const bm = this.miePerM[k]! * dm;
        const ext = a + bm + this.ozonePerM[k]! * oz;
        const src = s[k]! * (a * pr + bm * this.mieSsa[k]! * pm) + this.multiScatter[k]! * (a + bm * this.mieSsa[k]!);
        const stepT = Math.exp(-Math.min(80, ext * hStep));
        const eff = ext * hStep > 1e-5 ? (1 - stepT) / ext : hStep;
        rad[k]! += tr[k]! * src * eff;
        tr[k]! *= stepT;
      }
    }
    return { radianceRgb: this.toRgb(rad), transmittanceRgb: this.toRgb(tr) };
  }
}

export interface SkyDomeGrid {
  readonly width: number;
  readonly height: number;
  readonly dataRgba: Float32Array;
  readonly sunDirUpZ: Vector3;
  readonly sunIrradianceRgb: Vec3;
  readonly skyAmbientRgb: Vec3;
  readonly rayleighRgbPerM: Vec3;
  readonly mieRgbPerM: Vec3;
  readonly rayleighScaleM: number;
  readonly mieScaleM: number;
  readonly sunDiscRad: number;
}

// source: ocean-2/planet-ocean/src/sky.rs dome layout (v = sqrt(el / (pi/2))).
export function bakePhysicalSkyDome(
  air: AtmosphericAir,
  options: {
    readonly width?: number;
    readonly height?: number;
    readonly visibilityKm?: number;
    readonly radianceScale?: number;
  } = {},
): SkyDomeGrid {
  const width = options.width ?? 256;
  const height = options.height ?? 96;
  // source: Koschmieder (1924), visual range at 2 percent contrast at 550 nm.
  if (options.visibilityKm !== undefined) {
    const extinctionPerM = -Math.log(0.02) / (options.visibilityKm * 1000);
    air = new AtmosphericAir({ ...air.spec, mie550PerM: Math.max(0, extinctionPerM - air.spec.rayleigh550PerM) }, air.sunDirUpZ);
  }
  const scaleRad = options.radianceScale ?? 1;
  const dataRgba = new Float32Array(width * height * 4);
  const sun = air.sunDirUpZ;

  for (let j = 0; j < height; j++) {
    const v = (j + 0.5) / height;
    const el = Math.max(0.0045, v * v * 0.5 * Math.PI);
    const cosEl = Math.cos(el);
    const sinEl = Math.sin(el);
    for (let i = 0; i < width; i++) {
      const az = (2 * Math.PI * (i + 0.5)) / width;
      const dir: Vector3 = [cosEl * Math.cos(az), cosEl * Math.sin(az), sinEl];
      const baseSeg = air.segment(2, dir, 1e9, 24);
      const [r, g, b] = baseSeg.radianceRgb;
      const o = 4 * (j * width + i);
      dataRgba[o] = r * scaleRad;
      dataRgba[o + 1] = g * scaleRad;
      dataRgba[o + 2] = b * scaleRad;
      dataRgba[o + 3] = 1;
    }
  }

  return {
    width,
    height,
    dataRgba,
    sunDirUpZ: sun,
    sunIrradianceRgb: [
      air.directSunRgb[0]! * scaleRad,
      air.directSunRgb[1]! * scaleRad,
      air.directSunRgb[2]! * scaleRad,
    ],
    skyAmbientRgb: [
      air.skyAmbientRgb[0]! * scaleRad,
      air.skyAmbientRgb[1]! * scaleRad,
      air.skyAmbientRgb[2]! * scaleRad,
    ],
    rayleighRgbPerM: air.rayleighRgbPerM,
    mieRgbPerM: air.mieRgbPerM,
    rayleighScaleM: air.spec.rayleighScaleM,
    mieScaleM: air.spec.mieScaleM,
    // source: solar angular semidiameter at 1 au, IAU nominal radius.
    sunDiscRad: 0.00465,
  };
}

export function sampleSkyDomeRgb(dome: SkyDomeGrid, dirUpZ: Vector3): Vec3 {
  const hz = Math.hypot(dirUpZ[0], dirUpZ[1]);
  const el = Math.atan2(Math.max(0.004, dirUpZ[2]), hz);
  const v = Math.sqrt(clamp(el / (0.5 * Math.PI), 0, 1));
  const azFrac = ((Math.atan2(dirUpZ[1], dirUpZ[0]) / (2 * Math.PI)) % 1 + 1) % 1;
  const px = azFrac * dome.width - 0.5;
  const py = clamp(v * dome.height - 0.5, 0, dome.height - 1.001);
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const i0 = ((ix % dome.width) + dome.width) % dome.width;
  const i1 = (i0 + 1) % dome.width;
  const j0 = iy;
  const j1 = Math.min(dome.height - 1, iy + 1);
  const o00 = 4 * (j0 * dome.width + i0);
  const o10 = 4 * (j0 * dome.width + i1);
  const o01 = 4 * (j1 * dome.width + i0);
  const o11 = 4 * (j1 * dome.width + i1);
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  return [
    dome.dataRgba[o00]! * w00 + dome.dataRgba[o10]! * w10 + dome.dataRgba[o01]! * w01 + dome.dataRgba[o11]! * w11,
    dome.dataRgba[o00 + 1]! * w00 + dome.dataRgba[o10 + 1]! * w10 + dome.dataRgba[o01 + 1]! * w01 + dome.dataRgba[o11 + 1]! * w11,
    dome.dataRgba[o00 + 2]! * w00 + dome.dataRgba[o10 + 2]! * w10 + dome.dataRgba[o01 + 2]! * w01 + dome.dataRgba[o11 + 2]! * w11,
  ];
}
