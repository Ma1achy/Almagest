import {
  clamp,
  dpow,
  hermiteVec3,
  mix,
  smoothStep,
  vAdd,
  vDot,
  vLen,
  vScale,
  vSub,
  type Vec3,
} from '../../../makers/shared/motion/det';
import {
  AXIS_Z,
  ZERO_VEC,
  splitMixChance,
  splitMixWander,
  toU64,
  vecOff,
  vecUnitScale,
  type MutableVec3,
} from './spring';

// source: rosse_motion group.rs SLOW = 1/30 s collective step.
export const GROUP_STEP_DT = 1 / 30;

export interface GroupRule {
  readonly lenM: number;
  readonly gapLengths: number;
  readonly speedMps: number;
  readonly fastMps: number;
  readonly turnRadPerS: number;
  readonly flat: number;
  readonly fearM: number;
}

export interface GroupMember {
  p: MutableVec3;
  v: MutableVec3;
  p0: MutableVec3;
  v0: MutableVec3;
  a: MutableVec3;
  alarm: number;
  phase: number;
  phase0: number;
  kick: number;
  kick0: number;
}

export interface GroupSample {
  readonly posM: MutableVec3;
  readonly velMps: MutableVec3;
  readonly accelMps2: MutableVec3;
  readonly phase: number;
  readonly kick: number;
  readonly alarm: number;
}

export interface GroupHunter {
  readonly posM: Vec3;
  readonly velMps: Vec3;
}

// source: Ballerini et al. (2008) 7-nearest topological interaction, Bainbridge (1958) 0.7L stride; rosse_motion group.rs.
export class GroupDynamics {
  readonly rule: GroupRule;
  readonly members: GroupMember[];
  readonly seed: bigint;
  tick = 0;

  constructor(rule: GroupRule, count: number, midM: Vec3, wayDir: Vec3, seed: number | bigint) {
    this.rule = rule;
    this.seed = toU64(seed);
    const g = rule.lenM * rule.gapLengths;
    const rad = g * dpow((count * 0.24) / rule.flat, 1 / 3);
    const members: GroupMember[] = [];
    let i = 0n;
    const vInit = vScale(vecUnitScale(wayDir), rule.speedMps);
    while (members.length < count) {
      const q: MutableVec3 = [
        splitMixChance(this.seed, 4n * i) * 2 - 1,
        splitMixChance(this.seed, 4n * i + 1n) * 2 - 1,
        splitMixChance(this.seed, 4n * i + 2n) * 2 - 1,
      ];
      i += 1n;
      if (vLen(q) > 1) continue;
      const k = BigInt(members.length);
      const p: MutableVec3 = [
        midM[0] + q[0] * rad * 1.35,
        midM[1] + q[1] * rad,
        midM[2] + q[2] * rad * rule.flat,
      ];
      const ph = splitMixChance(this.seed ^ 1n, k);
      members.push({
        p: [p[0], p[1], p[2]],
        v: [vInit[0], vInit[1], vInit[2]],
        p0: [p[0], p[1], p[2]],
        v0: [vInit[0], vInit[1], vInit[2]],
        a: [0, 0, 0],
        alarm: 0,
        phase: ph,
        phase0: ph,
        kick: 1,
        kick0: 1,
      });
    }
    this.members = members;
    for (let step = 0; step < 60; step++) {
      this.step(() => wayDir, [], () => ZERO_VEC);
    }
    this.tick = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const o of this.members) {
      cx += o.p[0];
      cy += o.p[1];
      cz += o.p[2];
    }
    const inv = 1 / Math.max(count, 1);
    const dx = midM[0] - cx * inv;
    const dy = midM[1] - cy * inv;
    const dz = midM[2] - cz * inv;
    for (const o of this.members) {
      o.p[0] += dx; o.p[1] += dy; o.p[2] += dz;
      o.p0[0] += dx; o.p0[1] += dy; o.p0[2] += dz;
    }
  }

  private nearestSeven(): Int32Array {
    const nAll = this.members.length;
    const invC = 1 / (this.rule.lenM * this.rule.gapLengths * 1.6);
    const buckets = new Map<number, number[]>();
    const kxArr = new Int32Array(nAll);
    const kyArr = new Int32Array(nAll);
    const kzArr = new Int32Array(nAll);
    for (let i = 0; i < nAll; i++) {
      const p = this.members[i]!.p;
      const kx = Math.floor(p[0] * invC);
      const ky = Math.floor(p[1] * invC);
      const kz = Math.floor(p[2] * invC);
      kxArr[i] = kx;
      kyArr[i] = ky;
      kzArr[i] = kz;
      const key = (kx + 32768) + (ky + 32768) * 65536 + (kz + 32768) * 4294967296;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(i);
    }
    const out = new Int32Array(nAll * 7).fill(-1);
    const bestD = new Float64Array(7);
    const bestJ = new Int32Array(7);
    for (let i = 0; i < nAll; i++) {
      const op = this.members[i]!.p;
      const ox = op[0];
      const oy = op[1];
      const oz = op[2];
      const kx = kxArr[i]!;
      const ky = kyArr[i]!;
      const kz = kzArr[i]!;
      let count = 0;
      for (let x = -1; x <= 1; x++) {
        const bx = kx + x + 32768;
        for (let y = -1; y <= 1; y++) {
          const bxy = bx + (ky + y + 32768) * 65536;
          for (let z = -1; z <= 1; z++) {
            const list = buckets.get(bxy + (kz + z + 32768) * 4294967296);
            if (!list) continue;
            for (let li = 0; li < list.length; li++) {
              const j = list[li]!;
              if (j === i) continue;
              const qp = this.members[j]!.p;
              const dx = qp[0] - ox;
              const dy = qp[1] - oy;
              const dz = qp[2] - oz;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (count < 7 || d2 < bestD[6]!) {
                let pos = count < 7 ? count++ : 6;
                while (pos > 0 && d2 < bestD[pos - 1]!) {
                  bestD[pos] = bestD[pos - 1]!;
                  bestJ[pos] = bestJ[pos - 1]!;
                  pos--;
                }
                bestD[pos] = d2;
                bestJ[pos] = j;
              }
            }
          }
        }
      }
      const base = i * 7;
      for (let k = 0; k < count; k++) out[base + k] = bestJ[k]!;
    }
    return out;
  }

  step(
    wayAt: (posM: Vec3) => Vec3,
    hunters: readonly GroupHunter[],
    keepAt: (posM: Vec3) => Vec3,
  ): void {
    const near = this.nearestSeven();
    const r = this.rule;
    const g = r.lenM * r.gapLengths;
    const t = this.tick * GROUP_STEP_DT;
    const old = this.members.map(m => ({
      p: [m.p[0], m.p[1], m.p[2]] as MutableVec3,
      v: [m.v[0], m.v[1], m.v[2]] as MutableVec3,
      a: [m.a[0], m.a[1], m.a[2]] as MutableVec3,
      alarm: m.alarm,
      phase: m.phase,
      kick: m.kick,
    }));
    const nAll = old.length;
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (const o of old) {
      mx += o.p[0]; my += o.p[1]; mz += o.p[2];
    }
    const mid: MutableVec3 = [mx / nAll, my / nAll, mz / nAll];
    const big = g * dpow(nAll, 1 / 3) * 0.75;

    for (let i = 0; i < nAll; i++) {
      const me = old[i]!;
      const o = this.members[i]!;
      const f = vecUnitScale(me.v);
      let offX = 0; let offY = 0; let offZ = 0;
      let withX = 0; let withY = 0; let withZ = 0;
      let toX = 0; let toY = 0; let toZ = 0;
      let n = 0;
      let heard = 0;
      const slotBase = i * 7;
      for (let s = 0; s < 7; s++) {
        const j = near[slotBase + s]!;
        if (j < 0) continue;
        const q = old[j]!;
        const dx = q.p[0] - me.p[0];
        const dy = q.p[1] - me.p[1];
        const dz = q.p[2] - me.p[2];
        const l = Math.max(Math.hypot(dx, dy, dz), 1e-6);
        const ex = dx / l; const ey = dy / l; const ez = dz / l;
        const gap = g * (1 + 0.25 * Math.abs(ex * f[0] + ey * f[1] + ez * f[2]));
        if (l < gap) {
          const push = Math.min(gap / l - 1, 4);
          offX -= ex * push; offY -= ey * push; offZ -= ez * push;
        } else {
          const pull = Math.min(l / gap - 1, 1.5);
          toX += ex * pull; toY += ey * pull; toZ += ez * pull;
        }
        withX += q.v[0]; withY += q.v[1]; withZ += q.v[2];
        n += 1;
        if (q.alarm > heard) heard = q.alarm;
      }

      const k = 1 / Math.max(n, 1);
      const bi = BigInt(i);
      const own: MutableVec3 = [
        splitMixWander(t * 0.5, this.seed ^ (bi * 7n + 1n)),
        splitMixWander(t * 0.5, this.seed ^ (bi * 7n + 2n)),
        0.6 * splitMixWander(t * 0.5, this.seed ^ (bi * 7n + 3n)),
      ];
      const want = vScale(vecUnitScale(wayAt(me.p)), r.speedMps);
      const toMid = vSub(mid, me.p);
      const lMid = vLen(toMid) / big;
      const pullMid = vScale(vecUnitScale(toMid), r.speedMps * (0.18 * lMid + 2.2 * Math.min(Math.max(lMid - 1, 0), 2)) * (1 - me.alarm));
      const keep = keepAt(me.p);
      const alignScale = n > 0 ? 1.6 : 0;
      let a: MutableVec3 = [
        offX * (5 * k * r.speedMps) + toX * (2.2 * k * r.speedMps) + (withX * k - me.v[0]) * alignScale + (want[0] - me.v[0]) * 0.55 + own[0] * (0.8 * r.speedMps) + pullMid[0] + keep[0],
        offY * (5 * k * r.speedMps) + toY * (2.2 * k * r.speedMps) + (withY * k - me.v[1]) * alignScale + (want[1] - me.v[1]) * 0.55 + own[1] * (0.8 * r.speedMps) + pullMid[1] + keep[1],
        offZ * (5 * k * r.speedMps) + toZ * (2.2 * k * r.speedMps) + (withZ * k - me.v[2]) * alignScale + (want[2] - me.v[2]) * 0.55 + own[2] * (0.8 * r.speedMps) + pullMid[2] + keep[2] - me.v[2] * 0.8,
      ];

      let fright = 0;
      for (const h of hunters) {
        const d = vSub(me.p, h.posM);
        const l = vLen(d);
        if (l < r.fearM * 1.6) {
          const s = clamp(1 - l / r.fearM, 0, 1);
          const hd = vecUnitScale(h.velMps);
          const outDir = vecUnitScale(vecOff(d, hd));
          const past = smoothStep(-0.3 * r.fearM, 0.4 * r.fearM, -vDot(d, hd));
          const dUnit = vecUnitScale(d);
          const flee = vecUnitScale([
            outDir[0] + dUnit[0] * 0.6 + hd[0] * (0.5 * (1 - past) - 0.9 * past),
            outDir[1] + dUnit[1] * 0.6 + hd[1] * (0.5 * (1 - past) - 0.9 * past),
            outDir[2] + dUnit[2] * 0.6 + hd[2] * (0.5 * (1 - past) - 0.9 * past),
          ]);
          const mag = (dpow(s, 0.7) * 14 * r.fastMps) / (0.6 + s);
          a = vAdd(a, flee, mag);
          if (s * 1.6 > fright) fright = s * 1.6;
        }
      }

      o.alarm = clamp(
        Math.max(me.alarm - GROUP_STEP_DT * 1.4, Math.min(fright, 1), heard > me.alarm + 0.12 ? heard - 0.1 : 0),
        0,
        1,
      );
      const vmax = mix(1.35 * r.speedMps, r.fastMps, o.alarm);
      if (o.alarm > 0.3) a = vAdd(a, f, r.fastMps * 1.2 * o.alarm);

      const most = mix(4 * r.speedMps, 9 * r.fastMps, o.alarm);
      const la = vLen(a);
      if (la > most) a = vScale(a, most / la);
      const along = vScale(f, vDot(a, f));
      let side = vSub(a, along);
      const sl = vLen(side);
      const st = r.turnRadPerS * vLen(me.v) * (1 + 3 * o.alarm);
      if (sl > st) side = vScale(side, st / sl);
      const smoothedA = vAdd(o.a, vSub(vAdd(along, side), o.a), 0.45);

      let v = vAdd(me.v, smoothedA, GROUP_STEP_DT);
      const sv = vLen(v);
      v = vScale(v, clamp(sv, 0.45 * r.speedMps, vmax) / Math.max(sv, 1e-9));
      const e = vecUnitScale(v);
      const tilt = 0.75;
      if (Math.abs(e[2]) > tilt) {
        const vl = vLen(v);
        v = vScale(vecUnitScale([e[0], e[1], tilt * (e[2] >= 0 ? 1 : -1)]), vl);
      }

      o.p0 = [me.p[0], me.p[1], me.p[2]];
      o.v0 = [me.v[0], me.v[1], me.v[2]];
      o.v = v;
      o.p = vAdd(me.p, vAdd(me.v, v), 0.5 * GROUP_STEP_DT);
      o.a = vScale(vSub(v, me.v), 1 / GROUP_STEP_DT);
      o.phase0 = me.phase;
      o.kick0 = me.kick;

      const gain = vDot(o.a, e) / (3 * r.speedMps);
      const wantKick = clamp(1 + gain, 0.12, 1.9);
      o.kick = me.kick + (wantKick - me.kick) * 0.25;
      const slotRand = splitMixChance(this.seed ^ bi, toU64(Math.floor(t * 0.7 + splitMixChance(this.seed, bi + 900n))));
      const rest = slotRand < 0.28 && o.alarm < 0.1 ? 0.25 : 1;
      o.kick *= mix(1, rest, 0.12);
      o.phase = me.phase + GROUP_STEP_DT * (vLen(v) / (0.7 * r.lenM)) * (0.75 + 0.25 * o.kick);
    }
    this.tick += 1;
  }

  timeS(): number {
    return this.tick * GROUP_STEP_DT;
  }

  at(index: number, timeS: number): GroupSample {
    const s = clamp(timeS / GROUP_STEP_DT - (this.tick - 1), 0, 1);
    const o = this.members[index]!;
    const h = GROUP_STEP_DT;
    const posM = hermiteVec3(o.p0, o.v0, o.p, o.v, h, s);
    const c0 = (6 * (s * s - s)) / h;
    const c1 = 3 * s * s - 4 * s + 1;
    const c2 = 3 * s * s - 2 * s;
    const velMps: MutableVec3 = [
      (o.p0[0] - o.p[0]) * c0 + o.v0[0] * c1 + o.v[0] * c2,
      (o.p0[1] - o.p[1]) * c0 + o.v0[1] * c1 + o.v[1] * c2,
      (o.p0[2] - o.p[2]) * c0 + o.v0[2] * c1 + o.v[2] * c2,
    ];
    return {
      posM,
      velMps,
      accelMps2: [o.a[0], o.a[1], o.a[2]],
      phase: mix(o.phase0, o.phase, s),
      kick: mix(o.kick0, o.kick, s),
      alarm: o.alarm,
    };
  }
}

export { AXIS_Z };
