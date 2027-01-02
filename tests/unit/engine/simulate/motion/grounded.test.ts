import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { drawMotionPose } from '../../../../../src/engine/render/motion/draw';
import { scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import motionPlug from '../../../../../src/engine/simulate/motion/plug';
import { poseBodyOn } from '../../../../../src/engine/simulate/motion/pose';
import { bodyOf } from '../../../../../src/makers/life/creatures/face';
import type { BodyAsked } from '../../../../../src/makers/life/creatures/gives';
import type { Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';

const asked = { address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' }), moment: steps(6) };
const query: BodyAsked = { species: 'horse', individual: 3, ageShare: 0.55, spot: { direction: [1, 0, 0], cellM: 0.5 } };
const base = bodyOf({ id: 'horse', seed: 2, baseId: 'horse', massKg: 460, heightM: 1.62 });

it('poses the grown animal against solid contact and reports absent ground at a foot', async () => {
  if (!base.ok) expect.fail(JSON.stringify(base.error));
  const r = 6400000, solidM = 1.1, roughM = 0.9;
  const missing = failed({ kind: 'part-not-in-yet', what: 'ground along the sweep' });
  let fault = false;
  const faces = {
    bodies: { grown: () => base },
    ground: { radiusM: r, at: () => succeeded({ reliefM: roughM, figureRiseM: 0 }) },
    contact: { sweep(atM: Vector3, wayM: Vector3, radiusM: number) {
      expect(wayM[0]).toBeLessThan(0);
      expect(radiusM).toBe(0);
      if (fault && atM[1] !== 0) return missing;
      const point: Vector3 = [r + solidM, atM[1], atM[2]];
      return succeeded({ atM: point, normal: unit(point), what: 'ground', stuffId: 'soil' });
    } },
    planet: { airShares: { o2: 0.21 }, gravityMS2: 12 },
    weather: { at: () => succeeded({ pressurePa: 9e4, temperatureK: 280, wind: { velocityMS: scale([0, 1, 0], 3), roughnessM: 0.03 } }) },
    minds: { movement: () => succeeded({ individual: query, way: { kind: 'still', atM: [0, 0], yawRad: 0 } }) },
  };
  const take = (async (name: keyof typeof faces) => succeeded({ of: async () => succeeded(faces[name]) })) as Take;
  const motion = await motionPlug.gives.motion.open(take, { seed: 29, how: NONE });
  const opened = await motion.of(asked);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  const tracked = opened.value.posed('this-horse');
  if (!tracked.ok) expect.fail(JSON.stringify(tracked.error));
  const { body, way, wind, environment, heightAt } = tracked.value;
  expect(wind.meanMps).toEqual([3, 0, 0]);
  expect(environment.gravityMps2).toBe(12);
  const posed = poseBodyOn(body, way, environment, asked.moment, heightAt, { wind });
  if (!posed.ok) expect.fail(JSON.stringify(posed.error));
  const overlay = new FlatScene(), space = overlay.space(universeFrame('test'));
  const drawing = drawMotionPose(overlay, space, posed.value, { frame: tracked.value.frame });
  expect(drawing.joints).toBe(posed.value.joints.length);
  expect(overlay.lines.floats[0]! + overlay.lines.floats[4]!).toBeCloseTo(r + posed.value.rootPosM[2], 6);
  const planted = posed.value.feet.filter(foot => foot.down);
  expect(planted.length).toBeGreaterThan(0);
  for (const foot of planted) expect(foot.supportZM).toBeCloseTo(solidM, 6);
  const mark = poseBodyOn(body, way, environment, asked.moment, heightAt, { wind, level: 'mark' });
  expect(mark).toMatchObject({ ok: true, value: { level: 'mark', cost: { groundSamples: 1 } } });
  const takeMotion = (async () => succeeded(motion)) as Take;
  const shown = await motionPlug.verbs[0]!.answer({
    args: ['stand', 'horse', '3', '0.55', '1', '0', '0', '0.5'], address: null, flags: { address: asked.address },
    moment: asked.moment, seed: 29, how: NONE, take: takeMotion,
  });
  expect(shown).toMatchObject({ ok: true, value: { feet: posed.value.feet, frame: { originM: [r, 0, 0] } } });
  fault = true;
  expect(poseBodyOn(body, way, environment, asked.moment, heightAt, { wind })).toEqual(missing);
});
