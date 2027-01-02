import fresnel from '../../../../../../src/core/physics/light/fresnel.wgsl?raw';
import { runNative, runReference } from '../../../../helpers/native';
import { hash } from '../../../../../../src/kinds/life/microscopic/noise';
import { Rng, add, scale, unit } from '../../../../../../src/kinds/life/microscopic/view/geometry';
import { type Sand, type Sight } from '../../../../../../src/kinds/life/microscopic/sand';
import rayStep from '../../../../../../src/core/math/integration/ray-step.wgsl?raw';
import z from '../../../../../../src/kinds/life/microscopic/tissues/geometry.wgsl?raw';
import numbers from '../../../../../../src/core/math/numbers.wgsl?raw';
import source from '../../../../../../src/kinds/life/microscopic/ground/sand.wgsl?raw';

const shader = `${rayStep}
${z}
${fresnel}
${numbers}
${source.slice(0, source.indexOf('@compute'))
  .replace('@group(0) @binding(0) var<uniform> sand: Sand;', 'var<private> sand: Sand;')
  .replace(/^@group\(0\) @binding\([456]\).*$/gm, '')}
@group(0) @binding(0) var<storage, read> params: array<vec4f>;
@group(0) @binding(4) var<storage, read> rays: array<vec4f>;
@group(0) @binding(5) var<storage, read> seeds: array<u32>;
@group(0) @binding(6) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  sand.lo = params[0].xyz;
  sand.cell = params[0].w;
  sand.n = vec3u(params[1].xyz);
  sand.list = u32(params[1].w);
  sand.axis = params[2].xyz;
  sand.px = params[2].w;
  sand.sun = params[3].xyz;
  sand.sun_cos = params[3].w;
  sand.sun_col = params[4].xyz;
  sand.share_dark = params[4].w;
  sand.share = params[5];
  seed = seeds[id.x];
  let o = rays[id.x * 2u];
  let d = rays[id.x * 2u + 1u];
  var light = vec3f(0.0);
  if (o.w > 0.0) {
    light = path(o.xyz, d.xyz, 0.0, o.w);
  } else {
    let h = walk(o.xyz, d.xyz, sand.px, 0.0, 1e18, -2);
    if (h.g >= 0) {
      take(h.g);
      let p = o.xyz + d.xyz * h.t;
      light = vec3f(beam(p, side(p, sand.px), d.xyz, params[6].xyz, sand.px, h.g));
    }
  }
  result[id.x] = vec4f(light, 1.0);
}`;

// source: sand.wgsl path takes up to seven draws at each of 40 corners, beam takes three at each of ten points.
const drawsPerRay = 7 * 40;
const reference = shader
  .replace(/^fn chance\(\).*$/m, `fn chance() -> f32 { let i = seed; seed++; return draws[i]; }`)
  .replace('seeds: array<u32>', 'draws: array<f32>')
  .replace('seed = seeds[id.x];', `seed = id.x * ${drawsPerRay}u;`)
  .replace('vec4f(light, 1.0)', `vec4f(light, f32(seed - id.x * ${drawsPerRay}u))`);

export function sandRays(s: Sand, w: Sight, o: { mode: string; W: number; H: number; ap: number; at: number[][] }) {
  const cumulative = s.bed.share.map((_, i) => s.bed.share.slice(0, i + 1).reduce((x, y) => x + y));
  const detector = unit(add(add(scale(w.right, .75), w.up, .55), w.back, .3));
  const params = Float64Array.from([...s.lo, s.cell, ...s.n, s.from.length, ...s.axis, w.px, ...w.sun, w.sunCos,
    ...w.sunCol, cumulative[4]!, ...cumulative.slice(0, 4), ...detector, 0]);
  const grid = new Uint32Array(s.from.length + s.list.length);
  grid.set(s.from);
  grid.set(s.list, s.from.length);
  const rays = new Float64Array(o.at.length * 8), seeds = new Uint32Array(o.at.length);
  o.at.forEach(([x, y], i) => {
    const r = new Rng(hash(x!, y!, 0, 77) | 0);
    const focus = add(scale(w.right, (x! + r.next() - o.W / 2) * w.px), w.up, (o.H / 2 - y! - r.next()) * w.px);
    if (o.mode === 'light') {
      const angle = 2 * Math.PI * r.next(), radius = o.ap * Math.sqrt(r.next());
      const eye = add(add(scale(w.back, w.dist), w.right, radius * Math.cos(angle)), w.up, radius * Math.sin(angle));
      rays.set([...eye, w.px / w.dist, ...unit(add(focus, eye, -1)), 0], i * 8);
      seeds[i] = r.s;
    } else {
      rays.set([...add(focus, w.back, Math.max(3 * s.field, 5000)), 0, ...scale(w.back, -1), 0], i * 8);
      seeds[i] = hash(x!, y!, 0, 5);
    }
  });
  const ids = new Uint32Array(s.ids.buffer), count = seeds.length;
  const draws = new Float64Array(count * drawsPerRay);
  seeds.forEach((seed, i) => {
    const r = new Rng(seed);
    for (let j = 0; j < drawsPerRay; j++) draws[i * drawsPerRay + j] = r.next();
  });
  const actual = runNative(shader, [Float32Array.from(params), Float32Array.from(s.balls), ids, grid, Float32Array.from(rays), seeds, new Float32Array(4 * count)], count);
  const samples = runReference(reference, [params, s.balls, ids, grid, rays, draws, new Float64Array(4 * count)], count);
  return { actual, samples, drawsPerRay };
}
