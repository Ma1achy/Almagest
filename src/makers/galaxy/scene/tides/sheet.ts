import { tidalPlace } from '../placement';
import { hermiteWeights } from '../../sim/merger/interpolation';
import { type MergerFlowLattice } from '../../sim/merger/records';
import type { Vec3, Mat3, RelaxRole } from './map';
import { EMITTER_SCALE } from './splat';

export interface TidalMapInputs {
  coreSim: Vec3;
  frameCentre: Vec3;
  frameScale: number;
  simPerCanonical: number;
  rot: Mat3;
  e1: Vec3;
  e2: Vec3;
  n: Vec3;
  flow: MergerFlowLattice;
  jacobiR: number;
  rd: number;
  tailAgeYr: number;
  orbitNormal?: Vec3;
  remnant?: { timeSinceCoalescence: number; plungeAxis: Vec3; r: Float64Array; vc: Float64Array };
  dustRemaining?: number;
}

const REMNANT_FLATTENING = 0.65;
export const REMNANT_THICKEN = 2.5;
const REMNANT_HERNQUIST_A = 0.7;
const SHELL_FRACTION = 0.55;
const SHELL_OPENING = 0.75;
const SHELL_TANGENTIAL = 1.6;
const SHELL_PHASE_SPREAD = 0.03;
const SETTLED_GAS_CONTRACT = 0.6;
const SETTLED_GAS_THIN = 0.5;
const SETTLED_GAS_WARP = 0.55;

function seedUniforms(seed: number, out: number[]): void {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let k = 0; k < out.length; k++) {
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    out[k] = h / 4294967296;
  }
}

export function smooth01(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

export class TidalSheet {
  readonly kind = 'tidal' as const;
  get place() { return tidalPlace(this.m); }
  readonly scale: number;
  readonly tailAgeYr: number;
  private readonly ab: Float64Array;
  private readonly cosPsi: Float64Array;
  private readonly sinPsi: Float64Array;
  private readonly idxR = new Int32Array(4);
  private readonly wR = new Float64Array(4);
  private readonly dwR = new Float64Array(4);
  protected readonly P: Vec3 = [0, 0, 0];
  private readonly dPa: Vec3 = [0, 0, 0];
  private readonly dPb: Vec3 = [0, 0, 0];
  private readonly D: Vec3 = [0, 0, 0];
  private readonly dD: Vec3 = [0, 0, 0];
  protected stretchScratch = 1;
  private relaxScratch = 0;
  protected relaxAcc = 0;
  private readonly uni = [0, 0, 0, 0, 0];
  private readonly plunge?: { A: Vec3; B1: Vec3; B2: Vec3 };
  readonly dustRemaining: number;
  private readonly remnant: { E1: Vec3; E2: Vec3; L: Vec3; sY: number };

  constructor(readonly m: TidalMapInputs) {
    this.scale = m.frameScale * m.simPerCanonical;
    this.tailAgeYr = Math.max(m.tailAgeYr, 0);
    const { rot: R, simPerCanonical: s, e1, e2 } = m;
    const col = (c: number, e: Vec3) => s * (R[c]! * e[0] + R[3 + c]! * e[1] + R[6 + c]! * e[2]);
    this.ab = new Float64Array([col(0, e1), col(1, e1), col(0, e2), col(1, e2)]);
    const psi = m.flow.psi ?? new Float64Array(m.flow.nR);
    this.cosPsi = psi.map(Math.cos);
    this.sinPsi = psi.map(Math.sin);
    const L: Vec3 = m.orbitNormal ? [...m.orbitNormal] : [...m.n];
    const d = e1[0] * L[0] + e1[1] * L[1] + e1[2] * L[2];
    let E1: Vec3 = [e1[0] - d * L[0], e1[1] - d * L[1], e1[2] - d * L[2]];
    let l1 = Math.hypot(E1[0], E1[1], E1[2]);
    if (l1 < 1e-6) {
      E1 = [...e2];
      l1 = 1;
    }
    E1 = [E1[0] / l1, E1[1] / l1, E1[2] / l1];
    const E2: Vec3 = [L[1] * E1[2] - L[2] * E1[1], L[2] * E1[0] - L[0] * E1[2], L[0] * E1[1] - L[1] * E1[0]];
    const sY = R[1]! * e2[0] + R[4]! * e2[1] + R[7]! * e2[2] >= 0 ? 1 : -1;
    this.remnant = { E1, E2, L, sY };
    this.dustRemaining = Math.min(Math.max(m.dustRemaining ?? 1, 0), 1);
    if (m.remnant) {
      const A = m.remnant.plungeAxis;
      const t: Vec3 = Math.abs(A[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const dd = t[0] * A[0] + t[1] * A[1] + t[2] * A[2];
      let B1: Vec3 = [t[0] - dd * A[0], t[1] - dd * A[1], t[2] - dd * A[2]];
      const lb = Math.hypot(B1[0], B1[1], B1[2]);
      B1 = [B1[0] / lb, B1[1] / lb, B1[2] / lb];
      const B2: Vec3 = [A[1] * B1[2] - A[2] * B1[1], A[2] * B1[0] - A[0] * B1[2], A[0] * B1[1] - A[1] * B1[0]];
      this.plunge = { A: [...A], B1, B2 };
    }
  }

  private remnantVc(r: number): number {
    const { r: rr, vc } = this.m.remnant!;
    const n = rr.length;
    if (r <= rr[0]!) return vc[0]!;
    if (r >= rr[n - 1]!) return vc[n - 1]! * Math.sqrt(rr[n - 1]! / r);
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (rr[mid]! <= r) lo = mid;
      else hi = mid;
    }
    const t = Math.log(r / rr[lo]!) / Math.log(rr[hi]! / rr[lo]!);
    return vc[lo]! + t * (vc[hi]! - vc[lo]!);
  }

  protected relaxed(px: number, py: number, pz: number, role: RelaxRole, seed: number, out: Vec3, Jr: Mat3): void {
    const { simPerCanonical: s, coreSim: c, n } = this.m;
    const { E1, E2, L, sY } = this.remnant;
    if (role === 'star') {
      const u = this.uni;
      seedUniforms(seed, u);
      const x = Math.hypot(px, py) / EMITTER_SCALE;
      const pl = this.plunge;
      const rem = this.m.remnant;
      const aH = REMNANT_HERNQUIST_A * EMITTER_SCALE * s;
      const spacing = (r: number) => Math.cbrt(Math.max(r, 1e-3 * aH)) * (r + aH);
      const sizeAt = (r: number) => Math.min(Math.max(
        (spacing(r) / spacing(2.414 * aH)) * Math.exp(-0.5 * (x - 1.68)), 0.6), 3.0) * Math.cbrt(REMNANT_THICKEN);
      const shape = (f1: Vec3, f2: Vec3, f3: Vec3, k1: number, k2: number, k3: number) => {
        for (let k = 0; k < 3; k++) {
          Jr[k * 3] = s * k1 * f1[k]!;
          Jr[k * 3 + 1] = s * k2 * f2[k]!;
          Jr[k * 3 + 2] = s * k3 * f3[k]!;
        }
      };
      if (pl && rem && u[3]! < SHELL_FRACTION * smooth01(1.5, 3.0, x)) {
        // A radial orbit through the centre, in a cone about the plunge axis. Its period grows with
        // its apocentre, so after coalescence the population phase-wraps: stars pile up at their
        // turning points in interleaved shells on alternate sides that move outward with time
        // (Quinn 1984). Each star moves continuously; nothing is re-drawn as time advances.
        const ra = s * Math.hypot(px, py) * (1.1 + 0.6 * u[4]!);
        const period = (2 * Math.PI * ra) / Math.max(this.remnantVc(ra), 1e-6);
        const phase = Math.max(rem.timeSinceCoalescence, 0) / period + SHELL_PHASE_SPREAD * u[2]!;
        const xs = ra * Math.sin(2 * Math.PI * phase);
        const th = SHELL_OPENING * Math.sqrt(u[0]!);
        const ps = 2 * Math.PI * u[1]!;
        const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ps), sp = Math.sin(ps);
        const dir: Vec3 = [0, 0, 0], t1: Vec3 = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          dir[k] = ct * pl.A[k]! + st * (cp * pl.B1[k]! + sp * pl.B2[k]!);
          t1[k] = -st * pl.A[k]! + ct * (cp * pl.B1[k]! + sp * pl.B2[k]!);
          out[k] = c[k]! + xs * dir[k]!;
        }
        const t2: Vec3 = [dir[1] * t1[2] - dir[2] * t1[1], dir[2] * t1[0] - dir[0] * t1[2], dir[0] * t1[1] - dir[1] * t1[0]];
        const k = sizeAt(ra);
        shape(t1, t2, dir, k * SHELL_TANGENTIAL, k * SHELL_TANGENTIAL, k / (SHELL_TANGENTIAL * SHELL_TANGENTIAL));
      } else {
        const q = 0.93 * Math.sqrt(1 - (1 + x) * Math.exp(-x));
        const r = (aH * q) / (1 - q);
        const cz = 2 * u[0]! - 1;
        const sz = Math.sqrt(Math.max(0, 1 - cz * cz));
        const ph = 2 * Math.PI * u[1]!;
        const a = r * sz * Math.cos(ph);
        const b = r * sz * Math.sin(ph);
        const h = r * REMNANT_FLATTENING * cz;
        for (let k = 0; k < 3; k++) out[k] = c[k]! + a * E1[k]! + b * E2[k]! + h * L[k]!;
        const k = sizeAt(r);
        shape(E1, [sY * E2[0], sY * E2[1], sY * E2[2]], [sY * L[0], sY * L[1], sY * L[2]], k, k, k);
      }
      return;
    }
    const R = Math.hypot(px, py);
    const rs = SETTLED_GAS_CONTRACT * R;
    const w = SETTLED_GAS_WARP * smooth01(1.0 * EMITTER_SCALE, 3.0 * EMITTER_SCALE, rs);
    let g: Vec3 = [L[0] + w * (sY * n[0] - L[0]), L[1] + w * (sY * n[1] - L[1]), L[2] + w * (sY * n[2] - L[2])];
    const gl = Math.hypot(g[0], g[1], g[2]) || 1;
    g = [g[0] / gl, g[1] / gl, g[2] / gl];
    const d = E1[0] * g[0] + E1[1] * g[1] + E1[2] * g[2];
    let f1: Vec3 = [E1[0] - d * g[0], E1[1] - d * g[1], E1[2] - d * g[2]];
    const fl = Math.hypot(f1[0], f1[1], f1[2]) || 1;
    f1 = [f1[0] / fl, f1[1] / fl, f1[2] / fl];
    const f2: Vec3 = [g[1] * f1[2] - g[2] * f1[1], g[2] * f1[0] - g[0] * f1[2], g[0] * f1[1] - g[1] * f1[0]];
    const kc = s * SETTLED_GAS_CONTRACT;
    const kz = s * SETTLED_GAS_THIN;
    for (let k = 0; k < 3; k++) {
      out[k] = c[k]! + kc * (px * f1[k]! + sY * py * f2[k]!) + kz * sY * pz * g[k]!;
      Jr[k * 3] = kc * f1[k]!;
      Jr[k * 3 + 1] = kc * sY * f2[k]!;
      Jr[k * 3 + 2] = kz * sY * g[k]!;
    }
  }

  private ringAt(ir: number, lambda: number): number {
    const f = this.m.flow;
    const nPhi = f.nPhi;
    let fj = (lambda * nPhi) / (2.0 * Math.PI);
    fj -= Math.floor(fj / nPhi) * nPhi;
    const j0 = Math.min(Math.floor(fj), nPhi - 1);
    const t = fj - j0;
    const t2 = t * t;
    const t3 = t2 * t;
    const w0 = 0.5 * (-t3 + 2 * t2 - t);
    const w1 = 0.5 * (3 * t3 - 5 * t2 + 2);
    const w2 = 0.5 * (-3 * t3 + 4 * t2 + t);
    const w3 = 0.5 * (t3 - t2);
    const k = nPhi / (2.0 * Math.PI);
    const g0 = 0.5 * (-3 * t2 + 4 * t - 1) * k;
    const g1 = 0.5 * (9 * t2 - 10 * t) * k;
    const g2 = 0.5 * (-9 * t2 + 8 * t + 1) * k;
    const g3 = 0.5 * (3 * t2 - 2 * t) * k;
    const base = ir * nPhi;
    const n0 = base + ((j0 + nPhi - 1) % nPhi);
    const n1 = base + j0;
    const n2 = base + ((j0 + 1) % nPhi);
    const n3 = base + ((j0 + 2) % nPhi);
    const d = f.disp;
    for (let a = 0; a < 3; a++) {
      const v0 = d[n0 * 3 + a]!, v1 = d[n1 * 3 + a]!, v2 = d[n2 * 3 + a]!, v3 = d[n3 * 3 + a]!;
      this.D[a] = w0 * v0 + w1 * v1 + w2 * v2 + w3 * v3;
      this.dD[a] = g0 * v0 + g1 * v1 + g2 * v2 + g3 * v3;
    }
    const rx = f.relax;
    this.relaxScratch = rx ? w0 * rx[n0]! + w1 * rx[n1]! + w2 * rx[n2]! + w3 * rx[n3]! : 0;
    const st = f.stretch;
    return w0 * st[n0]! + w1 * st[n1]! + w2 * st[n2]! + w3 * st[n3]!;
  }

  private midPlane(a: number, b: number): void {
    const f = this.m.flow;
    const { e1, e2, coreSim: c } = this.m;
    const nR = f.nR;
    const R = Math.hypot(a, b);
    const theta = Math.atan2(b, a);
    const invR = R > 1e-9 ? 1 / R : 0;
    const dRa = a * invR, dRb = b * invR;
    const dTa = -b * invR * invR, dTb = a * invR * invR;
    const idx = this.idxR;
    const w = this.wR;
    const dw = this.dwR;
    let fade = 1;
    let dFade = 0;
    let nRing = 4;
    if (R <= f.refR[0]!) {
      const r0 = Math.max(f.refR[0]!, 1e-6);
      fade = R / r0;
      dFade = 1 / r0;
      idx[0] = 0; w[0] = 1; dw[0] = 0;
      nRing = 1;
    } else if (R >= f.refR[nR - 1]!) {
      idx[0] = nR - 1; w[0] = 1; dw[0] = 0;
      nRing = 1;
    } else {
      let lo = 0;
      let hi = nR - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (f.refR[mid]! <= R) lo = mid;
        else hi = mid;
      }
      const t = (R - f.refR[lo]!) / Math.max(f.refR[lo + 1]! - f.refR[lo]!, 1e-9);
      hermiteWeights(lo, t, f.refR, nR, idx, w, dw);
    }
    const psiArr = f.psi;
    let stretch = 0;
    let relax = 0;
    const P = this.P, dPa = this.dPa, dPb = this.dPb;
    for (let k = 0; k < 3; k++) {
      P[k] = c[k]!;
      dPa[k] = 0;
      dPb[k] = 0;
    }
    for (let j = 0; j < nRing; j++) {
      const ir = idx[j]!;
      const wj = w[j]!;
      const dwj = dw[j]!;
      const cp = psiArr ? this.cosPsi[ir]! : 1;
      const sp = psiArr ? this.sinPsi[ir]! : 0;
      const ar = cp * a - sp * b;
      const br = sp * a + cp * b;
      stretch += wj * this.ringAt(ir, theta + (psiArr ? psiArr[ir]! : 0) - f.refPhase[ir]!);
      relax += wj * this.relaxScratch;
      const D = this.D, dD = this.dD;
      const fw = fade * wj;
      const dfw = fade * dwj + dFade * wj;
      for (let k = 0; k < 3; k++) {
        const u = ar * e1[k]! + br * e2[k]!;
        P[k] = P[k]! + wj * u + fw * D[k]!;
        dPa[k] = dPa[k]! + dwj * dRa * u + wj * (cp * e1[k]! + sp * e2[k]!) + dfw * dRa * D[k]! + fw * dD[k]! * dTa;
        dPb[k] = dPb[k]! + dwj * dRb * u + wj * (-sp * e1[k]! + cp * e2[k]!) + dfw * dRb * D[k]! + fw * dD[k]! * dTb;
      }
    }
    this.stretchScratch = nRing === 1 && fade < 1 ? 1 + fade * (stretch - 1) : stretch;
    this.relaxAcc = Math.min(Math.max(relax, 0), 1);
  }

  protected readonly xr: Vec3 = [0, 0, 0];
  protected readonly Jr = new Float64Array(9);
  protected readonly jx: Vec3 = [0, 0, 0];
  protected readonly jy: Vec3 = [0, 0, 0];
  protected readonly nrm: Vec3 = [0, 0, 0];

  protected sheet(px: number, py: number): void {
    const ab = this.ab;
    this.midPlane(ab[0]! * px + ab[1]! * py, ab[2]! * px + ab[3]! * py);
    const dPa = this.dPa, dPb = this.dPb, jx = this.jx, jy = this.jy, R = this.m.rot;
    for (let k = 0; k < 3; k++) {
      jx[k] = dPa[k]! * ab[0]! + dPb[k]! * ab[2]!;
      jy[k] = dPa[k]! * ab[1]! + dPb[k]! * ab[3]!;
    }
    let nx = jx[1] * jy[2] - jx[2] * jy[1];
    let ny = jx[2] * jy[0] - jx[0] * jy[2];
    let nz = jx[0] * jy[1] - jx[1] * jy[0];
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-12) {
      nx = R[2]!;
      ny = R[5]!;
      nz = R[8]!;
    } else {
      nx /= nl;
      ny /= nl;
      nz /= nl;
    }
    this.nrm[0] = nx;
    this.nrm[1] = ny;
    this.nrm[2] = nz;
  }

  cellSize(px: number, py: number): number {
    const f = this.m.flow;
    const s = this.m.simPerCanonical;
    const R = Math.hypot(px, py);
    const Rs = R * s;
    let k = 0;
    while (k < f.nR - 2 && f.refR[k + 1]! < Rs) k++;
    return Math.max((2 * Math.PI * R) / f.nPhi, (f.refR[k + 1]! - f.refR[k]!) / s);
  }

  flowPoint(px: number, py: number, pz: number, out: Vec3): void {
    const { simPerCanonical: s, frameCentre: fc, frameScale: sc } = this.m;
    this.sheet(px, py);
    const zs = s * pz;
    for (let k = 0; k < 3; k++) out[k] = (this.P[k]! + this.nrm[k]! * zs - fc[k]!) * sc;
  }
}
