import { template } from '../../../../../src/kinds/shared/template/world';
import { expect, it } from 'vitest';
import { answer, type CrewCall } from '../../../../../src/engine/run/jobs/crew';
import { identical } from '../../../../../src/engine/simulate/surface/measure';
import { atlasDirection, atlasPlan } from '../../../../../src/engine/render/matter/surface/impostor';
import { meshFile, meshKey, packLevel, prebuilt, unpackLevel } from '../../../../../src/engine/run/surface/prebuilt';
import { preparePool } from '../../../../../tools/measure/kinds/mesh-pool';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';

it('uses a prepared worker result only for the matching version and record, including after transfer', () => {
  const made = { index: Uint32Array.of(2, 1, 0), words: Uint32Array.of(1, 0xffffffff), error: { ...identical, forwardM: .001 } };
  let calls = 0;
  const source = { id: 'leaf', jobs: { near: { keep: 'v1', estimateMs: 1, run() { calls++; return made; } } } };
  const data = { seed: 83 }, key = meshKey(source, 'near', data), bytes = packLevel(key, made);
  const read = prebuilt({ [meshFile(key)]: 'test' }, () => bytes);
  const run = answer([source], read), call: CrewCall = { data, source: source.id, job: 'near', id: 1 };
  for (let i = 0; i < 2; i++) {
    const { reply, move } = run(call);
    expect(structuredClone(reply, { transfer: move })).toEqual({ id: 1, made, ms: expect.any(Number), atMs: expect.any(Number) });
  }
  expect(calls).toBe(0);
  expect(unpackLevel(key, bytes.slice(0, -1))).toBeUndefined();
  expect(unpackLevel(key + 'x', bytes)).toBeUndefined();
  run({ ...call, data: { seed: 84 } });
  source.jobs.near.keep = 'v2';
  run(call);
  expect(calls).toBe(2);
  const kind: AnyKind = { ...template, ...source, levels: [{ ...template.levels[0]!, needs: { job: 'near' } }] };
  expect(preparePool([[kind, data], [kind, data]], { latencyMs: 1e9, bytesPerMs: 1 }, 'out').size).toBe(0);
  expect(calls).toBe(3);
});

it('fits whole directional sets in the layer and byte budgets and unfolds both poles', () => {
  const bytes = 9 * 64 ** 2 * 17;
  expect(atlasPlan(64, 3, 2 * bytes - 1, 128).slots).toBe(1);
  expect(atlasPlan(64, 3, 10 * bytes, 17).slots).toBe(1);
  expect(atlasDirection(4, 3)[2]).toBe(1);
  expect(atlasDirection(0, 3)[2]).toBe(-1);
  expect(() => atlasDirection(9, 3)).toThrow('grid');
  expect(() => atlasPlan(64, 1, bytes, 10)).toThrow('samples');
});
