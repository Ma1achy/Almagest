import {
  PI,
  TAU,
  clamp,
  dcos,
  dexp,
  dpow,
  dsin,
  frac,
  hermiteScalar,
  hermiteVec3,
  mix,
  smoothStep,
  vAdd,
  vCross,
  vDot,
  vLen,
  vScale,
  vSub,
  type Vec3,
} from '../../../makers/shared/motion/det';
import { LateChain } from './late';
import {
  AXIS_X,
  AXIS_Y,
  AXIS_Z,
  MOTION_STEP_DT,
  MOTION_STEP_HZ,
  basisApply,
  basisEuler,
  basisLook,
  splitMixChance,
  splitMixWander,
  springStepScalar,
  toU64,
  vecMix,
  vecOff,
  vecUnitScale,
  type Basis3,
  type MutableVec3,
} from './spring';

// source: Sanchez-Rodriguez et al. (2023) Strouhal swimming v = 3.3 A f, A = 0.2 L; rosse_motion swim.rs beat.
export function swimBeatParams(lengthM: number, speedMps: number): readonly [beatHz: number, ampM: number] {
  const a = 0.2 * lengthM;
  return [speedMps / (3.3 * a), a];
}

// source: rosse_motion swim.rs line — lateral body wave along x in [0, 1].
export function swimLineOffset(x: number, phase: number, power: number, turn: number, eel: number): number {
  const a = mix(0.02 - 0.0825 * x + 0.1625 * x * x, 0.02 + 0.08 * x, eel);
  return power * a * dsin(TAU * (x * mix(0.95, 1.6, eel) - phase)) + turn * 0.5 * (x - 0.35) ** 2 * (x > 0.35 ? 1 : 0.6);
}

// source: rosse_motion swim.rs ray — limp fin ray trailing lag.
export function swimRayAngle(angleRad: number, rateRadPerS: number, omegaRadPerS: number, s: number, limp: number): number {
  return angleRad - limp * 1.15 * dpow(s, 1.6) * (rateRadPerS / omegaRadPerS);
}

// source: rosse_motion swim.rs stroke — asymmetric smooth power/recovery stroke in [-1, 1].
export function swimStroke(phaseCycles: number, downShare: number): readonly [pos: number, ratePerRad: number] {
  const x = frac(phaseCycles);
  const fn = (u: number) => (u < downShare ? dcos((PI * u) / downShare) : -dcos((PI * (u - downShare)) / (1 - downShare)));
  const e = 1e-4;
  return [fn(x), (fn(frac(x + e)) - fn(frac(x - e + 1))) / (2 * e * TAU)];
}

export interface SeaGiantSpec {
  readonly lenM: number;
  readonly pairs: number;
  readonly seed: bigint;
}

export interface SeaGiantPaddle {
  readonly upRad: number;
  readonly rate: number;
  readonly twistRad: number;
  readonly sweepRad: number;
  readonly push: number;
}

export interface SeaGiantHull {
  readonly posM: MutableVec3;
  readonly axes: Basis3;
  readonly speedMps: number;
  readonly curve: number;
  readonly phase: number;
}

// source: Gough et al. (2019) rorqual tail-beat scaling L^-0.53; rosse_motion swim.rs Giant.
export class SeaGiant {
  readonly lenM: number;
  readonly pairs: number;
  readonly seed: bigint;

  constructor(lenM: number, pairs: number, seed: number | bigint) {
    this.lenM = lenM;
    this.pairs = pairs;
    this.seed = toU64(seed);
  }

  hz(): number {
    return 0.98 * dpow(this.lenM, -0.53);
  }

  speedMps(): number {
    return 2 * dpow(this.lenM / 20, 0.08);
  }

  phaseAt(timeS: number): number {
    const f = this.hz();
    return f * timeS + 0.16 * splitMixWander(timeS * f * 0.45, this.seed ^ 1n) + 0.05 * splitMixWander(timeS * f * 1.1, this.seed ^ 2n);
  }

  effortAt(timeS: number): number {
    return 0.35 + 0.65 * smoothStep(-0.55, 0.05, splitMixWander(timeS * this.hz() * 0.31, this.seed ^ 3n));
  }

  paddleAt(timeS: number, index: number, side: number): SeaGiantPaddle {
    const n = Math.max(this.pairs, 2);
    const ph = this.phaseAt(timeS) + (0.62 * index) / (n - 1) + (side > 0 ? 0 : 0.035);
    const e = this.effortAt(timeS) * (0.94 + 0.12 * splitMixChance(this.seed, BigInt(index * 2 + (side > 0 ? 1 : 0))));
    const [c, r] = swimStroke(ph, 0.44);
    const push = Math.max(-r, 0) / 1.15;
    return {
      upRad: 0.06 + 0.5 * e * c,
      rate: 0.5 * e * r,
      twistRad: e * (0.42 * push - 0.55 * Math.max(r, 0)),
      sweepRad: 0.2 + e * (0.16 - 0.24 * dsin(TAU * (ph - 0.12))),
      push: push * e,
    };
  }

  hullAt(timeS: number, startM: Vec3, yawRad: number): SeaGiantHull {
    const v0 = this.speedMps();
    const f = this.hz();
    const s = this.seed;
    const w = TAU * f;
    const ph = this.phaseAt(timeS);
    const e = this.effortAt(timeS);
    const bendy = (tt: number) => 0.35 * splitMixWander(tt * f * 0.1, s ^ 5n) + 0.05 * tt * f * (splitMixChance(s, 11n) - 0.5);
    const y = yawRad + bendy(timeS);
    const dy = bendy(timeS + 0.5) - bendy(timeS - 0.5);
    const n = 24;
    let p: MutableVec3 = [startM[0], startM[1], startM[2]];
    for (let i = 0; i < n; i++) {
      const u = (timeS * (i + 0.5)) / n;
      const a = yawRad + bendy(u);
      const rise = 0.05 * splitMixWander(u * f * 0.13, s ^ 7n);
      p = vAdd(p, [dcos(a), dsin(a), rise], (v0 * timeS) / n);
    }
    const sn = dsin(TAU * ph);
    const cs = dcos(TAU * ph);
    const surge = ((0.1 * v0) / w) * e;
    const heave = 0.0065 * this.lenM * e;
    const ax = basisEuler(
      y,
      0.05 * splitMixWander(timeS * f * 0.13, s ^ 7n) * 0.8 + 0.02 * e * cs,
      -dy * 0.9 + 0.035 * splitMixWander(timeS * f * 0.4, s ^ 9n),
    );
    p = vAdd(p, basisApply(ax, [surge * sn, 0, heave * dsin(TAU * ph - 0.9)]));
    return { posM: p, axes: ax, speedMps: v0 * (1 + 0.1 * e * cs), curve: dy, phase: ph };
  }

  spineAt(timeS: number, u: number): MutableVec3 {
    const e = this.effortAt(timeS);
    const ph = this.phaseAt(timeS);
    const y = this.hullAt(timeS, [0, 0, 0], 0).curve;
    const l = this.lenM;
    const a = (0.01 + 0.052 * smoothStep(0.25, 1, u) * (0.4 + 0.6 * u)) * e;
    const c = u - 0.35;
    return [
      0,
      l * (-y * 2.2 * c * Math.abs(c) + 0.01 * u * splitMixWander(timeS * this.hz() * 0.8 - u, this.seed ^ 13n)),
      l * a * dsin(TAU * (0.55 * u - ph) + 0.6),
    ];
  }
}

export interface BellLawSpec {
  readonly wideM: number;
  readonly fine: number;
  readonly densityKgM3: number;
  readonly seed: bigint;
}

export interface BellPoseAt {
  readonly posM: MutableVec3;
  readonly axes: Basis3;
  readonly contraction: number;
  readonly contractionRate: number;
  readonly velMps: MutableVec3;
}

// source: Gemmell et al. (2013) PNAS 110:17904; rosse_motion swim.rs Bell.
export function bellHz(spec: BellLawSpec): number {
  return 0.27 * dpow(spec.wideM, -0.6);
}

export function bellWallAt(spec: BellLawSpec, u: number, c: number, dc: number): readonly [radiusM: number, heightM: number] {
  const w = 0.5 * spec.wideM;
  const h = spec.fine * spec.wideM;
  const late = clamp(c - 0.055 * u * dc, -0.12, 1.1);
  const s = u * PI * 0.5;
  const flip = 0.1 * dpow(u, 6) * clamp(-dc, -1.6, 1.6);
  const r = w * dpow(Math.max(dsin(s), 0), 0.82) * (1 - 0.36 * late * dpow(u, 1.3)) + w * flip * 0.55;
  const z = -h * (1 - dpow(Math.max(dcos(s), 0), 0.9)) * (1 + 0.2 * late) + w * flip * 0.45 - 0.08 * w * late * u * u * u;
  return [r, z];
}

export function bellVolumeM3(spec: BellLawSpec, c: number): number {
  const r = 0.5 * spec.wideM * (1 - 0.36 * c);
  return 0.62 * PI * r * r * spec.fine * spec.wideM * (1 + 0.2 * c);
}

function jellyAxes(up: Vec3): Basis3 {
  const x = Math.abs(up[0]) < 0.9 ? vecUnitScale(vecOff(AXIS_X, up)) : vecUnitScale(vecOff(AXIS_Y, up));
  return [x, vCross(up, x), [up[0], up[1], up[2]]];
}

export interface JellyThread {
  readonly chain: LateChain;
  readonly angleRad: number;
  readonly rimU: number;
}

// source: Gemmell et al. (2013) vortex-ring refill thrust (catch = 1.3); rosse_motion swim.rs Jelly.
export class JellyDynamics {
  readonly spec: BellLawSpec;
  tick = 0;
  posM: MutableVec3;
  upDir: MutableVec3;
  velMps: MutableVec3 = [0, 0, 0];
  private prevPosM: MutableVec3;
  private prevVelMps: MutableVec3 = [0, 0, 0];
  private prevUpDir: MutableVec3;
  contraction = 0;
  contractionRate = 0;
  private c0 = 0;
  private dc0 = 0;
  phase: number;
  private ring = 0;
  readonly threads: JellyThread[] = [];
  private tilt: MutableVec3 = [0, 0, 0];
  private periodS: number;
  will = 1;
  catchShare = 1.3;

  constructor(spec: BellLawSpec, posM: Vec3, upDir: Vec3, threadCount: number, longWidths: number, threadLinks = 14) {
    this.spec = spec;
    this.posM = [posM[0], posM[1], posM[2]];
    this.prevPosM = [posM[0], posM[1], posM[2]];
    this.upDir = vecUnitScale(upDir);
    this.prevUpDir = [this.upDir[0], this.upDir[1], this.upDir[2]];
    this.phase = splitMixChance(spec.seed, 1n);
    this.periodS = 1 / bellHz(spec);
    for (let i = 0; i < threadCount; i++) {
      const a = (TAU * (i + 0.3 * splitMixChance(spec.seed, 60n + BigInt(i)))) / threadCount;
      const l = longWidths * spec.wideM * (0.6 + 0.4 * splitMixChance(spec.seed, 80n + BigInt(i)));
      const c = LateChain.thread(l, threadLinks, 0.05, 9);
      c.lay(this.rimAt(a, 0.97), basisLook(vCross(this.upDir, AXIS_X), this.upDir));
      this.threads.push({ chain: c, angleRad: a, rimU: 0.97 });
    }
  }

  shift(deltaM: Vec3): void {
    this.posM = vAdd(this.posM, deltaM);
    this.prevPosM = vAdd(this.prevPosM, deltaM);
    for (const th of this.threads) th.chain.shift(deltaM);
  }

  rimAt(angleRad: number, u: number): MutableVec3 {
    const [r, z] = bellWallAt(this.spec, u, this.contraction, this.contractionRate);
    const ax = jellyAxes(this.upDir);
    return vAdd(this.posM, basisApply(ax, [r * dcos(angleRad), r * dsin(angleRad), z]));
  }

  run(targetTimeS: number, flowAt: (posM: Vec3, timeS: number) => Vec3): void {
    while (this.tick * MOTION_STEP_DT < targetTimeS - 1e-9) this.step(flowAt);
  }

  step(flowAt: (posM: Vec3, timeS: number) => Vec3): void {
    const dt = MOTION_STEP_DT;
    const t = this.tick * dt;
    const b = this.spec;
    this.prevPosM = [this.posM[0], this.posM[1], this.posM[2]];
    this.prevVelMps = [this.velMps[0], this.velMps[1], this.velMps[2]];
    this.prevUpDir = [this.upDir[0], this.upDir[1], this.upDir[2]];
    this.c0 = this.contraction;
    this.dc0 = this.contractionRate;

    const kPrev = Math.floor(this.phase);
    this.phase += dt / this.periodS;
    const kNow = Math.floor(this.phase);
    if (kNow > kPrev) {
      const q = toU64(kNow);
      this.periodS = (1 / bellHz(b)) * (0.86 + 0.34 * splitMixChance(b.seed ^ 0x99n, q));
      this.tilt = [(splitMixChance(b.seed, q * 2n + 7n) - 0.5) * 0.5, (splitMixChance(b.seed, q * 2n + 8n) - 0.5) * 0.5, 0];
    }

    const x = frac(this.phase);
    const pull = this.will * smoothStep(0, 0.1, x) * (1 - smoothStep(0.24, 0.36, x));
    const w = TAU * bellHz(b);
    const stiff = pull > 0 && x < 0.36 ? 2.9 * w : 1.45 * w;
    const st = { value: this.contraction, velocity: this.contractionRate };
    springStepScalar(st, 1.45 * pull, stiff, 0.85, dt);
    this.contraction = st.value;
    this.contractionRate = st.velocity;
    if (this.contraction > 1) {
      this.contraction = 1;
      this.contractionRate = Math.min(this.contractionRate, 0);
    }

    const dv = ((bellVolumeM3(b, this.contraction + 1e-4) - bellVolumeM3(b, this.contraction - 1e-4)) / 2e-4) * this.contractionRate;
    const r = 0.5 * b.wideM * (1 - 0.36 * this.contraction);
    const mouth = PI * r * r * mix(0.5, 0.3, clamp(b.fine, 0, 1));
    const out = Math.max(-dv, 0);
    const into = Math.max(dv, 0);
    const row = 0.42 - 0.14 * clamp(b.fine, 0, 1);
    this.ring += (out - this.ring) * (1 - dexp(-dt / (0.22 / bellHz(b))));
    const push = (b.densityKgM3 * (row * out * out - 0.25 * into * into)) / mouth + (into > 0 ? (this.catchShare * b.densityKgM3 * this.ring * into) / mouth : 0);

    const body = b.densityKgM3 * bellVolumeM3(b, 0.4) * 1.35;
    const u = vSub(this.velMps, flowAt(this.posM, t));
    const axComp = vDot(u, this.upDir);
    const ar = PI * r * r;
    const cd = 1 + 0.9 * (1 - this.contraction);
    const uSide = vSub(u, vScale(this.upDir, axComp));
    const drag = vAdd(
      vScale(this.upDir, 0.5 * b.densityKgM3 * cd * ar * axComp * Math.abs(axComp)),
      uSide,
      0.5 * b.densityKgM3 * 1.1 * b.wideM * Math.max(b.fine, 0.4) * b.wideM * vLen(uSide) + 0.02 * body,
    );
    const a = vSub(vScale(vSub(vScale(this.upDir, push), drag), 1 / body), vScale(AXIS_Z, 0.004));
    this.velMps = vAdd(this.velMps, a, dt);
    this.posM = vAdd(this.posM, this.velMps, dt);

    const goal = vecUnitScale(vAdd(AXIS_Z, this.tilt));
    const turn = vScale(vecOff(vSub(goal, this.upDir), this.upDir), 1 - dexp(-dt * (0.1 + 1.2 * Math.max(this.contractionRate, 0) * 0.25) * bellHz(b) * 1.6));
    this.upDir = vecUnitScale(vAdd(this.upDir, turn));
    this.tick += 1;

    const axes = jellyAxes(this.upDir);
    for (const th of this.threads) {
      const p = this.rimAt(th.angleRad, th.rimU);
      const v = vScale(vSub(p, th.chain.positionsM[0]!), 1 / dt);
      th.chain.step(p, v, axes, 9.81, q => flowAt(q, t));
    }
  }

  at(timeS: number): BellPoseAt {
    const s = clamp(timeS * MOTION_STEP_HZ - (this.tick - 1), 0, 1);
    return {
      posM: hermiteVec3(this.prevPosM, this.prevVelMps, this.posM, this.velMps, MOTION_STEP_DT, s),
      axes: jellyAxes(vecUnitScale(vecMix(this.prevUpDir, this.upDir, s))),
      contraction: hermiteScalar(this.c0, this.dc0, this.contraction, this.contractionRate, MOTION_STEP_DT, s),
      contractionRate: mix(this.dc0, this.contractionRate, s),
      velMps: [this.velMps[0], this.velMps[1], this.velMps[2]],
    };
  }
}
