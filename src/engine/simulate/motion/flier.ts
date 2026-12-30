import {
  PI,
  TAU,
  clamp,
  dasin,
  datan2,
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
  vDot,
  vLen,
  vScale,
  vSub,
  wrapRad,
  type Vec3,
} from '../../../makers/shared/motion/det';
import { breathRateHz, breathWaveAt, gazeAnglesRadAt } from './alive';
import { SoftMass } from './late';
import {
  AXIS_Z,
  MOTION_STEP_DT,
  MOTION_STEP_HZ,
  basisBack,
  basisEuler,
  splitMixChance,
  springStepScalar,
  toU64,
  vecFlat,
  vecOff,
  vecUnitScale,
  type Basis3,
  type MutableVec3,
} from './spring';

export interface FlierSpec {
  readonly massKg: number;
  readonly spanM: number;
  readonly areaM2: number;
  readonly legM: number;
  readonly glide: number;
  readonly bounds: boolean;
  readonly soft: number;
  readonly skin: boolean;
}

export interface AirMedium {
  readonly gravityMps2: number;
  readonly airDensityKgM3: number;
}

export type FlierAct =
  | { readonly kind: 'stand' }
  | { readonly kind: 'up' }
  | { readonly kind: 'to'; readonly targetM: Vec3; readonly speedMps: number }
  | { readonly kind: 'land'; readonly targetM: Vec3 }
  | { readonly kind: 'hover'; readonly targetM: Vec3 };

export interface WingArticulation {
  readonly upRad: number;
  readonly handRad: number;
  readonly twistRad: number;
  readonly sweepRad: number;
  readonly open: number;
  readonly bend: number;
  readonly belly: number;
}

export interface FlierPose {
  readonly posM: MutableVec3;
  readonly velMps: MutableVec3;
  readonly axes: Basis3;
  readonly wing: readonly [WingArticulation, WingArticulation];
  readonly tailRad: number;
  readonly fan: number;
  readonly tuck: number;
  readonly reach: number;
  readonly crouch: number;
  readonly head: Basis3;
  readonly phase: number;
  readonly power: number;
  readonly load: number;
  readonly down: boolean;
  readonly breath: number;
}

// source: Pennycuick (1996) wingbeat frequency; rosse_motion fly.rs Flier::beat.
export function flierBeatHz(k: FlierSpec, air: AirMedium): number {
  return dpow(k.massKg, 0.375) * Math.sqrt(air.gravityMps2) * dpow(k.spanM, -23 / 24) * dpow(k.areaM2, -1 / 3) * dpow(air.airDensityKgM3, -0.375);
}

// source: rosse_motion fly.rs Flier::cruise (CL ~ 0.7).
export function flierCruiseMps(k: FlierSpec, air: AirMedium): number {
  return Math.sqrt((2 * k.massKg * air.gravityMps2) / (air.airDensityKgM3 * k.areaM2 * 0.7));
}

// source: rosse_motion fly.rs Flier::stall (CL ~ 1.5).
export function flierStallMps(k: FlierSpec, air: AirMedium): number {
  return Math.sqrt((2 * k.massKg * air.gravityMps2) / (air.airDensityKgM3 * k.areaM2 * 1.5));
}

// source: Nudds et al. (2004) 67 b^-0.24 deg; rosse_motion fly.rs Flier::stroke.
export function flierStrokeRad(k: FlierSpec): number {
  return (Math.min(67 * dpow(k.spanM, -0.24), 130) * PI) / 180;
}

// source: rosse_motion fly.rs Flier::sink (induced + profile drag glide slope).
export function flierSinkSlope(k: FlierSpec): number {
  const ar = (k.spanM * k.spanM) / k.areaM2;
  return 1 / (1.15 * ar + 3);
}

const ROLL = 0;
const PITCH = 1;
const POWER = 2;
const OPEN = 3;
const TUCK = 4;
const REACH = 5;
const CROUCH = 6;
const FAN = 7;

// source: Pennycuick (1996), Earls (2000) leg takeoff; rosse_motion fly.rs Bird.
export class FlierDynamics {
  readonly spec: FlierSpec;
  readonly air: AirMedium;
  readonly seed: bigint;
  tick = 0;
  posM: MutableVec3;
  velMps: MutableVec3 = [0, 0, 0];
  private prevPosM: MutableVec3;
  private prevVelMps: MutableVec3 = [0, 0, 0];
  private act: FlierAct = { kind: 'stand' };
  private sinceS = 0;
  private dueS = 0;
  yawRad: number;
  private st: [number, number][] = Array.from({ length: 8 }, () => [0, 0]);
  private st0: [number, number][] = Array.from({ length: 8 }, () => [0, 0]);
  private phase = 0.02;
  private phase0 = 0.02;
  private readonly tip = new SoftMass();
  private on = true;
  private footZM: number;
  private restZS = 1000;
  private load = 1;

  constructor(spec: FlierSpec, air: AirMedium, seed: number | bigint, feetM: Vec3, yawRad: number) {
    this.spec = spec;
    this.air = air;
    this.seed = toU64(seed);
    this.posM = [feetM[0], feetM[1], feetM[2] + spec.legM];
    this.prevPosM = [this.posM[0], this.posM[1], this.posM[2]];
    this.yawRad = yawRad;
    this.footZM = feetM[2];
    this.st[PITCH]![0] = 0.35;
    this.st0[PITCH]![0] = 0.35;
  }

  static flying(spec: FlierSpec, air: AirMedium, seed: number | bigint, posM: Vec3, velMps: Vec3): FlierDynamics {
    const bird = new FlierDynamics(spec, air, seed, posM, datan2(velMps[1], velMps[0]));
    bird.posM = [posM[0], posM[1], posM[2]];
    bird.prevPosM = [posM[0], posM[1], posM[2]];
    bird.velMps = [velMps[0], velMps[1], velMps[2]];
    bird.prevVelMps = [velMps[0], velMps[1], velMps[2]];
    bird.on = false;
    bird.act = { kind: 'to', targetM: vAdd(posM, velMps, 1e4), speedMps: vLen(velMps) };
    bird.st[OPEN]![0] = 1;
    bird.st[TUCK]![0] = 1;
    bird.st[POWER]![0] = 1;
    bird.st[PITCH]![0] = 0.06;
    bird.st0 = bird.st.map(([x, v]) => [x, v]);
    bird.phase = splitMixChance(bird.seed, 4n);
    bird.phase0 = bird.phase;
    return bird;
  }

  onGround(): boolean {
    return this.on;
  }

  private timeScale(): number {
    return dpow(this.spec.massKg / 0.3, 1 / 6);
  }

  run(targetTimeS: number, orderAt: (timeS: number) => FlierAct): void {
    while (this.tick * MOTION_STEP_DT < targetTimeS - 1e-9) {
      this.step(orderAt(this.tick * MOTION_STEP_DT));
    }
  }

  step(act: FlierAct): void {
    const k = this.spec;
    const air = this.air;
    const g = air.gravityMps2;
    const dt = MOTION_STEP_DT;
    if (act.kind !== this.act.kind) {
      this.sinceS = 0;
      this.dueS = 0;
    }
    this.act = act;
    this.sinceS += dt;
    this.prevPosM = [this.posM[0], this.posM[1], this.posM[2]];
    this.prevVelMps = [this.velMps[0], this.velMps[1], this.velMps[2]];
    this.st0 = this.st.map(([x, v]) => [x, v]);
    this.phase0 = this.phase;

    const ts = this.timeScale();
    const hz = flierBeatHz(k, air);
    const vc = flierCruiseMps(k, air);
    const want = [0, 0.35, 0, 0, 0, 0, 0, 0.1];
    let fast = 11 / ts;
    const crouchDur = 0.16 * ts;
    const leapDur = 0.095 * ts;
    const vj = clamp(Math.sqrt(2 * g * k.legM * 3.2), 1.2, 3.4);
    let a: MutableVec3 = [0, 0, 0];
    let beat = 1;

    if (this.on) {
      if (act.kind === 'up' || act.kind === 'to' || act.kind === 'hover') {
        const s = this.sinceS;
        const el = 0.95;
        const dir: MutableVec3 = [dcos(this.yawRad) * dcos(el), dsin(this.yawRad) * dcos(el), dsin(el)];
        if (s < crouchDur) {
          want[CROUCH] = 1;
          want[PITCH] = 0.1;
          want[OPEN] = smoothStep(0.35, 1, s / crouchDur);
          this.velMps = [0, 0, 0];
          this.phase = 0;
          beat = 0;
        } else {
          const u = (s - crouchDur) / leapDur;
          want[CROUCH] = -0.35;
          want[PITCH] = 0.6;
          want[OPEN] = 1;
          want[POWER] = 1.45;
          const push = (vj / leapDur) * 1.5 * Math.max(1 - (2 * u - 1) ** 2, 0);
          a = vScale(dir, push);
          if (u >= 1) this.on = false;
          beat = 1.1;
        }
        fast = 22 / ts;
      } else {
        const sink = this.posM[2] - (this.footZM + k.legM);
        want[CROUCH] = 0;
        const w = 13 / ts;
        a = [(-this.velMps[0] * 14) / ts, (-this.velMps[1] * 14) / ts, -w * w * sink - 1.3 * w * this.velMps[2]];
        want[OPEN] = this.restZS > 0.35 * ts ? 0 : 0.9;
        want[POWER] = this.restZS > 0.2 * ts ? 0 : 0.6;
        this.restZS += dt;
        fast = 9 / ts;
        beat = this.restZS > 0.35 * ts ? 0 : 1;
      }
    } else {
      const h: MutableVec3 = [dcos(this.yawRad), dsin(this.yawRad), 0];
      const sp = Math.max(vLen(this.velMps), 0.1);
      if (act.kind === 'land') {
        const q = vAdd(act.targetM, AXIS_Z, k.legM);
        const d = vSub(q, this.posM);
        if (this.dueS === 0) this.dueS = Math.max((1.75 * vLen(d)) / Math.max(sp, 0.45 * vc), 0.9 * ts);
        const left = this.dueS - this.sinceS;
        const end = vSub(vScale(vecUnitScale([d[0], d[1], 0]), 0.1 * vc), vScale(AXIS_Z, 0.35));
        if (left < 0.1 * ts) {
          const l = Math.max(left, dt);
          a = vScale(vSub(vScale(d, 1 / l), this.velMps), 1 / Math.max(l, 0.05));
          if (left <= dt * 0.5 || vLen(d) < 0.02 * k.spanM) {
            this.on = true;
            this.footZM = q[2] - k.legM;
            this.restZS = 0;
            this.act = { kind: 'stand' };
          }
        } else {
          a = vSub(vScale(d, 6 / (left * left)), vScale(vAdd(vScale(this.velMps, 4), end, 2), 1 / left));
        }
        const near = 1 - smoothStep(0.3 * ts, 1.1 * ts, left);
        want[REACH] = near;
        want[TUCK] = 1 - near;
        want[FAN] = 0.25 + 0.75 * near;
        want[PITCH] = mix(0.05, 1, near);
        want[POWER] = mix(0.35, 1.35, near);
        want[OPEN] = 1;
      } else {
        let goalV: MutableVec3;
        if (act.kind === 'up') {
          const s = smoothStep(0, 2.2 * ts, this.sinceS);
          goalV = vScale(vAdd(vScale(h, mix(0.75, 0.97, s)), AXIS_Z, mix(0.45, 0.22, s)), mix(0.72 * vc, vc, s));
        } else if (act.kind === 'to') {
          goalV = vScale(vecUnitScale(vSub(act.targetM, this.posM)), act.speedMps);
        } else if (act.kind === 'hover') {
          const d = vSub(act.targetM, this.posM);
          goalV = vScale(d, Math.min(1.2 / ts, vc / Math.max(vLen(d), 0.1)));
        } else {
          goalV = vScale(h, vc);
        }
        let d = vSub(goalV, this.velMps);
        const la = vLen(d);
        const most = 0.75 * g;
        if ((la * 1.6) / ts > most) d = vScale(d, (most * ts) / 1.6 / la);
        a = vScale(d, 1.6 / ts);
        want[TUCK] = 1;
      }

      const f = vecUnitScale(this.velMps);
      const flat = vecOff(a, f);
      const side = vecUnitScale([-f[1], f[0], 0]);
      const lat = clamp(vDot(flat, side), -1.6 * g, 1.6 * g);
      const vert = g + (a[2] - side[2] * vDot(a, side));
      want[ROLL] = -datan2(lat, Math.max(vert, 0.35 * g));
      const thrust = vDot(a, f) + g * f[2] + g * flierSinkSlope(k) * (0.55 * (sp / vc) ** 2 + 0.45 * (vc / Math.max(sp, 0.35 * vc)) ** 2);
      const lift = Math.sqrt(vert * vert + lat * lat) / g;
      this.load += (lift - this.load) * (1 - dexp((-dt * 9) / ts));

      if (act.kind !== 'land') {
        const slowp = smoothStep(0.95 * vc, 0.35 * vc, sp);
        const need = thrust / (g * 0.16) + 1.1 * slowp;
        let p = clamp(need, 0, 1.45);
        if (p < 0.3 && k.glide > 0.2) p = 0; else p = Math.max(p, 0.55);
        const steady = vLen(a) < 0.35 * g && sp > 0.8 * vc;
        const per = 2.6 * ts * (1 + k.glide);
        const c = frac(((this.tick * dt) / per) * (0.9 + 0.2 * splitMixChance(this.seed, 6n)) + splitMixChance(this.seed, 5n));
        const rest = k.bounds ? 0.45 : 0.55 * k.glide;
        if (steady && c > 1 - rest) {
          p = 0;
          if (k.bounds) {
            want[OPEN] = 0.08;
            a = vSub(a, vScale(AXIS_Z, 0.75 * g));
          }
        } else if (steady && k.bounds) {
          a = vAdd(a, AXIS_Z, (0.62 * g * rest) / (1 - rest));
          p = 1.1;
        }
        want[POWER] = p;
        if (!(k.bounds && p === 0 && steady)) want[OPEN] = 1;
        want[PITCH] = dasin(clamp(f[2], -1, 1)) * (act.kind === 'hover' ? 1 : 0.6) + 0.05 + slowp * (act.kind === 'hover' ? 0.85 : 0.22);
        want[FAN] = 0.08 + 0.8 * slowp + (0.3 * Math.abs(lat)) / g;
      }
      if (vLen(vecFlat(this.velMps)) > 0.25) {
        const y = datan2(this.velMps[1], this.velMps[0]);
        this.yawRad += wrapRad(y - this.yawRad) * (1 - dexp((-dt * 8) / ts));
      }
    }

    this.velMps = vAdd(this.velMps, a, dt);
    this.posM = vAdd(this.posM, this.velMps, dt);
    if (this.on && act.kind === 'stand' && this.restZS > 1.5 * ts) {
      this.velMps = [0, 0, 0];
      this.posM[2] = this.footZM + k.legM;
    }

    for (let i = 0; i < 8; i++) {
      const w = i === ROLL ? 9 / ts : i === OPEN ? 16 / ts : i === POWER ? 10 / ts : i === CROUCH ? 24 / ts : fast;
      const st = { value: this.st[i]![0], velocity: this.st[i]![1] };
      springStepScalar(st, want[i]!, w, 0.88, dt);
      this.st[i] = [st.value, st.velocity];
    }

    const pw = this.st[POWER]![0];
    const quick = mix(1, 1.22, smoothStep(1, 1.45, pw));
    this.phase += hz * quick * beat * smoothStep(0, 0.25, pw + (this.on ? 0.3 : 0)) * dt;
    const push = this.wingPush(this.phase, pw);
    this.tip.step([0, 0, -push * TAU * TAU * (2.6 * hz) ** 2 * 0.5 * k.spanM * k.soft], 2.6 * hz, 0.3);
    this.tick += 1;
  }

  private wingPush(ph: number, power: number): number {
    const s = dsin(TAU * ph);
    const q = clamp(power, 0, 1.45);
    if (this.on) return 0.15 * q * Math.max(s, 0);
    return this.load * (1 - 0.75 * Math.min(q, 1)) + 2 * this.load * q * (0.55 * dpow(Math.max(s, 0), 0.8) + 0.05);
  }

  frame(timeS: number): FlierPose {
    const s = clamp(timeS * MOTION_STEP_HZ - (this.tick - 1), 0, 1);
    const q = (i: number) => hermiteScalar(this.st0[i]![0], this.st0[i]![1], this.st[i]![0], this.st[i]![1], MOTION_STEP_DT, s);
    const p = hermiteVec3(this.prevPosM, this.prevVelMps, this.posM, this.velMps, MOTION_STEP_DT, s);
    const ph = mix(this.phase0, this.phase, s);
    const k = this.spec;
    const pw = Math.max(q(POWER), 0);
    const hz = flierBeatHz(k, this.air);
    const a = TAU * ph;
    const heave = this.on ? 0 : ((this.air.gravityMps2 * 0.9 * Math.min(pw, 1)) / (TAU * hz) ** 2) * -dsin(a);
    const half = 0.5 * flierStrokeRad(k) * Math.min(pw, 1.45);
    const rise = Math.max(-dsin(a), 0);
    const fall = Math.max(dsin(a), 0);
    const open = q(OPEN);
    const slow = smoothStep(0.95, 1.4, pw);
    const ar = (k.spanM * k.spanM) / k.areaM2;
    const fold = (0.45 - 0.22 * smoothStep(8, 14, ar)) * Math.min(pw, 1) * (k.skin ? 0.8 : 1);
    const bend = this.tip.at(s)[2] / (0.5 * k.spanM);
    const load = this.wingPush(ph, pw);
    const roll = q(ROLL);

    const wingOf = (side: number): WingArticulation => {
      const dr = clamp(this.st[ROLL]![1] * 0.05, -0.25, 0.25) * side;
      return {
        upRad: 0.1 + (0.04 + half * dcos(a) * 0.95) + dr,
        handRad: pw * (0.38 * dcos(a - 0.9) - 0.1) - 0.03,
        twistRad: pw * (0.24 * fall - 0.2 * rise) + 0.02 - 0.45 * slow * Math.max(fall, 0.3) + dr * 0.6,
        sweepRad: 0.05 + 0.26 * pw * rise - 0.2 * pw * fall * (0.4 + 0.6 * slow) + 0.3 * Math.max(1 - open, 0),
        open: clamp(open * (1 - fold * dpow(rise, 0.8)), 0, 1),
        bend,
        belly: k.skin ? 0.04 + 0.07 * Math.min(load, 2.5) : 0.02 + 0.015 * Math.min(load, 3),
      };
    };

    const pitch = q(PITCH) + 0.05 * pw * dsin(a - 0.6);
    const axes = basisEuler(this.yawRad, pitch, roll);
    const calm = this.on && this.restZS >= 0 ? 1 - smoothStep(0, 0.25, q(CROUCH)) : 0;
    const [gy, gp] = gazeAnglesRadAt(timeS, 1.1 * this.timeScale(), 0.75, this.seed);
    const br = calm * breathWaveAt(timeS * breathRateHz(k.massKg, 0), this.seed);
    const look = basisEuler(
      this.yawRad + calm * gy,
      calm * gp + (this.on ? 0 : 0.5 * clamp(vecUnitScale(this.velMps)[2], -0.6, 0.6)),
      0.25 * roll,
    );
    const head: Basis3 = [basisBack(axes, look[0]), basisBack(axes, look[1]), basisBack(axes, look[2])];
    return {
      posM: vAdd(p, AXIS_Z, heave - q(CROUCH) * 0.55 * k.legM * (this.on ? 1 : 0)),
      velMps: [this.velMps[0], this.velMps[1], this.velMps[2]],
      axes,
      wing: [wingOf(1), wingOf(-1)],
      tailRad: -(0.1 + 0.15 * q(REACH)) * q(FAN) + 0.1 * pw * dsin(a - 1.2),
      fan: clamp(q(FAN), 0, 1),
      tuck: clamp(q(TUCK), 0, 1),
      reach: clamp(q(REACH), 0, 1),
      crouch: q(CROUCH),
      head,
      phase: ph,
      power: pw,
      load,
      down: this.on,
      breath: br,
    };
  }
}
