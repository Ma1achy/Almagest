import { beforeEach, expect, it } from 'vitest';
import { turned } from '../../../../../src/engine/run/things/joints';
import { jointsKept, keepSteps, placeKept, STRETCH, STRETCH_S, type Walker } from '../../../../../src/engine/simulate/motion/herd/kept';
import { groundAlong, heightsOver } from '../../../../../src/engine/simulate/motion/herd/underfoot';
import { poseBodyAt } from '../../../../../src/engine/simulate/motion/pose';
import { bodyOf } from '../../../../../src/makers/life/creatures/face';
import { succeeded } from '../../../../../src/core/result';
import { castBodies } from '../../../../../src/makers/life/creatures/cast/bodies';
import { gaitForSpeed } from '../../../../../src/makers/shared/motion/gait';
import { compileBody } from '../../../../../src/makers/shared/motion/record';
import type { TrackWay } from '../../../../../src/makers/shared/motion/track';
import { steps } from '../../../../../src/universe/time/clock';

const grown = bodyOf({ id: 'horse', seed: 2, baseId: 'horse', massKg: 460, heightM: 1.62 });
if (!grown.ok) throw Error(grown.error.kind);
const compiled = compileBody(grown.value);
if (!compiled.ok) throw Error(compiled.error.kind);
const body = compiled.value, count = body.joints.length, restM = Float64Array.from(body.joints.flatMap(j => j.restWorldM));

const at = Array.from({ length: 193 }, (_, i) => i / 2), slope = (x: number, y: number) => 0.3 * x - 0.15 * y + 0.4 * Math.sin(x / 3);
const track = (speed: number): TrackWay => ({ kind: 'track', originMoment: 0n, stepS: 0.5, blockSteps: 64, firstBlock: 0, phase0: 0.37,
  xM: at.map(s => speed * s), yM: at.map(s => 9 * Math.cos(speed * s / 21)), yawRad: at.map(s => Math.atan2(-9 / 21 * Math.sin(speed * s / 21), 1)), grazeShare: at.map(() => 0) });
const walker = (speed: number): Walker => ({ body, way: track(speed), environment: { gravityMps2: 9.81, seed: 4, groundHeightM: slope },
  wind: { meanMps: [0, 0, 0], speedMps: 0, yawRad: 0, roughness: 0.03, canopyHeightM: 1, seed: 1, waves: [] } });
beforeEach(() => new Promise<void>(go => { setImmediate(go); }));

const START = steps(36), NEAR_M = 0.004;

function drawn(kept: ReturnType<typeof keepSteps>, moment: bigint) {
  const rows = new Float32Array(8 * count), place = placeKept(kept, moment);
  jointsKept(kept, restM, moment, rows);
  return (joint: number) => {
    const o = 8 * joint, p = turned(body.joints[joint]!.restWorldM, [rows[o]!, rows[o + 1]!, rows[o + 2]!, rows[o + 3]!]);
    return p.map((v, k) => v + rows[o + 4 + k]! + place[k]!);
  };
}

it('draws a planted foot on its spot on a slope between two solved poses', () => {
  for (const speed of [1.2, 6]) {
    const one = walker(speed), kept = keepSteps(one, START, NEAR_M);
    let planted = 0, off = 0;
    for (let i = 0; i < STRETCH_S * 200; i++) {
      const moment = START + steps(i / 200 + 0.0013), pose = poseBodyAt(body, one.way, one.environment, moment, { wind: one.wind }), pivot = drawn(kept, moment);
      pose.feet.forEach((foot, n) => {
        if (!foot.down || foot.phaseInState < 0.02 || foot.phaseInState > 0.98) return;
        const leg = body.legs[n]!, now = pivot(leg.jointIndices.at(-1)!);
        planted++;
        off = Math.max(off, Math.hypot(...now.map((v, k) => v - foot.worldPosM[k]!)), Math.abs(now[2]! - slope(now[0]!, now[1]!) - leg.soleRadiusM));
      });
    }
    expect(planted).toBeGreaterThan(300);
    expect(off).toBeLessThan(2e-3);
  }
});

it('keeps every joint within the asked error of the solved pose, with fewer poses where the animal is far', () => {
  const one = walker(1.2), poses = [0.004, 0.03, 0.2].map(errorM => {
    const kept = keepSteps(one, START, errorM);
    let worst = 0;
    for (let i = 0; i < 97; i++) {
      const moment = START + STRETCH * BigInt(i) / 97n, solved = poseBodyAt(body, one.way, one.environment, moment, { wind: one.wind, distanceM: 1, focalPx: 1, maxErrorPx: errorM }), pivot = drawn(kept, moment);
      solved.joints.forEach(({ worldPosM }, joint) => { worst = Math.max(worst, Math.hypot(...pivot(joint).map((v, k) => v - worldPosM[k]!))); });
    }
    expect(worst).toBeLessThan(1.5 * errorM);
    return kept.atS.length;
  });
  expect(poses[0]).toBeGreaterThan(poses[1]!);
  expect(poses[1]).toBeGreaterThan(poses[2]!);
  expect(keepSteps(one, START, 5).atS.length).toBeLessThan(12);
});

const NOT_RIGHT_YET = ['quetzalcoatlus', 'spanneck', 'streamer'];
const breath = () => new Promise<void>(go => { setImmediate(go); });
async function missedBy(wanted: (id: string) => boolean, size = 1) {
  const missed: string[] = [], pullMps2 = 9.81;
  let walkers = 0;
  for (const design of castBodies()) {
    const { id, referenceMassKg, referenceHeightM } = design;
    if (!wanted(id)) continue;
    await breath();
    const made = bodyOf({ id, seed: 2, baseId: id, massKg: referenceMassKg * size ** 3, heightM: referenceHeightM * size });
    const own = made.ok && made.value.living.ways.land.can ? compileBody(made.value) : undefined;
    if (!own?.ok || !own.value.legs.length) continue;
    walkers++;
    const { hipHeightM, legs } = own.value, bent = Math.abs(legs[0]!.limb?.linksM[0]![1] ?? 0) > 0.3 * Math.hypot(...legs[0]!.limb?.linksM[0] ?? [1]);
    const way = track((bent ? 0.12 : 0.6) * Math.sqrt(pullMps2 * hipHeightM)), spots: number[][] = [], feet: number[][] = [];
    let off = 0, jump = 0;
    for (let i = 0; i < 600; i++) {
      const pose = poseBodyAt(own.value, way, { gravityMps2: pullMps2, seed: 4, groundHeightM: (x, y) => 0.12 * x - 0.08 * y }, START + steps(i / 1000));
      let footStep = 0;
      pose.feet.forEach((foot, n) => {
        const was = feet[n], joint = pose.joints[legs[n]!.jointIndices.at(-1)!]!.worldPosM;
        if (was) footStep = Math.max(footStep, Math.hypot(...foot.worldPosM.map((v, k) => v - was[k]!)));
        feet[n] = foot.worldPosM;
        if (foot.down) off = Math.max(off, Math.hypot(...joint.map((v, k) => v - foot.worldPosM[k]!)));
      });
      for (const { jointIndices } of legs) for (const joint of jointIndices) {
        const now = pose.joints[joint]!.worldPosM, was = spots[joint];
        if (was) jump = Math.max(jump, Math.hypot(...now.map((v, k) => v - was[k]!)) - 6 * footStep);
        spots[joint] = now;
      }
    }
    if (off > 0.005 * hipHeightM || jump > 0.04 * hipHeightM) missed.push(`${id} off ${(100 * off / hipHeightM).toFixed(1)} % jump ${(100 * jump / hipHeightM).toFixed(1)} %`);
  }
  return { missed, walkers };
}

it('sets the drawn foot of every body plan that walks in the picture on its spot, and moves no joint by a jump', async () => {
  const { missed, walkers } = await missedBy(id => !NOT_RIGHT_YET.includes(id));
  expect(missed).toEqual([]);
  expect(walkers).toBeGreaterThan(15);
});

it('carries the body of a horse at the size of a mouse deer and of a hand, stepping faster as its legs are shorter', async () => {
  for (const size of [0.25, 0.09]) expect((await missedBy(id => id === 'horse', size)).missed).toEqual([]);
  for (const kg of [70, 540, 4000]) expect((await missedBy(id => id === 'horse', Math.cbrt(kg / castBodies().find(({ id }) => id === 'horse')!.referenceMassKg))).missed, `${kg} kg`).toEqual([]);
  const rates = [1, 0.09].map(size => {
    const { referenceMassKg, referenceHeightM } = castBodies().find(b => b.id === 'horse')!, made = bodyOf({ id: 'horse', seed: 2, baseId: 'horse', massKg: referenceMassKg * size ** 3, heightM: referenceHeightM * size });
    const own = made.ok ? compileBody(made.value) : made;
    if (!own.ok) throw Error('no small horse');
    const { hipHeightM } = own.value;
    return { hz: gaitForSpeed(own.value, 0.6 * Math.sqrt(9.81 * hipHeightM), 9.81).frequencyHz, hipHeightM };
  });
  // source: Alexander and Jayes 1983, J. Zool. 201:135: at one Froude number the stride rate goes as the root of gravity over leg length
  expect(rates[1]!.hz / rates[0]!.hz).toBeCloseTo(Math.sqrt(rates[0]!.hipHeightM / rates[1]!.hipHeightM), 1);
});

it.fails('does the same for the three that no world draws yet', async () => {
  expect((await missedBy(id => NOT_RIGHT_YET.includes(id))).missed).toEqual([]);
});

it('reads the ground wherever a foot of a walking or running animal comes down, and little else', () => {
  for (const speed of [1.2, 6]) {
    const way = track(speed), plane = (x: number, y: number) => 0.3 * x - 0.15 * y, environment = { gravityMps2: 9.81, seed: 4, groundHeightM: (x: number, y: number) => { off = Math.max(off, Math.abs(heights(x, y) - plane(x, y))); return heights(x, y); } };
    let off = 0, heights = plane;
    for (let stretch = 8; stretch < 16; stretch++) {
      const read = groundAlong(way, body, 4 * stretch / way.stepS, NEAR_M, () => (x, y) => succeeded(plane(x, y)));
      if (!read.ok) expect.fail(read.error.kind);
      heights = heightsOver(read.value);
      for (let i = 0; i <= 16; i++) poseBodyAt(body, way, environment, steps(4 * stretch + i / 4));
      expect(read.value.nodes.length).toBeLessThan(400 + 40 * speed * 8);
    }
    expect(off).toBeLessThan(1e-9);
  }
});

it('goes on from one stretch to the next without a step', () => {
  const one = walker(1.2), end = drawn(keepSteps(one, START, NEAR_M), START + STRETCH), begin = drawn(keepSteps(one, START + STRETCH, NEAR_M), START + STRETCH);
  for (let joint = 0; joint < count; joint++) end(joint).forEach((v, k) => expect(v).toBeCloseTo(begin(joint)[k]!, 4));
});
