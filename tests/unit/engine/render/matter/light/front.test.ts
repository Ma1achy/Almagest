import { expect, it } from 'vitest';
import { SUBSTANCES } from '../../../../../../src/core/physics/matter/substances/index';
import { MatterTable, substanceFloats } from '../../../../../../src/engine/render/matter/table';
import type { Bands } from '../../../../../../src/core/physics/light/emission/bands';
import { run } from '../probe';

const bands: Bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 };
const indices = [1, 1.33, 1.45, 1.5, 2.42];
// source: mirror_front in light/pass.wgsl at 1bee23c54, evaluated by runNative for indices above.
const front = [0, 0.020059317350387573, 0.03373594954609871, 0.04000000283122063, 0.17239494621753693];

it('keeps the reflected share in the substance slot read by the shader', () => {
  const substances = indices.map(index => ({ ...SUBSTANCES[0]!, index }));
  expect(substances.map(s => substanceFloats(s, bands)[3])).toEqual(front);
  const words = new MatterTable(substances).words(bands);
  const output = run(words, new Float32Array(4), indices.length, 2, 'out[o] = substance_row(i).front; out[o + 1u] = WATER_FRONT;');
  expect([...output]).toEqual(front.flatMap(value => [value, front[1]]));
});
