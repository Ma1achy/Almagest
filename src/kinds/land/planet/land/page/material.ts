import { GROUND_CELL_M, NEAR_BYTES, groundEye, groundMatterCode, groundStatsCode, groundWords } from '../../../../../engine/render/matter/surface/ground';
import type { Bands } from '../../../../../core/physics/light/emission/bands';
import type { TracePart } from '../../../../../engine/render/worlds/trace-part.gpu';
import type { Sphere } from '../../../../../engine/simulate/worlds/scene';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { listOf } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { placeOf } from '../placement';

export const groundFrameWgsl = /* wgsl */`
const GROUND_SEAM = 4.0;
const GROUND_PATCH = 1.4;
const GROUND_GLADE = 8.0;
const GROUND_FIELD = 32.0;
const GROUND_GRAIN = 0.6;
var<private> groundCell: vec3i;
fn broad_noise(P: vec3f, size: f32, s: u32) -> f32 {
  let i = floor(P / size);
  let f = P / size - i;
  let u = f * f * (3.0 - 2.0 * f);
  let c = vec3i(i) + groundCell * i32(GROUND_CELL / size);
  var x = 0.0;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1u) & 1, (k >> 2u) & 1);
    let w = mix(1.0 - u, u, vec3f(o));
    x += w.x * w.y * w.z * (f32(mh(c.x + o.x, c.y + o.y, c.z + o.z, s)) / 8388608.0 - 1.0);
  }
  return x;
}

fn seam_noise(P: vec3f, s: u32) -> f32 { return broad_noise(P, GROUND_SEAM, s); }

struct SoilMix { weights: array<f32, 8>, top: vec4f, total: f32 }
fn soilMix(soils: array<f32, 8>, p: vec3f, fp: f32, seed: u32, broad: vec2f) -> SoilMix {
  var parts = soils;
  var all = 0.0;
  for (var i = 0u; i < 8u; i++) { all += parts[i]; }
  let small = shows(GROUND_PATCH, fp);
  let glade = shows(GROUND_GLADE, fp);
  let f = shows(GROUND_FIELD, fp);
  var v = 0.42 * glade * broad.x + 0.52 * f * broad.y;
  if (small > 0.0) {
    v += 0.6 * small * (0.62 * wave3(p / GROUND_PATCH, seed).w + 0.27 * wave3(p * (3.1 / GROUND_PATCH), seed + 1u).w + 0.11 * wave3(p * (9.7 / GROUND_PATCH), seed + 2u).w);
  }
  let hidden = 0.36 * (1.0 - small * small) + 0.25 * (1.0 - glade * glade) + 0.39 * (1.0 - f * f);
  let pick = 1.0 / (1.0 + exp(-v / (0.172 * sqrt(max(1.0 - hidden, 1e-4)))));
  let soft = 0.04 + 0.4 * min(fp / GROUND_PATCH, 0.1) + 0.5 * sqrt(hidden);
  let lo = pick - soft;
  let hi = pick + soft;
  var past = 0.0;
  var here: array<f32, 8>;
  var top = vec4f(0.0);
  for (var i = 0u; i < 8u; i++) {
    let w = parts[i] / max(all, 1e-6);
    here[i] = 0.0;
    if (w <= 0.0) { continue; }
    let to = past + w;
    let over = max(min(to, hi) - max(past, lo), 0.0) + max(min(to, -lo) - past, 0.0) + max(to - max(past, 2.0 - hi), 0.0);
    let part = mix(w, over / (hi - lo), f);
    past += w;
    here[i] = part;
    if (part > top.x) { top = vec4f(part, top.xyz); } else if (part > top.y) { top = vec4f(top.x, part, top.yz); } else if (part > top.z) { top = vec4f(top.xy, part, top.z); } else if (part > top.w) { top.w = part; }
  }
  return SoilMix(here, top, all);
}

struct GroundFrame { atM: vec3f, basis: mat3x3f, seed: u32 }
fn groundFrame(cellIndex: vec3i, P: vec3f, heightM: f32) -> GroundFrame {
  groundCell = cellIndex;
  let rest = P / GROUND_CELL - floor(P / GROUND_CELL);
  var c = floor(P / GROUND_CELL);
  if (any(min(rest, vec3f(1.0) - rest) * GROUND_CELL < vec3f(GROUND_SEAM))) { c = floor((P + GROUND_SEAM * vec3f(seam_noise(P, 61u), seam_noise(P, 62u), seam_noise(P, 63u))) / GROUND_CELL); }
  let cell = groundCell + vec3i(c);
  let z = normalize(vec3f(cell) + 0.5);
  let x = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(z.z) < 0.9), z));
  let y = cross(z, x);
  let l = P - (c + 0.5) * GROUND_CELL;
  let p = vec3f(dot(l, x), dot(l, y), heightM);
  return GroundFrame(p, mat3x3f(x, y, z), mh(cell.x, cell.y, cell.z, 60u));
}`;

export function materialFrame() {
  return `const GROUND_CELL = ${GROUND_CELL_M}.0;\n${groundFrameWgsl}`;
}

interface Underfoot { sphere: Pick<Sphere, 'land' | 'air' | 'radiusM'>; row: number; n: Vector3 }

function materials(ground: Underfoot, bands: Bands) {
  const { sphere, n, row } = ground, place = placeOf(sphere);
  const names = listOf(sphere.land!);
  return {
    key: JSON.stringify([place, bands, names]),
    eye: groundEye(n, sphere.radiusM, row, place),
    table: () => groundWords(names, place, bands),
  };
}

export const closeMaterial = (groundMatterWgsl: string) => ({
  id: 'close', module: groundMatterCode(groundFrameWgsl + '\n' + groundMatterWgsl), at: { lie: 'o = ground_near(o, off);' },
  materials, bytes: NEAR_BYTES, statistics: groundStatsCode,
  disabled: groundEye([0, 0, 0], 0, -1, { seed: 0, gravity: 1, ageGyr: 0, air: false, rainMm: 0 }),
} satisfies TracePart & Record<string, unknown>);
