import { jointPositionM } from '../../../engine/render/motion/joint-position';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { Fault, Result } from '../../../../../src/core/result';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { viewByName } from '../../../../../src/engine/render/views/debug/views.dev';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { JOINT_WORDS } from '../../../../../src/engine/run/things/joints';
import { packBatchTasks, poseBatchOnProcessor, type BatchPoseTask } from '../../../../../src/engine/simulate/motion/poses/batch';
import { drawMotionPose } from '../../../../../src/engine/render/motion/draw';
import { inspectMotionAt } from '../../../../../src/engine/simulate/motion/inspect.dev';
import { motionJoints } from '../../../../../src/engine/simulate/motion/joints';
import { chooseMotionLevel, poseBodyAt, type MotionPose } from '../../../../../src/engine/simulate/motion/pose';
import { rootAccelerations, trailingBehind } from '../../../../../src/engine/simulate/motion/swing';
import { BIPED_BASE, BOUGH_TREE_BASE, CRANE_BASE, HEXAPOD_BASE, LANDER_BASE, MOTION_BASES, QUADRUPED_BASE, ROPE_BASE, ROVER_BASE, SWIMMER_BASE, WINGED_FLYER_BASE } from '../../../../../src/makers/shared/motion/bases';
import { MATERIALS } from '../../../../../src/makers/shared/motion/parts';
import { blendBodyRecords, boughBodyFromSkeleton, varyBodyRecord } from '../../../../../src/makers/shared/motion/vary';
import { TAU } from '../../../../../src/makers/shared/motion/det';
import { fallingLeafAt } from '../../../../../src/makers/shared/motion/leaf';
import { compileBody, type BodyRecord, type CompiledBody, type EnvironmentSpec } from '../../../../../src/makers/shared/motion/record';
import { evaluateWayAt, type LoopWay, type MotionWay, type PiecesWay } from '../../../../../src/makers/shared/motion/way';
import { makeWindField } from '../../../../../src/makers/shared/motion/wind';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import { motionOf } from '../../../../../src/ui/inspect/motion.dev';
import { SECOND, UniverseClock, YEAR_S, filmMoment, steps } from '../../../../../src/universe/time/clock';

const rootDir = join(import.meta.dirname, '../../../../..');

function good<T, E extends Fault>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(result.error.kind);
  return result.value;
}
const body = (record: BodyRecord): CompiledBody => good(compileBody(record));
const fresh = (record: BodyRecord): CompiledBody => body(structuredClone(record));

const loop = (periodS = 16): LoopWay => ({
  kind: 'loop',
  periodS,
  phase0: 0.1,
  knots: [{ atM: [0, 0], share: 0 }, { atM: [8, 2], share: 0.25 }, { atM: [10, 10], share: 0.55 }, { atM: [2, 9], share: 0.8 }],
});
const stopAndGo = (): PiecesWay => ({
  kind: 'pieces',
  originMoment: 0n,
  waypoints: [{ atS: 0, posM: [0, 0] }, { atS: 4, posM: [5, 0], pauseS: 2 }, { atS: 10, posM: [5, 4] }, { atS: 14, posM: [9, 4] }],
});
const env = (more: Partial<EnvironmentSpec> = {}): EnvironmentSpec =>
  ({ gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM: () => 0, windSpeedMps: 4.5, windYawRad: 0.4, seed: 42, ...more });
const GROUNDS: Record<string, (x: number, y: number) => number> = {
  flat: () => 0,
  slope: (x, y) => 0.36 * x + 0.15 * y,
  steps: x => 0.12 * Math.floor(x / 0.6),
};
const apartM = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

const quadruped = body(QUADRUPED_BASE), biped = body(BIPED_BASE), hexapod = body(HEXAPOD_BASE);

const pentapod: BodyRecord = {
  id: 'unseen-pentapod',
  material: MATERIALS.arthropod!,
  trunkHalfLengthM: 0.45,
  trunkHalfWidthM: 0.25,
  bellyClearanceM: 0.3,
  joints: [
    { id: 'root', parent: null, restOffsetM: [0, 0, 0.66], lengthM: 0.9, radiusM: 0.16, massKg: 22, limitsRad: { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] } },
    ...Array.from({ length: 5 }, (_, i) => {
      const ang = (i * 2 * Math.PI) / 5;
      const cx = Math.cos(ang), cy = Math.sin(ang);
      return [
        { id: `h.${i}`, parent: 'root', restOffsetM: [0.35 * cx, 0.28 * cy, 0] as const, lengthM: 0.34, radiusM: 0.035, limitsRad: { min: [-0.9, -1.3, -0.9] as const, max: [0.9, 1.3, 0.9] as const } },
        { id: `k.${i}`, parent: `h.${i}`, restOffsetM: [0.12 * cx, 0.12 * cy, -0.31] as const, lengthM: 0.34, radiusM: 0.028, limitsRad: { min: [-0.1, -0.1, -0.1] as const, max: [0.1, 2.3, 0.1] as const } },
        { id: `f.${i}`, parent: `k.${i}`, restOffsetM: [0.05 * cx, 0.05 * cy, -0.32] as const, lengthM: 0.04, radiusM: 0.03, limitsRad: { min: [-0.4, -0.4, -0.4] as const, max: [0.4, 0.4, 0.4] as const }, foot: { soleRadiusM: 0.025, printLengthM: 0.07, grip: 0.9 } },
      ];
    }).flat(),
  ],
  chains: Array.from({ length: 5 }, (_, i) => {
    const ang = (i * 2 * Math.PI) / 5;
    return {
      id: `limb.${i}`,
      role: 'leg' as const,
      joints: [`h.${i}`, `k.${i}`, `f.${i}`],
      side: (Math.sin(ang) > 0.1 ? 1 : Math.sin(ang) < -0.1 ? -1 : 0) as -1 | 0 | 1,
      pair: i < 2 ? 0 : i < 4 ? 1 : 2,
      poleDir: [Math.cos(ang), Math.sin(ang), 0.3] as const,
    };
  }),
};

const words = (pose: MotionPose) => [...pose.engineJoints];

describe('motion as a function of the clock', () => {
  it('gives a moment jumped to the same bits as one played to, at 30 and 240 pictures a second and backwards', () => {
    const start = steps(120), moment = filmMoment(start, 45, 1 / 30);
    for (const record of [QUADRUPED_BASE, ROVER_BASE, SWIMMER_BASE, WINGED_FLYER_BASE]) {
      const jumped = poseBodyAt(fresh(record), loop(), env(), moment);
      const played = body(record), way = loop(), around = env();
      for (const [perS, by] of [[30, 1], [240, 4]] as const) {
        const last = 1.5 * perS;
        for (let f = last - 24; f < last; f += by) poseBodyAt(played, way, around, filmMoment(start, f, 1 / perS));
        expect(words(poseBodyAt(played, way, around, filmMoment(start, last, 1 / perS)))).toEqual(words(jumped));
      }
      poseBodyAt(played, way, around, moment + SECOND);
      expect(poseBodyAt(played, way, around, moment)).toEqual(jumped);
    }
  });

  it('keeps two bodies of one name apart, whichever is asked first', () => {
    const tall = { ...varyBodyRecord(QUADRUPED_BASE, 77), id: QUADRUPED_BASE.id }, way = loop();
    const alone = words(poseBodyAt(fresh(tall), loop(), env(), steps(3)));
    poseBodyAt(fresh(QUADRUPED_BASE), way, env(), steps(3));
    expect(words(poseBodyAt(fresh(tall), way, env(), steps(3)))).toEqual(alone);
  });

  it('jumps a thousand years and back, and still moves there', () => {
    const at = steps(17.375), far = BigInt(1000 * YEAR_S) * SECOND, way = loop();
    const before = poseBodyAt(hexapod, way, env(), at), there = poseBodyAt(hexapod, way, env(), at + far);
    const next = poseBodyAt(hexapod, way, env(), at + far + steps(0.05));
    expect(poseBodyAt(hexapod, way, env(), at)).toEqual(before);
    expect(apartM(next.rootPosM, there.rootPosM)).toBeGreaterThan(0.02);
    expect(apartM(next.rootPosM, there.rootPosM)).toBeLessThan(0.2);
    const clock = new UniverseClock(at);
    clock.pass(1 / 60, 0);
    expect(poseBodyAt(hexapod, way, env(), clock.now)).toEqual(before);
    clock.pass(1 / 60, 0.002);
    const slow = apartM(poseBodyAt(hexapod, way, env(), clock.now).rootPosM, before.rootPosM);
    expect(slow).toBeGreaterThan(1e-6);
    expect(slow).toBeLessThan(1e-3);
  });

  it.each(Object.keys(GROUNDS))('holds each foot that bears weight still on its ground, and nothing jumps: %s', name => {
    const groundHeightM = GROUNDS[name]!, around = env({ groundHeightM, windSpeedMps: 0 });
    const stepS = 1 / 60;
    for (const walker of [quadruped, biped, hexapod, body(pentapod)]) for (const way of [loop(walker === hexapod ? 48 : 16), stopAndGo()]) {
      let before: MotionPose | undefined, bearing = 0, strained = 0;
      for (let k = 0; k < 14 * 60; k++) {
        const pose = poseBodyAt(walker, way, around, steps(k * stepS), { level: 'coarse' });
        const where = `${pose.bodyId} ${way.kind} ${name} at ${(k * stepS).toFixed(2)} s`;
        pose.feet.forEach((foot, i) => {
          const last = before?.feet[i];
          const at = foot.solvedWorldPosM;
          const short = pose.unreached.some(u => u.kind === 'foot' && u.chainId === foot.chainId);
          expect(short, where).toBe(foot.ikShortfallM > 1e-3);
          if (foot.down) {
            bearing++;
            if (short) strained++;
            else expect(Math.abs(at[2] - walker.legs[i]!.soleRadiusM - groundHeightM(foot.footholdFromM[0], foot.footholdFromM[1])), where).toBeLessThan(1e-3);
          }
          if (!last) return;
          if (foot.down && last.down && foot.stepNumber === last.stepNumber) {
            expect(foot.worldPosM, `${where}, ${foot.chainId}`).toEqual(last.worldPosM);
            if (!short && last.ikShortfallM < 1e-3) expect(apartM(at, last.solvedWorldPosM), `${where}, ${foot.chainId}`).toBeLessThan(1e-3);
          }
          expect(apartM(at, last.solvedWorldPosM), `${where}, ${foot.chainId}`).toBeLessThan(18 * stepS);
        });
        if (before) {
          const movedM = apartM(pose.rootPosM, before.rootPosM);
          expect(movedM, where).toBeLessThan(8 * stepS);
          if (movedM > 4 * stepS) {
            const at = Array.from({ length: 17 }, (_, i) => poseBodyAt(walker, way, around, steps((k - 1 + i / 16) * stepS), { level: 'coarse' }).rootPosM);
            expect(Math.max(...at.slice(1).map((p, i) => apartM(p, at[i]!))), `${where}, in sixteenths`).toBeLessThan(0.35 * movedM);
          }
        }
        before = pose;
      }
      expect(bearing).toBeGreaterThan(500);
      expect(strained / bearing, `${walker.record.id} ${way.kind} ${name}`).toBeLessThan(0.01);
    }
  });

  it('stands on all its feet when it stops', () => {
    const early = poseBodyAt(quadruped, stopAndGo(), env(), steps(15)), late = poseBodyAt(quadruped, stopAndGo(), env(), steps(4000));
    expect(early.gait.name).toBe('stand');
    expect(early.feet.every(f => f.down)).toBe(true);
    expect(late.feet.map(f => f.solvedWorldPosM)).toEqual(early.feet.map(f => f.solvedWorldPosM));
  });

  it('keeps every joint inside its limits on steep land, for every base', () => {
    const steep = env({ groundHeightM: (x, y) => 0.48 * x + 0.2 * y, windSpeedMps: 6 });
    for (const record of Object.values(MOTION_BASES)) {
      const way: MotionWay = record.grounded ? { kind: 'still', atM: [1, 1], yawRad: 0.3, targets: { grasp: [1.8, 0.5, 1.4], look: [4, 2, 1.5] } } : loop();
      for (const s of [0.4, 2.3, 7.1]) for (const j of poseBodyAt(body(record), way, steep, steps(s)).joints)
        expect(j.limitMarginRad, `${record.id}:${j.id} at ${s} s`).toBeGreaterThanOrEqual(-1e-5);
    }
  });

  it('tells what it cannot reach and bends nothing past its joint', () => {
    const at = (targets: Record<string, [number, number, number]>) =>
      poseBodyAt(biped, { kind: 'still', atM: [0, 0], yawRad: 0, targets }, env(), steps(3.2));
    const near = at({ graspLeft: [0.35, 0.25, 1.15], look: [3, 1.5, 1.6] });
    expect(near.unreached).toEqual([]);
    expect(apartM(near.joints.find(j => j.id === 'hand.l')!.worldPosM, [0.35, 0.25, 1.15])).toBeLessThan(1e-3);

    const far = at({ graspLeft: [5, 0.25, 1.15], look: [-3, 0.1, 1.6] });
    expect(far.unreached.map(u => u.kind).sort()).toEqual(['grasp', 'look']);
    const grasp = far.unreached.find(u => u.kind === 'grasp')!;
    const hand = far.joints.find(j => j.id === 'hand.l')!.worldPosM;
    expect(grasp).toMatchObject({ chainId: 'arm.left' });
    expect('shortM' in grasp && grasp.shortM).toBeCloseTo(apartM(hand, [5, 0.25, 1.15]), 6);
    expect(far.joints.every(j => j.limitMarginRad >= -1e-5)).toBe(true);
    expect(far.reasons.some(r => r.startsWith('grasp arm.left is '))).toBe(true);

    const cliff = env({ groundHeightM: (_, y) => y > 0 ? 0 : -3 });
    expect(poseBodyAt(biped, { kind: 'still', atM: [0, 0], yawRad: 0 }, cliff, steps(1)).unreached.map(u => u.kind)).toContain('foot');
  });

  it('names what is wrong with a body', () => {
    const [root, ...rest] = BIPED_BASE.joints, kind = (more: Partial<BodyRecord>) => {
      const made = compileBody({ ...BIPED_BASE, ...more });
      return made.ok ? 'good' : made.error.kind;
    };
    expect(kind({})).toBe('good');
    expect(kind({ joints: [] })).toBe('no-joints');
    expect(kind({ joints: [root!, root!] })).toBe('duplicate-joint');
    expect(kind({ joints: [{ ...root!, limitsRad: { min: [1, 0, 0], max: [0, 0, 0] } }] })).toBe('crossed-limits');
    expect(kind({ joints: [root!, { ...rest[0]!, parent: 'nobody' }] })).toBe('missing-parent');
    expect(kind({ joints: [{ ...root!, parent: rest[0]!.id }, rest[0]!] })).toBe('ring-of-joints');
    expect(kind({ joints: [root!, { ...rest[0]!, parent: null }] })).toBe('second-root');
    expect(kind({ joints: [root!] })).toBe('missing-joint');
    expect(kind({ chains: [{ id: 'stump', role: 'leg', joints: ['root'], side: 0, pair: 0, poleDir: [1, 0, 0] }] })).toBe('short-leg');
  });

  it('chooses the gait of a body nobody has seen by its own legs and the world\'s pull', () => {
    const way: PiecesWay = { kind: 'pieces', originMoment: 0n, waypoints: [{ atS: 0, posM: [0, 0] }, { atS: 10, posM: [15, 0] }] };
    const light = poseBodyAt(body(pentapod), way, env({ gravityMps2: 1.62 }), steps(5)).gait;
    const heavy = poseBodyAt(body(pentapod), way, env({ gravityMps2: 24.8 }), steps(5)).gait;
    expect(light.froude / heavy.froude).toBeCloseTo(24.8 / 1.62, 6);
    expect(light.strideM).toBeGreaterThan(heavy.strideM);
    expect(light.duty).toBeLessThan(heavy.duty);
  });

  it('rolls its wheels by the way gone, and says which stand off the ground', () => {
    const rover = body(ROVER_BASE), way = stopAndGo();
    const turned = (s: number) => poseBodyAt(rover, way, env(), steps(s)).wheels[0]!.spinAngleRad;
    const goneM = evaluateWayAt(way, rover, 9.81, steps(2.1)).posM[0] - evaluateWayAt(way, rover, 9.81, steps(2)).posM[0];
    expect(((turned(2.1) - turned(2) + TAU) % TAU) * 0.24).toBeCloseTo(goneM, 6);
    expect(poseBodyAt(rover, way, env(), steps(2)).unreached).toEqual([]);
    const ridge = env({ groundHeightM: (x, y) => 0.05 * Math.sin(5 * x) * Math.sin(3 * y) });
    expect(poseBodyAt(rover, way, ridge, steps(2)).unreached.some(u => u.kind === 'wheel')).toBe(true);
  });

  it('lands on uneven ground without a jump', () => {
    const ground = (x: number, y: number) => 0.22 * x - 0.15 * y, lander = body(LANDER_BASE);
    const around = { gravityMps2: 1.62, groundHeightM: ground };
    const way: MotionWay = { kind: 'descent', touchdownMoment: steps(20), landingSiteM: [4, -2], yawRad: 0.2, initialAltitudeM: 12, descentDurationS: 8 };
    expect(poseBodyAt(lander, way, around, steps(14)).feet.some(f => f.down)).toBe(false);
    const down = poseBodyAt(lander, way, around, steps(22));
    for (const f of down.feet) {
      expect(f.down).toBe(true);
      expect(Math.abs(f.solvedWorldPosM[2] - ground(f.solvedWorldPosM[0], f.solvedWorldPosM[1]) - 0.06)).toBeLessThan(1e-3);
    }
    let before = poseBodyAt(lander, way, around, steps(19.5));
    for (let s = 19.51; s < 21; s += 0.01) {
      const now = poseBodyAt(lander, way, around, steps(s));
      expect(apartM(now.rootPosM, before.rootPosM), `at ${s} s`).toBeLessThan(0.06);
      before = now;
    }
  });

  it('answers a kick of the root as the oscillator itself does, within the bound it states', () => {
    const accelerations = rootAccelerations(loop(), quadruped, 9.81), hz = 1.8, ratio = 0.32, drag = 1.6;
    const natural = TAU * hz, damping = 2 * ratio * natural + drag, end = 3200;
    let x = 0, v = 0;
    const small = 64, dt = 1 / 32 / small;
    for (let k = end - 320; k < end; k++) {
      const a = accelerations(BigInt(k + 1))[0];
      for (let i = 0; i < small; i++) { v += dt * (-a - damping * v - natural * natural * x); x += dt * v; }
    }
    const answer = trailingBehind(accelerations, steps(end / 32), hz, ratio, drag);
    expect(answer.boundM).toBeLessThan(1e-4);
    expect(answer.offsetM[0]).toBeCloseTo(x, 4);
    expect(Math.abs(x)).toBeGreaterThan(1e-3);
  });

  it('bends boughs by their wood and hangs ropes by their weight', () => {
    const still: MotionWay = { kind: 'still', atM: [0, 0], yawRad: 0 };
    const leanOf = (record: BodyRecord, windSpeedMps: number) => {
      const pose = poseBodyAt(body(record), still, env({ windSpeedMps }), steps(1)), calm = poseBodyAt(body(record), still, env({ windSpeedMps: 0 }), steps(1));
      return apartM(pose.joints.at(-1)!.worldEndM, calm.joints.at(-1)!.worldEndM);
    };
    const softer = { ...BOUGH_TREE_BASE, material: { ...MATERIALS.wood!, modulusPa: 1e9 } };
    expect(leanOf(softer, 12)).toBeGreaterThan(leanOf(BOUGH_TREE_BASE, 12));
    expect(leanOf(ROPE_BASE, 9)).toBeGreaterThan(leanOf(ROPE_BASE, 3));
    const crane = poseBodyAt(body(CRANE_BASE), { ...still, targets: { grasp: [2.4, 1.2, 2] } }, env(), steps(8));
    expect(crane.unreached).toEqual([]);

    const skeleton = { levels: [{ errorM: 0.05, ends: new Float32Array([0, 0, 0, 0, 0, 2.5, 0, 0, 2.5, 1.1, 0.4, 3.8, 0, 0.6, 2.5, -0.9, -0.5, 3.7]), radiiM: new Float32Array([0.18, 0.07, 0.065]) }], leaves: new Float32Array(), crownM: [1.4, 1.8, 4] as [number, number, number] };
    expect(body(good(boughBodyFromSkeleton('grown', skeleton))).joints).toHaveLength(3);
    expect(boughBodyFromSkeleton('bare', { ...skeleton, levels: [] })).toEqual({ ok: false, error: { kind: 'no-rods', body: 'bare' } });
    expect(body(blendBodyRecords(QUADRUPED_BASE, varyBodyRecord(QUADRUPED_BASE, 77), 0.5)).joints).toHaveLength(quadruped.joints.length);
  });

  it('drops a leaf once: where it lies does not depend on when one looks', () => {
    const wind = makeWindField({ speedMps: 3, seed: 19 }), leaf = { lengthM: 0.08, arealMassKgM2: 0.09, seed: 5 };
    const at = (s: number) => fallingLeafAt(leaf, [0, 0, 4], steps(10), steps(10 + s), wind, env({ groundHeightM: GROUNDS.slope }));
    expect(at(0.5).landed).toBe(false);
    expect(at(30).landed).toBe(true);
    expect(at(1000 * YEAR_S)).toEqual(at(30));
  });

  it('stands for a body from far off within the error it states, in the same phase, for less work', () => {
    for (const record of Object.values(MOTION_BASES)) for (const s of [2.2, 7.4]) {
      const made = body(record), way: MotionWay = record.grounded ? { kind: 'still', atM: [0, 0], yawRad: 0 } : loop(), around = env({ groundHeightM: GROUNDS.slope });
      const [mark, coarse, full] = (['mark', 'coarse', 'full'] as const).map(level => poseBodyAt(made, way, around, steps(s), { level })) as [MotionPose, MotionPose, MotionPose];
      expect(mark.phase).toBe(full.phase);
      expect(coarse.phase).toBe(full.phase);
      expect(apartM(mark.rootPosM, full.rootPosM), record.id).toBeLessThanOrEqual(mark.errorM);
      full.joints.forEach((j, i) => expect(apartM(j.worldEndM, coarse.joints[i]!.worldEndM), `${record.id} ${j.id}`).toBeLessThanOrEqual(coarse.errorM + 1e-6));
      const swung = (joint: number, atM: [number, number, number]) => jointPositionM(mark.engineJoints, joint, atM);
      full.joints.forEach((j, i) => expect(apartM(j.worldPosM, swung(i, made.joints[i]!.restWorldM)), `${record.id} ${j.id}`).toBeLessThanOrEqual(mark.errorM + 1e-6));
      expect(mark.cost.groundSamples).toBeLessThanOrEqual(1);
    }
    const reachM = (errorM: number) => errorM * 900;
    expect([1.01 * reachM(quadruped.limbExcursionM), 1.01 * reachM(quadruped.secondaryExcursionM), 12].map(d => chooseMotionLevel(quadruped, d, 900).level)).toEqual(['mark', 'coarse', 'full']);
  });

  it('counts the work it does', () => {
    let asked = 0;
    const pose = poseBodyAt(quadruped, loop(), env({ groundHeightM: () => { asked++; return 0; } }), steps(3));
    expect(pose.cost.groundSamples).toBe(asked);
    const table = new Float32Array(quadruped.joints.length * JOINT_WORDS);
    motionJoints(() => ({ body: quadruped, way: loop(), env: env() })).at(undefined, steps(3), table);
    expect([...table]).toEqual(words(pose));
  });

  it('runs the single WGSL law on the emulated chip for many instances and matches the processor twin', () => {
    const tasks: BatchPoseTask[] = [];
    for (let i = 0; i < 24; i++) {
      tasks.push({
        kind: 'limb',
        jointSlot: i * 2,
        rootPosM: [i * 1.5, 0.2 * i, 0.85],
        rootQuat: [0, 0, Math.sin(0.05 * i), Math.cos(0.05 * i)],
        hipRestM: [0.3, 0.16, 0],
        thighRestVecM: [0.02, 0, -0.42],
        shinRestVecM: [-0.02, 0, -0.42],
        goalPosM: [i * 1.5 + 0.35 + 0.12 * Math.sin(i), 0.2 * i + 0.16, 0.03],
        hingeAxis: [0, 1, 0],
        hingeLimitsRad: [-0.05, 2.4],
      });
    }
    const baseSlot = tasks.length * 2;
    for (let i = 0; i < 16; i++) {
      tasks.push({
        kind: 'sway',
        jointSlot: baseSlot + i,
        anchorWorldM: [i * 3, 0, 0],
        restPivotM: [0, 0, 0],
        diameterM: 0.24,
        heightM: 8.5,
        windMeanMps: [6.0, 1.5, 0],
        gustAmpMps: [2.4, -0.8, 0],
        gustOmegaRadS: 1.9,
        gustPhaseRad: 0.4 * i,
        dampingRatio: 0.09,
        compliance: 0.002,
        maxBendRad: 0.45,
      });
    }

    const cpuOut = poseBatchOnProcessor(tasks);

    const lawCode = readFileSync(join(rootDir, 'src/makers/shared/motion/law.wgsl'), 'utf8');
    const batchCode = readFileSync(join(rootDir, 'src/engine/simulate/motion/poses/batch.wgsl'), 'utf8')
      .replace('// #import ../../../../makers/shared/motion/law.wgsl', () => lawCode);
    const { buffer, outputJointCount } = packBatchTasks(tasks);
    const gpuOut = new Float32Array(outputJointCount * JOINT_WORDS);
    const exec = new WgslExec(new WgslParser().parse(batchCode));
    exec.dispatchWorkgroups('pose_many', [1, 1, 1], { 0: { 0: buffer, 1: gpuOut } });

    expect(gpuOut.length).toBe(cpuOut.length);
    for (let k = 0; k < cpuOut.length; k++) {
      expect(Math.abs(gpuOut[k]! - cpuOut[k]!), `word ${k}`).toBeLessThan(2e-5);
    }

    const t0 = tasks[0] as Extract<BatchPoseTask, { kind: 'limb' }>;
    const ankleRest: [number, number, number] = [
      t0.hipRestM[0] + t0.thighRestVecM[0] + t0.shinRestVecM[0],
      t0.hipRestM[1] + t0.thighRestVecM[1] + t0.shinRestVecM[1],
      t0.hipRestM[2] + t0.thighRestVecM[2] + t0.shinRestVecM[2],
    ];
    const endWorld = jointPositionM(gpuOut, 1, ankleRest);
    for (let c = 0; c < 3; c++) {
      expect(endWorld[c]!).toBeCloseTo(t0.goalPosM[c]!, 4);
    }
  });

  it('draws sticks, joints, footholds, targets and paths into FlatScene and exposes inspection reasons', () => {
    const way: MotionWay = {
      ...loop(),
      targets: { look: [6, 6, 1.4] },
    };
    const t = steps(4.1);
    const pose = poseBodyAt(quadruped, way, env(), t);
    const scene = new FlatScene();
    const frameIdx = scene.space(universeFrame('test'));
    const counts = drawMotionPose(scene, frameIdx, pose, {
      way,
      body: quadruped,
      env: env(),
      moment: t,
    });

    expect(counts.sticks).toBeGreaterThan(15);
    expect(counts.joints).toBe(pose.joints.length);
    expect(counts.footholds).toBeGreaterThanOrEqual(4);
    expect(counts.targets).toBe(1);
    expect(counts.pathSegments).toBeGreaterThan(10);
    expect(scene.lines.count).toBeGreaterThan(20);
    expect(scene.marks.count).toBeGreaterThan(15);

    const inspection = inspectMotionAt(quadruped, way, env(), t);
    expect(inspection.gait.froude).toBeGreaterThan(0);
    expect(inspection.reasons.some(r => r.includes('Froude'))).toBe(true);
    expect(viewByName('poses')?.label).toBe('Poses and footholds');
  });

  it('answers the motion verb for every base, and says it is on a test ground', () => {
    for (const name of Object.keys(MOTION_BASES)) {
      const answer = motionOf(name, steps(2));
      expect('joints' in answer && answer.joints.length).toBeGreaterThan(1);
      expect(answer).toMatchObject({ unreached: [], stands: expect.stringContaining('not in the universe') });
    }
    expect(() => motionOf('nobody', 0n)).toThrow('physics motion with quadruped');
  });

  it('reads every base material density from the shared stuffs table', () => {
    const kgM3 = (id: string) => good(stuffById(id)).density.value;
    expect(MATERIALS.vertebrate!.densityKgM3).toBe(kgM3('animal tissue'));
    expect(MATERIALS.arthropod!.densityKgM3).toBe(kgM3('arthropod cuticle'));
    expect(MATERIALS.wood!.densityKgM3).toBe(kgM3('green wood'));
    expect(MATERIALS.hemp!.densityKgM3).toBe(kgM3('hemp fibre'));
    expect(MATERIALS.alloy!.densityKgM3).toBe(kgM3('aluminium'));
    expect(MATERIALS.steel!.densityKgM3).toBe(kgM3('steel'));
  });
});
