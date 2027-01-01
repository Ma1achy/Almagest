import { expect, it } from 'vitest';
import { drawNative } from '../../../../helpers/native';
import phase from '../../../../../../src/engine/render/shaders/phase.wgsl?raw';
import closure from '../../../../../../src/engine/render/volume/march/closure.wgsl?raw';
import sends from '../../../../../../src/engine/render/volume/march/steam/sends.wgsl?raw';

const probe = `
@group(0) @binding(0) var<storage, read> asked: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> found: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  found[id.x] = steamSends(asked[id.x].x, asked[id.x].w, asked[id.x].y, asked[id.x].z, vec4f(1.0)).x;
}`;
const WAYS = 3000, STEPS = 120, GOLDEN = 2.399963229728653;
const onSphere = (i: number, turn: number) => { const z = 1 - (2 * i + 1) / WAYS, r = Math.sqrt(1 - z * z), a = GOLDEN * i * turn; return [r * Math.cos(a), r * Math.sin(a), z] as const; };
function sentByBall(depth: number) {
  const k = depth / 2, asked = new Float32Array(4 * WAYS * STEPS), share = new Float64Array(WAYS * STEPS), edge = (j: number) => j ? 1e-5 ** (1 - j / STEPS) : 0;
  for (let i = 0; i < WAYS; i++) {
    const n = onSphere(i, 1), any = onSphere((i * 1297 + 611) % WAYS, 1.7), out = Math.sign(n[0] * any[0] + n[1] * any[1] + n[2] * any[2]), w = any.map(x => x * out), mu = n.reduce((sum, x, c) => sum + x * w[c]!, 0);
    for (let j = 0; j < STEPS; j++) {
      const from = 2 * mu * edge(j), to = 2 * mu * edge(j + 1), p = n.map((x, c) => x - w[c]! * (from + to) / 2), half = Math.sqrt(Math.max(1 - p[0]! ** 2 - p[1]! ** 2, 0));
      asked.set([-w[2]!, k * (half - p[2]!), k * (half + p[2]!), k * (from + to) / 2], 4 * (i * STEPS + j));
      share[i * STEPS + j] = mu * (Math.exp(-k * from) - Math.exp(-k * to));
    }
  }
  const found = drawNative([phase, closure, sends, probe].join('\n'), [asked, new Float32Array(WAYS * STEPS)], [WAYS * STEPS, 1]);
  // source: a ball of radius one takes the light of its disc, pi; each place of its 4 pi sends over a half sphere of 2 pi
  return 8 * Math.PI * share.reduce((sum, x, i) => sum + x * found[i]!, 0) / WAYS;
}

it('sends no more light out of a ball of steam than falls on it, and nearly all of it when the ball is thick', () => {
  const sent = [0.1, 1, 5, 20, 60, 300, 2000].map(sentByBall);
  console.log(JSON.stringify(sent.map(x => x.toFixed(3))));
  for (const share of sent) expect(share).toBeLessThan(1);
  expect(sent.at(-1)!).toBeGreaterThan(0.93);
  for (let i = 1; i < sent.length; i++) expect(sent[i]!).toBeGreaterThan(sent[i - 1]!);
}, 120_000);

// source: OURS, 250 000 to 800 000 photons through even balls so deep, scattered evenly at 0.15 of that depth, 1 January 2027: radiance seen from the side over the light of the star, at these places across the disc from the lit edge to the dark one
const ACROSS = [-0.75, -0.42, -0.08, 0.25, 0.58], BY_PHOTONS: readonly (readonly [number, readonly number[]])[] = [
    [8, [0.054, 0.061, 0.061, 0.050, 0.033]],
    [20, [0.103, 0.108, 0.082, 0.057, 0.032]],
    [60, [0.176, 0.134, 0.084, 0.033, 0.015]],
    [200, [0.217, 0.138, 0.055, 0.010, 0.004]],
    [600, [0.233, 0.142, 0.036, 0.003, 0.001]]];
it.each(BY_PHOTONS)('shades a ball of steam %d deep from its lit edge to its dark one as photons do', (depth, real) => {
  const k = depth / 2, asked = new Float32Array(4 * ACROSS.length * STEPS), share = new Float64Array(ACROSS.length * STEPS), edge = (j: number) => j ? 1e-5 ** (1 - j / STEPS) : 0;
  ACROSS.forEach((x, i) => {
    const high = Math.sqrt(1 - x * x);
    for (let j = 0; j < STEPS; j++) {
      const from = 2 * high * edge(j), to = 2 * high * edge(j + 1), p = [high - (from + to) / 2, -x] as const, half = Math.sqrt(Math.max(1 - p[0] ** 2, 0));
      asked.set([0, k * (half - p[1]), k * (half + p[1]), k * (from + to) / 2], 4 * (i * STEPS + j));
      share[i * STEPS + j] = Math.exp(-k * from) - Math.exp(-k * to);
    }
  });
  const found = drawNative([phase, closure, sends, probe].join('\n'), [asked, new Float32Array(ACROSS.length * STEPS)], [ACROSS.length * STEPS, 1]), sent = ACROSS.map((_, i) => share.slice(i * STEPS, (i + 1) * STEPS).reduce((sum, x, j) => sum + x * found[i * STEPS + j]!, 0));
  console.log(JSON.stringify(sent.map(x => x.toFixed(3))), JSON.stringify(real));
  // source: OURS, the square root of light is near to what the eye tells apart; a thin ball is the worst
  const off = Math.sqrt(sent.reduce((sum, x, i) => sum + (Math.sqrt(x) - Math.sqrt(real[i]!)) ** 2, 0) / real.length);
  expect(off).toBeLessThan(depth < 50 ? 0.08 : 0.05);
});
