import { limbDarkening, SUN_RADIUS_M, type Sphere } from '../../src/engine/body/scene';
import trace from '../../src/engine/body/shaders/trace.wgsl?raw';
import light from '../../src/engine/body/shaders/light.wgsl?raw';
import { LAYER_TEXELS } from '../../src/engine/body/tables';
import { leaves, starPart, starRows, STARS, type StarLook } from '../../src/kinds/star/star';
import { coronaPart, CoronaRows } from '../../src/kinds/star/corona';
import { followLines, LINE_LAYERS, OPEN, WHITE_LAYERS } from '../../src/kinds/star/white-corona';
import { runNative } from './made/native';

export const sun: Sphere & { star: StarLook } = {
  id: 'Sun', temperatureK: 5772, radiusM: SUN_RADIUS_M, position: [0, 0, 0],
  star: { seed: 31, gravity: 274, day: 2.19e6, axes: [1, 0, 0, 0, 0, -1, 0, 1, 0] },
};
export const ray = (distanceR: number, impactR: number, azimuthRad = 0) =>
  [distanceR, Math.asin(impactR / distanceR), azimuthRad, 0];

const outward = trace.match(/\/\/ #place envelope\s+if \(([^)]+)\) \{ continue; \}/)![1];
const geometry = `
${light.slice(light.indexOf('struct Ball'), light.indexOf('struct Source'))}
struct View { focal: f32 }
const view = View(480.0);
@group(0) @binding(0) var<storage, read> rays: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> found: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let q = rays[id.x];
  var b: Ball;
  b.dir = vec3f(0.0, 0.0, -1.0);
  b.dist = q.x;
  b.radius = 1.0;
  b.sin_a = 1.0 / b.dist;
  b.star = 1.0;
  let d = vec3f(sin(q.y) * cos(q.z), sin(q.y) * sin(q.z), -cos(q.y));
  let m = cross(d, b.dir);
  let sin_t = length(m);
  let cos_t = dot(d, b.dir);
  let p = sin_t * b.dist;
  let narrow = b.sin_a < 0.7;
  let pixel = 1.0 / view.focal;
  var through = vec3f(1.0);
  var light = vec3f(0.0);
  var dist = 0.0;
`;

export function ordinary(rays: number[], star = sun, um = .55, surface = false) {
  const bands = { channels: [0, 1, 2].map((): [number, number][] => [[um, 1]]), z: 0 };
  const first = starRows(star, star.star, 0, v => [v[0]!, v[1]!, v[2]!], bands, 0n);
  const rows = new Float32Array(STARS * first.length);
  rows.set(first);
  const limb = limbDarkening(star.temperatureK, um);
  const centre = leaves(star.temperatureK, um) / (1 - limb / 3);
  const code = `${geometry}
  b.glow = vec3f(${centre});
  b.albedo = vec3f(${limb});
  ${starPart.at.envelope}
  if (!(${outward})) {
    ${starPart.at.over}
    if (${surface} && p < 1.0 && cos_t > 0.0) {
      let mu = sqrt(1.0 - p * p);
      let normal = normalize(cross(b.dir, m) * b.dist * cos_t - b.dir * p * sin_t - d * mu);
      light += star_light(b, 0u, normal, mu);
    }
  }
  found[id.x] = vec4f(light / ${centre ? 'b.glow' : '1.0'}, p);
}
${starPart.module.replace('@binding(19)', '@binding(1)')}`;
  return runNative(code, [Float32Array.from(rays), rows, new Float32Array(rays.length)], rays.length / 4);
}

const field = followLines({ m: [0, 0, 1], rss: 2.5, poles: [] });
export function magnetic(rays: number[], mode: 'hot' | 'white' | 'uniform', radiusMm = 695.7) {
  const table = new Float32Array(4 * LAYER_TEXELS * (1 + WHITE_LAYERS));
  const start = 4 * LAYER_TEXELS, belt = start * (1 + LINE_LAYERS);
  if (mode === 'uniform') {
    for (let i = start; i < belt; i += 4) table[i + 3] = OPEN;
    table.fill(1e3, belt);
  } else {
    table.set(field.lines, start);
    table.set(field.belt, belt);
  }
  table.set([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0]);
  table.set([radiusMm, sun.star.seed, 0, mode === 'hot' ? 1 : 3, 0, 1, 0, 1], CoronaRows.float('own'));
  table.set([1, 1, 1, 0, 1, 1, 1, 0], CoronaRows.float('line'));
  const shader = coronaPart.module
    .replace(/^@group.*$/m, '@group(0) @binding(1) var<storage, read> rows: array<vec4f>;')
    .replace(/^fn co_row.*$/m, 'var<private> reads: u32; fn co_row(i: u32) -> vec4f { if (i >= CO_LINES) { reads++; } return rows[i]; }')
    .replace(/^fn co_threads.*$/m, 'fn co_threads(id: vec2u) -> vec3f { return vec3f(rays[id.x].w); }');
  const code = `${geometry}
  for (var i = 0u; i < 1u; i++) {
    ${coronaPart.at.envelope}
  }
  found[id.x] = vec4f(light, f32(reads));
}
${coronaPart.shares!.join('\n')}
${shader}`;
  return runNative(code, [Float32Array.from(rays), table, new Float32Array(rays.length)], rays.length / 4);
}
