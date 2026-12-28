import latticeWgsl from '../../../../../../../../src/core/random/lattice.wgsl?raw';
import { expect, it } from 'vitest';
import source from '../../../../../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps.wgsl?raw';
import { barWeight, gaussian, hash, measuredShare } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/profile.twin';
import { declaration } from '../../../../../../../../tools/build/twin.mjs';
import { able, runNative } from '../../../../../../helpers/native';

const names = ['TURN', 'gaussian', 'hash', 'barWeight', 'measured_share'];
const clouds = source.slice(source.indexOf('const SUN_RADIUS_KPC'), source.indexOf('const SHIELD_INDEX'));
const probe = `${latticeWgsl}
${clouds}
@group(0) @binding(0) var<storage, read> data: array<f32, 8>;
@group(0) @binding(1) var<storage, read> samples: array<vec4f, 6>;
@group(0) @binding(2) var<storage, read_write> result: array<vec4f, 6>;
${names.map(name => declaration(source, name)).join('\n')}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = samples[id.x];
  let bar = vec4f(p.w, .75, 4., -1.);
  result[id.x] = vec4f(bitcast<f32>(hash(i32(id.x) - 3, -7, id.x)), gaussian(p.z),
    barWeight(bar, p.z), measured_share(p.x, p.y));
}`;

it.runIf(able)('matches the gas shader across the angular seam and both cloud boundaries', () => {
  const data = [3, 2, 5, 1, 4, 5, 1, 2];
  const samples = Float32Array.of(
    8.2, 0, 0, 0, 8.2, -.38, -3.1, .5, 8.2, 1.1, 3.1, 1,
    7.6, .05, -1, .75, 8.55, -.5, 1, 1, 12, 2, -6.3, .125,
  );
  const chip = runNative(probe, [Float32Array.from(data), samples, new Float32Array(samples.length)], 6);
  const words = new Uint32Array(chip.buffer);
  for (let i = 0; i < 6; i++) {
    const j = 4 * i, angle = samples[j + 2]!;
    expect(hash(i - 3, -7, i)).toBe(words[j]);
    expect(gaussian(angle)).toBeCloseTo(chip[j + 1]!, 6);
    expect(barWeight([samples[j + 3]!, .75, 4, -1], angle, data)).toBe(chip[j + 2]);
    expect(measuredShare(samples[j]!, samples[j + 1]!)).toBeCloseTo(chip[j + 3]!, 5);
  }
});
