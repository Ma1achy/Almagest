import { failed, succeeded, type Result } from '../../../core/result';
import {
  TAU,
  dexp,
  hermiteVec3,
  vAdd,
  vCross,
  vDot,
  vLen,
  vScale,
  vSub,
  type Vec3,
} from '../../../makers/shared/motion/det';
import {
  AXIS_Z,
  IDENTITY_BASIS,
  MOTION_STEP_DT,
  basisApply,
  basisArc,
  basisThen,
  springStepVec3,
  vecMix,
  vecUnitScale,
  type Basis3,
  type MutableVec3,
} from './spring';

export type LateFault = { readonly kind: 'outside-law'; readonly law: 'late'; readonly says: string };

const cloneVec = (v: Vec3): MutableVec3 => [v[0], v[1], v[2]];

// source: Mueller, Kim & Chentanez (2012) PBD inextensible chain; rosse_motion late.rs Chain.
export class LateChain {
  readonly lengthsM: readonly number[];
  readonly restDirs: readonly MutableVec3[];
  readonly stiffRadPerS: readonly number[];
  readonly dampRatio: number;
  readonly heavyShare: number;
  readonly dragPerS: number;
  private readonly hasStiffness: boolean;
  private readonly scratchOld: MutableVec3[];
  positionsM: MutableVec3[];
  velocitiesMps: MutableVec3[];
  prevPositionsM: MutableVec3[];
  prevVelocitiesMps: MutableVec3[];

  constructor(
    lengthsM: readonly number[],
    restDirs: readonly Vec3[],
    stiffRadPerS: readonly number[],
    dampRatio: number,
    heavyShare: number,
    dragPerS: number,
  ) {
    this.lengthsM = [...lengthsM];
    this.restDirs = restDirs.map(cloneVec);
    this.stiffRadPerS = [...stiffRadPerS];
    this.dampRatio = dampRatio;
    this.heavyShare = heavyShare;
    this.dragPerS = dragPerS;
    this.hasStiffness = stiffRadPerS.some(w => w > 0);
    const n = lengthsM.length + 1;
    this.scratchOld = Array.from({ length: n }, () => [0, 0, 0]);
    this.positionsM = Array.from({ length: n }, () => [0, 0, 0]);
    this.velocitiesMps = Array.from({ length: n }, () => [0, 0, 0]);
    this.prevPositionsM = Array.from({ length: n }, () => [0, 0, 0]);
    this.prevVelocitiesMps = Array.from({ length: n }, () => [0, 0, 0]);
  }

  static create(
    lengthsM: readonly number[],
    restDirs: readonly Vec3[],
    stiffRadPerS: readonly number[],
    dampRatio: number,
    heavyShare: number,
    dragPerS: number,
  ): Result<LateChain, LateFault> {
    if (lengthsM.length === 0 || restDirs.length !== lengthsM.length || stiffRadPerS.length !== lengthsM.length) {
      return failed({ kind: 'outside-law', law: 'late', says: 'Chain links, rest directions and stiffnesses must match and be non-empty.' });
    }
    return succeeded(new LateChain(lengthsM, restDirs, stiffRadPerS, dampRatio, heavyShare, dragPerS));
  }

  static thread(lengthM: number, links: number, heavyShare: number, dragPerS: number): LateChain {
    const segLen = lengthM / Math.max(1, links);
    return new LateChain(
      Array.from({ length: links }, () => segLen),
      Array.from({ length: links }, () => [0, 0, -1]),
      Array.from({ length: links }, () => 0),
      0.3,
      heavyShare,
      dragPerS,
    );
  }

  lay(rootM: Vec3, axes: Basis3): void {
    let cur = cloneVec(rootM);
    this.positionsM[0] = cloneVec(cur);
    for (let i = 0; i < this.lengthsM.length; i++) {
      cur = vAdd(cur, basisApply(axes, this.restDirs[i]!), this.lengthsM[i]!);
      this.positionsM[i + 1] = cloneVec(cur);
    }
    for (let i = 0; i < this.velocitiesMps.length; i++) {
      this.velocitiesMps[i] = [0, 0, 0];
      this.prevPositionsM[i] = cloneVec(this.positionsM[i]!);
      this.prevVelocitiesMps[i] = [0, 0, 0];
    }
  }

  step(rootM: Vec3, rootVelMps: Vec3, axes: Basis3, gravityMps2: number, flowAt: (posM: Vec3) => Vec3): void {
    const n = this.lengthsM.length;
    const pos = this.positionsM;
    const vel = this.velocitiesMps;
    const prevP = this.prevPositionsM;
    const prevV = this.prevVelocitiesMps;
    for (let i = 0; i <= n; i++) {
      const pi = pos[i]!;
      const vi = vel[i]!;
      const ppi = prevP[i]!;
      const pvi = prevV[i]!;
      ppi[0] = pi[0]; ppi[1] = pi[1]; ppi[2] = pi[2];
      pvi[0] = vi[0]; pvi[1] = vi[1]; pvi[2] = vi[2];
    }
    const subSteps = 4;
    const h = MOTION_STEP_DT / subSteps;
    const invH = 1 / h;
    const dragAlong = dexp(-this.dragPerS * 0.35 * h);
    const dragAcross = dexp(-this.dragPerS * h);
    const r0x = pos[0]![0];
    const r0y = pos[0]![1];
    const r0z = pos[0]![2];
    const old = this.scratchOld;

    for (let k = 0; k < subSteps; k++) {
      const frac = (k + 1) / subSteps;
      for (let i = 0; i <= n; i++) {
        const pi = pos[i]!;
        const oi = old[i]!;
        oi[0] = pi[0]; oi[1] = pi[1]; oi[2] = pi[2];
      }
      let parent = axes;
      const v0 = vel[0]!;
      v0[0] = rootVelMps[0]; v0[1] = rootVelMps[1]; v0[2] = rootVelMps[2];

      for (let i = 0; i < n; i++) {
        const o0 = old[i]!;
        const o1 = old[i + 1]!;
        const ddx = o1[0] - o0[0];
        const ddy = o1[1] - o0[1];
        const ddz = o1[2] - o0[2];
        const dl = Math.hypot(ddx, ddy, ddz);
        const d0x = dl > 1e-12 ? ddx / dl : 0;
        const d0y = dl > 1e-12 ? ddy / dl : 0;
        const d0z = dl > 1e-12 ? ddz / dl : 0;

        const vi = vel[i + 1]!;
        let vx = vi[0]; let vy = vi[1]; let vz = vi[2];
        const air = flowAt(o1);
        const relX = vx - air[0];
        const relY = vy - air[1];
        const relZ = vz - air[2];
        const dot = relX * d0x + relY * d0y + relZ * d0z;
        const alX = d0x * dot; const alY = d0y * dot; const alZ = d0z * dot;
        vx = air[0] + alX * dragAlong + (relX - alX) * dragAcross;
        vy = air[1] + alY * dragAlong + (relY - alY) * dragAcross;
        vz = air[2] + alZ * dragAlong + (relZ - alZ) * dragAcross;

        const w = this.stiffRadPerS[i]!;
        const lenI = this.lengthsM[i]!;
        const hangs = w > 0 ? (0.12 * gravityMps2 / Math.max(lenI, 1e-4)) / ((0.12 * gravityMps2 / Math.max(lenI, 1e-4)) + w * w) : 1;
        vz -= gravityMps2 * this.heavyShare * hangs * h;

        if (this.hasStiffness) {
          const want = vecUnitScale(basisApply(parent, this.restDirs[i]!));
          if (w > 0) {
            const offX = o0[0] + want[0] * lenI - o1[0];
            const offY = o0[1] + want[1] * lenI - o1[1];
            const offZ = o0[2] + want[2] * lenI - o1[2];
            const a = w * w * h;
            const b = 2 * this.dampRatio * w * h;
            const vp = vel[i]!;
            const inv = 1 / (1 + a * h + b);
            vx += (offX * a - (vx - vp[0]) * b) * inv;
            vy += (offY * a - (vy - vp[1]) * b) * inv;
            vz += (offZ * a - (vz - vp[2]) * b) * inv;
          }
          parent = basisThen(basisArc(want, [d0x, d0y, d0z]), parent);
        }
        vi[0] = vx; vi[1] = vy; vi[2] = vz;
      }

      const p0 = pos[0]!;
      p0[0] = r0x + (rootM[0] - r0x) * frac;
      p0[1] = r0y + (rootM[1] - r0y) * frac;
      p0[2] = r0z + (rootM[2] - r0z) * frac;
      for (let i = 1; i <= n; i++) {
        const oi = old[i]!;
        const vi = vel[i]!;
        const pi = pos[i]!;
        pi[0] = oi[0] + vi[0] * h;
        pi[1] = oi[1] + vi[1] * h;
        pi[2] = oi[2] + vi[2] * h;
      }

      for (let iter = 0; iter < 6; iter++) {
        for (let i = 0; i < n; i++) {
          const pa = pos[i]!;
          const pb = pos[i + 1]!;
          const dx = pb[0] - pa[0];
          const dy = pb[1] - pa[1];
          const dz = pb[2] - pa[2];
          const l = Math.max(Math.hypot(dx, dy, dz), 1e-9);
          const s = (l - this.lengthsM[i]!) / l;
          if (i === 0) {
            pb[0] -= dx * s;
            pb[1] -= dy * s;
            pb[2] -= dz * s;
          } else {
            const half = 0.5 * s;
            pa[0] += dx * half; pa[1] += dy * half; pa[2] += dz * half;
            pb[0] -= dx * half; pb[1] -= dy * half; pb[2] -= dz * half;
          }
        }
      }

      for (let i = 1; i <= n; i++) {
        const pi = pos[i]!;
        const oi = old[i]!;
        const vi = vel[i]!;
        vi[0] = (pi[0] - oi[0]) * invH;
        vi[1] = (pi[1] - oi[1]) * invH;
        vi[2] = (pi[2] - oi[2]) * invH;
      }
      for (let i = 0; i < n; i++) {
        const pa = pos[i]!;
        const pb = pos[i + 1]!;
        const dx = pb[0] - pa[0];
        const dy = pb[1] - pa[1];
        const dz = pb[2] - pa[2];
        const dl = Math.hypot(dx, dy, dz);
        if (dl > 1e-12) {
          const sc = this.lengthsM[i]! / dl;
          pb[0] = pa[0] + dx * sc;
          pb[1] = pa[1] + dy * sc;
          pb[2] = pa[2] + dz * sc;
        } else {
          pb[0] = pa[0]; pb[1] = pa[1]; pb[2] = pa[2];
        }
      }
    }
  }

  at(share: number): MutableVec3[] {
    return this.positionsM.map((p, i) => hermiteVec3(this.prevPositionsM[i]!, this.prevVelocitiesMps[i]!, p, this.velocitiesMps[i]!, MOTION_STEP_DT, share));
  }

  shift(deltaM: Vec3): void {
    for (let i = 0; i < this.positionsM.length; i++) {
      this.positionsM[i] = vAdd(this.positionsM[i]!, deltaM);
      this.prevPositionsM[i] = vAdd(this.prevPositionsM[i]!, deltaM);
    }
  }
}

// source: rosse_motion late.rs Soft — acceleration-driven soft mass spring.
export class SoftMass {
  offsetM: MutableVec3 = [0, 0, 0];
  velocityMps: MutableVec3 = [0, 0, 0];
  prevOffsetM: MutableVec3 = [0, 0, 0];
  prevVelocityMps: MutableVec3 = [0, 0, 0];

  step(accelMps2: Vec3, naturalHz: number, dampingRatio: number): void {
    this.prevOffsetM = cloneVec(this.offsetM);
    this.prevVelocityMps = cloneVec(this.velocityMps);
    const w = TAU * naturalHz;
    const goal = vScale(accelMps2, -1 / (w * w));
    springStepVec3(this.offsetM, this.velocityMps, goal, w, dampingRatio, MOTION_STEP_DT);
  }

  at(share: number): MutableVec3 {
    return hermiteVec3(this.prevOffsetM, this.prevVelocityMps, this.offsetM, this.velocityMps, MOTION_STEP_DT, share);
  }
}

interface SheetTie {
  readonly a: number;
  readonly b: number;
  readonly lengthM: number;
  readonly stiff: number;
}

// source: rosse_motion late.rs Sheet — PBD cloth sheet with face aerodynamic drag.
export class TissueSheet {
  readonly width: number;
  readonly height: number;
  readonly arealMassKgM2: number;
  positionsM: MutableVec3[];
  velocitiesMps: MutableVec3[];
  prevPositionsM: MutableVec3[];
  prevVelocitiesMps: MutableVec3[];
  private readonly ties: readonly SheetTie[];

  constructor(width: number, height: number, initialAt: (i: number, j: number) => Vec3, arealMassKgM2: number) {
    this.width = width;
    this.height = height;
    this.arealMassKgM2 = arealMassKgM2;
    const pts: MutableVec3[] = [];
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) pts.push(cloneVec(initialAt(i, j)));
    }
    const ties: SheetTie[] = [];
    const id = (i: number, j: number) => j * width + i;
    const offsets: readonly (readonly [number, number, number])[] = [
      [1, 0, 1.0], [0, 1, 1.0], [1, 1, 0.35], [2, 0, 0.05], [0, 2, 0.05],
    ];
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        for (const [da, db, k] of offsets) {
          if (i + da < width && j + db < height) {
            const x = id(i, j);
            const y = id(i + da, j + db);
            ties.push({ a: x, b: y, lengthM: vLen(vSub(pts[x]!, pts[y]!)), stiff: k });
            if (da === 1 && db === 1) {
              const x2 = id(i + 1, j);
              const y2 = id(i, j + 1);
              ties.push({ a: x2, b: y2, lengthM: vLen(vSub(pts[x2]!, pts[y2]!)), stiff: k });
            }
          }
        }
      }
    }
    this.positionsM = pts;
    this.velocitiesMps = pts.map(() => [0, 0, 0]);
    this.prevPositionsM = pts.map(cloneVec);
    this.prevVelocitiesMps = pts.map(() => [0, 0, 0]);
    this.ties = ties;
  }

  step(
    pinAt: (i: number, j: number) => Vec3 | undefined,
    gravityMps2: number,
    airDensityKgM3: number,
    flowAt: (posM: Vec3) => Vec3,
  ): void {
    const n = this.positionsM.length;
    for (let c = 0; c < n; c++) {
      this.prevPositionsM[c] = cloneVec(this.positionsM[c]!);
      this.prevVelocitiesMps[c] = cloneVec(this.velocitiesMps[c]!);
    }
    const subSteps = 6;
    const h = MOTION_STEP_DT / subSteps;
    const w = this.width;
    const hh = this.height;
    const pins: { idx: number; to: MutableVec3; from: MutableVec3 }[] = [];
    const free = new Float64Array(n).fill(1);
    for (let j = 0; j < hh; j++) {
      for (let i = 0; i < w; i++) {
        const pinned = pinAt(i, j);
        if (pinned) {
          const idx = j * w + i;
          pins.push({ idx, to: cloneVec(pinned), from: cloneVec(this.positionsM[idx]!) });
          free[idx] = 0;
        }
      }
    }
    const air = this.positionsM.map(p => flowAt(p));

    for (let k = 0; k < subSteps; k++) {
      const old = this.positionsM.map(cloneVec);
      for (let j = 0; j < hh; j++) {
        for (let i = 0; i < w; i++) {
          const c = j * w + i;
          if (free[c] === 0) continue;
          const a = vSub(old[j * w + Math.min(i + 1, w - 1)]!, old[j * w + Math.max(i, 1) - 1]!);
          const b = vSub(old[Math.min(j + 1, hh - 1) * w + i]!, old[(Math.max(j, 1) - 1) * w + i]!);
          const nrm = vecUnitScale(vCross(a, b));
          const r = vSub(air[c]!, this.velocitiesMps[c]!);
          const rLen = vLen(r);
          const rn = vDot(r, nrm);
          let push = vAdd(
            vScale(nrm, (airDensityKgM3 * rn * rLen * 1.1) / this.arealMassKgM2),
            vSub(r, vScale(nrm, rn)),
            (airDensityKgM3 * 0.02 * rLen) / this.arealMassKgM2,
          );
          const lim = (0.5 / h) * rLen;
          const pLen = vLen(push);
          if (pLen > lim) push = vScale(push, lim / pLen);
          this.velocitiesMps[c] = vAdd(this.velocitiesMps[c]!, vSub(push, vScale(AXIS_Z, gravityMps2)), h);
          this.positionsM[c] = vAdd(old[c]!, this.velocitiesMps[c]!, h);
        }
      }
      const share = (k + 1) / subSteps;
      for (const pin of pins) this.positionsM[pin.idx] = vecMix(pin.from, pin.to, share);

      for (let iter = 0; iter < 8; iter++) {
        for (const tie of this.ties) {
          const m = free[tie.a]! + free[tie.b]!;
          if (m === 0) continue;
          const d = vSub(this.positionsM[tie.b]!, this.positionsM[tie.a]!);
          const e = Math.max(vLen(d), 1e-9);
          const corr = vScale(d, ((e - tie.lengthM) / e) * (tie.stiff / m));
          this.positionsM[tie.a] = vAdd(this.positionsM[tie.a]!, corr, free[tie.a]!);
          this.positionsM[tie.b] = vSub(this.positionsM[tie.b]!, vScale(corr, free[tie.b]!));
        }
      }
      for (let c = 0; c < n; c++) {
        this.velocitiesMps[c] = vScale(vSub(this.positionsM[c]!, old[c]!), 0.9995 / h);
      }
    }
  }

  at(share: number): MutableVec3[] {
    return this.positionsM.map((p, i) => hermiteVec3(this.prevPositionsM[i]!, this.prevVelocitiesMps[i]!, p, this.velocitiesMps[i]!, MOTION_STEP_DT, share));
  }
}

export { IDENTITY_BASIS };
