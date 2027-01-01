import {
  PI,
  TAU,
  clamp,
  datan,
  datan2,
  dcos,
  dexp,
  dlog,
  dpow,
  dsin,
  dtanh,
  ease5,
  frac,
  hermiteScalar,
  hermiteVec3,
  mix,
  smoothStep,
  vAdd,
  vLen,
  vScale,
  vSub,
  wrapRad,
  type Vec3,
} from '../../../makers/shared/motion/det';
import {
  blinkLidAt,
  breathRateHz,
  breathWaveAt,
  earFlickAt,
  gazeAnglesRadAt,
  standingShiftAt,
} from './alive';
import { LateChain, SoftMass } from './late';
import { MultiLimb } from './limbs/limb';
import {
  AXIS_X,
  AXIS_Y,
  AXIS_Z,
  MOTION_STEP_DT,
  MOTION_STEP_HZ,
  ZERO_VEC,
  basisAbout,
  basisApply,
  basisBack,
  basisEuler,
  basisThen,
  splitMixChance,
  splitMixWander,
  springStepScalar,
  toU64,
  vecFlat,
  vecMix,
  vecUnitScale,
  type Basis3,
  type MutableVec3,
} from './spring';

export type LandHeightFn = (xM: number, yM: number) => number;

export interface WalkerLegSpec {
  readonly hipM: Vec3;
  readonly jointsM: readonly Vec3[];
  readonly side: number;
  readonly pair: number;
}

export interface WalkerBuild {
  readonly massKg: number;
  readonly legs: readonly WalkerLegSpec[];
  readonly halfM: number;
  readonly bellyM: number;
  readonly wideM: number;
  readonly comM: number;
  readonly flexRad: number;
  readonly sideBendRad: number;
  readonly slideShare: number;
  readonly gallops: boolean;
  readonly neckRootM: Vec3;
  readonly neckM: readonly Vec3[];
  readonly headM: number;
  readonly faceRad: number;
  readonly tailRootM: Vec3;
  readonly tailM: readonly Vec3[];
  readonly tailStiff: readonly [number, number];
  readonly fleshHz: number;
  readonly order: readonly number[];
}

export interface WalkerOrder {
  readonly speedMps: number;
  readonly yawRad: number;
  readonly hurry: number;
  readonly graze: number;
  readonly lie: boolean;
  readonly alert: number;
  readonly watchM?: Vec3;
}

export const DEFAULT_WALKER_ORDER: WalkerOrder = {
  speedMps: 0,
  yawRad: 0,
  hurry: 0,
  graze: 0,
  lie: false,
  alert: 0,
};

export interface WalkerGait {
  readonly froude: number;
  strideM: number;
  duty: number;
  readonly run: number;
  readonly gallop: number;
}

export interface WalkerMark {
  readonly tick: number;
  readonly phase: number;
  readonly xM: number;
  readonly yM: number;
  readonly yawRad: number;
  readonly speedMps: number;
}

export interface WalkerFootAt {
  readonly posM: MutableVec3;
  readonly down: boolean;
  readonly load: number;
  readonly heelRad: number;
  readonly airShare: number;
}

export interface WalkerFrame {
  readonly trunkM: MutableVec3;
  readonly axes: Basis3;
  readonly archRad: number;
  readonly bendRad: number;
  readonly halfM: number;
  readonly legsM: readonly (readonly MutableVec3[])[];
  readonly feet: readonly WalkerFootAt[];
  readonly neckM: readonly MutableVec3[];
  readonly headM: MutableVec3;
  readonly face: Basis3;
  readonly tailM: readonly MutableVec3[];
  readonly breath: number;
  readonly lid: number;
  readonly ears: readonly [number, number];
  readonly softM: MutableVec3;
  readonly shortM: number;
}

interface FootState {
  p: MutableVec3;
  was: MutableVec3;
  u: number;
  from: MutableVec3;
  to: MutableVec3;
  high: number;
  off: number;
  last: number;
  load: number;
  load0: number;
  easing: number;
  late: number;
  quick: number;
  heel: number;
  heel0: number;
  adj: MutableVec3;
  goal: MutableVec3;
  sweep: number;
}

interface SpringNum {
  x: number;
  v: number;
  x0: number;
  v0: number;
}

const makeNum = (x = 0): SpringNum => ({ x, v: 0, x0: x, v0: 0 });
const keepNum = (n: SpringNum): void => { n.x0 = n.x; n.v0 = n.v; };
const numAt = (n: SpringNum, s: number): number => hermiteScalar(n.x0, n.v0, n.x, n.v, MOTION_STEP_DT, s);
const stepNum = (n: SpringNum, goal: number, w: number, z: number): void => {
  const st = { value: n.x, velocity: n.v };
  springStepScalar(st, goal, w, z, MOTION_STEP_DT);
  n.x = st.value;
  n.v = st.velocity;
};
const kickNum = (n: SpringNum, a: number): void => {
  n.v += a * MOTION_STEP_DT;
  n.x += 0.5 * a * MOTION_STEP_DT * MOTION_STEP_DT;
};

// source: Alexander & Jayes (1983) Froude gait scaling; rosse_motion walk.rs gait.
export function gaitLaw(speedMps: number, hipM: number, gravityMps2: number, gallops: boolean): WalkerGait {
  const fr = Math.max((speedMps * speedMps) / (gravityMps2 * hipM), 1e-6);
  const run = smoothStep(0.38, 0.72, fr);
  const gallop = gallops ? smoothStep(2.0, 3.0, fr) : 0;
  const strideM = 2.4 * hipM * Math.max(dpow(fr, 0.34), 0.14) * (1 + 0.1 * gallop);
  const duty = mix(Math.min(0.52 * dpow(fr, -0.14), 0.78), 0.48 * dpow(fr, -0.24), run);
  return { froude: fr, strideM, duty: Math.max(Math.min(duty, (1.22 * hipM) / strideM), 0.12), run, gallop };
}

// source: Wilson (1966) metachronal wave & quadruped walk/trot/gallop phase lags; rosse_motion walk.rs lag.
export function lagLaw(pair: number, pairs: number, side: number, k: WalkerGait): number {
  const half = side > 0 ? 0 : 0.5;
  if (pairs === 1) return half;
  if (pairs === 2) {
    const along = pair * mix(0.22, 0.5, k.run);
    const g = pair === 0 ? (side > 0 ? 0 : 0.1) : (side > 0 ? 0.52 : 0.62);
    const w = -(along + half);
    return k.gallop > 0.5 ? -g : w;
  }
  const l = clamp(1 - k.duty, 0.12, 0.5);
  return -(pair * l + half);
}

// source: Alexander / Geyer (2006) vertical ground reaction force pulse; rosse_motion walk.rs push.
export function pushLaw(s: number, run: number): number {
  if (s <= 0 || s >= 1) return 0;
  const q = mix(0.38, -0.06, run);
  return Math.max(dsin(PI * s) + q * dsin(3 * PI * s), 0) / ((2 / PI) * (1 + q / 3));
}

// source: rosse_motion walk.rs girdle — spinal arch and lateral bend frame along [-1, 1].
export function girdleFrame(
  trunkM: Vec3,
  axes: Basis3,
  archRad: number,
  bendRad: number,
  halfM: number,
  s: number,
): readonly [MutableVec3, Basis3] {
  const k = s * 0.5;
  const r = basisThen(axes, basisEuler(bendRad * k, -archRad * k, 0));
  const local: Vec3 = [s * halfM, bendRad * 0.25 * (s * s - 0.4) * halfM, -archRad * 0.25 * (s * s - 0.4) * halfM];
  return [vAdd(trunkM, basisApply(axes, local)), r];
}

// source: rosse_motion walk.rs Walker — 120 Hz mass-spring legged locomotion dynamics.
export class WalkerDynamics {
  readonly build: WalkerBuild;
  readonly seed: bigint;
  readonly gravityMps2: number;
  readonly hipM: number;
  tick = 0;
  yawRad: number;
  private yaw0Rad: number;
  private turnRate = 0;
  speedMps = 0;
  private accMps2 = 0;
  phase = 0;
  private on = false;
  private go = 0;
  meanPush = 1;
  breaths = 0;
  private breaths0 = 0;
  private work = 0;
  order: WalkerOrder;

  private readonly pairs: number;
  private readonly limbs: readonly MultiLimb[];
  private readonly neckShare: readonly number[];
  private readonly tight: number;
  private readonly spanM: number;
  private readonly share: readonly number[];
  private xNum: SpringNum;
  private yNum: SpringNum;
  private zNum: SpringNum;
  private pitchNum = makeNum();
  private rollNum = makeNum();
  private surgeNum = makeNum();
  private swayNum = makeNum();
  private archNum = makeNum();
  private bendNum = makeNum();
  private downNums: [SpringNum, SpringNum] = [makeNum(), makeNum()];
  private vaultNums: [SpringNum, SpringNum] = [makeNum(), makeNum()];
  private slopeNum = makeNum();
  private sideNum = makeNum();
  private floorNum: SpringNum;
  private neckBendNum = makeNum();
  private neckTurnNum = makeNum();
  private nodNum: SpringNum;
  private lookNum = makeNum();
  private feedNum = makeNum();
  private stareNum = makeNum();
  readonly feet: FootState[];
  readonly tail?: LateChain;
  readonly soft = new SoftMass();
  energyJ = 0;
  distanceM = 0;
  private lastEnergyJ = 0;

  constructor(
    build: WalkerBuild,
    seed: number | bigint,
    gravityMps2: number,
    xM: number,
    yM: number,
    yawRad: number,
    land: LandHeightFn,
  ) {
    this.build = build;
    this.seed = toU64(seed);
    this.gravityMps2 = gravityMps2;
    this.yawRad = yawRad;
    this.yaw0Rad = yawRad;
    this.order = { ...DEFAULT_WALKER_ORDER, yawRad };

    let hipSum = 0;
    let maxPair = 0;
    for (const l of build.legs) {
      hipSum += -l.jointsM[l.jointsM.length - 1]![2] - l.hipM[2];
      if (l.pair > maxPair) maxPair = l.pair;
    }
    const hip = hipSum / Math.max(build.legs.length, 1);
    this.hipM = hip;
    this.pairs = maxPair + 1;
    this.limbs = build.legs.map(l => new MultiLimb(l.jointsM, AXIS_X));
    const nm = Math.max(build.neckM.length, 2) - 1;
    this.neckShare = build.neckM.map((_, i) => 0.42 + 0.66 * dpow(i / nm, 0.7));

    const n = build.legs.length;
    const mx = build.legs.reduce((s, l) => s + l.hipM[0], 0) / n;
    const s2 = Math.max(build.legs.reduce((s, l) => s + (l.hipM[0] - mx) ** 2, 0), 1e-9);
    this.share = build.legs.map(l => Math.max(1 / n + ((build.comM - mx) * (l.hipM[0] - mx)) / s2, 0.02));

    const r = basisEuler(yawRad, 0, 0);
    this.feet = build.legs.map((l, i) => {
      const sole = l.jointsM[l.jointsM.length - 1]!;
      const q = vAdd([xM, yM, 0], basisApply(r, vecFlat(vAdd(l.hipM, sole))));
      const p: MutableVec3 = [q[0], q[1], land(q[0], q[1])];
      return {
        p: [p[0], p[1], p[2]],
        was: [p[0], p[1], p[2]],
        u: -1,
        from: [p[0], p[1], p[2]],
        to: [p[0], p[1], p[2]],
        high: 0,
        off: 0,
        last: Number.MIN_SAFE_INTEGER,
        load: 1,
        load0: 1,
        easing: 0,
        late: 0,
        quick: 0.9 + 0.2 * splitMixChance(this.seed, 40n + BigInt(i)),
        heel: 0,
        heel0: 0,
        adj: [0, 0, 0],
        goal: [0, 0, 0],
        sweep: 0,
      };
    });

    const floor = this.feet.reduce((s, f) => s + f.p[2], 0) / n;
    if (build.tailM.length > 0) {
      const tl = build.tailM.map(d => vLen(d));
      const full = tl.reduce((s, a) => s + a, 0);
      const w = Math.sqrt(gravityMps2 / Math.max(full, 1e-3));
      const k = tl.length;
      const stiff = tl.map((_, i) => w * mix(build.tailStiff[0], build.tailStiff[1], i / (Math.max(k, 2) - 1)));
      const chain = new LateChain(tl, build.tailM.map(d => vecUnitScale(d)), stiff, 0.35, 1.0, 0.8);
      chain.lay(vAdd([xM, yM, floor + hip], basisApply(r, build.tailRootM)), r);
      this.tail = chain;
    }

    let minSpan = 1e9;
    for (let i = 0; i < build.legs.length; i++) {
      const s = build.legs[i]!.jointsM[build.legs[i]!.jointsM.length - 1]!;
      const reach = Math.sqrt(Math.max((0.975 * this.limbs[i]!.fullLengthM) ** 2 - s[2] * s[2] - s[1] * s[1], 0));
      if (reach < minSpan) minSpan = reach;
    }
    this.spanM = Math.max(minSpan, 0.12 * hip) * 0.88;

    const rows: [number, number][] = Array.from({ length: this.pairs }, () => [0, 0]);
    for (const l of build.legs) {
      rows[l.pair]![0] += l.hipM[0];
      rows[l.pair]![1] += 1;
    }
    let near = 1e9;
    for (let i = 0; i + 1 < rows.length; i++) {
      const d = Math.abs(rows[i + 1]![0] / rows[i + 1]![1] - rows[i]![0] / rows[i]![1]);
      if (d < near) near = d;
    }
    this.tight = this.pairs > 2 ? 1 - smoothStep(0.35, 0.75, near / hip) : 0;

    this.xNum = makeNum(xM);
    this.yNum = makeNum(yM);
    this.zNum = makeNum(hip);
    this.floorNum = makeNum(floor);
    this.nodNum = makeNum(build.faceRad);
    this.phase = splitMixChance(this.seed, 1n);
    this.breaths = 10 * splitMixChance(this.seed, 2n);

    for (let i = 0; i < 60; i++) this.step({ ...DEFAULT_WALKER_ORDER, yawRad }, land);
    this.tick = 0;
    this.energyJ = 0;
    this.distanceM = 0;
  }

  gait(speedMps: number): WalkerGait {
    const k = gaitLaw(speedMps, this.hipM, this.gravityMps2, this.build.gallops);
    if (this.pairs > 2) {
      const gap = (2 * this.build.halfM) / (this.pairs - 1);
      const most = ((1.15 * gap) / k.duty) * (1 + 0.8 * k.run);
      k.strideM = Math.min(k.strideM, most);
    }
    const c = (2 * this.spanM) / (k.duty * k.strideM);
    if (c < 1) {
      k.duty *= dpow(c, k.run);
      k.strideM *= dpow(c, 1 - k.run);
    }
    return k;
  }

  private beat(ph: number): number {
    return ph + 0.045 * splitMixWander(ph * 0.45, this.seed ^ 77n);
  }

  clocks(): number[] {
    const b = this.beat(this.phase);
    return this.feet.map(q => frac(b + q.off));
  }

  heightM(): number {
    return this.zNum.x + 0.5 * (this.vaultNums[0].x + this.vaultNums[1].x);
  }

  timeS(): number {
    return this.tick * MOTION_STEP_DT;
  }

  private heading(): Basis3 {
    return basisEuler(this.yawRad, 0, 0);
  }

  private trunkPose(x: Vec3, yaw: number, share?: number): readonly [MutableVec3, Basis3] {
    const q = (n: SpringNum) => (share === undefined ? n.x : numAt(n, share));
    const h = basisEuler(yaw, 0, 0);
    const pos = vAdd(
      vAdd(x, basisApply(h, [q(this.surgeNum), q(this.swayNum), 0])),
      AXIS_Z,
      q(this.floorNum) + q(this.zNum) + 0.5 * (q(this.vaultNums[0]) + q(this.vaultNums[1])),
    );
    const pitch = q(this.pitchNum) + q(this.slopeNum) + (q(this.vaultNums[1]) - q(this.vaultNums[0])) / (2 * Math.max(this.build.halfM, 0.2 * this.hipM));
    const ax = basisThen(h, basisEuler(0, pitch, q(this.rollNum) + q(this.sideNum)));
    return [pos, ax];
  }

  private neckLine(bendRad: number, turnRad: number): MutableVec3[] {
    const pts: MutableVec3[] = [[0, 0, 0]];
    for (let i = 0; i < this.build.neckM.length; i++) {
      const q = pts[pts.length - 1]!;
      let s = this.neckShare[i]!;
      if (bendRad < -0.6) s = mix(s, 0.92, smoothStep(0.6, 1.6, -bendRad));
      const a = basisThen(basisEuler(turnRad * s, 0, 0), basisAbout(AXIS_Y, -bendRad * s));
      pts.push(vAdd(q, basisApply(a, this.build.neckM[i]!)));
    }
    return pts;
  }

  private hipAt(i: number, c: Vec3, a: Basis3, arch: number, bend: number, foot: Vec3): readonly [MutableVec3, Basis3] {
    const l = this.build.legs[i]!;
    const s = clamp(l.hipM[0] / Math.max(this.build.halfM, 1e-6), -1.3, 1.3);
    const [p, r] = girdleFrame(c, a, arch, bend, this.build.halfM, s);
    const h0 = vAdd(p, basisApply(r, [0, l.hipM[1], l.hipM[2]]));
    const sole = l.jointsM[l.jointsM.length - 1]!;
    const ahead = basisBack(r, vSub(foot, h0))[0] - sole[0];
    return [vAdd(h0, r[0], this.build.slideShare * clamp(ahead, -0.8 * this.hipM, 0.8 * this.hipM)), r];
  }

  mark(agoS: number): WalkerMark {
    const n = Math.round(agoS * MOTION_STEP_HZ);
    const s = n * MOTION_STEP_DT;
    const f = this.speedMps / this.gait(this.speedMps).strideM;
    return {
      tick: this.tick + n,
      phase: this.phase + f * s,
      xM: this.xNum.x + dcos(this.yawRad) * this.speedMps * s,
      yM: this.yNum.x + dsin(this.yawRad) * this.speedMps * s,
      yawRad: this.yawRad,
      speedMps: this.speedMps,
    };
  }

  enter(m: WalkerMark, land: LandHeightFn): void {
    this.tick = m.tick;
    this.phase = m.phase;
    this.xNum = makeNum(m.xM);
    this.yNum = makeNum(m.yM);
    this.yawRad = m.yawRad;
    this.yaw0Rad = m.yawRad;
    this.speedMps = m.speedMps;
    this.accMps2 = 0;
    this.turnRate = 0;
    this.go = 1;
    this.on = true;
    this.vaultNums = [makeNum(), makeNum()];
    const h = this.hipM;
    const k = this.gait(m.speedMps);
    const hd = this.heading();
    const here: Vec3 = [m.xM, m.yM, 0];
    let zs = 0;
    for (let i = 0; i < this.feet.length; i++) {
      const l = this.build.legs[i]!;
      const sole = l.jointsM[l.jointsM.length - 1]!;
      const off = this.build.order.length === 0 ? lagLaw(l.pair, this.pairs, l.side, k) : -this.build.order[i]!;
      const ph = this.beat(m.phase) + off;
      const p = ph - Math.floor(ph);
      const home: Vec3 = [l.hipM[0] + 0.2 * sole[0], (l.hipM[1] + sole[1]) * mix(1, 0.58, k.run), 0];
      const x = p < k.duty ? (0.5 - p / k.duty) * k.duty * k.strideM : (-0.5 + (p - k.duty) / (1 - k.duty)) * k.duty * k.strideM;
      const q0 = vAdd(here, basisApply(hd, vAdd(home, AXIS_X, x)));
      const q: MutableVec3 = [q0[0], q0[1], land(q0[0], q0[1])];
      const f = this.feet[i]!;
      f.off = off;
      f.p = [q[0], q[1], q[2]];
      f.was = [q[0], q[1], q[2]];
      f.to = [q[0], q[1], q[2]];
      f.from = [q[0], q[1], q[2]];
      f.u = -1;
      f.easing = 0;
      f.late = 0;
      f.load = pushLaw(Math.min(p / k.duty, 1), k.run);
      f.load0 = f.load;
      f.last = Math.floor(ph) - 1;
      zs += q[2];
    }
    this.floorNum = makeNum(zs / this.feet.length);
    this.zNum = makeNum(h * 0.98);
    if (this.tail) {
      const c: Vec3 = [m.xM, m.yM, this.floorNum.x + h];
      this.tail.lay(vAdd(c, basisApply(hd, this.build.tailRootM)), hd);
    }
  }

  plain(m: WalkerMark, land: LandHeightFn): WalkerFrame {
    this.enter(m, land);
    const h = this.hipM;
    const k = this.gait(m.speedMps);
    for (let i = 0; i < this.feet.length; i++) {
      const p = frac(this.beat(m.phase) + this.feet[i]!.off);
      if (p >= k.duty) {
        const u = (p - k.duty) / (1 - k.duty);
        const f = this.feet[i]!;
        const s = dpow(u, 0.85);
        f.p[2] += h * mix(0.085, 0.17, k.run) * 16 * (s * (1 - s)) ** 2;
        f.was = [f.p[0], f.p[1], f.p[2]];
        f.u = u;
      }
    }
    this.zNum.x = h * (0.98 - 0.02 * k.run);
    this.zNum.x0 = this.zNum.x;
    return this.frame(m.tick * MOTION_STEP_DT);
  }

  run(targetTimeS: number, land: LandHeightFn, orderAt: (timeS: number) => WalkerOrder): void {
    while (this.tick * MOTION_STEP_DT < targetTimeS - 1e-9) {
      this.step(orderAt(this.timeS()), land);
    }
  }

  step(o: WalkerOrder, land: LandHeightFn): void {
    this.order = o;
    const g = this.gravityMps2;
    const h = this.hipM;
    const tn = Math.sqrt(h / g);
    const t = this.timeS();
    const dt = MOTION_STEP_DT;

    for (const num of [
      this.xNum, this.yNum, this.zNum, this.pitchNum, this.rollNum, this.surgeNum, this.swayNum,
      this.archNum, this.bendNum, this.slopeNum, this.sideNum, this.floorNum, this.nodNum,
      this.neckBendNum, this.neckTurnNum, this.lookNum, this.feedNum, this.stareNum,
      this.downNums[0], this.downNums[1], this.vaultNums[0], this.vaultNums[1],
    ]) keepNum(num);
    this.yaw0Rad = this.yawRad;
    this.breaths0 = this.breaths;

    const lying0 = 0.5 * (this.downNums[0].x + this.downNums[1].x);
    const still = this.speedMps < 0.02 * Math.sqrt(g * h) && this.feet.every(f => f.u < 0);
    const downGoal = o.lie && (still || lying0 > 0.02) ? 1 : 0;
    const first = downGoal > 0.5 ? 1 : 0;
    const lead = this.downNums[first]!.x;
    const nextGoal = downGoal > 0.5 ? (lead > 0.55 ? 1 : 0) : lead < 0.45 ? 0 : Math.min(this.downNums[1 - first]!.x, 1);
    const wDown = 2.1 / tn / 2.2;
    stepNum(this.downNums[first]!, downGoal, wDown, 0.95);
    stepNum(this.downNums[1 - first]!, nextGoal, wDown, 0.95);
    const lying = 0.5 * (this.downNums[0].x + this.downNums[1].x);

    const can = 1 - smoothStep(0.02, 0.15, lying);
    const want = o.speedMps * can;
    const most = g * mix(0.1, 0.62, o.hurry);
    const aWant = clamp(((want - this.speedMps) * 3) / Math.max(tn, 0.05) * 0.5, -most * 1.15, most);
    this.accMps2 += (aWant - this.accMps2) * (1 - dexp(-dt / (0.35 * tn)));
    const wasV = this.speedMps;
    this.speedMps = Math.max(this.speedMps + this.accMps2 * dt, 0);
    if (want === 0 && this.speedMps < 0.015 * Math.sqrt(g * h)) {
      this.speedMps = 0;
      this.accMps2 = 0;
    }
    const acc = (this.speedMps - wasV) / dt;

    const arm = Math.sqrt(this.build.halfM * this.build.halfM + (this.build.wideM + 0.3 * h) ** 2);
    const grip = Math.min(
      (0.55 * g) / Math.max(this.speedMps, 0.05),
      (mix(0.75, 1.6, o.hurry) / tn) * 0.6,
      (mix(0.3, 0.75, o.hurry) * Math.sqrt(g * h)) / arm,
    );
    const offYaw = wrapRad(o.yawRad - this.yawRad);
    const tw = clamp((offYaw * 1.1) / tn, -grip, grip) * can;
    this.turnRate += (tw - this.turnRate) * (1 - dexp(-dt / (0.8 * tn)));
    const wasYaw = this.yawRad;
    this.yawRad += this.turnRate * dt;
    const midYaw = 0.5 * (this.yawRad + wasYaw);
    const dir: MutableVec3 = [dcos(midYaw), dsin(midYaw), 0];
    this.xNum.v = dir[0] * this.speedMps;
    this.yNum.v = dir[1] * this.speedMps;
    this.xNum.x += this.xNum.v * dt;
    this.yNum.x += this.yNum.v * dt;

    const least = 0.13 * Math.sqrt(g * h);
    const k = this.gait(Math.max(this.speedMps, least));
    const wasOn = this.on;
    const on = this.speedMps > 0.06 * Math.sqrt(g * h) || (want > 0 && this.speedMps > 0.02 * Math.sqrt(g * h));
    this.go += ((on ? 1 : 0) - this.go) * (1 - dexp(-dt / (0.5 * tn)));
    const swirl = Math.abs(this.turnRate) * 1.25 * arm;
    const f = on ? Math.max(this.speedMps, least, swirl) / k.strideM : 0;
    k.duty = Math.min(k.duty, Math.max(1 - 0.85 * tn * f, 0.45));
    this.phase += f * dt;
    this.on = on;
    if (on && !wasOn) {
      for (const q of this.feet) {
        q.last = Number.MIN_SAFE_INTEGER;
        q.easing = 0;
        q.late = 0;
      }
    }

    const hd = this.heading();
    const here: MutableVec3 = [this.xNum.x, this.yNum.x, 0];
    const [c0, ax0] = this.trunkPose(here, this.yawRad);
    const hips = this.feet.map((ft, i) => this.hipAt(i, c0, ax0, this.archNum.x, this.bendNum.x, ft.p)[0]);

    const n = this.feet.length;
    let upNow = this.feet.filter(ft => ft.u >= 0).length;
    const may = k.run > 0.5 || this.build.order.length > 0 ? n : Math.max(Math.ceil(n * (1 - k.duty) + 0.35), 1);
    let busy = upNow + this.feet.filter(ft => ft.easing > 0 && ft.u < 0).length;
    const tuck = lying;
    const stepTime = 1.05 * tn;
    const narrow = mix(1, 0.58, k.run);

    const groundPred = (remainS: number): readonly [MutableVec3, Basis3] => {
      const ts = 1.6 * tn * dtanh(remainS / (1.6 * tn));
      const vm = Math.max(this.speedMps + 0.5 * this.accMps2 * ts, 0);
      const mid = this.yawRad + 0.5 * this.turnRate * ts;
      return [
        vAdd(here, [dcos(mid), dsin(mid), 0], vm * remainS),
        basisEuler(this.yawRad + this.turnRate * ts, 0, 0),
      ];
    };

    for (let i = 0; i < n; i++) {
      const l = this.build.legs[i]!;
      const sole = l.jointsM[l.jointsM.length - 1]!;
      const rest = vAdd(l.hipM, sole);
      const row = this.pairs - 1;
      const ahead = row > 0 ? l.pair / row : 0.5;
      const foldR = Math.sqrt(Math.max((0.52 * this.limbs[i]!.fullLengthM) ** 2 - this.build.bellyM ** 2, 0));
      const out = smoothStep(0.15, 0.5, Math.abs(sole[1]) / h);
      const fa = mix(0.25, 1.35, out);
      const fold: Vec3 = [l.hipM[0] + foldR * dcos(fa), l.hipM[1] + l.side * foldR * dsin(fa), 0];
      let home = vecMix(
        [mix(rest[0], l.hipM[0] + 0.2 * sole[0], this.go), rest[1] * mix(1, narrow, this.go), 0],
        fold,
        tuck * Math.min(ahead > 0.5 ? this.downNums[1].x : this.downNums[0].x, 1),
      );
      if (this.pairs > 1 && l.pair === this.pairs - 1) {
        const frontShift = (l.side > 0) === ((this.seed & 1n) === 0n) ? 0.2 : -0.05;
        home = vAdd(home, AXIS_X, this.feedNum.x * h * frontShift);
      }
      home = vAdd(home, AXIS_Y, l.side * this.tight * 0.11 * h * (l.pair % 2 === 1 ? 1 : -0.35));

      const goal = this.build.order.length === 0 ? lagLaw(l.pair, this.pairs, l.side, k) : -this.build.order[i]!;
      const ft = this.feet[i]!;
      if (on) {
        const e = wrapRad((goal - ft.off) * TAU) / TAU;
        ft.off += clamp(e, -0.45 * f * dt, 0.45 * f * dt);
        if (this.go < 0.05) ft.off = goal;
      }
      const ph = this.beat(this.phase) + ft.off;
      const cyc = Math.floor(ph);
      const p = ph - cyc;
      const half = on ? Math.min((0.5 * k.duty) / f * Math.max(this.speedMps + 0.3 * this.accMps2 * tn, 0), 0.62 * h) : 0;
      const halfTurn = on ? clamp((0.5 * k.duty) / f * this.turnRate, -0.5, 0.5) : 0;
      const spot = vAdd(basisApply(basisEuler(halfTurn, 0, 0), home), AXIS_X, half);
      const far = vLen(vSub(vSub(ft.p, hips[i]!), vScale(dir, this.speedMps * dt * 1.5))) > 0.985 * this.limbs[i]!.fullLengthM + h * mix(0.026, 0.002, k.run);
      const air = on ? (1 - k.duty) / f : stepTime;

      if (ft.u < 0) {
        let lift = false;
        if (on) {
          if (p >= k.duty && ft.last !== cyc && (upNow < may || p > k.duty + 0.05)) lift = true;
          else if (far) {
            lift = true;
            ft.off += k.duty - p;
          }
        } else {
          const q = vAdd(here, basisApply(hd, home));
          const outDist = vLen(vSub(vecFlat(ft.p), q));
          if (outDist > 0.045 * h) ft.late += (dt * (0.25 + (outDist / (0.12 * h)) ** 2)) / tn;
          else ft.late = 0;
          const mostStand = Math.min(Math.max(Math.floor(n / 4), 1), Math.max(n === 2 ? 1 : Math.floor(n / 2) - 1, 1));
          let nearFoot = false;
          for (let j = 0; j < n; j++) {
            if (j === i) continue;
            const qj = this.feet[j]!;
            const mj = this.build.legs[j]!;
            if ((qj.u >= 0 || qj.easing > 0) && Math.abs(mj.pair - l.pair) <= (n > 4 ? 1 : 0) && (mj.side === l.side || mj.pair === l.pair)) {
              nearFoot = true;
              break;
            }
          }
          if (ft.easing <= 0 && ((ft.late > 0.5 && busy < mostStand && !nearFoot) || (far && busy < Math.floor(n / 2) && !nearFoot))) {
            ft.easing = 1e-6;
            busy++;
          }
          if (far) ft.easing = 1;
          if (ft.easing > 0) {
            ft.easing += dt / (0.55 * tn);
            if (ft.easing >= 1) {
              lift = true;
              ft.last = cyc;
            }
          }
        }
        if (on) {
          ft.easing = 0;
          ft.late = 0;
        }
        if (lift) {
          upNow++;
          const p0: MutableVec3 = [ft.p[0], ft.p[1], ft.p[2]];
          const [gp, gr] = groundPred(air);
          let to = vecFlat(vAdd(gp, basisApply(gr, spot)));
          let bestCost = 1e9;
          let bestD: MutableVec3 = [0, 0, 0];
          for (let a = 0; a < 9; a++) {
            const d: MutableVec3 = a === 0 ? [0, 0, 0] : [dcos((a * TAU) / 8) * 0.1 * h, dsin((a * TAU) / 8) * 0.1 * h, 0];
            const q = vAdd(to, d);
            const e = 0.05 * h;
            const z = land(q[0], q[1]);
            const rough = Math.abs(land(q[0] + e, q[1]) - land(q[0] - e, q[1])) + Math.abs(land(q[0], q[1] + e) - land(q[0], q[1] - e));
            const cost = (rough / h) * 3 + (Math.abs(z - p0[2]) / h) * 0.4 + (vLen(d) / h) * 1.2;
            if (cost < bestCost) {
              bestCost = cost;
              bestD = d;
            }
          }
          to = vAdd(to, bestD);
          to[2] = land(to[0], to[1]);
          if (on && p > k.duty) ft.off -= p - k.duty;
          ft.last = cyc;
          ft.u = 0;
          const fromLocal = basisBack(hd, vSub(p0, here));
          ft.from = [fromLocal[0], fromLocal[1], p0[2]];
          ft.to = to;
          ft.high = h * mix(0.085, 0.17, k.run) * (on ? 1 : 0.8) * ft.quick;
          ft.easing = 0;
          ft.late = 0;
          const idxKey = BigInt.asUintN(64, toU64(cyc) * 31n + BigInt(i));
          const jitter: Vec3 = [
            (splitMixChance(this.seed ^ 5n, idxKey) - 0.5) * 0.07 * h,
            0.4 * (splitMixChance(this.seed ^ 6n, idxKey) - 0.5) * 0.07 * h,
            0,
          ];
          ft.adj = vAdd(basisBack(gr, bestD), jitter);
          ft.goal = vAdd(spot, ft.adj);
          ft.sweep = on ? Math.min(this.speedMps * air, h * mix(0.5, 1.25, k.gallop)) : 0;
        }
      }

      if (ft.u >= 0) {
        const u = ft.u;
        const ph2 = this.beat(this.phase) + ft.off;
        const p2 = ph2 - Math.floor(ph2);
        const left = on && p2 >= k.duty ? Math.max((1 - p2) / f, dt) : Math.max((1 - u) * stepTime, dt);
        const rate = on ? Math.min((1 - u) / left, 3 / air) : Math.max(1 / stepTime, 0.5 / air);
        const u1 = u + rate * dt;
        const remain = Math.max(1 - u1, 0) / rate;
        const [gp, gr] = groundPred(remain);
        if (u1 < 0.75) {
          const e = 1 - dexp(-dt / (0.3 * tn));
          ft.goal = vecMix(ft.goal, vAdd(spot, ft.adj), e);
        }
        const wTo = vAdd(gp, basisApply(gr, ft.goal));
        ft.to = [wTo[0], wTo[1], land(wTo[0], wTo[1])];
        ft.was = [ft.p[0], ft.p[1], ft.p[2]];
        if (u1 >= 1) {
          ft.p = [ft.to[0], ft.to[1], ft.to[2]];
          ft.u = -1;
          ft.easing = 0;
          ft.late = 0;
          if (on && p2 >= k.duty) ft.last = cyc;
        } else {
          ft.u = u1;
          const sweep = vScale(AXIS_X, -ft.sweep);
          const m = hermiteVec3(vecFlat(ft.from), sweep, ft.goal, vScale(sweep, 0.8), 1, u1);
          const w = vAdd(here, basisApply(hd, m));
          const line = mix(ft.from[2], ft.to[2], ease5(u1 * 1.15));
          const su = dpow(u1, 0.85);
          const bump = 16 * (su * (1 - su)) ** 2;
          const cv = smoothStep(0, 0.25, u1) * (1 - smoothStep(0.72, 1, u1));
          const aheadVec = vScale(dir, 0.22 * h);
          const lie = 0.25 * (
            land(w[0] - aheadVec[0], w[1] - aheadVec[1])
            + 2 * land(w[0], w[1])
            + land(w[0] + aheadVec[0], w[1] + aheadVec[1])
          );
          const z = mix(line, lie, cv) + ft.high * bump;
          const g0 = land(w[0], w[1]);
          const kk = 0.015 * h * cv + 1e-6;
          const dd = (z - g0) / kk;
          w[2] = g0 + (dd > 30 ? dd * kk : dlog(1 + dexp(dd)) * kk);
          ft.p = w;
        }
      } else {
        ft.was = [ft.p[0], ft.p[1], ft.p[2]];
      }

      ft.load0 = ft.load;
      ft.heel0 = ft.heel;
      const standLoad = ft.u >= 0 ? 0 : 1 - smoothStep(0, 1, ft.easing);
      const runLoad = ft.u >= 0 ? 0 : pushLaw(Math.min(p / k.duty, 1), k.run);
      const wLoad = mix(standLoad, runLoad, this.go);
      ft.load += (wLoad - ft.load) * (1 - dexp(-dt / (0.06 * tn)));
      if (ft.u >= 0) ft.load *= dexp(-dt / (0.03 * tn));
      const hl = ft.u >= 0 ? 0.9 * (1 - smoothStep(0.25, 0.9, ft.u)) : on ? 0.5 * smoothStep(0.72, 1, p / k.duty) : 0.15 * smoothStep(0.5, 1, ft.easing);
      ft.heel += (hl - ft.heel) * (1 - dexp(-dt / (0.12 * tn)));
    }

    let zf = 0;
    let sw = 0;
    let cx = 0;
    let cy = 0;
    let ls = 0;
    let fz = 0;
    let fw = 0;
    let bz = 0;
    let bw = 0;
    let lz = 0;
    let lw = 0;
    let rz = 0;
    let rw = 0;
    for (let i = 0; i < n; i++) {
      const q = this.feet[i]!;
      const l = this.build.legs[i]!;
      const w = q.u < 0 ? 1 : 0.4;
      const z = q.u < 0 ? q.p[2] : q.to[2];
      zf += w * z;
      sw += w;
      const r = basisBack(hd, vSub(q.p, here));
      const wt = this.share[i]! * Math.max(q.load, 1e-4);
      cx += r[0] * wt;
      cy += r[1] * wt;
      ls += wt;
      const s = l.hipM[0] / Math.max(this.build.halfM, 1e-6);
      const a = clamp(0.5 + 0.5 * s, 0, 1);
      const b = clamp(0.5 - 0.5 * s, 0, 1);
      fz += a * z;
      fw += a;
      bz += b * z;
      bw += b;
      if (l.side > 0) { lz += z; lw += 1; } else { rz += z; rw += 1; }
    }
    zf /= sw;
    cx /= ls;
    cy /= ls;
    const spanLen = 2 * this.build.halfM * 0.8;
    const tilt = fw > 0 && bw > 0 && this.pairs > 1 ? datan((fz / fw - bz / bw) / spanLen) : 0;
    const leanGround = lw > 0 && rw > 0 ? 0.45 * datan((lz / lw - rz / rw) / (2 * this.build.wideM + 0.3 * h)) : 0;
    stepNum(this.slopeNum, tilt, (3.2 / tn) * 0.5, 0.9);
    stepNum(this.sideNum, leanGround, (2.4 / tn) * 0.5, 0.9);
    const groundAtS = (s: number) => {
      const pt = vAdd(here, basisApply(hd, [s * this.build.halfM, 0, 0]));
      return land(pt[0], pt[1]);
    };
    const under = 0.25 * (groundAtS(-1) + 2 * groundAtS(0.15) + groundAtS(1));
    stepNum(this.floorNum, mix(zf, under, k.run), mix(2.4, 4.5, k.run) / tn, 1);

    const peak = mix(1, 1 / k.duty, this.go);
    let fsum = 0;
    let mp = 0;
    let mr = 0;
    let fx = 0;
    let leanLoad = 0;
    for (let i = 0; i < n; i++) {
      const q = this.feet[i]!;
      const l = this.build.legs[i]!;
      const lf = this.share[i]! * q.load * peak;
      fsum += lf;
      mp += lf * (l.hipM[0] - this.build.comM);
      mr += lf * l.hipM[1];
      const r = basisBack(hd, vSub(q.p, hips[i]!));
      fx += (-lf * r[0]) / h;
      leanLoad += l.side * Math.min(q.load, 1.5);
    }
    this.meanPush += (Math.max(fsum, 0) - this.meanPush) * (1 - dexp(-dt * Math.max(f, 0.5 / tn) * 1.2));
    const stand = (1 - this.go) ** 2;
    const lift = Math.min(fsum / clamp(this.meanPush, 0.7, 1.4), 6) - 1;
    const beatW = TAU * f * (k.gallop > 0.5 ? 1 : 2);
    const wz = mix(Math.max(0.4 * beatW, 1.1 / tn), 2.6 / tn, stand);
    const low = 0.018 * h + k.run * 0.02 * h + 0.03 * h * k.gallop;
    const hb = (d: number) => mix(h, this.build.bellyM * 1.02, d);
    const h0 = hb(this.downNums[0].x);
    const h1 = hb(this.downNums[1].x);
    const zref = 0.5 * (h0 + h1) - low * this.go - 0.05 * h * smoothStep(0, 0.6, Math.abs(acc) / g) - 0.025 * h * this.feedNum.x;
    stepNum(this.zNum, zref, wz, mix(0.35, 0.95, stand));
    const stiff = clamp(1 + ((mix(1.5, 4.5, k.run) + 2.5 * k.gallop) * (zref - this.zNum.x0)) / h - (0.9 * this.zNum.v0 * tn) / h, 0.3, 2.6);
    kickNum(this.zNum, g * (Math.min((lift + 1) * mix(stiff, 1, stand), 4.5) - 1) * (1 - stand));

    const len2 = Math.max((0.55 * this.build.halfM + 0.25 * h) ** 2, 1e-6);
    const downTilt = datan((h1 - h0) / (2 * this.build.halfM));
    const wp = mix(Math.max(0.8 * beatW, 1.4 / tn), 2.4 / tn, stand);
    stepNum(this.pitchNum, downTilt - 0.075 * this.feedNum.x + 0.1 * clamp(acc / g, -0.7, 0.7) + 0.05 * k.gallop, wp, mix(0.5, 0.95, stand));
    kickNum(this.pitchNum, (0.55 * this.go * g * mp) / len2 * 0.6);

    const wr = Math.max(1.3 * beatW, 2 / tn);
    const bank = -datan((this.speedMps * this.turnRate) / g) * 0.7;
    stepNum(this.rollNum, bank + 0.07 * (leanLoad / n) * this.go * (1 - 0.6 * k.run), wr, 0.6);
    kickNum(this.rollNum, (0.3 * this.go * g * mr) / Math.max((0.6 * this.build.wideM + 0.15 * h) ** 2, 1e-6) * 0.1);

    const ws = Math.max(0.6 * beatW, 1.5 / tn);
    stepNum(this.surgeNum, mix(0.25 * clamp(cx, -0.2 * h, 0.2 * h), 0, this.go), ws, 0.7);
    kickNum(this.surgeNum, 0.55 * this.go * g * fx * mix(1, 0.45, k.run));
    const sh = standingShiftAt(t, this.seed);
    stepNum(
      this.swayNum,
      mix(0.45, 0.14 * (1 - 0.6 * k.run), this.go) * clamp(cy, -0.3 * h, 0.3 * h) + sh[1] * h * (1 - this.go) * (1 - lying),
      mix(1.7 / tn, Math.max(ws, 2 / tn), this.go),
      0.85,
    );

    const endVault: [[number, number], [number, number]] = [[0, 1e-6], [0, 1e-6]];
    for (let i = 0; i < n; i++) {
      const q = this.feet[i]!;
      if (q.u >= 0) continue;
      const l = this.build.legs[i]!;
      const dx = basisBack(hd, vSub(q.p, hips[i]!))[0];
      const rise = -(dx * dx) / (2 * h);
      const s = l.hipM[0] / Math.max(this.build.halfM, 1e-6);
      const w0 = clamp(0.5 - 0.5 * s, 0, 1) * (q.load + 0.05);
      const w1 = clamp(0.5 + 0.5 * s, 0, 1) * (q.load + 0.05);
      endVault[0][0] += w0 * rise;
      endVault[0][1] += w0;
      endVault[1][0] += w1 * rise;
      endVault[1][1] += w1;
    }
    const meanVault = -((k.duty * k.strideM) ** 2) / (24 * h);
    const stiffly = 0.75 * (1 - k.run) * this.go;
    stepNum(this.vaultNums[0], (endVault[0][0] / endVault[0][1] - meanVault) * stiffly, 6.5 / tn, 0.9);
    stepNum(this.vaultNums[1], (endVault[1][0] / endVault[1][1] - meanVault) * stiffly, 6.5 / tn, 0.9);

    let hind = 0;
    let fore = 0;
    let nh = 0;
    let nf = 0;
    let twBack = 0;
    for (let i = 0; i < n; i++) {
      const q = this.feet[i]!;
      const l = this.build.legs[i]!;
      const sole = l.jointsM[l.jointsM.length - 1]!;
      const r = basisBack(hd, vSub(q.p, here))[0] - l.hipM[0] - sole[0];
      const s = l.hipM[0] / Math.max(this.build.halfM, 1e-6);
      if (s < 0) { hind += r; nh += 1; } else { fore += r; nf += 1; }
      twBack += r * l.side * -clamp(s, -1, 1);
    }
    if (nh > 0 && nf > 0) {
      const gather = (hind / nh - fore / nf) / (1.3 * h);
      stepNum(this.archNum, this.build.flexRad * clamp(gather, -1, 1) * mix(0.18, 1, k.gallop) * this.go, (5.5 / tn) * 0.8, 0.8);
    }
    const curve = clamp((this.turnRate * 2 * this.build.halfM) / Math.max(this.speedMps, (0.8 * h) / tn), -0.7, 0.7);
    stepNum(this.bendNum, this.build.sideBendRad * clamp(twBack / n / (0.4 * h), -1, 1) * this.go * (1 - 0.7 * k.run) + curve, (4 / tn) * 0.8, 0.8);

    const nl = this.build.neckM.reduce((s, d) => s + vLen(d), 0);
    stepNum(this.feedNum, o.graze * (1 - smoothStep(0, 0.4, (this.speedMps * this.speedMps) / (g * h))), (1.5 / tn) * 0.75, 0.95);
    stepNum(this.stareNum, o.alert, (3 / tn) * 0.75, 0.9);
    const feed = this.feedNum.x;
    const [cNow, axNow] = this.trunkPose(here, this.yawRad);
    const [fp, fr] = girdleFrame(cNow, axNow, this.archNum.x, this.bendNum.x, this.build.halfM, 1);
    const neckRoot = vAdd(fp, basisApply(fr, vSub(this.build.neckRootM, vScale(AXIS_X, this.build.halfM))));
    let watchYaw: number | undefined;
    if (o.watchM) {
      const d = basisBack(hd, vSub(o.watchM, neckRoot));
      watchYaw = clamp(datan2(d[1], d[0]), -1.9, 1.9);
    }
    const [gy, gp] = gazeAnglesRadAt(t, mix(4.5, 1.8, o.alert), 0.9 * (1 - 0.8 * this.go) * (1 - 0.75 * feed), this.seed);
    const yawLook = (watchYaw ?? gy) + this.turnRate * 0.35 * tn;
    const up = 0.2 * this.stareNum.x - 0.3 * k.gallop - 0.1 * k.run - 0.06 * this.go;

    let lowBend = 0;
    if (feed > 0.001) {
      const leadNeck = this.neckLine(0, 0);
      const tip = leadNeck[leadNeck.length - 1]!;
      const q = vAdd(neckRoot, basisApply(hd, vScale(vecFlat(tip), 1.1)));
      const wantZ = land(q[0], q[1]) + this.build.headM * 0.93 - neckRoot[2];
      let a = -3;
      let b = 0.3;
      for (let iter = 0; iter < 22; iter++) {
        const mid = 0.5 * (a + b);
        const e = this.neckLine(mid, 0);
        if (e[e.length - 1]![2] > wantZ) b = mid; else a = mid;
      }
      lowBend = 0.5 * (a + b) + 0.05 * splitMixWander(t * 0.6, this.seed ^ 92n);
    }
    const wn = 2.6 * Math.sqrt(g / Math.max(nl, 0.02));
    const az = (this.zNum.v - this.zNum.v0) / dt;
    const ap = ((this.pitchNum.v - this.pitchNum.v0) / dt) * this.build.halfM;
    const ah = (this.surgeNum.v - this.surgeNum.v0) / dt;
    stepNum(this.neckBendNum, mix(up, lowBend, ease5(feed)), wn, 0.65);
    kickNum(this.neckBendNum, -clamp(0.45 * (az + ap), -2 * g, 2 * g) / nl);
    stepNum(this.neckTurnNum, 0.55 * yawLook + 0.12 * feed * splitMixWander(t * 0.35, this.seed ^ 91n), wn, 0.75);
    stepNum(this.nodNum, mix(this.build.faceRad + gp + 0.25 * k.gallop, -1.28 + 0.06 * splitMixWander(t * 1.7, this.seed ^ 93n), ease5(feed)), wn * 1.3, 0.75);
    stepNum(this.lookNum, yawLook * (1 - 0.8 * feed), wn * 1.2, 0.8);

    if (this.tail) {
      const [bp, br] = girdleFrame(cNow, axNow, this.archNum.x, this.bendNum.x, this.build.halfM, -1);
      const tr = vAdd(bp, basisApply(br, vAdd(this.build.tailRootM, AXIS_X, this.build.halfM)));
      const rv = vScale(vSub(tr, this.tail.positionsM[0]!), 1 / dt);
      const sw = earFlickAt(t, 7, this.seed ^ 0x7a1n) * 0.6 * (Math.floor(Math.max(0, t) / 7) % 2 === 0 ? 1 : -1);
      const rTail = basisThen(br, basisEuler(sw + 0.1 * splitMixWander(t * 0.6, this.seed ^ 95n), -0.7 * k.gallop - 0.25 * this.stareNum.x, 0));
      this.tail.step(tr, rv, rTail, g, () => ZERO_VEC);
    }

    this.soft.step([ah, 0, az], this.build.fleshHz, 0.22);
    const cost = Math.min(0.12 * k.froude, 1) * this.go;
    const rateWork = cost > this.work ? 1 / 4 : 1 / 45;
    this.work += (cost - this.work) * dt * rateWork;
    const bhBase = breathRateHz(this.build.massKg, this.work);
    const bh = k.gallop > 0.5 ? Math.max(f, 1e-3) : bhBase;
    this.breaths += bh * dt;

    const vx = this.speedMps + this.surgeNum.v;
    const vz = this.zNum.v + this.floorNum.v + 0.5 * (this.vaultNums[0].v + this.vaultNums[1].v);
    const energy = this.build.massKg * (0.5 * (vx * vx + this.swayNum.v * this.swayNum.v + vz * vz) + g * (this.zNum.x + this.floorNum.x + 0.5 * (this.vaultNums[0].x + this.vaultNums[1].x)));
    if (energy > this.lastEnergyJ && this.tick > 0) this.energyJ += energy - this.lastEnergyJ;
    this.lastEnergyJ = energy;
    this.distanceM += this.speedMps * dt;
    this.tick += 1;
  }

  frame(timeS: number): WalkerFrame {
    const s = clamp(timeS * MOTION_STEP_HZ - (this.tick - 1), 0, 1);
    const yaw = mix(this.yaw0Rad, this.yawRad, s);
    const here: MutableVec3 = [numAt(this.xNum, s), numAt(this.yNum, s), 0];
    const [c, ax] = this.trunkPose(here, yaw, s);
    const arch = numAt(this.archNum, s);
    const bend = numAt(this.bendNum, s);
    let shortM = 0;
    const legsM: MutableVec3[][] = [];
    const feetAt: WalkerFootAt[] = [];
    const hd = basisEuler(yaw, 0, 0);
    const froude = (this.speedMps * this.speedMps) / (this.gravityMps2 * this.hipM);

    for (let i = 0; i < this.feet.length; i++) {
      const q = this.feet[i]!;
      const p = vecMix(q.was, q.p, s);
      let [hip] = this.hipAt(i, c, ax, arch, bend, p);
      const m = this.build.legs[i]!.jointsM.length - 2;
      const flick = q.u >= 0 ? 0.75 * Math.max(dsin(PI * dpow(q.u, 0.7)), 0) ** 2 : 0;
      const more = Array.from({ length: m }, (_, j) => (m > 1 && j + 1 === m ? flick * mix(0.6, 1.2, clamp(froude, 0, 1)) : 0));
      const over = Math.max(vLen(vSub(p, hip)) - 0.975 * this.limbs[i]!.fullLengthM, 0);
      const give = 0.045 * this.hipM;
      hip = vAdd(hip, vecUnitScale(vSub(p, hip)), give * dtanh(over / give));
      const reached = this.limbs[i]!.reach(hip, p, hd, more);
      const samePos = q.was[0] === q.p[0] && q.was[1] === q.p[1] && q.was[2] === q.p[2];
      if (q.u < 0 && samePos) shortM = Math.max(shortM, reached.shortfallM);
      feetAt.push({
        posM: p,
        down: q.u < 0 && samePos,
        load: mix(q.load0, q.load, s),
        heelRad: mix(q.heel0, q.heel, s),
        airShare: Math.max(q.u, 0),
      });
      legsM.push(reached.jointsM);
    }

    const [fp, fr] = girdleFrame(c, ax, arch, bend, this.build.halfM, 1);
    const root = vAdd(fp, basisApply(fr, vSub(this.build.neckRootM, vScale(AXIS_X, this.build.halfM))));
    const neckM = this.neckLine(numAt(this.neckBendNum, s), numAt(this.neckTurnNum, s)).map(p => vAdd(root, basisApply(hd, p)));
    const headM = neckM[neckM.length - 1]!;
    const lookVal = numAt(this.lookNum, s);
    const face = basisThen(hd, basisEuler(lookVal, numAt(this.nodNum, s), 0.15 * lookVal));
    const earOf = (e: number) => clamp(
      0.25 * (1 - this.stareNum.x) + 0.5 * smoothStep(0.8, 3, froude) + 0.7 * earFlickAt(timeS, 3.5, this.seed ^ (BigInt(e + 7) * 131n)) * (1 - 0.6 * this.go),
      0,
      1,
    );
    return {
      trunkM: c,
      axes: ax,
      archRad: arch,
      bendRad: bend,
      halfM: this.build.halfM,
      legsM,
      feet: feetAt,
      neckM,
      headM,
      face,
      tailM: this.tail ? this.tail.at(s) : [],
      breath: breathWaveAt(mix(this.breaths0, this.breaths, s), this.seed),
      lid: blinkLidAt(timeS, 4.5, this.seed),
      ears: [earOf(0), earOf(1)],
      softM: this.soft.at(s),
      shortM,
    };
  }
}

// source: rosse_motion sample.rs deer — joint proportions in withers height h.
export function deerWalkerBuild(heightM: number, massKg: number): WalkerBuild {
  const c: Vec3 = [-0.375, 0, 0.8];
  const legTemplates: readonly (readonly [number, readonly Vec3[]])[] = [
    [0, [[-0.72, 0.08, 0.8], [-0.595, 0.092, 0.615], [-0.82, 0.076, 0.375], [-0.8, 0.074, 0.1], [-0.755, 0.074, 0]]],
    [1, [[-0.03, 0.072, 0.9], [0.13, 0.085, 0.7], [0.02, 0.085, 0.585], [0.04, 0.074, 0.335], [0.085, 0.072, 0]]],
  ];
  const legs: WalkerLegSpec[] = [];
  for (const [pair, pts] of legTemplates) {
    for (const side of [1, -1]) {
      const q: MutableVec3[] = pts.map(p => [p[0], p[1] * side, p[2]]);
      legs.push({
        hipM: vScale(vSub(q[0]!, c), heightM),
        jointsM: q.map(p => vScale(vSub(p, q[0]!), heightM)),
        side,
        pair,
      });
    }
  }
  const nk: readonly Vec3[] = [[0.1, 0, 0.85], [0.19, 0, 0.95], [0.27, 0, 1.06], [0.34, 0, 1.17], [0.4, 0, 1.275]];
  const tl: readonly Vec3[] = [[-0.03, 0, -0.05], [-0.02, 0, -0.06], [-0.01, 0, -0.07]];
  return {
    massKg,
    legs,
    halfM: 0.345 * heightM,
    bellyM: 0.25 * heightM,
    wideM: 0.13 * heightM,
    comM: 0.05 * heightM,
    flexRad: 0.62,
    sideBendRad: 0.1,
    slideShare: 0.16,
    gallops: true,
    neckRootM: vScale(vSub(nk[0]!, c), heightM),
    neckM: [0, 1, 2, 3].map(i => vScale(vSub(nk[i + 1]!, nk[i]!), heightM)),
    headM: 0.3 * heightM,
    faceRad: -0.42,
    tailRootM: [-0.5 * heightM, 0, 0.08 * heightM],
    tailM: tl.map(v => vScale(v, heightM)),
    tailStiff: [3, 1],
    fleshHz: 4.2 * Math.sqrt(0.9 / heightM),
    order: [],
  };
}
