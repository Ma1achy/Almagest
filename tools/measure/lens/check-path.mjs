// The chip's bent path against the old program's numbers (tests/unit/engine/simulate/light/lens/path/index.json), on the software adapter: node tools/measure/lens/check-path.mjs
import { readFileSync } from 'node:fs';
import { runWgsl, wgsl } from './run-wgsl.mjs';
const at = f => new URL(`../../${f}`, import.meta.url).pathname, scenes = JSON.parse(readFileSync(at('tests/unit/engine/simulate/light/lens/path/index.json'), 'utf8'));
const code = `@group(0) @binding(0) var<storage, read> path_mass: array<PathMass>;\n@group(0) @binding(1) var<storage, read> path_ball: array<PathBall>;\n@group(0) @binding(2) var<uniform> path_count: vec4u;\n@group(0) @binding(3) var<storage, read> ways: array<vec4f>;\n@group(0) @binding(4) var<storage, read_write> out: array<vec4f>;\n${wgsl(at('src/engine/render/light/lens/shaders/path.wgsl'))}
@compute @workgroup_size(8) fn main(@builtin(global_invocation_id) i: vec3u) { if (i.x + 1u >= arrayLength(&ways)) { return; } let e = path_end(ways[0].xyz, ways[i.x + 1u].xyz); out[2u * i.x] = vec4f(e.d, f32(e.state)); out[2u * i.x + 1u] = vec4f(e.x, 0.0); }`;
export function rows(s) {   // struct PathMass
  const all = s.holes.reduce((a, h) => a + h[3], 0), c = [0, 1, 2].map(i => s.holes.reduce((a, h) => a + h[i] * h[3], 0) / all), R = s.group ? Math.max(s.group * all, 20 * Math.max(...s.holes.map(h => Math.hypot(h[0] - c[0], h[1] - c[1], h[2] - c[2])))) : 0;
  return Float32Array.from(s.holes.flatMap(h => [h[0], h[1], h[2], h[3], h[4], h[5], h[6], 600 * h[3], ...c, R, 150 * h[3], s.group ? 1 : 0, all, 0]));
}
const jobs = scenes.map(s => ({ code, entry: 'main', groups: [Math.ceil(s.rays.length / 8), 1, 1], out: { binding: 4, bytes: 32 * s.rays.length },
  buffers: [{ binding: 0, data: rows(s) }, { binding: 1, data: new Float32Array(8) }, { binding: 2, uniform: true, data: Uint32Array.of(s.holes.length, 0, 0, 0) }, { binding: 3, data: Float32Array.from([...s.eye, 0, ...s.rays.flatMap(r => [r[0], r[1], r[2], 0])]) }] }));
let bad = 0;
(await runWgsl(jobs)).forEach((b, k) => {
  const v = new Float32Array(b), s = scenes[k], miss = []; let fate = 0;
  s.rays.forEach((r, i) => { if ((v[8 * i + 3] === 0) !== (r[3] === 0)) fate++; else if (r[3]) miss.push(Math.hypot(v[8 * i] - r[7], v[8 * i + 1] - r[8], v[8 * i + 2] - r[9])); });
  // 3e-5 for half the rays: near a spinning hole 32-bit numbers give 2.6e-5, as in the old study; the others stay under 2e-5.
  miss.sort((a, b) => a - b); const mid = miss[miss.length >> 1], most = miss.at(-1); console.log(`${s.name}: rays ${s.rays.length}, other fate ${fate}, half under ${mid.toExponential(1)} rad, worst ${most.toExponential(1)}`); if (fate || mid > 3e-5 || most > 3e-3) bad++;
});
console.log(bad ? `${bad} scenes out of tolerance` : 'All within: half the rays 3e-5 rad, the worst 3e-3'); process.exit(bad ? 1 : 0);
