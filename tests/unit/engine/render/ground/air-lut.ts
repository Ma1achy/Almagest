// source: photo-real/src/air.rs (Bruneton 2008/2017, Hillaire 2020)

import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import type { Rgb } from './records';

export const AIR_TR_W = 64;
export const AIR_TR_H = 24;
export const AIR_MS_W = 32;
export const AIR_MS_H = 16;
export const AIR_SKY_W = 128;
export const AIR_SKY_H = 64;
export const AIR_TOP_M = 1.0e5;

export interface AirTableParams {
  readonly radiusM: number;
  readonly altM: number;
  readonly skyAltM?: number;
  readonly groundAltM?: number;
  readonly sunDir: Vec3;
  readonly starFlux: Rgb;
  readonly rayleighSea: Rgb;
  readonly airScaleM: number;
  readonly hazeExtAtAlt: number;
  readonly hazeScaleM: number;
  readonly mieG: number;
  readonly mieSeaRgb?: Rgb;
  readonly mieAbsRgb?: Rgb;
  readonly ozoneScale?: number;
  readonly groundAlbedo?: number;
}

export interface AirTables {
  readonly altM: number;
  readonly radiusM: number;
  readonly rayleighSea: Rgb;
  readonly airScaleM: number;
  readonly mieSea: Rgb;
  readonly mieAbsSea: number;
  readonly mieAbsRgb: Rgb;
  readonly hazeScaleM: number;
  readonly mieG: number;
  readonly evenSky: Rgb;
  readonly tr: Float32Array;
  readonly ms: Float32Array;
  readonly sky: Float32Array;
}

const OZONE_SEA: Rgb = [0.650e-6, 1.881e-6, 0.085e-6];

function outDist(r0: number, h: number, mu: number): number {
  const r = r0 + h;
  const b = r * mu;
  const top = r0 + AIR_TOP_M;
  const c = r * r - top * top;
  return -b + Math.sqrt(Math.max(b * b - c, 0));
}

function groundDist(r0: number, h: number, mu: number): number {
  if (mu >= 0) return -1;
  const r = r0 + h;
  const b = r * mu;
  const c = r * r - r0 * r0;
  const q = b * b - c;
  return q > 0 ? -b - Math.sqrt(q) : -1;
}

function heightAlong(r0: number, h: number, mu: number, t: number): number {
  const r = r0 + h;
  return Math.sqrt(Math.max(r * r + t * t + 2 * r * mu * t, 0)) - r0;
}

function lerpTable(tbl: Float32Array, w: number, x: number, y: number): [number, number, number] {
  const i = Math.floor(Math.max(0, x));
  const j = Math.floor(Math.max(0, y));
  const p = x - i;
  const q = y - j;
  const o00 = (j * w + i) * 4;
  const o10 = o00 + 4;
  const o01 = o00 + w * 4;
  const o11 = o01 + 4;
  const mix2 = (c: number) =>
    ((tbl[o00 + c]! * (1 - p) + tbl[o10 + c]! * p) * (1 - q) +
      (tbl[o01 + c]! * (1 - p) + tbl[o11 + c]! * p) * q);
  return [mix2(0), mix2(1), mix2(2)];
}

export function buildAirTables(params: AirTableParams): AirTables {
  const r0 = params.radiusM > 0 ? params.radiusM : 6.36e6;
  const altM = Math.max(params.altM, 0);
  const skyAltM = Math.max(params.skyAltM ?? altM, 0);
  const groundAltM = Math.max(params.groundAltM ?? altM, 0);
  const airH = Math.max(params.airScaleM, 500);
  const hm = Math.max(params.hazeScaleM, 200);
  const g = params.mieG;
  const g2 = g * g;
  const ray = params.rayleighSea;
  const sea = params.hazeExtAtAlt * Math.exp(altM / hm);
  const mie: Rgb = params.mieSeaRgb ?? [0.80 * sea * 0.92, 1.0 * sea * 0.92, 1.30 * sea * 0.92];
  const mieAbsRgb: Rgb = params.mieAbsRgb ?? [sea * 0.08, sea * 0.08, sea * 0.08];
  const mieAbs = (mieAbsRgb[0] + mieAbsRgb[1] + mieAbsRgb[2]) / 3;
  const ozK = params.ozoneScale ?? 1.0;
  const sun = params.sunDir;
  const star = params.starFlux;
  const gAlb = params.groundAlbedo ?? 0.25;

  const ext = (h: number): [number, number, number] => {
    const r = Math.exp(-h / airH);
    const m = Math.exp(-h / hm);
    const oz = Math.max(0, 1 - Math.abs(h - 25000) / 15000) * ozK;
    return [
      ray[0] * r + (mie[0] + mieAbsRgb[0]) * m + OZONE_SEA[0] * oz,
      ray[1] * r + (mie[1] + mieAbsRgb[1]) * m + OZONE_SEA[1] * oz,
      ray[2] * r + (mie[2] + mieAbsRgb[2]) * m + OZONE_SEA[2] * oz,
    ];
  };

  const tr = new Float32Array(AIR_TR_W * AIR_TR_H * 4);
  for (let j = 0; j < AIR_TR_H; j++) {
    const h = (j / (AIR_TR_H - 1)) ** 2 * AIR_TOP_M * 0.8;
    for (let i = 0; i < AIR_TR_W; i++) {
      const x = (i / (AIR_TR_W - 1)) * 2 - 1;
      const mu = x * x * Math.sign(x);
      const o = (j * AIR_TR_W + i) * 4;
      if (mu < -0.2) continue;
      const l = outDist(r0, h, mu);
      const steps = 64;
      let s0 = 0, s1 = 0, s2 = 0;
      let blocked = false;
      for (let k = 0; k < steps; k++) {
        const u = (k + 0.5) / steps;
        const t = u * u * l;
        const dt = (2 * u / steps) * l;
        const y = heightAlong(r0, h, mu, t);
        if (y < -3000) { blocked = true; break; }
        const e = ext(Math.max(y, 0));
        s0 += e[0] * dt; s1 += e[1] * dt; s2 += e[2] * dt;
      }
      if (!blocked) {
        tr[o] = Math.exp(-s0);
        tr[o + 1] = Math.exp(-s1);
        tr[o + 2] = Math.exp(-s2);
      }
    }
  }

  const passAt = (h: number, mu: number): [number, number, number] => {
    const y = Math.min(Math.sqrt(Math.max(h, 0) / (AIR_TOP_M * 0.8)) * (AIR_TR_H - 1), AIR_TR_H - 1.001);
    const x = Math.max(0, Math.min((Math.sqrt(Math.abs(mu)) * Math.sign(mu) * 0.5 + 0.5) * (AIR_TR_W - 1), AIR_TR_W - 1.001));
    return lerpTable(tr, AIR_TR_W, x, y);
  };

  const ms = new Float32Array(AIR_MS_W * AIR_MS_H * 4);
  const msDirs = 32;
  for (let j = 0; j < AIR_MS_H; j++) {
    const h = (j / (AIR_MS_H - 1)) ** 2 * 6.0e4;
    for (let i = 0; i < AIR_MS_W; i++) {
      const mus = (i / (AIR_MS_W - 1)) * 1.4 - 0.4;
      const sx = Math.sqrt(Math.max(1 - mus * mus, 0));
      let l0 = 0, l1 = 0, l2 = 0, f0 = 0, f1 = 0, f2 = 0;
      for (let q = 0; q < msDirs; q++) {
        const dz = 1 - (2 * (q + 0.5)) / msDirs;
        const ang = q * 2.399963;
        const rad = Math.sqrt(Math.max(1 - dz * dz, 0));
        const dx = rad * Math.cos(ang);
        const hitG = groundDist(r0, h, dz);
        const lenM = hitG >= 0 ? hitG : outDist(r0, h, dz);
        const dDotS = dx * sx + dz * mus;
        const steps = 16;
        const dt = lenM / steps;
        let t0 = 1, t1 = 1, t2 = 1;
        for (let k = 0; k < steps; k++) {
          const xDist = ((k + 0.5) / steps) * lenM;
          const y = Math.max(heightAlong(r0, h, dz, xDist), 0);
          const e = ext(y);
          const rFac = Math.exp(-y / airH);
          const mFac = Math.exp(-y / hm);
          const sc0 = ray[0] * rFac + mie[0] * mFac;
          const sc1 = ray[1] * rFac + mie[1] * mFac;
          const sc2 = ray[2] * rFac + mie[2] * mFac;
          const st0 = Math.exp(-e[0] * dt), st1 = Math.exp(-e[1] * dt), st2 = Math.exp(-e[2] * dt);
          const g0 = (1 - st0) / Math.max(e[0], 1e-12);
          const g1 = (1 - st1) / Math.max(e[1], 1e-12);
          const g2v = (1 - st2) / Math.max(e[2], 1e-12);
          const mu2 = ((r0 + h) * mus + xDist * dDotS) / (r0 + y);
          const ps = passAt(y, mu2);
          const inv4Pi = 1 / 12.56637;
          l0 += t0 * g0 * sc0 * ps[0] * inv4Pi;
          l1 += t1 * g1 * sc1 * ps[1] * inv4Pi;
          l2 += t2 * g2v * sc2 * ps[2] * inv4Pi;
          f0 += t0 * g0 * sc0; f1 += t1 * g1 * sc1; f2 += t2 * g2v * sc2;
          t0 *= st0; t1 *= st1; t2 *= st2;
        }
        if (hitG >= 0 && mus > 0) {
          const ps = passAt(0, mus);
          const kGround = (mus * gAlb) / Math.PI;
          l0 += t0 * ps[0] * kGround;
          l1 += t1 * ps[1] * kGround;
          l2 += t2 * ps[2] * kGround;
        }
      }
      const invN = 1 / msDirs;
      const o = (j * AIR_MS_W + i) * 4;
      ms[o] = (l0 * invN) / Math.max(1 - f0 * invN, 0.05);
      ms[o + 1] = (l1 * invN) / Math.max(1 - f1 * invN, 0.05);
      ms[o + 2] = (l2 * invN) / Math.max(1 - f2 * invN, 0.05);
    }
  }

  const evenAt = (h: number, mus: number): [number, number, number] => {
    const x = Math.min(Math.max((mus + 0.4) / 1.4, 0) * (AIR_MS_W - 1), AIR_MS_W - 1.001);
    const y = Math.min(Math.sqrt(Math.max(h, 0) / 6.0e4) * (AIR_MS_H - 1), AIR_MS_H - 1.001);
    return lerpTable(ms, AIR_MS_W, x, y);
  };

  const sky = new Float32Array(AIR_SKY_W * AIR_SKY_H * 4);
  const dirOf = (i: number, j: number): [number, number, number] => {
    const az = (i / AIR_SKY_W) * 6.2831853;
    const y = (j / AIR_SKY_H) * 2 - 1;
    const el = y * y * Math.sign(y) * 1.5707964;
    const ce = Math.cos(el);
    return [Math.cos(az) * ce, Math.sin(az) * ce, Math.sin(el)];
  };

  const integrateSkyRay = (originAltM: number, d: readonly [number, number, number]): [number, number, number] => {
    const hitG = groundDist(r0, originAltM, d[2]);
    const lenM = hitG >= 0 ? hitG : outDist(r0, originAltM, d[2]);
    const c = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2];
    const pr = 0.0596831 * (1 + c * c);
    const pm = 0.1193662 * ((1 - g2) / (2 + g2)) * ((1 + c * c) / Math.pow(Math.max(1 + g2 - 2 * g * c, 1e-4), 1.5));
    const steps = 40;
    let o0 = 0, o1 = 0, o2 = 0;
    let t0 = 1, t1 = 1, t2 = 1;
    let x0 = 0;
    for (let k = 0; k < steps; k++) {
      const x1 = ((k + 1) / steps) ** 2 * lenM;
      const xMid = 0.5 * (x0 + x1);
      const dt = x1 - x0;
      x0 = x1;
      const y = Math.max(heightAlong(r0, originAltM, d[2], xMid), 0);
      const e = ext(y);
      const rFac = Math.exp(-y / airH);
      const mFac = Math.exp(-y / hm);
      const mu = ((r0 + originAltM) * sun[2] + xMid * c) / (r0 + y);
      const ps = passAt(y, mu);
      const ev = evenAt(y, mu);
      const r0s = ray[0] * rFac, r1s = ray[1] * rFac, r2s = ray[2] * rFac;
      const m0s = mie[0] * mFac, m1s = mie[1] * mFac, m2s = mie[2] * mFac;
      const g0 = star[0] * ((r0s * pr + m0s * pm) * ps[0] + (r0s + m0s) * ev[0]);
      const g1 = star[1] * ((r1s * pr + m1s * pm) * ps[1] + (r1s + m1s) * ev[1]);
      const g2v = star[2] * ((r2s * pr + m2s * pm) * ps[2] + (r2s + m2s) * ev[2]);
      const st0 = Math.exp(-e[0] * dt), st1 = Math.exp(-e[1] * dt), st2 = Math.exp(-e[2] * dt);
      o0 += t0 * g0 * (1 - st0) / Math.max(e[0], 1e-12);
      o1 += t1 * g1 * (1 - st1) / Math.max(e[1], 1e-12);
      o2 += t2 * g2v * (1 - st2) / Math.max(e[2], 1e-12);
      t0 *= st0; t1 *= st1; t2 *= st2;
    }
    if (hitG >= 0) {
      const ps = passAt(0, sun[2]);
      const kG = (Math.max(sun[2], 0) * 0.12) / Math.PI;
      o0 += t0 * star[0] * ps[0] * kG;
      o1 += t1 * star[1] * ps[1] * kG;
      o2 += t2 * star[2] * ps[2] * kG;
    }
    return [o0, o1, o2];
  };

  let es0 = 0, es1 = 0, es2 = 0, ew = 0;
  for (let j = 0; j < AIR_SKY_H; j++) {
    for (let i = 0; i < AIR_SKY_W; i++) {
      const d = dirOf(i + 0.5, j + 0.5);
      const [o0, o1, o2] = integrateSkyRay(skyAltM, d);
      const idx = (j * AIR_SKY_W + i) * 4;
      sky[idx] = o0; sky[idx + 1] = o1; sky[idx + 2] = o2;
      if (Math.abs(skyAltM - groundAltM) <= 1 && j >= AIR_SKY_H / 2) {
        const y = ((j + 0.5) / AIR_SKY_H) * 2 - 1;
        const w = d[2] * y * Math.sqrt(Math.max(1 - d[2] * d[2], 0));
        es0 += o0 * w; es1 += o1 * w; es2 += o2 * w; ew += w;
      }
    }
  }
  if (Math.abs(skyAltM - groundAltM) > 1) {
    for (let e = 0; e < 8; e++) {
      const z = Math.sqrt((e + 0.5) / 8);
      const rad = Math.sqrt(Math.max(1 - z * z, 0));
      for (let a = 0; a < 12; a++) {
        const az = ((a + 0.5) / 12) * 6.2831853;
        const [o0, o1, o2] = integrateSkyRay(groundAltM, [Math.cos(az) * rad, Math.sin(az) * rad, z]);
        es0 += o0; es1 += o1; es2 += o2; ew += 1;
      }
    }
  }
  const invEw = ew > 0 ? 1 / ew : 1;
  return {
    altM,
    radiusM: r0,
    rayleighSea: ray,
    airScaleM: airH,
    mieSea: mie,
    mieAbsSea: mieAbs,
    mieAbsRgb,
    hazeScaleM: hm,
    mieG: g,
    evenSky: [es0 * invEw, es1 * invEw, es2 * invEw],
    tr,
    ms,
    sky,
  };
}
