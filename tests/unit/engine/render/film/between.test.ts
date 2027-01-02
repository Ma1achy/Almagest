import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { source } from '../../../../../src/engine/render/film/pass.gpu';

const part = (from: string, to: string) => { const a = source.indexOf(from), b = source.indexOf(to, a + 1); if (a < 0 || b < 0) throw Error('The shader has changed: ' + from); return source.slice(a, b); };
const exec = new WgslExec(new WgslParser().parse(`
  @group(0) @binding(0) var<storage, read> given: array<u32>;
  @group(0) @binding(1) var<storage, read_write> out: array<f32>;
  var<private> sh_counts: array<u32,192>;
  ${part('// source: OURS, how light lies within one bin', '// A common layout')}
  ${part('const METER_FROM', 'var<workgroup> group_bins')}
  ${part('fn meter_ev', '@compute @workgroup_size(256)\nfn meter_tiles')}
  @compute @workgroup_size(1) fn main() {
    for (var i = 0u; i < 192u; i++) { sh_counts[i] = given[i]; }
    let reading = light_reading(false);
    out[0] = reading.x;
    out[1] = reading.y;
  }`));
const patches = [[.55, .12], [.2, .2], [.25, .8]] as const;
function read(stops: number): readonly [number, number] {
  const counts = new Uint32Array(192), out = new Float32Array(2);
  for (const [share, light] of patches) {
    const at = Math.log2(light) + stops + 24, bin = Math.floor(at) + 1, f = at % 1, weight = Math.round(65536 * share);
    counts[bin]! += weight;
    counts[64 + bin]! += Math.round(255 * f * weight);
    counts[128 + bin]! += Math.round(255 * f * f * weight);
  }
  exec.dispatchWorkgroups('main', 1, { 0: [counts, out] });
  return [out[0]!, out[1]!];
}

it('reads light on film that rises through ten stops without a step, in its mean and in its highlights', () => {
  const RISE = .05;
  let was = read(0), most = 0;
  for (let stops = RISE; stops < 10; stops += RISE) {
    const now = read(stops);
    now.forEach((x, k) => { most = Math.max(most, Math.abs(x - was[k]! - RISE)); });
    was = now;
  }
  console.log('film, step beyond the rise', most.toFixed(3));
  expect(most).toBeLessThan(.05);
});
