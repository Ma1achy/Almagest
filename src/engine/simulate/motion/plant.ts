import {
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
  frac,
  smoothStep,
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
  basisAbout,
  basisApply,
  basisThen,
  splitMixChance,
  splitMixHash64,
  splitMixWander,
  toU64,
  turnVec,
  vecFlat,
  vecUnitScale,
  type Basis3,
  type MutableVec3,
} from './spring';

export interface WindWaveItem {
  readonly k: MutableVec3;
  readonly omegaRadPerS: number;
  readonly amp: MutableVec3;
  readonly phaseRad: number;
}

// source: damped harmonic oscillator transfer function matching rosse_motion wind.rs answer.
export function springResponseLaw(omegaRadPerS: number, naturalHz: number, dampingRatio: number): readonly [gain: number, delayRad: number] {
  const r = omegaRadPerS / (TAU * naturalHz);
  const a = 1 - r * r;
  const b = 2 * dampingRatio * r;
  return [1 / Math.sqrt(a * a + b * b), datan2(b, a)];
}

function boundaryLift(zM: number): number {
  return clamp(dlog(Math.max(zM, 0.05) / 0.05) / dlog(10 / 0.05), 0.05, 1.6);
}

// source: Kaimal (1972) + Raupach (1996) 26-wave spectrum; rosse_motion wind.rs Wind (exact causal lag +d).
export class WindWaveField {
  readonly meanMps: MutableVec3;
  readonly waves: readonly WindWaveItem[];
  readonly rough: number;

  constructor(speedMps: number, yawRad: number, rough: number, tallM: number, seed: number | bigint) {
    const s64 = toU64(seed);
    const d: MutableVec3 = [dcos(yawRad), dsin(yawRad), 0];
    const sideDir: MutableVec3 = [-d[1], d[0], 0];
    const n = 26;
    const uc = Math.max(speedMps, 0.3);
    const top = 400;
    const low = Math.max(2.2 * tallM, 1.2);
    const raw: { k: MutableVec3; w: number; a: MutableVec3; ph: number }[] = [];
    let sum = 0;

    for (let i = 0; i < n; i++) {
      const bi = BigInt(i);
      const u = (i + 0.15 + 0.7 * splitMixChance(s64, bi)) / n;
      const l = top * dpow(low / top, u);
      const q = 10 / l;
      let e = q / dpow(1 + 33 * q, 5 / 3);
      const roll = (dlog(l / (4 * Math.max(tallM, 0.1))) / 0.6) ** 2;
      e += 0.03 * dexp(-roll);
      const amp = Math.sqrt(e);
      sum += 0.5 * amp * amp;
      const skew = 0.55 * (2 * splitMixChance(s64, 100n + bi) - 1) * (1 + 0.5 * u);
      const dir = turnVec(d, AXIS_Z, skew);
      const k = vScale(dir, TAU / l);
      const own = ((0.1 * TAU * uc) / l) * (2 * splitMixChance(s64, 200n + bi) - 1);
      const w = (TAU / l) * uc * 1.25 + own;
      const side = 0.45 * (2 * splitMixChance(s64, 300n + bi) - 1);
      raw.push({
        k,
        w,
        a: vAdd(vScale(d, amp), sideDir, amp * side),
        ph: TAU * splitMixChance(s64, 400n + bi),
      });
    }

    const g = (rough * speedMps) / Math.sqrt(sum);
    this.waves = raw.map(rw => ({ k: rw.k, omegaRadPerS: rw.w, amp: vScale(rw.a, g), phaseRad: rw.ph }));
    this.meanMps = vScale(d, speedMps);
    this.rough = rough;
  }

  at(posM: Vec3, heightM: number, timeS: number): MutableVec3 {
    let vx = 0;
    let vy = 0;
    let vz = 0;
    for (const q of this.waves) {
      const c = dcos(vDot(q.k, posM) - q.omegaRadPerS * timeS + q.phaseRad);
      vx += q.amp[0] * c;
      vy += q.amp[1] * c;
      vz += q.amp[2] * c;
    }
    const lift = boundaryLift(heightM);
    return [(this.meanMps[0] + vx) * lift, (this.meanMps[1] + vy) * lift, (this.meanMps[2] + vz) * lift];
  }

  felt(posM: Vec3, timeS: number, naturalHz: number, dampingRatio: number): MutableVec3 {
    let vx = 0;
    let vy = 0;
    let vz = 0;
    for (const q of this.waves) {
      const [gain, delay] = springResponseLaw(q.omegaRadPerS, naturalHz, dampingRatio);
      const c = gain * dcos(vDot(q.k, posM) - q.omegaRadPerS * timeS + q.phaseRad + delay);
      vx += q.amp[0] * c;
      vy += q.amp[1] * c;
      vz += q.amp[2] * c;
    }
    return [this.meanMps[0] + vx, this.meanMps[1] + vy, this.meanMps[2] + vz];
  }

  carried(posM: Vec3, t0S: number, t1S: number, share: number): MutableVec3 {
    let d = vScale(this.meanMps, (t1S - t0S) * share);
    const c = vScale(this.meanMps, share);
    for (const q of this.waves) {
      const w = vDot(q.k, c) - q.omegaRadPerS;
      const a = vDot(q.k, posM) + q.phaseRad - q.omegaRadPerS * t0S;
      const step = Math.abs(w) < 1e-6 ? dcos(a) * (t1S - t0S) : (dsin(a + w * (t1S - t0S)) - dsin(a)) / w;
      d = vAdd(d, q.amp, share * step);
    }
    return d;
  }

  static push(velMps: Vec3): MutableVec3 {
    const s = vLen(velMps);
    return vScale(velMps, s / (1 + s / 14));
  }
}

// source: Moore & Maguire (2004); rosse_motion plant.rs sway_hz & limb_hz.
export function treeSwayHzLaw(diameterM: number, heightM: number): number {
  return 0.095 + (3.44 * (100 * diameterM)) / (heightM * heightM);
}

export function limbBeatHz(trunkHz: number, diameterM: number, heightM: number, radiusM: number, lengthM: number): number {
  return clamp(trunkHz * ((2 * radiusM) / diameterM) * (heightM / Math.max(lengthM, 0.2)) ** 2 * 0.32, 1.35 * trunkHz, 9);
}

export interface TreeRod {
  readonly a: MutableVec3;
  readonly b: MutableVec3;
  readonly radiusM: number;
  readonly parent: number;
  readonly order: number;
}

export interface TreeMode {
  readonly hz: number;
  readonly damp: number;
  readonly soft: number;
  readonly at: MutableVec3;
  readonly lenM: number;
  readonly firstRod: number;
}

export interface PosedRod {
  readonly a: MutableVec3;
  readonly b: MutableVec3;
  readonly rot: Basis3;
}

// source: Spatz (2007), Theckes (2011) modal branching tree; rosse_motion plant.rs Tree.
export class SwayTree {
  readonly rods: readonly TreeRod[];
  readonly modes: readonly TreeMode[];
  readonly rodMode: readonly (readonly [modeIdx: number, share: number])[];
  readonly trunkHz: number;
  readonly leafy: number;

  constructor(rods: readonly TreeRod[], leafy: number) {
    this.rods = rods;
    this.leafy = leafy;
    let h = 0;
    let maxR = 0;
    for (const r of rods) {
      if (r.b[2] > h) h = r.b[2];
      if (r.radiusM > maxR) maxR = r.radiusM;
    }
    const d = maxR * 2;
    const hz = treeSwayHzLaw(d, h) / (1 + 0.8 * leafy);
    this.trunkHz = hz;
    const n = rods.length;
    const modes: TreeMode[] = [{ hz, damp: 0.08, soft: 0.0028 * leafy, at: [0, 0, 0], lenM: h, firstRod: 0 }];
    const out = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      const l = vLen(vSub(rods[i]!.b, rods[i]!.a));
      out[i] = out[i]! + l;
      const u = rods[i]!.parent;
      if (u >= 0 && out[u]! < out[i]!) out[u] = out[i]!;
    }
    const rodMode: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const q = rods[i]!;
      const l = vLen(vSub(q.b, q.a));
      const same = q.parent >= 0 && rods[q.parent]!.order === q.order;
      let m: number;
      if (q.order === 0) m = 0;
      else if (same) m = rodMode[q.parent]![0];
      else {
        const lenM = Math.max(out[i]!, 0.1);
        const f = limbBeatHz(hz, d, h, q.radiusM, lenM);
        modes.push({
          hz: f,
          damp: Math.min(0.1 + 0.05 * q.order, 0.24),
          soft: 0.003 * leafy * Math.min(dpow(lenM / 1.5, 0.3), 1.5),
          at: [q.a[0], q.a[1], q.a[2]],
          lenM,
          firstRod: i,
        });
        m = modes.length - 1;
      }
      rodMode.push([m, l / modes[m]!.lenM]);
    }
    this.modes = modes;
    this.rodMode = rodMode;
  }

  poseAt(wind: WindWaveField, placeM: Vec3, timeS: number): PosedRod[] {
    const mean = WindWaveField.push(wind.meanMps);
    const bent: MutableVec3[] = this.modes.map(m => {
      const f = wind.felt(vAdd(placeM, vecFlat(m.at)), timeS, m.hz, m.damp);
      let p = WindWaveField.push(f);
      if (m.firstRod !== 0) p = vSub(p, vScale(mean, 0.35));
      return [-p[1] * m.soft, p[0] * m.soft, 0];
    });
    const out: PosedRod[] = [];
    for (let i = 0; i < this.rods.length; i++) {
      const q = this.rods[i]!;
      let a: MutableVec3;
      let r0: Basis3;
      if (q.parent < 0) {
        a = [q.a[0], q.a[1], q.a[2]];
        r0 = IDENTITY_BASIS;
      } else {
        const u = out[q.parent]!;
        a = vAdd(u.b, basisApply(u.rot, vSub(q.a, this.rods[q.parent]!.b)));
        r0 = u.rot;
      }
      const [m, s] = this.rodMode[i]!;
      let k = vScale(bent[m]!, s);
      if (q.order > 0) {
        const g = this.modes[m]!;
        const d = vecUnitScale(vSub(q.b, q.a));
        const nod = wind.felt(vAdd(placeM, g.at), timeS + 3.7, g.hz * 0.83, g.damp);
        k = vAdd(k, vCross(d, AXIS_Z), vDot(vSub(nod, wind.meanMps), d) * 0.03 * this.leafy * s);
      }
      const l = vLen(k);
      const rot = l > 1e-9 ? basisThen(basisAbout(vScale(k, 1 / l), Math.min(l, 0.6)), r0) : r0;
      out.push({ a, b: vAdd(a, basisApply(rot, vSub(q.b, q.a))), rot });
    }
    return out;
  }
}

// source: Tadrist (2018) 3-6 Hz leaf flutter; rosse_motion plant.rs leaf.
export function leafFlutterLaw(wind: WindWaveField, placeM: Vec3, timeS: number, seed: number | bigint): readonly [rollRad: number, pitchRad: number] {
  const s64 = toU64(seed);
  const hz = 3 + 3 * splitMixChance(s64, 1n);
  const v = vLen(wind.at(placeM, 8, timeS));
  const on = smoothStep(0.6, 3.2, v);
  const own = 0.35 + 0.65 * (0.5 + 0.5 * splitMixWander(timeS * 0.8, s64 ^ 3n));
  const a = on * own * Math.min(0.1 + 0.05 * v, 0.55);
  const p = TAU * (hz * timeS + splitMixChance(s64, 2n)) + 1.3 * splitMixWander(timeS * 1.1, s64 ^ 4n);
  return [a * dsin(p), 0.6 * a * dsin(p * 0.71 + 1)];
}

// source: rosse_motion plant.rs blade & arc — length-preserving wind-bent grass stem.
export function grassBladeLean(wind: WindWaveField, posM: Vec3, timeS: number, heightM: number, stiff: number, seed: number | bigint): MutableVec3 {
  const s64 = toU64(seed);
  const hz = clamp((1.6 / dpow(Math.max(heightM, 0.05), 0.75)) * Math.sqrt(stiff), 0.8, 9);
  const f = wind.felt(posM, timeS, hz, 0.16);
  const q = vScale(WindWaveField.push(f), (0.01 * dpow(Math.max(heightM, 0.08), 0.35)) / stiff);
  const s = vLen(q);
  const v = vLen(wind.at(posM, 1, timeS));
  const tr = (0.03 * smoothStep(0.8, 5, v)) / Math.sqrt(stiff);
  const r = TAU * hz * 1.9;
  const ph = TAU * splitMixChance(s64, 8n);
  const scale = (0.93 * dtanh(s)) / Math.max(s, 1e-9);
  return [
    q[0] * scale + dsin(r * timeS + ph) * tr,
    q[1] * scale + dsin(r * 0.87 * timeS + 2 * ph) * tr,
    q[2] * scale,
  ];
}

export function stemArcPoint(lean: Vec3, heightM: number, share: number): MutableVec3 {
  const rawLen = vLen(lean);
  const l = Math.min(rawLen, 0.97);
  if (l < 1e-6) return [0, 0, share * heightM];
  const a = 1.35 * l + 0.55 * l * l * l * l;
  const th = a * share;
  const k = heightM / a;
  const inv = 1 / rawLen;
  const horiz = k * (1 - dcos(th));
  return [lean[0] * inv * horiz, lean[1] * inv * horiz, k * dsin(th)];
}

// source: rosse_motion plant.rs Surge — bed swell groups and underwater weed motion.
export class WaterSurge {
  readonly currentMps: MutableVec3;
  readonly dir: MutableVec3;
  readonly speedMps: number;
  readonly periodS: number;
  readonly waveLengthM: number;
  readonly seed: bigint;

  constructor(currentMps: Vec3, dir: Vec3, speedMps: number, periodS: number, waveLengthM: number, seed: number | bigint) {
    this.currentMps = [currentMps[0], currentMps[1], currentMps[2]];
    this.dir = vecUnitScale(dir);
    this.speedMps = speedMps;
    this.periodS = periodS;
    this.waveLengthM = waveLengthM;
    this.seed = toU64(seed);
  }

  private parts(): readonly (readonly [amp: number, omega: number, k: number])[] {
    const w = TAU / this.periodS;
    const k = TAU / this.waveLengthM;
    const defs: readonly (readonly [number, number, number])[] = [
      [1, w, 0], [0.55, w * 1.09, 1], [0.4, w * 0.88, 2], [0.22, w * 1.9, 3],
    ];
    return defs.map(([a, w1, idx]) => [a * this.speedMps * 0.6, w1, k * (w1 / w) ** 2 + idx * 1e-9]);
  }

  at(posM: Vec3, timeS: number): MutableVec3 {
    let v: MutableVec3 = [this.currentMps[0], this.currentMps[1], this.currentMps[2]];
    const parts = this.parts();
    const along = vDot(this.dir, posM);
    for (let i = 0; i < parts.length; i++) {
      const [a, w, k] = parts[i]!;
      v = vAdd(v, this.dir, a * dcos(w * timeS - k * along + TAU * splitMixChance(this.seed, BigInt(i))));
    }
    return v;
  }

  weedAt(posM: Vec3, timeS: number, heightM: number, share: number, floatPerS: number): MutableVec3 {
    const late = 0.35 * share * Math.sqrt(heightM);
    let v = vScale(this.currentMps, 1 / floatPerS);
    const parts = this.parts();
    const along = vDot(this.dir, posM);
    for (let i = 0; i < parts.length; i++) {
      const [a, w, k] = parts[i]!;
      const g = 1 / Math.sqrt(w * w + floatPerS * floatPerS);
      const d = datan(w / floatPerS);
      v = vAdd(v, this.dir, a * g * dcos(w * (timeS - late) - k * along + TAU * splitMixChance(this.seed, BigInt(i)) - d));
    }
    const x = vScale(v, dpow(share, 1.4));
    const m = 0.92 * heightM * share;
    const l = vLen(x);
    if (l < 1e-9) return [0, 0, 0];
    return vScale(x, (m * dtanh(l / Math.max(m, 1e-9))) / l);
  }
}

// source: Bernoulli hanging chain Bessel J0 zeros; rosse_motion plant.rs hang_hz & hang.
const HANG_ZEROS = [2.404826, 5.520078, 8.653728] as const;
const HANG_WEIGHTS = [1.6 / 1, -1.06 / 5.3, 0.85 / 13] as const;

export function hangModeHz(lengthM: number, gravityMps2: number, mode: 0 | 1 | 2): number {
  return (HANG_ZEROS[mode] / (2 * TAU)) * Math.sqrt(gravityMps2 / lengthM);
}

function besselJ0Exact(x: number): number {
  let s = 1;
  let t = 1;
  const q = (-x * x) / 4;
  for (let k = 1; k < 30; k++) {
    t *= q / (k * k);
    s += t;
  }
  return s;
}

export function hangStrandPoint(
  wind: WindWaveField,
  posM: Vec3,
  timeS: number,
  lengthM: number,
  gravityMps2: number,
  softPerMps2: number,
  share: number,
): MutableVec3 {
  const z = 1 - share;
  let x: MutableVec3 = [0, 0, 0];
  const base = vScale(WindWaveField.push(wind.meanMps), softPerMps2 * lengthM * share);
  for (let m = 0 as 0 | 1 | 2; m < 3; m = (m + 1) as 0 | 1 | 2) {
    const f = hangModeHz(lengthM, gravityMps2, m);
    const q = vSub(wind.felt(posM, timeS, f, 0.07 + 0.05 * m), wind.meanMps);
    const j = besselJ0Exact(HANG_ZEROS[m] * Math.sqrt(Math.max(z, 0)));
    x = vAdd(x, q, HANG_WEIGHTS[m] * j);
  }
  let horiz = vAdd(base, x, 2 * softPerMps2 * Math.max(vLen(wind.meanMps), 0.5) * lengthM * 0.6);
  const d = vLen(horiz);
  const top = 0.85 * lengthM * share;
  if (d > 1e-9) horiz = vScale(horiz, (top * dtanh(d / Math.max(top, 1e-9))) / d);
  const dz = Math.sqrt(Math.max((lengthM * share) ** 2 - vDot(horiz, horiz), 0));
  return [horiz[0], horiz[1], horiz[2] - dz];
}

export function farPlantLean(wind: WindWaveField, posM: Vec3, timeS: number, diameterM: number, heightM: number): MutableVec3 {
  return vScale(WindWaveField.push(wind.felt(posM, timeS, treeSwayHzLaw(diameterM, heightM), 0.08)), 0.0008);
}

export interface HazePieceAt {
  readonly posM: MutableVec3;
  readonly axes: Basis3;
  readonly velMps: MutableVec3;
  readonly show: number;
}

// source: rosse_motion loose.rs Haze — seamless eye-wrapped dust/snow/spores box.
export class AirHaze {
  readonly halfM: number;
  readonly fallMps: number;
  readonly lifeS: number;
  readonly lightShare: number;
  readonly seed: bigint;

  constructor(halfM: number, fallMps: number, lifeS: number, lightShare: number, seed: number | bigint) {
    this.halfM = halfM;
    this.fallMps = fallMps;
    this.lifeS = lifeS;
    this.lightShare = lightShare;
    this.seed = toU64(seed);
  }

  at(index: number | bigint, eyeM: Vec3, timeS: number, wind: WindWaveField): HazePieceAt {
    const bi = toU64(index);
    const off = splitMixChance(this.seed, bi * 5n);
    const k = Math.floor(timeS / this.lifeS + off);
    const a = frac(timeS / this.lifeS + off);
    const t0 = timeS - a * this.lifeS;
    const s = splitMixHash64(this.seed ^ bi, toU64(k));
    const b = 2 * this.halfM;
    const q: MutableVec3 = [splitMixChance(s, 1n) * b, splitMixChance(s, 2n) * b, splitMixChance(s, 3n) * b];
    const ownScale = 0.06 * Math.min(this.halfM, 1);
    const own: MutableVec3 = [
      splitMixWander(timeS * 0.7, s ^ 1n) * ownScale,
      splitMixWander(timeS * 0.7, s ^ 2n) * ownScale,
      splitMixWander(timeS * 0.6, s ^ 3n) * ownScale,
    ];
    const carried = wind.carried(q, t0, timeS, this.lightShare);
    const c: MutableVec3 = [
      q[0] + carried[0] + own[0],
      q[1] + carried[1] + own[1],
      q[2] + carried[2] - this.fallMps * (timeS - t0) + own[2],
    ];
    const wrap = (val: number, eye: number) => eye + (frac((val - eye) / b + 0.5) - 0.5) * b;
    const posM: MutableVec3 = [wrap(c[0], eyeM[0]), wrap(c[1], eyeM[1]), wrap(c[2], eyeM[2])];
    const edge = Math.max(Math.abs(posM[0] - eyeM[0]), Math.abs(posM[1] - eyeM[1]), Math.abs(posM[2] - eyeM[2])) / this.halfM;
    const spinAxis = vecUnitScale([splitMixChance(s, 5n) - 0.5, splitMixChance(s, 6n) - 0.5, 0.3]);
    const axes = basisAbout(spinAxis, 2 * timeS * (splitMixChance(s, 7n) - 0.5));
    const velMps = vSub(vScale(wind.at(posM, 8, timeS), this.lightShare), vScale(AXIS_Z, this.fallMps));
    const show = smoothStep(0, 0.15, a) * (1 - smoothStep(0.85, 1, a)) * (1 - smoothStep(0.88, 1, edge));
    return { posM, axes, velMps, show };
  }
}
