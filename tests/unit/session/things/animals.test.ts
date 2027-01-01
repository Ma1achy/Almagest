import { expect, it } from 'vitest';
import { layoutsOf } from '../../../../src/engine/render/things/layouts';
import { animalAt } from '../../../../src/engine/simulate/life/fauna/kind';
import motionPlug from '../../../../src/engine/simulate/motion/plug';
import type { Underfoot } from '../../../../src/engine/simulate/motion/herd/asked';
import { herdJobs } from '../../../../src/engine/simulate/motion/herd/jobs';
import { poseBodyAt } from '../../../../src/engine/simulate/motion/pose';
import { animal } from '../../../../src/kinds/life/animal/world';
import { bodyOf } from '../../../../src/makers/life/creatures/face';
import { shapeOf } from '../../../../src/makers/life/creatures/skin/shape';
import { compileBody } from '../../../../src/makers/shared/motion/record';
import { failed, succeeded } from '../../../../src/core/result';
import type { Answer, Take } from '../../../../src/universe/address/faces';
import { steps } from '../../../../src/universe/time/clock';
import { placeKey } from '../../../../src/universe/address/place-key';

const grown = bodyOf({ id: 'horse', seed: 2, baseId: 'horse', massKg: 460, heightM: 1.62 });
if (!grown.ok) throw Error(grown.error.kind);
const compiled = compileBody(grown.value);
if (!compiled.ok) throw Error(compiled.error.kind);
const body = compiled.value, tile = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1', ground: { face: 0, level: 13, i: 4096, j: 4096 } });

it('asks the live herds and the motion face for what the picture draws, and says so when either is missing', async () => {
  const asked: string[] = [];
  const spot = { direction: [1, 0, 0] as [number, number, number], cellM: 1000 };
  const steady = Array.from({ length: 193 }, () => 0);
  const way = { kind: 'track', originMoment: 0n, stepS: 0.5, blockSteps: 64, firstBlock: 0, phase0: 0, xM: steady, yM: steady, yawRad: steady, grazeShare: steady };
  const faces: Record<string, object> = {
    minds: { herds: async () => succeeded({ near: () => succeeded([{ address: tile + '>thing animal/horse/0/0', individual: 7, species: 'horse', atM: [0, 0, 0], doing: 'rest', why: 'midday' }]) }) },
    motion: { posed: () => succeeded({ body, way, environment: { gravityMps2: 9.81, seed: 3 }, wind: { waves: [] }, frame: { originM: [6e6, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] } }) },
    ground: { radiusM: 6e6, at: () => succeeded({ reliefM: 12, figureRiseM: 0 }) },
    bodies: { grown: () => grown },
  };
  const [source] = herdJobs(() => (async (name: string) => succeeded({ of: async () => succeeded(faces[name]) })) as Take);
  const feet = async (walked: object, frame: object, errorM: number) => {
    const read = await source!.jobs!.feet!.run!({ universe: { seed: 1, how: {} }, tile, address: 'one', body: body.record, way: walked, frame, from: '0', errorM } as never) as Answer<Underfoot>;
    return read.ok ? read.value : expect.fail(read.error.kind);
  };
  const run = (without?: string) => {
    const take = (async (name: string) => { asked.push(name); return name === without ? failed({ kind: 'not-in-yet', face: name, asker: 'test' }) : succeeded({ of: async () => succeeded(faces[name]) }); }) as Take;
    const [plan] = herdJobs(() => take);
    return plan!.jobs!.herd!.run!({ universe: { seed: 1, how: {} }, tile, block: '0', spot, radiusM: 900, most: 8 } as never);
  };
  const herd = await run() as { ok: true; value: { members: { shape: object; heightM: number; way: object; frame: object }[]; notInYet: string[] } };
  expect(herd.ok).toBe(true);
  expect(herd.value.members).toHaveLength(1);
  expect(herd.value.members[0]!.heightM).toBeCloseTo(12, 3);
  const { way: walked, frame } = herd.value.members[0]!, near = await feet(walked, frame, 0.004), far = await feet(walked, frame, 0.25);
  for (const heightM of [...near.heightsM, ...far.heightsM]) expect(heightM).toBeCloseTo(12, 3);
  expect(far.nodes.length).toBeLessThan(near.nodes.length / 3);
  expect(new Set(asked)).toEqual(new Set(['minds', 'motion', 'bodies', 'ground']));
  expect(await run('motion')).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'motion' } });
  expect(await run('minds')).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'minds' } });
  expect(motionPlug.world?.under).toContain('ground');
});

it('hands the bones of the motion bone to the drawn animal', () => {
  const shape = shapeOf(grown.value, body)!, way = { kind: 'still', atM: [0, 0], yawRad: 0 } as const, env = { gravityMps2: 9.81, seed: 3 };
  const made = animalAt(0, { frame: 'site', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, { design: shape.id, pose: '', grown: shape }, {
    moves: { joints: body.joints.length, pose: (at, out) => { out.set(poseBodyAt(body, way, env, at).engineJoints); } } });
  if (!made.ok) expect.fail(made.error.kind);
  expect(animal.joints!.count(made.value.data)).toBe(body.joints.length);
  const drawn = new Float32Array(8 * body.joints.length);
  animal.joints!.at(made.value.data, steps(5), drawn);
  expect(drawn).toEqual(poseBodyAt(body, way, env, steps(5)).engineJoints);
  expect(Math.max(...shape.flesh!.joints.map(([, index]) => index))).toBeLessThan(256);
  expect(layoutsOf(animal).row.words).toBeGreaterThan(0);
});
