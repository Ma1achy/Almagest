import { BALL_FLOATS, BallRows, type BodyFrame } from './frame';
import type { TracePart } from './parts';
import tables from './shaders/tables.wgsl?raw';

export const TILE_LIST = 4096;
export const TILE_KINDS = ['clear', 'points', 'faces', 'ground', 'all'] as const;
export type TileKind = typeof TILE_KINDS[number];

function span(code: string, start: string, stop: string): string {
  const i = code.indexOf(start), j = code.indexOf(stop, i + start.length);
  if (i < 0 || j < 0) throw new Error(`Keep the shared trace between "${start}" and "${stop}"`);
  return code.slice(i, j);
}
const group = '@compute @workgroup_size(8, 8)';
const plane = '  var p = (vec2f(id.xy)';
const light = '  var light = vec3f(0.0);';
const offset = '    var m = cross(d, b.dir);';
const ramp = '        c = clamp(0.5 + inside';
const stores = '  textureStore(layer_light';
const view = (code: string) => span(code, 'struct View {', '@group(1) @binding(0)');
const balls = (code: string) => span(code, 'struct Ball {', 'struct Source {') + span(code, '@group(0) @binding(1) var<storage, read> balls:', '@group(0) @binding(2)');
const disc = (code: string) => span(code, offset, '    var c = 1.0;');
const tiny = (code: string) => span(code, '      let o = (p - b.at)', '      c = 3.14159265');

const flags = { star: 1, rings: 2, towns: 4, thingsun: 8, sky: 16, sunview: 32, points: 64 };
const groundParts = ['close', 'living', 'mist', 'sunview', 'thingsun', 'towns', 'rings', 'gas', 'ringforms', 'tilted'];
const local = [...groundParts, 'star', 'sun', 'giant', 'zodiac'];
export function groundTrace(parts: readonly TracePart[]) {
  return parts.every(p => local.includes(p.id)) ? parts.filter(p => groundParts.includes(p.id)) : parts;
}
export function tileFlags(parts: readonly TracePart[], view?: Pick<BodyFrame, 'balls' | 'width' | 'height' | 'focal'>): number {
  const mask = parts.reduce((mask, { id }) => mask | (local.includes(id) ? 0 : flags.sky)
    | (Object.hasOwn(flags, id) ? flags[id as keyof typeof flags] : 0), 0);
  if (!view || mask & (flags.sky | flags.rings) || parts.some(p => p.id === 'zodiac')) return mask;
  const focalPx = Math.fround(view.focal);
  const corner = Math.hypot(1, view.width / (2 * focalPx), view.height / (2 * focalPx));
  // source: trace.wgsl pixel and POINT_PX. asin(x) <= pi/2 x < 2 x over the disc.
  const limit = 0.6 / (2 * focalPx * corner * Math.sqrt(corner));
  for (let i = BallRows.float('disc', 'sin'); i < view.balls.length; i += BALL_FLOATS) {
    if (!(view.balls[i]! < limit)) return mask;
  }
  return mask | flags.points;
}

export function listedTrace(code: string): string {
  const lines = span(code, '@group(1) @binding(0) var<uniform> strip:', '@group(0) @binding(5)');
  const place = span(code, '  let id = place +', '  if (any(vec2f(id.xy)');
  return code.replace(lines, `@group(1) @binding(0) var<uniform> body_tiles: array<vec4u, ${TILE_LIST / 4}>;\n`)
    .replace(place, `  let tile = place.x / 8u;
  let origin = body_tiles[tile / 4u][tile % 4u];
  let id = vec3u(origin & 65535u, origin >> 16u, 0u) + vec3u(place.x % 8u, place.y, 0u);
`);
}

export function shortTrace(code: string, kind: 'clear' | 'points' | 'faces', mirror: boolean): string {
  const setup = span(code, 'const PACKED_BLACK', 'fn unpack_light') + view(code) +
    span(code, '@group(1) @binding(0) var<uniform> strip:', 'const EDGE_PX');
  const start = span(code, group, plane);
  const water = mirror ? '@group(0) @binding(25) var water_mirror: texture_storage_2d<rgba32uint, write>;\n' : '';
  const end = `
  if ((view.tile_flags & ${flags.thingsun}u) != 0u) { part = 0.0315; }
  ${mirror ? 'textureStore(water_mirror, id.xy, vec4u(0u, PACKED_BLACK, PACKED_BLACK, 0u));' : ''}
` + span(code, '  textureStore(layer_through', '\n}') + '\n}';
  if (kind === 'clear') return listedTrace(setup + water + start + `
  textureStore(layer_light, id.xy, vec4u(PACKED_BLACK, 0u, 0u, 0u));
  let through = vec3f(1.0);
  var part = 0.0;
  let dist = 0.0;` + end);
  const face = span(code, 'struct Ball {', 'struct AirData {') +
    span(code, 'struct AirData {', 'fn air_phase') + span(code, 'const EDGE_PX', group);
  const finish = span(code, '    light += through * c * seen;', stores) + span(code, stores, '  textureStore(layer_through');
  const loop = span(code, plane, offset);
  if (kind === 'points') return listedTrace(setup + water + face + start + loop + `
    let r_px = asin(b.sin_a) / pixel;
    if (r_px >= POINT_PX) { continue; }
${tiny(code)}
    let ${span(code, 'c = 3.14159265', '\n')}
    let seen = face_light(b, FACE_WHOLE, vec3f(0.0), 1.0, vec3f(0.0), d, 0.0, pixel).mean;
    let far = b.dist;
` + finish + end);
  return listedTrace(setup + water + face + start + loop +
    span(code, offset, '    var hazed =') + span(code, '    if (tiny)', '      // Air lies') +
    '      if (r_px > LAND_PX && b.land > 0.5) { continue; }\n' + span(code, ramp, '\n      }') + `
    }
    let face = face_light(b, asked, normal, mu, side, d, inside, pixel);
    seen = select(face.mean, face.point, asked == FACE_POINT);
` + finish + end);
}

function ringBounds(module: string): string {
  return span(module, 'struct Ring {', 'const RING_RUNGS') +
    span(module, 'fn tilt_axes(', 'fn tilt_row(') + span(module, 'fn tilt_reach(', 'fn tilt_between(') +
    ['fn sq(', 'fn ring_side(', 'fn ring_axes('].map(f => span(module, f, '\n')).join('\n') + `
fn across_rings(d: vec3f, p: vec2f, len: f32, pixel: f32) -> bool {
  ${span(module.slice(module.indexOf('fn tilts_meet(')), 'for (var k', '    let h = (reach.y')}
    return true;
  }
  for (var k = 0u; k < rings.count; k++) {
    let R = rings.list[k];
    let b = balls[R.ball];
    ${span(module.slice(module.indexOf('fn rings_meet(')), 'let down = dot(R.pole, d);', '    let form = ring_formed')}
    return true;
  }
  return false;
}
`;
}

function dustBounds(module: string): string {
  return span(module, '@group(0)', 'fn zodi_phase') + `
fn across_dust(d: vec3f) -> bool {
  let far = 1e30;
  ${span(module, 'let count = min(', '  let stars =')}
  ${span(module, 'for (var k = 0u; k < count;', '    let w = max(')}
    return true;
  }
  return false;
}
`;
}

export function sortCode(code: string, parts: readonly TracePart[]): string {
  const rings = parts.find(p => p.id === 'rings'), dust = parts.find(p => p.id === 'zodiac');
  const sun = parts.find(p => p.id === 'sun')?.module, giant = parts.find(p => p.id === 'giant')?.module;
  const row = (module: string, start: string) => span(module, start, '\n') + '\n';
  const land = span(code, 'struct Soil {', '@group(0) @binding(9)') +
    span(code, 'const LAND_TABLE', 'const LAND_PROBES') + span(code, 'var<private> ground:', 'const LAND_STEPS') +
    span(code, 'struct Path {', 'fn path_height') + span(code, 'fn path_at(', '// The place at `v`');
  const air = span(code, 'struct AirData {', 'fn air_dust');
  return view(code) + balls(code) + land + air + span(code, 'const EDGE_PX', 'fn spline') +
    (sun || giant ? row(code, '@group(0) @binding(16)') + tables : '') +
    (sun ? ['const SUN_LINE =', 'const SUN_PX =', 'fn sun_row(', 'fn sun_here('].map(key => row(sun, key)).join('') : '') +
    (giant ? row(giant, 'fn giant_row(') + row(giant, 'fn giant_turned(') + span(giant, 'fn gi_sphere(', 'fn gi_veil(') : '') +
    (rings ? ringBounds(rings.module) : '') + (dust ? span(code, 'const KM_PER_AU', 'const COVERS_MAX') + dustBounds(dust.module) : '') + `
fn reaches_land(low: vec3f, d: vec3f, far: f32, power: f32, half2: f32) -> bool {
  ${span(code.slice(code.indexOf('fn land_hit(')), 'let R =', '  if (q.last <= begin)')}
  return q.last > begin;
}
fn reaches_air(b: Ball, eye: vec3f, d: vec3f) -> bool {
  ${span(code.slice(code.indexOf('fn air_on(')), 'let along =', '  if (half2 <= 0.0)')}
  return half2 > 0.0 && -along + sqrt(max(half2, 0.0)) > 0.0;
}
fn body_class(id: vec3u) -> u32 {
  let flags = view.tile_flags;
  if ((flags & ${flags.sky}u) != 0u) { return 4u; }
${span(code, plane, light)}
  ${rings ? 'if (across_rings(d, p, len, pixel)) { return 4u; }' : ''}
  ${dust ? 'if (across_dust(d)) { return 4u; }' : ''}
  var kind = 0u;
  for (var i = 0u; i < view.balls; i++) {
    let b = balls[i];
${disc(code)}
    let star = b.star > 0.5;
    let shaded = !star && (flags & ${flags.rings | flags.towns | flags.sunview}u) != 0u;
    if (tiny) {
${tiny(code)}
      kind = max(kind, select(1u, 3u, shaded));
      continue;
    }
    if (narrow && cos_t <= 0.0) { continue; }
    if (r_px > LAND_PX) {
      if (b.id + 1u == view.live_row && (view.live_sky != 0u || inside >= -0.5)) { kind = 3u; continue; }
      ${giant ? `if (star && giant_row(0u).w == f32(b.id)) {
        let env = giant_row(4u).y;
        ${span(giant, 'let offset = cross(b.dir, m)', '  return giant_ray(').replace('giant.env', 'env')}
        let span_ = gi_sphere(giant_turned(offset) * away - way * back, way, env);
        if (span_.x <= span_.y || inside >= -0.5) { return 4u; }
      }` : ''}
      if (star && (flags & ${flags.star}u) != 0u && b.dist * sin_t / b.radius <= 8.0) { return 4u; }
      var reaches = has_air(b.id) && reaches_air(b, -b.dir * b.dist, d);
      if (b.land > 0.5) {
        ground = u32(b.land) - 1u;
        reaches = reaches || reaches_land(d * (b.dist * cos_t) - b.dir * b.dist, d, b.dist * cos_t, b.power, half2 * b.dist * b.dist);
      }
      if (reaches) { kind = 3u; }
    }
    ${sun ? 'if (star && sun_here(b) && (inside >= -0.5 || sun_row(SUN_LINE + 1u).w > 0.0)) { return 4u; }' : ''}
    if (inside < -0.5) { continue; }
    if (star && (flags & ${flags.star}u) != 0u && (b.dist - b.radius) / (view.focal * b.radius) * LAND_PX <= 1.0) { return 4u; }
    kind = max(kind, select(2u, 3u, shaded));
  }
  return kind;
}

fn point_class(origin: vec2u, i: u32) -> u32 {
  if (i >= view.balls) { return 0u; }
  let b = balls[i];
  if (b.ahead < 0.5) { return 0u; }
  let lo = (vec2f(origin) + 0.5 - 0.5 * view.size) / view.focal;
  let hi = (vec2f(origin + 7u) + 0.5 - 0.5 * view.size) / view.focal;
  if (any((lo - b.at) * view.focal >= vec2f(2.0)) || any((hi - b.at) * view.focal <= vec2f(-2.0))) { return 0u; }
  let shaded = b.star <= 0.5 && (view.tile_flags & ${flags.towns | flags.sunview}u) != 0u;
  return select(1u, 3u, shaded);
}

struct BodyDispatch { count: atomic<u32>, y: u32, z: u32, pad: u32 }
@group(1) @binding(0) var<uniform> strip: vec4u;
@group(1) @binding(1) var<storage, read_write> lists: array<u32>;
@group(1) @binding(2) var<storage, read_write> commands: array<BodyDispatch, 5>;
@group(1) @binding(3) var<storage, read_write> empty_tiles: array<u32>;
var<workgroup> tile_class: atomic<u32>;
fn submit_tile(at: u32, kind: u32) -> bool {
  if (kind == 0u && empty_tiles[at] != 0u) { return false; }
  empty_tiles[at] = select(0u, 1u, kind == 0u);
  return true;
}
@compute @workgroup_size(8, 8)
fn sort_body(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_id) lane: vec3u) {
  let origin = tile.xy * 8u + strip.xy;
  let id = vec3u(origin + lane.xy, 0u);
  if ((view.tile_flags & ${flags.points}u) != 0u) {
    for (var i = lane.y * 8u + lane.x; i < view.balls; i += 64u) {
      let kind = point_class(origin, i);
      if (kind > 0u) { atomicMax(&tile_class, kind); }
    }
  } else if (all(vec2f(id.xy) < view.size)) {
    let kind = body_class(id);
    if (kind > 0u) { atomicMax(&tile_class, kind); }
  }
  workgroupBarrier();
  if (any(lane.xy != vec2u(0u))) { return; }
  let kind = atomicLoad(&tile_class);
  let at = origin.y / 8u * ((u32(view.size.x) + 7u) / 8u) + origin.x / 8u;
  if (!submit_tile(at, kind)) { return; }
  let slot = atomicAdd(&commands[kind].count, 1u);
  if (slot == 0u) { commands[kind].y = 1u; commands[kind].z = 1u; }
  lists[kind * ${TILE_LIST}u + slot] = origin.x | (origin.y << 16u);
}
`;
}
