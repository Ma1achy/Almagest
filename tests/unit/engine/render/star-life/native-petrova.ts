import { able, drawNative, runNative } from '../../../helpers/native';
import {
  MAX_SPARKS,
  STRAND_BLUR_PX,
  arcRows,
  petrovaRows,
  skyRows,
  sparkRows,
  strandRows,
  veilBlendAt,
  veilRows,
} from '../../../../../src/engine/render/star-life/rows';
import { petrovaShaders, type PetrovaShaders } from '../../../../../src/engine/render/star-life/shaders';
import type { ArcMade } from '../../../../../src/makers/life/star-life/flight/arc';
import { BOXES, insideAt } from '../../../../../src/makers/life/star-life/flight/spark';
import {
  PETROVA_FILTER,
  levelsOf,
  type LineFilter,
  type PetrovaEye,
  type PetrovaScene,
} from '../../../../../src/makers/life/star-life/growth/filter';
import { POINTS } from '../../../../../src/makers/life/star-life/growth/strand';
import type { Vec3 } from '../../../../../src/makers/life/star-life/growth/surface-noise';
import { CLOTH, NET, Waves, rowsFor } from '../../../../../src/makers/life/star-life/growth/veil';
import type { Moment } from '../../../../../src/universe/time/clock';

const TILE_PX = 16;
const NEAR_CLIP = 0.02;
const THREADS = 3;

export const nativeAvailable = able;

let cachedShaders: PetrovaShaders | null = null;
function shaders(): PetrovaShaders {
  return (cachedShaders ??= petrovaShaders());
}

/** Strips entry points and binding declarations from a shipped WGSL module, leaving all structs, constants and helper functions intact. */
function stripBefore(source: string, marker: string): string {
  const idx = source.indexOf(marker);
  if (idx < 0) throw new Error(`Missing marker in shipped WGSL: ${marker}`);
  return source.slice(0, idx);
}

function stripBindingsAndStruct(source: string, structName?: string): string {
  let text = source.replace(/^@group\(\d+\)\s+@binding\(\d+\)[^\n]*\n?/gm, '');
  if (structName) {
    text = text.replace(new RegExp(`struct\\s+${structName}\\s*\\{[\\s\\S]*?\\}\\s*`, 'g'), '');
  }
  return text;
}

export function buildPointsNativeWgsl(): string {
  const base = stripBefore(shaders().points, '@compute');
  return `${base}
@compute @workgroup_size(1)
fn native_points(@builtin(global_invocation_id) id: vec3u) {
  let many = u32(arc.shine.w);
  let i = id.x * many + id.y;
  let res = light_strand_point(i);
  lit[2u * i] = res.place;
  lit[2u * i + 1u] = res.light;
}
`;
}

function buildStrandProjectWgsl(): string {
  const base = stripBindingsAndStruct(stripBefore(shaders().strands, '@vertex'), 'StrandVertex');
  return `${base}
@group(0) @binding(0) var<uniform> v: StrandView;
@group(0) @binding(1) var<storage, read> points: array<StrandPoint>;
@group(0) @binding(2) var<storage, read_write> segs: array<vec4f>;

@compute @workgroup_size(1)
fn native_strand_project(@builtin(global_invocation_id) id: vec3u) {
  let m = u32(v.up.w);
  let segIdx = id.x * (m - 1u) + id.y;
  let i = id.x * m + id.y;
  let p = points[i];
  let q = points[i + 1u];
  let c = strand_piece(vec4f(p.at.xyz - v.eye.xyz, p.at.w), vec4f(q.at.xyz - v.eye.xyz, q.at.w));
  if (c.gain.x < 0.0 || strand_hidden(0.5 * (p.at.xyz + q.at.xyz))) {
    segs[3u * segIdx] = vec4f(0.0);
    segs[3u * segIdx + 1u] = vec4f(1.0, 1.0, -1.0, -1.0);
    segs[3u * segIdx + 2u] = vec4f(0.0);
    return;
  }
  segs[3u * segIdx] = vec4f(c.a, c.b);
  segs[3u * segIdx + 1u] = vec4f(c.wide, c.gain);
  segs[3u * segIdx + 2u] = vec4f(p.gas.xy, q.gas.xy);
}
`;
}

function buildStrandRasterWgsl(): string {
  const base = stripBindingsAndStruct(stripBefore(shaders().strands, '@vertex'), 'StrandVertex');
  return `${base}
struct TileParams {
  width: u32,
  height: u32,
  tilesX: u32,
  tilesY: u32,
}
@group(0) @binding(0) var<uniform> v: StrandView;
@group(0) @binding(1) var<uniform> tp: TileParams;
@group(0) @binding(2) var<storage, read> segs: array<vec4f>;
@group(0) @binding(3) var<storage, read> tileMeta: array<u32>;
@group(0) @binding(4) var<storage, read> tileList: array<u32>;
@group(0) @binding(5) var<storage, read_write> seen: array<vec4f>;

@compute @workgroup_size(1)
fn native_strand_raster(@builtin(global_invocation_id) id: vec3u) {
  let px = id.x;
  let py = id.y;
  if (px >= tp.width || py >= tp.height) { return; }
  let tileIdx = (py / ${TILE_PX}u) * tp.tilesX + (px / ${TILE_PX}u);
  let start = tileMeta[2u * tileIdx];
  let count = tileMeta[2u * tileIdx + 1u];
  let at = vec2f(f32(px) + 0.5, f32(py) + 0.5);
  var acc = vec2f(0.0);
  for (var k = 0u; k < count; k++) {
    let segIdx = tileList[start + k];
    let ends = segs[3u * segIdx];
    let wg = segs[3u * segIdx + 1u];
    let gas = segs[3u * segIdx + 2u];
    let c = StrandPiece(ends.xy, ends.zw, wg.xy, wg.zw);
    let way = c.b - c.a;
    let segLen = length(way);
    let along = select(vec2f(1.0, 0.0), way / max(segLen, 1e-6), segLen > 1e-4);
    let r = at - c.a;
    let s = dot(r, along);
    let side = abs(r.x * along.y - r.y * along.x);
    let w = 2.2 * max(c.wide.x, c.wide.y);
    if (s >= -w && s <= segLen + w && side <= w) {
      let col = strand_column(c, at);
      acc += col.x * gas.xy + col.y * gas.zw;
    }
  }
  seen[py * tp.width + px] = vec4f(acc, 0.0, 0.0);
}
`;
}

function buildStarsNativeWgsl(): string {
  const base = stripBindingsAndStruct(stripBefore(shaders().stars, '@vertex'), 'StarVertex');
  return `${base}
@group(0) @binding(0) var<uniform> sky: SkyView;
@group(0) @binding(1) var<storage, read> stars: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> spots: array<vec4f>;

@compute @workgroup_size(1)
fn native_star_project(@builtin(global_invocation_id) id: vec3u) {
  let spot = star_project(stars[id.x]);
  spots[id.x] = vec4f(spot, 0.0);
}
`;
}

function buildStarRasterWgsl(): string {
  const src = shaders().stars;
  const shareFn = src.slice(src.indexOf('fn star_share('), src.indexOf('@vertex'));
  return `${shareFn}
struct StarTileParams {
  width: u32,
  height: u32,
  tilesX: u32,
  tilesY: u32,
}
@group(0) @binding(0) var<uniform> tp: StarTileParams;
@group(0) @binding(1) var<storage, read> spots: array<vec4f>;
@group(0) @binding(2) var<storage, read> tileMeta: array<u32>;
@group(0) @binding(3) var<storage, read> tileList: array<u32>;
@group(0) @binding(4) var<storage, read_write> seen: array<vec4f>;

@compute @workgroup_size(1)
fn native_star_raster(@builtin(global_invocation_id) id: vec3u) {
  let px = id.x;
  let py = id.y;
  if (px >= tp.width || py >= tp.height) { return; }
  let tileIdx = (py / ${TILE_PX}u) * tp.tilesX + (px / ${TILE_PX}u);
  let start = tileMeta[2u * tileIdx];
  let count = tileMeta[2u * tileIdx + 1u];
  let at = vec2f(f32(px) + 0.5, f32(py) + 0.5);
  var starSum = 0.0;
  for (var k = 0u; k < count; k++) {
    let idx = tileList[start + k];
    starSum += star_share(at, spots[idx].xyz);
  }
  let cur = seen[py * tp.width + px];
  seen[py * tp.width + px] = vec4f(cur.x, cur.y, cur.z + starSum, cur.w);
}
`;
}

function buildVeilNormalsWgsl(): string {
  const base = stripBindingsAndStruct(stripBefore(shaders().veilDraw, '@vertex'), 'VeilVertex');
  return `${base}
@group(0) @binding(0) var<uniform> v: VeilView;
@group(0) @binding(1) var<storage, read> net: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> normals: array<vec4f>;

@compute @workgroup_size(1)
fn native_veil_normals(@builtin(global_invocation_id) id: vec3u) {
  let rows = u32(v.net.x);
  let cols = u32(v.net.y);
  let c = id.x / rows;
  let i = i32(id.x % rows);
  let j = i32(id.y);
  let n = veil_normal(c, i, j);
  normals[(c * rows + u32(i)) * cols + u32(j)] = vec4f(n, 0.0);
}
`;
}

function buildVeilRasterWgsl(): string {
  const src = shaders().veilDraw;
  const head = src.slice(0, src.indexOf('@group(0)'));
  const shade = src.slice(src.indexOf('fn veil_shade('), src.indexOf('@vertex'));
  return `${head}
const THIN = 0.07;
${shade}
struct VeilTileParams {
  width: u32,
  height: u32,
  tilesX: u32,
  tilesY: u32,
}
@group(0) @binding(0) var<uniform> v: VeilView;
@group(0) @binding(1) var<uniform> tp: VeilTileParams;
@group(0) @binding(2) var<storage, read> tris: array<vec4f>;
@group(0) @binding(3) var<storage, read> tileMeta: array<u32>;
@group(0) @binding(4) var<storage, read> tileList: array<u32>;
@group(0) @binding(5) var<storage, read_write> veilsOut: array<f32>;

fn top_left(dx: f32, dy: f32) -> bool {
  return dy < 0.0 || (dy == 0.0 && dx > 0.0);
}

fn eval_cos(p: vec3f, n: vec3f) -> f32 {
  let far = max(length(p), 1e-6);
  let nlen = max(length(n), 1e-6);
  return dot(n, p) / (nlen * far);
}

@compute @workgroup_size(1)
fn native_veil_raster(@builtin(global_invocation_id) id: vec3u) {
  let px = id.x;
  let py = id.y;
  if (px >= tp.width || py >= tp.height) { return; }
  let tileIdx = (py / ${TILE_PX}u) * tp.tilesX + (px / ${TILE_PX}u);
  let start = tileMeta[2u * tileIdx];
  let count = tileMeta[2u * tileIdx + 1u];
  let fx = f32(px);
  let fy = f32(py);
  let s0 = vec2f(fx + 0.375, fy + 0.125);
  let s1 = vec2f(fx + 0.875, fy + 0.375);
  let s2 = vec2f(fx + 0.125, fy + 0.625);
  let s3 = vec2f(fx + 0.625, fy + 0.875);
  var acc = 0.0;
  for (var k = 0u; k < count; k++) {
    let baseIdx = 9u * tileList[start + k];
    let xy01 = tris[baseIdx];
    let xy2z = tris[baseIdx + 1u];
    let x0 = xy01.x; let y0 = xy01.y;
    let x1 = xy01.z; let y1 = xy01.w;
    let x2 = xy2z.x; let y2 = xy2z.y;
    let minX = min(x0, min(x1, x2));
    let maxX = max(x0, max(x1, x2));
    let minY = min(y0, min(y1, y2));
    let maxY = max(y0, max(y1, y2));
    if (fx + 1.0 < minX || fx > maxX || fy + 1.0 < minY || fy > maxY) { continue; }
    let dx0 = x2 - x1; let dy0 = y2 - y1;
    let dx1 = x0 - x2; let dy1 = y0 - y2;
    let dx2 = x1 - x0; let dy2 = y1 - y0;
    let tl0 = top_left(dx0, dy0);
    let tl1 = top_left(dx1, dy1);
    let tl2 = top_left(dx2, dy2);
    let area = dx2 * (y2 - y0) - dy2 * (x2 - x0);
    if (area <= 1e-7) { continue; }
    let invArea = 1.0 / area;

    var hits = 0u;
    var centroid = vec2f(0.0);
    let samples = array<vec2f, 4>(s0, s1, s2, s3);
    for (var s = 0u; s < 4u; s++) {
      let sp = samples[s];
      let e0 = dx0 * (sp.y - y1) - dy0 * (sp.x - x1);
      let e1 = dx1 * (sp.y - y2) - dy1 * (sp.x - x2);
      let e2 = dx2 * (sp.y - y0) - dy2 * (sp.x - x0);
      let in0 = e0 > 0.0 || (e0 == 0.0 && tl0);
      let in1 = e1 > 0.0 || (e1 == 0.0 && tl1);
      let in2 = e2 > 0.0 || (e2 == 0.0 && tl2);
      if (in0 && in1 && in2) {
        hits += 1u;
        centroid += sp;
      }
    }
    if (hits == 0u) { continue; }
    let pt = centroid / f32(hits);

    let z2l = tris[baseIdx + 2u];
    let p0 = tris[baseIdx + 3u].xyz;
    let p1 = tris[baseIdx + 4u].xyz;
    let p2 = tris[baseIdx + 5u].xyz;
    let n0 = tris[baseIdx + 6u].xyz;
    let n1 = tris[baseIdx + 7u].xyz;
    let n2 = tris[baseIdx + 8u].xyz;
    let iz0 = xy2z.z; let iz1 = xy2z.w; let iz2 = z2l.x;
    let l0 = z2l.y; let l1 = z2l.z; let l2 = z2l.w;

    let b0 = (dx0 * (pt.y - y1) - dy0 * (pt.x - x1)) * invArea;
    let b1 = (dx1 * (pt.y - y2) - dy1 * (pt.x - x2)) * invArea;
    let b2 = 1.0 - b0 - b1;
    let iz = max(b0 * iz0 + b1 * iz1 + b2 * iz2, 1e-12);
    let place = (b0 * p0 + b1 * p1 + b2 * p2) / iz;
    let normal = (b0 * n0 + b1 * n1 + b2 * n2) / iz;
    let light = max((b0 * l0 + b1 * l1 + b2 * l2) / iz, 0.0);

    let db0dx = -dy0 * invArea; let db1dx = -dy1 * invArea; let db2dx = -dy2 * invArea;
    let db0dy = dx0 * invArea;  let db1dy = dx1 * invArea;  let db2dy = dx2 * invArea;

    let c0 = eval_cos(place, normal);
    let izX = max((b0 + db0dx) * iz0 + (b1 + db1dx) * iz1 + (b2 + db2dx) * iz2, 1e-12);
    let pX = ((b0 + db0dx) * p0 + (b1 + db1dx) * p1 + (b2 + db2dx) * p2) / izX;
    let nX = ((b0 + db0dx) * n0 + (b1 + db1dx) * n1 + (b2 + db2dx) * n2) / izX;
    let cx = eval_cos(pX, nX) - c0;

    let izY = max((b0 + db0dy) * iz0 + (b1 + db1dy) * iz1 + (b2 + db2dy) * iz2, 1e-12);
    let pY = ((b0 + db0dy) * p0 + (b1 + db1dy) * p1 + (b2 + db2dy) * p2) / izY;
    let nY = ((b0 + db0dy) * n0 + (b1 + db1dy) * n1 + (b2 + db2dy) * n2) / izY;
    let cy = eval_cos(pY, nY) - c0;

    acc += (f32(hits) * 0.25) * veil_shade(place, normal, light, cx, cy, v.eye.xyz);
  }
  veilsOut[py * tp.width + px] = acc;
}
`;
}

export function buildSparksEvalNativeWgsl(): string {
  const base = stripBindingsAndStruct(stripBefore(shaders().sparks, '@compute'));
  return `${base}
@group(0) @binding(0) var<uniform> v: SparkView;
@group(0) @binding(1) var<storage, read_write> outSparks: array<vec4f>;

@compute @workgroup_size(1)
fn native_find_sparks(@builtin(global_invocation_id) id: vec3u) {
  let idx = id.y * 800u + id.x;
  let found = eval_spark(idx);
  outSparks[2u * idx] = found.spot;
  outSparks[2u * idx + 1u] = vec4f(found.seed, f32(found.kept), 0.0, 0.0);
}
`;
}

function buildSparkRasterWgsl(): string {
  const base = stripBindingsAndStruct(stripBefore(shaders().sparkDraw, '@vertex'), 'SparkVertex');
  return `${base}
struct SparkTileParams {
  width: u32,
  height: u32,
  tilesX: u32,
  tilesY: u32,
}
@group(0) @binding(0) var<uniform> v: SparkView;
@group(0) @binding(1) var<uniform> tp: SparkTileParams;
@group(0) @binding(2) var<storage, read> found: array<vec4f>;
@group(0) @binding(3) var<storage, read> tileMeta: array<u32>;
@group(0) @binding(4) var<storage, read> tileList: array<u32>;
@group(0) @binding(5) var<storage, read_write> sparksOut: array<f32>;

@compute @workgroup_size(1)
fn native_spark_raster(@builtin(global_invocation_id) id: vec3u) {
  let px = id.x;
  let py = id.y;
  if (px >= tp.width || py >= tp.height) { return; }
  let tileIdx = (py / ${TILE_PX}u) * tp.tilesX + (px / ${TILE_PX}u);
  let start = tileMeta[2u * tileIdx];
  let count = tileMeta[2u * tileIdx + 1u];
  let at = vec2f(f32(px) + 0.5, f32(py) + 0.5);
  let size = vec2f(v.up.w, v.ahead.w);
  var acc = 0.0;
  for (var k = 0u; k < count; k++) {
    let idx = tileList[start + k];
    let s = found[2u * idx];
    let off = at - s.xy;
    let r = s.z + 3.25;
    if (abs(off.x) <= r && abs(off.y) <= r) {
      let spot = vec4f((s.xy - 0.5 * size) / (0.5 * size.x), s.z, s.w);
      let seed = u32(found[2u * idx + 1u].x);
      acc += spark_shade(off, spot, seed);
    }
  }
  sparksOut[py * tp.width + px] = acc;
}
`;
}

/** Extracts pure shipped helper functions from look.wgsl (stripping texture/atomic bindings and GPU entry points). */
export function lookPureHelpersWgsl(): string {
  const src = shaders().look;
  const keepFuncs = [
    'petrova_way',
    'petrova_meets',
    'petrova_scene_sample',
    'petrova_exposure',
    'petrova_exposed',
    'petrova_layered',
    'petrova_film',
    'petrova_apart',
    'petrova_developed_sample',
    'petrova_grain',
    'petrova_hue',
    'petrova_tone_pixel',
  ];
  // Keep everything before first `@group` (imports, struct Petrova) + all constants + listed helper functions.
  const firstGroup = src.indexOf('@group(0)');
  const header = src.slice(0, firstGroup);
  const constStart = src.indexOf('const METER_LOW');
  const firstFn = src.indexOf('fn petrova_way');
  const consts = src.slice(constStart, firstFn);
  const extractFn = (name: string): string => {
    const start = src.indexOf(`fn ${name}(`);
    if (start < 0) throw new Error(`Missing helper ${name} in look.wgsl`);
    let depth = 0;
    let opened = false;
    for (let i = start; i < src.length; i++) {
      if (src[i] === '{') {
        depth++;
        opened = true;
      } else if (src[i] === '}') {
        depth--;
        if (opened && depth === 0) return src.slice(start, i + 1);
      }
    }
    throw new Error(`Unterminated helper ${name} in look.wgsl`);
  };
  return `${header}\n${consts}\n${keepFuncs.map(extractFn).join('\n\n')}\n`;
}

function bilinearVec4Fn(fnName: string, bufName: string): string {
  return `
fn ${fnName}(baseOffset: u32, w: u32, h: u32, uv: vec2f) -> vec4f {
  let fw = f32(w);
  let fh = f32(h);
  let x = clamp(uv.x, 0.0, 1.0) * fw - 0.5;
  let y = clamp(uv.y, 0.0, 1.0) * fh - 0.5;
  let x0 = i32(floor(x));
  let y0 = i32(floor(y));
  let fx = clamp(x - f32(x0), 0.0, 1.0);
  let fy = clamp(y - f32(y0), 0.0, 1.0);
  let ix0 = u32(clamp(x0, 0, i32(w) - 1));
  let ix1 = u32(clamp(x0 + 1, 0, i32(w) - 1));
  let iy0 = u32(clamp(y0, 0, i32(h) - 1));
  let iy1 = u32(clamp(y0 + 1, 0, i32(h) - 1));
  let c00 = ${bufName}[baseOffset + iy0 * w + ix0];
  let c10 = ${bufName}[baseOffset + iy0 * w + ix1];
  let c01 = ${bufName}[baseOffset + iy1 * w + ix0];
  let c11 = ${bufName}[baseOffset + iy1 * w + ix1];
  return mix(mix(c00, c10, fx), mix(c01, c11, fx), fy);
}
`;
}

function bilinearF32Fn(fnName: string, bufName: string): string {
  return `
fn ${fnName}(w: u32, h: u32, uv: vec2f) -> f32 {
  let fw = f32(w);
  let fh = f32(h);
  let x = clamp(uv.x, 0.0, 1.0) * fw - 0.5;
  let y = clamp(uv.y, 0.0, 1.0) * fh - 0.5;
  let x0 = i32(floor(x));
  let y0 = i32(floor(y));
  let fx = clamp(x - f32(x0), 0.0, 1.0);
  let fy = clamp(y - f32(y0), 0.0, 1.0);
  let ix0 = u32(clamp(x0, 0, i32(w) - 1));
  let ix1 = u32(clamp(x0 + 1, 0, i32(w) - 1));
  let iy0 = u32(clamp(y0, 0, i32(h) - 1));
  let iy1 = u32(clamp(y0 + 1, 0, i32(h) - 1));
  let c00 = ${bufName}[iy0 * w + ix0];
  let c10 = ${bufName}[iy0 * w + ix1];
  let c01 = ${bufName}[iy1 * w + ix0];
  let c11 = ${bufName}[iy1 * w + ix1];
  return mix(mix(c00, c10, fx), mix(c01, c11, fx), fy);
}
`;
}

function cubicLevelFn(fnName: string, sampleFn: string): string {
  return `
fn ${fnName}(mipMeta: array<vec4u, 12>, at: vec2f, l: u32, dark: bool) -> vec4f {
  let mi = mipMeta[l];
  let size = vec2f(f32(mi.x), f32(mi.y));
  let p = at * size - 0.5;
  let i = floor(p);
  let f = p - i;
  let g = 1.0 - f;
  let a = g * g * g / 6.0;
  let d = f * f * f / 6.0;
  let b = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  let c = 1.0 - a - b - d;
  let lo = a + b;
  let hi = c + d;
  let x0 = (i - 0.5 + b / lo) / size;
  let x1 = (i + 1.5 + d / hi) / size;
  var acc = vec4f(0.0);
  let t00 = vec2f(x0.x, x0.y);
  let t10 = vec2f(x1.x, x0.y);
  let t01 = vec2f(x0.x, x1.y);
  let t11 = vec2f(x1.x, x1.y);
  if (!dark || (t00.x >= 0.0 && t00.x <= 1.0 && t00.y >= 0.0 && t00.y <= 1.0)) {
    acc += lo.x * lo.y * ${sampleFn}(mi.z, mi.x, mi.y, t00);
  }
  if (!dark || (t10.x >= 0.0 && t10.x <= 1.0 && t10.y >= 0.0 && t10.y <= 1.0)) {
    acc += hi.x * lo.y * ${sampleFn}(mi.z, mi.x, mi.y, t10);
  }
  if (!dark || (t01.x >= 0.0 && t01.x <= 1.0 && t01.y >= 0.0 && t01.y <= 1.0)) {
    acc += lo.x * hi.y * ${sampleFn}(mi.z, mi.x, mi.y, t01);
  }
  if (!dark || (t11.x >= 0.0 && t11.x <= 1.0 && t11.y >= 0.0 && t11.y <= 1.0)) {
    acc += hi.x * hi.y * ${sampleFn}(mi.z, mi.x, mi.y, t11);
  }
  return acc;
}
`;
}

function buildScenePassWgsl(): string {
  const helpers = lookPureHelpersWgsl();
  return `
struct ScenePassInfo {
  width: u32,
  height: u32,
  veilW: u32,
  veilH: u32,
}
${helpers}
@group(0) @binding(0) var<uniform> v: Petrova;
@group(0) @binding(1) var<uniform> info: ScenePassInfo;
@group(0) @binding(2) var<storage, read> metered: array<u32, 513>;
@group(0) @binding(3) var<storage, read> seen: array<vec4f>;
@group(0) @binding(4) var<storage, read> veils: array<f32>;
@group(0) @binding(5) var<storage, read_write> sceneOut: array<vec4f>;
${bilinearF32Fn('sample_veils', 'veils')}

@compute @workgroup_size(1)
fn native_scene_pass(@builtin(global_invocation_id) id: vec3u) {
  let px = id.x;
  let py = id.y;
  if (px >= info.width || py >= info.height) { return; }
  let drawn = seen[py * info.width + px];
  let uv = (vec2f(f32(px), f32(py)) + 0.5) / v.size.xy;
  let vl = sample_veils(info.veilW, info.veilH, uv);
  let s = petrova_scene_sample(vec2f(f32(px), f32(py)) + 0.5, drawn, vl);
  let keepMeter = f32(metered[512]) * 0.0;
  sceneOut[py * info.width + px] = vec4f(s, keepMeter);
}
`;
}

function buildMipHalfWgsl(): string {
  return `
struct MipHalfInfo {
  srcW: u32,
  srcH: u32,
  dstW: u32,
  dstH: u32,
}
@group(0) @binding(0) var<uniform> info: MipHalfInfo;
@group(0) @binding(1) var<storage, read> src: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> dst: array<vec4f>;
${bilinearVec4Fn('sample_src', 'src')}

@compute @workgroup_size(1)
fn native_mip_half(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= info.dstW || id.y >= info.dstH) { return; }
  let at = (vec2f(f32(id.x), f32(id.y)) + 0.5) / vec2f(f32(info.dstW), f32(info.dstH));
  let off = 0.75 / vec2f(f32(info.srcW), f32(info.srcH));
  var acc = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let uv = at + off * (vec2f(f32(k & 1u), f32(k >> 1u)) * 2.0 - 1.0);
    acc += 0.25 * sample_src(0u, info.srcW, info.srcH, uv);
  }
  dst[id.y * info.dstW + id.x] = acc;
}
`;
}

function buildLightPassWgsl(): string {
  const helpers = lookPureHelpersWgsl();
  return `
struct LightPassInfo {
  width: u32,
  height: u32,
  halfW: u32,
  halfH: u32,
  sparksW: u32,
  sparksH: u32,
  pad0: u32,
  pad1: u32,
  mips: array<vec4u, 12>,
}
${helpers}
@group(0) @binding(0) var<uniform> v: Petrova;
@group(0) @binding(1) var<uniform> info: LightPassInfo;
@group(0) @binding(2) var<storage, read> metered: array<u32, 513>;
@group(0) @binding(3) var<storage, read> sceneImg: array<vec4f>;
@group(0) @binding(4) var<storage, read> lightPyr: array<vec4f>;
@group(0) @binding(5) var<storage, read> sparks: array<f32>;
@group(0) @binding(6) var<storage, read_write> outDual: array<vec4f>;
${bilinearVec4Fn('sample_light_pyr', 'lightPyr')}
${bilinearF32Fn('sample_sparks', 'sparks')}
${cubicLevelFn('sample_light_cubic', 'sample_light_pyr')}

@compute @workgroup_size(1)
fn native_light_pass(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= info.halfW || id.y >= info.halfH) { return; }
  let at = (vec2f(f32(id.x), f32(id.y)) + 0.5) / vec2f(f32(info.halfW), f32(info.halfH));
  var spread = vec2f(0.0);
  for (var l = 0u; l < u32(v.up.w); l++) {
    spread += v.glare[l >> 2u][l & 3u] * sample_light_cubic(info.mips, at, l, true).xy;
  }
  let ev = petrova_exposed();
  var acc = vec3f(0.0);
  var shone = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let px = min(2u * id.x + (k & 1u), info.width - 1u);
    let py = min(2u * id.y + (k >> 1u), info.height - 1u);
    let s = sceneImg[py * info.width + px].xy;
    acc += 0.25 * vec3f(petrova_developed_sample(s, spread, ev.x), petrova_layered(s.x * ev.y));
    let suv = (vec2f(f32(px), f32(py)) + 0.5) / v.size.xy;
    shone += 0.25 * min(sample_sparks(info.sparksW, info.sparksH, suv), v.many.w);
  }
  let o = 2u * (id.y * info.halfW + id.x);
  outDual[o] = vec4f(acc, shone);
  outDual[o + 1u] = vec4f(spread, 0.0, 0.0);
}
`;
}

function buildPicturePassWgsl(): string {
  const helpers = lookPureHelpersWgsl();
  return `
struct PicturePassInfo {
  width: u32,
  height: u32,
  halfW: u32,
  halfH: u32,
  sparksW: u32,
  sparksH: u32,
  pad0: u32,
  pad1: u32,
  mips: array<vec4u, 12>,
}
${helpers}
@group(0) @binding(0) var<uniform> v: Petrova;
@group(0) @binding(1) var<uniform> info: PicturePassInfo;
@group(0) @binding(2) var<storage, read> metered: array<u32, 513>;
@group(0) @binding(3) var<storage, read> sceneImg: array<vec4f>;
@group(0) @binding(4) var<storage, read> glowPyr: array<vec4f>;
@group(0) @binding(5) var<storage, read> veilGlare: array<vec4f>;
@group(0) @binding(6) var<storage, read> sparks: array<f32>;
@group(0) @binding(7) var<storage, read_write> pictureOut: array<vec4f>;
${bilinearVec4Fn('sample_glow_pyr', 'glowPyr')}
${bilinearVec4Fn('sample_veil_glare', 'veilGlare')}
${bilinearF32Fn('sample_sparks', 'sparks')}
${cubicLevelFn('sample_glow_cubic', 'sample_glow_pyr')}

@compute @workgroup_size(1)
fn native_picture_pass(@builtin(global_invocation_id) id: vec3u) {
  let px = id.x;
  let py = id.y;
  if (px >= info.width || py >= info.height) { return; }
  let pos = vec2f(f32(px) + 0.5, f32(py) + 0.5);
  let at = pos / v.size.xy;
  let ev = petrova_exposed();
  let s = sceneImg[py * info.width + px].xy;
  let spread = sample_veil_glare(0u, info.halfW, info.halfH, at).xy;
  let here = petrova_developed_sample(s, spread, ev.x);
  var g = 0.0;
  for (var l = 0u; l < u32(v.up.w); l++) {
    let w = v.glow[l >> 2u][l & 3u];
    if (w > 0.0) { g += w * sample_glow_cubic(info.mips, at, l, false).x; }
  }
  var h = 0.0;
  var cloudGlow = 0.0;
  var starHalo = 0.0;
  var clothMip0 = 0.0;
  if (v.cloth.x > 0.0) {
    for (var l = 0u; l < u32(v.up.w); l++) {
      let w = v.cloth_glow[l >> 2u][l & 3u];
      let c2 = v.cloud[l >> 2u][l & 3u];
      let e = select(0.0, v.spark_glow[min(l, 2u)], l < 3u);
      if (w + c2 + e > 0.0) {
        let t = sample_glow_cubic(info.mips, at, l, false);
        h += w * t.z;
        cloudGlow += c2 * t.z;
        starHalo += e * t.w;
      }
    }
    clothMip0 = sample_glow_pyr(0u, info.halfW, info.halfH, at).z;
  }
  let sparkRaw = min(sample_sparks(info.sparksW, info.sparksH, at), v.many.w);
  let rgb = petrova_tone_pixel(vec2u(px, py), here, g, petrova_layered(s.x * ev.y), clothMip0, h, cloudGlow, sparkRaw, starHalo);
  pictureOut[py * info.width + px] = vec4f(rgb, 1.0);
}
`;
}

interface TileBinResult {
  readonly meta: Uint32Array;
  readonly list: Uint32Array;
  readonly tilesX: number;
  readonly tilesY: number;
}

function tileBinBoxes(
  width: number,
  height: number,
  count: number,
  boundsOf: (idx: number, out: Int32Array) => boolean,
): TileBinResult {
  const tilesX = Math.ceil(width / TILE_PX);
  const tilesY = Math.ceil(height / TILE_PX);
  const numTiles = tilesX * tilesY;
  const counts = new Uint32Array(numTiles);
  const box = new Int32Array(4);
  for (let i = 0; i < count; i++) {
    if (!boundsOf(i, box)) continue;
    const tx0 = Math.max(0, Math.floor(box[0]! / TILE_PX));
    const ty0 = Math.max(0, Math.floor(box[1]! / TILE_PX));
    const tx1 = Math.min(tilesX - 1, Math.floor(box[2]! / TILE_PX));
    const ty1 = Math.min(tilesY - 1, Math.floor(box[3]! / TILE_PX));
    for (let ty = ty0; ty <= ty1; ty++) {
      const row = ty * tilesX;
      for (let tx = tx0; tx <= tx1; tx++) counts[row + tx]!++;
    }
  }
  const meta = new Uint32Array(2 * numTiles);
  let total = 0;
  for (let t = 0; t < numTiles; t++) {
    meta[2 * t] = total;
    meta[2 * t + 1] = counts[t]!;
    total += counts[t]!;
  }
  const list = new Uint32Array(Math.max(total, 1));
  const cursor = new Uint32Array(numTiles);
  for (let t = 0; t < numTiles; t++) cursor[t] = meta[2 * t]!;
  for (let i = 0; i < count; i++) {
    if (!boundsOf(i, box)) continue;
    const tx0 = Math.max(0, Math.floor(box[0]! / TILE_PX));
    const ty0 = Math.max(0, Math.floor(box[1]! / TILE_PX));
    const tx1 = Math.min(tilesX - 1, Math.floor(box[2]! / TILE_PX));
    const ty1 = Math.min(tilesY - 1, Math.floor(box[3]! / TILE_PX));
    for (let ty = ty0; ty <= ty1; ty++) {
      const row = ty * tilesX;
      for (let tx = tx0; tx <= tx1; tx++) {
        const ti = row + tx;
        list[cursor[ti]!++] = i;
      }
    }
  }
  return { meta, list, tilesX, tilesY };
}

function buildMipPyramid(
  mip0: Float32Array,
  halfW: number,
  halfH: number,
  levels: number,
): { readonly data: Float32Array; readonly meta: Uint32Array } {
  const mipHalfCode = buildMipHalfWgsl();
  const dims: [number, number][] = [[halfW, halfH]];
  for (let l = 1; l < levels; l++) {
    dims.push([Math.max(1, halfW >> l), Math.max(1, halfH >> l)]);
  }
  const mips: Float32Array[] = [mip0];
  for (let l = 1; l < levels; l++) {
    const [srcW, srcH] = dims[l - 1]!;
    const [dstW, dstH] = dims[l]!;
    const info = Uint32Array.of(srcW, srcH, dstW, dstH);
    const out = drawNative(mipHalfCode, [info, mips[l - 1]!, new Float32Array(4 * dstW * dstH)], [dstW, dstH], THREADS);
    mips.push(out);
  }
  let totalTexels = 0;
  const meta = new Uint32Array(4 * 12);
  for (let l = 0; l < levels; l++) {
    const [w, h] = dims[l]!;
    meta[4 * l] = w;
    meta[4 * l + 1] = h;
    meta[4 * l + 2] = totalTexels;
    meta[4 * l + 3] = 0;
    totalTexels += w * h;
  }
  const data = new Float32Array(4 * totalTexels);
  for (let l = 0; l < levels; l++) {
    data.set(mips[l]!, 4 * meta[4 * l + 2]!);
  }
  return { data, meta };
}

interface ClipVert {
  px: number;
  py: number;
  pz: number;
  nx: number;
  ny: number;
  nz: number;
  light: number;
  z: number;
}

function buildVeilTriangles(
  net: Float32Array,
  normals: Float32Array,
  eye: PetrovaEye,
  clothCount: number,
  veilW: number,
  veilH: number,
): { readonly tris: Float32Array; readonly count: number; readonly binned: TileBinResult } {
  const [right, up, ahead] = eye.rows;
  const focalX = eye.focal * (veilW / eye.width);
  const focalY = eye.focal * (veilH / eye.height);
  const halfW = veilW / 2;
  const halfH = veilH / 2;
  const rows = NET.rows;
  const cols = NET.cols;
  const numVerts = clothCount * rows * cols;
  const vz = new Float32Array(numVerts);
  const vx = new Float32Array(numVerts);
  const vy = new Float32Array(numVerts);
  for (let i = 0; i < numVerts; i++) {
    const o = 4 * i;
    const x = net[o]!;
    const y = net[o + 1]!;
    const z = net[o + 2]!;
    const depth = x * ahead[0] + y * ahead[1] + z * ahead[2];
    vz[i] = depth;
    if (depth >= NEAR_CLIP) {
      vx[i] = halfW + (x * right[0] + y * right[1] + z * right[2]) * focalX / depth;
      vy[i] = halfH - (x * up[0] + y * up[1] + z * up[2]) * focalY / depth;
    }
  }

  let cap = 65536;
  let tris = new Float32Array(36 * cap);
  let count = 0;

  const ensureCap = () => {
    if (count + 2 <= cap) return;
    cap *= 2;
    const next = new Float32Array(36 * cap);
    next.set(tris);
    tris = next;
  };

  const emitTri = (a: ClipVert, b: ClipVert, c: ClipVert) => {
    const iz0 = 1 / a.z;
    const iz1 = 1 / b.z;
    const iz2 = 1 / c.z;
    let x0 = halfW + (a.px * right[0] + a.py * right[1] + a.pz * right[2]) * focalX * iz0;
    let y0 = halfH - (a.px * up[0] + a.py * up[1] + a.pz * up[2]) * focalY * iz0;
    let x1 = halfW + (b.px * right[0] + b.py * right[1] + b.pz * right[2]) * focalX * iz1;
    let y1 = halfH - (b.px * up[0] + b.py * up[1] + b.pz * up[2]) * focalY * iz1;
    let x2 = halfW + (c.px * right[0] + c.py * right[1] + c.pz * right[2]) * focalX * iz2;
    let y2 = halfH - (c.px * up[0] + c.py * up[1] + c.pz * up[2]) * focalY * iz2;
    const minX = Math.min(x0, x1, x2);
    const maxX = Math.max(x0, x1, x2);
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    if (maxX < 0 || minX >= veilW || maxY < 0 || minY >= veilH) return;
    let area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (Math.abs(area) <= 1e-7) return;
    let v0 = a;
    let v1 = b;
    let v2 = c;
    let z0 = iz0;
    let z1 = iz1;
    let z2 = iz2;
    if (area < 0) {
      [v1, v2] = [v2, v1];
      [x1, x2] = [x2, x1];
      [y1, y2] = [y2, y1];
      [z1, z2] = [z2, z1];
    }
    ensureCap();
    const o = 36 * count++;
    tris[o] = x0; tris[o + 1] = y0; tris[o + 2] = x1; tris[o + 3] = y1;
    tris[o + 4] = x2; tris[o + 5] = y2; tris[o + 6] = z0; tris[o + 7] = z1;
    tris[o + 8] = z2; tris[o + 9] = v0.light * z0; tris[o + 10] = v1.light * z1; tris[o + 11] = v2.light * z2;
    tris[o + 12] = v0.px * z0; tris[o + 13] = v0.py * z0; tris[o + 14] = v0.pz * z0; tris[o + 15] = 0;
    tris[o + 16] = v1.px * z1; tris[o + 17] = v1.py * z1; tris[o + 18] = v1.pz * z1; tris[o + 19] = 0;
    tris[o + 20] = v2.px * z2; tris[o + 21] = v2.py * z2; tris[o + 22] = v2.pz * z2; tris[o + 23] = 0;
    tris[o + 24] = v0.nx * z0; tris[o + 25] = v0.ny * z0; tris[o + 26] = v0.nz * z0; tris[o + 27] = 0;
    tris[o + 28] = v1.nx * z1; tris[o + 29] = v1.ny * z1; tris[o + 30] = v1.nz * z1; tris[o + 31] = 0;
    tris[o + 32] = v2.nx * z2; tris[o + 33] = v2.ny * z2; tris[o + 34] = v2.nz * z2; tris[o + 35] = 0;
  };

  const readVert = (idx: number): ClipVert => {
    const o = 4 * idx;
    return {
      px: net[o]!, py: net[o + 1]!, pz: net[o + 2]!, light: net[o + 3]!,
      nx: normals[o]!, ny: normals[o + 1]!, nz: normals[o + 2]!, z: vz[idx]!,
    };
  };

  const lerpVert = (a: ClipVert, b: ClipVert, t: number): ClipVert => ({
    px: a.px + (b.px - a.px) * t,
    py: a.py + (b.py - a.py) * t,
    pz: a.pz + (b.pz - a.pz) * t,
    nx: a.nx + (b.nx - a.nx) * t,
    ny: a.ny + (b.ny - a.ny) * t,
    nz: a.nz + (b.nz - a.nz) * t,
    light: a.light + (b.light - a.light) * t,
    z: a.z + (b.z - a.z) * t,
  });

  const clipAndEmit = (i0: number, i1: number, i2: number) => {
    const z0 = vz[i0]!;
    const z1 = vz[i1]!;
    const z2 = vz[i2]!;
    const in0 = z0 >= NEAR_CLIP;
    const in1 = z1 >= NEAR_CLIP;
    const in2 = z2 >= NEAR_CLIP;
    if (!in0 && !in1 && !in2) return;
    if (net[4 * i0 + 3]! <= 0 && net[4 * i1 + 3]! <= 0 && net[4 * i2 + 3]! <= 0) return;
    if (in0 && in1 && in2) {
      const minX = Math.min(vx[i0]!, vx[i1]!, vx[i2]!);
      const maxX = Math.max(vx[i0]!, vx[i1]!, vx[i2]!);
      const minY = Math.min(vy[i0]!, vy[i1]!, vy[i2]!);
      const maxY = Math.max(vy[i0]!, vy[i1]!, vy[i2]!);
      if (maxX < 0 || minX >= veilW || maxY < 0 || minY >= veilH) return;
      emitTri(readVert(i0), readVert(i1), readVert(i2));
      return;
    }
    const poly = [readVert(i0), readVert(i1), readVert(i2)];
    const clipped: ClipVert[] = [];
    for (let k = 0; k < 3; k++) {
      const cur = poly[k]!;
      const nxt = poly[(k + 1) % 3]!;
      const cIn = cur.z >= NEAR_CLIP;
      const nIn = nxt.z >= NEAR_CLIP;
      if (cIn) clipped.push(cur);
      if (cIn !== nIn) clipped.push(lerpVert(cur, nxt, (NEAR_CLIP - cur.z) / (nxt.z - cur.z)));
    }
    if (clipped.length >= 3) emitTri(clipped[0]!, clipped[1]!, clipped[2]!);
    if (clipped.length === 4) emitTri(clipped[0]!, clipped[2]!, clipped[3]!);
  };

  for (let c = 0; c < clothCount; c++) {
    const base = c * rows * cols;
    for (let r = 0; r < rows - 1; r++) {
      const rowA = base + r * cols;
      const rowB = rowA + cols;
      for (let col = 0; col < cols - 1; col++) {
        const i00 = rowA + col;
        const i10 = rowB + col;
        const i01 = i00 + 1;
        const i11 = i10 + 1;
        clipAndEmit(i00, i10, i01);
        clipAndEmit(i10, i11, i01);
      }
    }
  }

  const trimmed = tris.subarray(0, Math.max(36 * count, 36));
  const binned = tileBinBoxes(veilW, veilH, count, (idx, out) => {
    const o = 36 * idx;
    const x0 = trimmed[o]!; const y0 = trimmed[o + 1]!;
    const x1 = trimmed[o + 2]!; const y1 = trimmed[o + 3]!;
    const x2 = trimmed[o + 4]!; const y2 = trimmed[o + 5]!;
    out[0] = Math.floor(Math.min(x0, x1, x2));
    out[1] = Math.floor(Math.min(y0, y1, y2));
    out[2] = Math.ceil(Math.max(x0, x1, x2));
    out[3] = Math.ceil(Math.max(y0, y1, y2));
    return true;
  });
  return { tris: trimmed, count, binned };
}

export interface NativePetrovaInput {
  readonly made: ArcMade;
  readonly stars: Float32Array;
  readonly eye: PetrovaEye;
  readonly scene: PetrovaScene;
  readonly skyAxes: readonly [Vec3, Vec3, Vec3];
  readonly stillEyeRadii: Vec3;
  readonly orbitTurnRad: number;
  readonly starRadiusM: number;
  readonly arcOutCellsPerS: number;
  readonly arcBackCellsPerS: number;
  readonly veilsEnabled: boolean;
  readonly now: Moment;
  readonly epoch: Moment;
  readonly stepS?: number;
  readonly lineFilter?: LineFilter;
}

export interface NativePetrovaOutput {
  readonly rgba: Float32Array;
  readonly width: number;
  readonly height: number;
  readonly nearBlend: number;
  readonly nearRadii: number;
  readonly inside01: number;
  readonly sparkCount: number;
  readonly veilTris: number;
  readonly strandSegs: number;
  readonly bins: Uint32Array;
}

export function renderPetrovaNative(input: NativePetrovaInput): NativePetrovaOutput {
  const {
    made,
    stars,
    eye,
    scene,
    skyAxes,
    stillEyeRadii,
    orbitTurnRad,
    starRadiusM,
    arcOutCellsPerS,
    arcBackCellsPerS,
    veilsEnabled,
    now,
    epoch,
    stepS = 0,
    lineFilter = PETROVA_FILTER,
  } = input;

  const width = eye.width;
  const height = eye.height;
  const rows = veilsEnabled ? rowsFor(made.middle, eye.eye) : null;
  const nearBlend = rows ? veilBlendAt(rows.near) : 0;
  const inside01 = rows ? nearBlend * insideAt(rows.near, rows.f) : 0;
  const arcBuf = arcRows(eye, scene, made, now, epoch, nearBlend, lineFilter);
  const petrovaBuf = petrovaRows(eye, scene, nearBlend, inside01, lineFilter);
  const strandBuf = strandRows(eye, STRAND_BLUR_PX);
  const skyBuf = skyRows(skyAxes, eye.focal, width, height);

  // 1. Veils (lay_row directly via shipped veil.wgsl + 4x MSAA raster via shipped veil_normal & veil_shade)
  const cut = width * height > 1.5e6 ? 2 : 1;
  const veilW = nearBlend > 0 ? Math.ceil(width / cut) : 1;
  const veilH = nearBlend > 0 ? Math.ceil(height / cut) : 1;
  let veilsImg: Float32Array = new Float32Array(veilW * veilH);
  let veilTris = 0;
  if (nearBlend > 0 && rows) {
    const clothCount = made.cloths.length / (4 * CLOTH.rows);
    let wayLength = 0;
    for (let i = 3; i < made.middle.length; i += 3) {
      wayLength += Math.hypot(
        made.middle[i]! - made.middle[i - 3]!,
        made.middle[i + 1]! - made.middle[i - 2]!,
        made.middle[i + 2]! - made.middle[i - 1]!,
      );
    }
    const waves = new Waves(made.cloths);
    const clothAnimated = waves.at(now - epoch);
    const vBuf = veilRows(
      eye,
      arcBuf,
      nearBlend,
      wayLength,
      { out: arcOutCellsPerS, back: arcBackCellsPerS, days: scene.days, radiusM: starRadiusM },
      clothCount,
    );
    const netOut = drawNative(
      shaders().veil,
      [vBuf, made.paths, clothAnimated, rows.at, new Float32Array(4 * clothCount * NET.rows * NET.cols)],
      [NET.rows, clothCount],
      THREADS,
    );
    const normals = drawNative(
      buildVeilNormalsWgsl(),
      [vBuf, netOut, new Float32Array(4 * clothCount * NET.rows * NET.cols)],
      [clothCount * NET.rows, NET.cols],
      THREADS,
    );
    const built = buildVeilTriangles(netOut, normals, eye, clothCount, veilW, veilH);
    veilTris = built.count;
    if (built.count > 0) {
      const tp = Uint32Array.of(veilW, veilH, built.binned.tilesX, built.binned.tilesY);
      veilsImg = drawNative(
        buildVeilRasterWgsl(),
        [vBuf, tp, built.tris, built.binned.meta, built.binned.list, new Float32Array(veilW * veilH)],
        [veilW, veilH],
        THREADS,
      );
    }
  }

  // 2. Sparks (eval_spark + spark_shade)
  const sparksW = inside01 > 0.01 ? width : 1;
  const sparksH = inside01 > 0.01 ? height : 1;
  let sparksImg: Float32Array = new Float32Array(sparksW * sparksH);
  let sparkCount = 0;
  if (inside01 > 0.01 && rows) {
    const cosT = Math.cos(orbitTurnRad);
    const sinT = Math.sin(orbitTurnRad);
    const f = rows.flow;
    const flowStill: Vec3 = [cosT * f[0] - sinT * f[1], sinT * f[0] + cosT * f[1], f[2]];
    const eyeM: Vec3 = [stillEyeRadii[0] * starRadiusM, stillEyeRadii[1] * starRadiusM, stillEyeRadii[2] * starRadiusM];
    const spBuf = sparkRows(eyeM, skyAxes, eye.focal, width, height, flowStill, inside01, now - epoch, stepS);
    const totalCandidates = BOXES.many * BOXES.each;
    const raw = drawNative(
      buildSparksEvalNativeWgsl(),
      [spBuf, new Float32Array(8 * totalCandidates)],
      [800, Math.ceil(totalCandidates / 800)],
      THREADS,
    );
    const compacted = new Float32Array(8 * MAX_SPARKS);
    for (let i = 0; i < totalCandidates; i++) {
      if (raw[8 * i + 5]! > 0.5) {
        if (sparkCount >= MAX_SPARKS) break;
        compacted.set(raw.subarray(8 * i, 8 * i + 8), 8 * sparkCount++);
      }
    }
    if (sparkCount > 0) {
      const used = compacted.subarray(0, 8 * sparkCount);
      const binned = tileBinBoxes(width, height, sparkCount, (idx, out) => {
        const sx = used[8 * idx]!;
        const sy = used[8 * idx + 1]!;
        const r = used[8 * idx + 2]! + 3.25;
        out[0] = Math.floor(sx - r);
        out[1] = Math.floor(sy - r);
        out[2] = Math.ceil(sx + r);
        out[3] = Math.ceil(sy + r);
        return out[2]! >= 0 && out[0]! < width && out[3]! >= 0 && out[1]! < height;
      });
      const tp = Uint32Array.of(width, height, binned.tilesX, binned.tilesY);
      sparksImg = drawNative(
        buildSparkRasterWgsl(),
        [spBuf, tp, used, binned.meta, binned.list, new Float32Array(width * height)],
        [width, height],
        THREADS,
      );
    }
  }

  // 3. Points + Strands + Far Stars
  const totalStrands = made.strands.length / 4;
  const lit = drawNative(
    buildPointsNativeWgsl(),
    [arcBuf, made.points, made.strands, new Float32Array(made.points.length)],
    [totalStrands, POINTS],
    THREADS,
  );
  const segCount = totalStrands * (POINTS - 1);
  const segs = drawNative(
    buildStrandProjectWgsl(),
    [strandBuf, lit, new Float32Array(12 * segCount)],
    [totalStrands, POINTS - 1],
    THREADS,
  );
  let visibleSegs = 0;
  const segBinned = tileBinBoxes(width, height, segCount, (idx, out) => {
    const o = 12 * idx;
    const gainX = segs[o + 6]!;
    if (gainX < 0) return false;
    const ax = segs[o]!; const ay = segs[o + 1]!;
    const bx = segs[o + 2]!; const by = segs[o + 3]!;
    const w = 2.2 * Math.max(segs[o + 4]!, segs[o + 5]!);
    const minX = Math.floor(Math.min(ax, bx) - w);
    const maxX = Math.ceil(Math.max(ax, bx) + w);
    const minY = Math.floor(Math.min(ay, by) - w);
    const maxY = Math.ceil(Math.max(ay, by) + w);
    if (maxX < 0 || minX >= width || maxY < 0 || minY >= height) return false;
    out[0] = minX; out[1] = minY; out[2] = maxX; out[3] = maxY;
    visibleSegs++;
    return true;
  });
  const segTp = Uint32Array.of(width, height, segBinned.tilesX, segBinned.tilesY);
  let seenImg = drawNative(
    buildStrandRasterWgsl(),
    [strandBuf, segTp, segs, segBinned.meta, segBinned.list, new Float32Array(4 * width * height)],
    [width, height],
    THREADS,
  );

  const starCount = stars.length / 4;
  if (starCount > 0) {
    const spots = runNative(buildStarsNativeWgsl(), [skyBuf, stars, new Float32Array(4 * starCount)], starCount);
    const starBinned = tileBinBoxes(width, height, starCount, (idx, out) => {
      const bright = spots[4 * idx + 2]!;
      if (bright <= 0) return false;
      const sx = spots[4 * idx]!;
      const sy = spots[4 * idx + 1]!;
      out[0] = Math.floor(sx - 1);
      out[1] = Math.floor(sy - 1);
      out[2] = Math.ceil(sx + 1);
      out[3] = Math.ceil(sy + 1);
      return out[2]! >= 0 && out[0]! < width && out[3]! >= 0 && out[1]! < height;
    });
    const starTp = Uint32Array.of(width, height, starBinned.tilesX, starBinned.tilesY);
    seenImg = drawNative(
      buildStarRasterWgsl(),
      [starTp, spots, starBinned.meta, starBinned.list, seenImg],
      [width, height],
      THREADS,
    );
  }

  // 4. Look: scene sample + histogram + light mip chain + light pass + glow mip chain + picture pass
  const emptyBins = new Uint32Array(513);
  const sceneInfo = Uint32Array.of(width, height, veilW, veilH);
  const sceneImg = drawNative(
    buildScenePassWgsl(),
    [petrovaBuf, sceneInfo, emptyBins, seenImg, veilsImg, new Float32Array(4 * width * height)],
    [width, height],
    THREADS,
  );

  const halfW = Math.ceil(width / 2);
  const halfH = Math.ceil(height / 2);
  const levels = levelsOf(width, height);
  const bins = new Uint32Array(513);
  const lightMip0 = new Float32Array(4 * halfW * halfH);
  for (let hy = 0; hy < halfH; hy++) {
    for (let hx = 0; hx < halfW; hx++) {
      let accX = 0;
      let accY = 0;
      for (let k = 0; k < 4; k++) {
        const px = 2 * hx + (k & 1);
        const py = 2 * hy + (k >> 1);
        if (px >= width || py >= height) continue;
        const o = 4 * (py * width + px);
        const sx = sceneImg[o]!;
        const sy = sceneImg[o + 1]!;
        const sz = sceneImg[o + 2]!;
        accX += 0.25 * sx;
        accY += 0.25 * sy;
        if (sz < 0.5) {
          const bin = Math.min(511, Math.max(0, Math.floor((Math.log2(Math.max(sx, 1e-9)) + 20.0) * 12.8)));
          bins[bin]!++;
          bins[512]!++;
        }
      }
      const dst = 4 * (hy * halfW + hx);
      lightMip0[dst] = accX;
      lightMip0[dst + 1] = accY;
    }
  }

  const lightPyr = buildMipPyramid(lightMip0, halfW, halfH, levels);
  const lightInfo = new Uint32Array(8 + 4 * 12);
  lightInfo.set([width, height, halfW, halfH, sparksW, sparksH, 0, 0], 0);
  lightInfo.set(lightPyr.meta, 8);
  const dualOut = drawNative(
    buildLightPassWgsl(),
    [petrovaBuf, lightInfo, bins, sceneImg, lightPyr.data, sparksImg, new Float32Array(8 * halfW * halfH)],
    [halfW, halfH],
    THREADS,
  );
  const glowMip0 = new Float32Array(4 * halfW * halfH);
  const veilGlare = new Float32Array(4 * halfW * halfH);
  for (let i = 0; i < halfW * halfH; i++) {
    glowMip0.set(dualOut.subarray(8 * i, 8 * i + 4), 4 * i);
    veilGlare.set(dualOut.subarray(8 * i + 4, 8 * i + 8), 4 * i);
  }
  const glowPyr = buildMipPyramid(glowMip0, halfW, halfH, levels);
  const picInfo = new Uint32Array(8 + 4 * 12);
  picInfo.set([width, height, halfW, halfH, sparksW, sparksH, 0, 0], 0);
  picInfo.set(glowPyr.meta, 8);
  const rgba = drawNative(
    buildPicturePassWgsl(),
    [petrovaBuf, picInfo, bins, sceneImg, glowPyr.data, veilGlare, sparksImg, new Float32Array(4 * width * height)],
    [width, height],
    THREADS,
  );

  return {
    rgba,
    width,
    height,
    nearBlend,
    nearRadii: rows?.near ?? Infinity,
    inside01,
    sparkCount,
    veilTris,
    strandSegs: visibleSegs,
    bins,
  };
}
