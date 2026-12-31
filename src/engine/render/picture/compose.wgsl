// #import ./radiance.wgsl
// #import ../shaders/phase.wgsl
// #import ../volume/galaxies/shaders/picture.wgsl

struct ComposeParams {
  width: u32, height: u32, tilePx: u32, firstTile: u32,
  tileBatch: u32, lampCount: u32, hasSurfaceHits: u32, flags: u32,
  focalPx: f32, farR: f32, farG: f32, farB: f32,
  stride: u32, phase: u32, liveMode: u32, pxInfoOffset: u32,
  ptSlotsOffset: u32, maxSubSteps: u32, round: u32, reading: u32,
  spaceRun: u32, spaceRuns: u32, customFirst: u32, customCount: u32,
  areaAt: u32, areaSize: u32, pad0: u32, pad1: u32,
}

struct PictureView {
  origin: vec3f, pixelX: f32,
  residual: vec3f, pixelY: f32,
  right: vec3f, focalPx: f32,
  down: vec3f, metres: f32,
  back: vec3f, shift: f32,
  nowS: f32, growS: f32, inGalaxy: f32, spare: f32,
}

struct SpacePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
  beginM: f32, endM: f32, seen: vec2f,
}

struct RayVolume {
  emission: vec3f,
  extinction: vec3f,
  scattering: vec3f,
  scatterPerM: vec3f,
  asymmetryG: f32,
  emitterId: u32,
  motionPx: vec2f,
  hasMotion: u32,
}

struct RaySurface {
  radiance: vec3f,
  transmission: vec3f,
  emitterId: u32,
  motionPx: vec2f,
  hasMotion: u32,
}

struct RayPoint {
  radiance: vec3f,
  coverage: f32,
  emitterId: u32,
  motionPx: vec2f,
  hasMotion: u32,
  narrow: u32,
}

// source: OURS, the fine bricks a slanting ray crosses in the steam of a spring, and below the 32 bits of openCloud
const RAY_CLOUDS: u32 = 24u;
// source: OURS, one grey level of 256: a ray in cloud ends when all that lies behind would add less than this share
const CLOUD_SPENT = 1.0 / 256.0;
fn pic_most(light: vec3f) -> f32 { return max(light.x, max(light.y, light.z)); }
struct RayCloud {
  primOff: u32,
  frame: u32,
  startM: f32,
  stopM: f32,
  groundM: f32,
  hasGround: u32,
  event: u32,
}

struct RayAir {
  primOff: u32,
  beginM: f32,
  endM: f32,
  emitterId: u32,
}

struct RayCustomVol {
  primOff: u32,
  frame: u32,
  hookId: u32,
  emitterId: u32,
  beginM: f32,
  endM: f32,
}

struct VolumePart {
  light: vec3f,
  transmission: vec3f,
  samples: u32,
}

struct MediumEval {
  emission: vec3f,
  extinction: vec3f,
  samples: u32,
}

@group(0) @binding(0) var<uniform> compose_cfg: ComposeParams;
@group(0) @binding(1) var<storage, read> pic_views: array<PictureView>;
@group(0) @binding(2) var<storage, read> tile_data: array<u32>;
@group(0) @binding(3) var<storage, read> prim_data: array<vec4f>;
@group(0) @binding(4) var<storage, read> cloud_bricks: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> space_pixels: array<SpacePixel>;
@group(0) @binding(6) var<storage, read> surface_grid: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> radiance_buf: array<SparsePixel>;
@group(0) @binding(8) var<storage, read> volume_store: array<vec4f>;

const KIND_SURFACE_HIT: u32 = 0u;
const KIND_VOL_BOX: u32 = 1u;
const KIND_VOL_SPHERE: u32 = 2u;
const KIND_VOL_SLAB: u32 = 3u;
const KIND_POINT: u32 = 4u;
const KIND_CLOUD: u32 = 5u;
const KIND_ATMOSPHERE: u32 = 6u;
const KIND_SURFACE_SPHERE: u32 = 7u;
const KIND_SURFACE_TRIANGLE: u32 = 8u;
const KIND_FRAME_POINT: u32 = 9u;
const KIND_CUSTOM_VOL: u32 = 10u;
const CUSTOM_VOLS: u32 = 8u;

const ORDER_VOL_EXIT: u32 = 0u;
const ORDER_CLOUD_EXIT: u32 = 1u;
const ORDER_AIR_EXIT: u32 = 2u;
const ORDER_CUSTOM_EXIT: u32 = 3u;
const ORDER_SPACE: u32 = 4u;
const ORDER_SURFACE: u32 = 5u;
const ORDER_POINT: u32 = 6u;
const ORDER_VOL_ENTER: u32 = 7u;
const ORDER_CLOUD_ENTER: u32 = 8u;
const ORDER_AIR_ENTER: u32 = 9u;
const ORDER_CUSTOM_ENTER: u32 = 10u;

const FLAG_GRID_STOP = 16u;
const FLAG_VOLUME_DEPTH: u32 = 32u;

const NO_FRAME: u32 = 0xffffffffu;
// #place space
fn pic_frame_rel(v: PictureView, p: vec3f) -> vec3f {
  return (p - v.origin) - v.residual - v.shift * v.back;
}

fn pic_frame_eye(v: PictureView) -> vec3f {
  return v.origin + v.residual + v.shift * v.back;
}

fn pic_frame_to_cam(v: PictureView, p: vec3f, unitM: f32) -> vec3f {
  let d = pic_frame_rel(v, p);
  return vec3f(dot(v.right, d), dot(v.down, d), -dot(v.back, d)) * unitM;
}

fn pic_frame_ray(frame: u32, sx: f32, sy: f32, focalPx: f32) -> vec3f {
  let v = pic_views[frame];
  return normalize(v.right * sx + v.down * sy - v.back * focalPx);
}

fn pic_in_rect(px: u32, py: u32, loBits: u32, hiBits: u32) -> bool {
  let left = loBits & 0xffffu;
  let top = (loBits >> 16u) & 0xffffu;
  let right = hiBits & 0xffffu;
  let bottom = (hiBits >> 16u) & 0xffffu;
  return px >= left && px < right && py >= top && py < bottom;
}

// source: Kay and Kajiya (1986), intersection of three half-open slabs.
fn pic_box_hit(dir: vec3f, least: vec3f, most: vec3f) -> vec2f {
  var startT = 0.0;
  var endT = 1e38;
  for (var axis = 0u; axis < 3u; axis++) {
    let low = least[axis];
    let high = most[axis];
    let c = dir[axis];
    if (c == 0.0) {
      if (low > 0.0 || high <= 0.0) { return vec2f(1.0, 0.0); }
    } else {
      let a = low / c;
      let b = high / c;
      startT = max(startT, min(a, b));
      endT = min(endT, max(a, b));
    }
  }
  return vec2f(startT, endT);
}

fn pic_len(v: vec3f) -> f32 {
  let m = max(abs(v.x), max(abs(v.y), abs(v.z)));
  if (m == 0.0) { return 0.0; }
  return m * length(v / m);
}

fn pic_sphere_hit(dir: vec3f, centre: vec3f, radius: f32) -> vec2f {
  if (radius <= 0.0) { return vec2f(1.0, 0.0); }
  let side = pic_len(cross(centre, dir));
  if (side >= radius) { return vec2f(1.0, 0.0); }
  let q = side / radius;
  let halfSpan = radius * sqrt(max(0.0, (1.0 - q) * (1.0 + q)));
  let along = dot(centre, dir);
  if (along + halfSpan <= 0.0) { return vec2f(1.0, 0.0); }
  return vec2f(max(0.0, along - halfSpan), along + halfSpan);
}

// source: Möller & Trumbore (1997), ray-triangle intersection.
fn pic_tri_hit(dir: vec3f, aM: vec3f, e1: vec3f, e2: vec3f) -> f32 {
  let pVec = cross(dir, e2);
  let det = dot(e1, pVec);
  if (abs(det) < 1e-12) { return -1.0; }
  let inv = 1.0 / det;
  let tVec = -aM;
  let u = dot(tVec, pVec) * inv;
  if (u < 0.0 || u > 1.0) { return -1.0; }
  let qVec = cross(tVec, e1);
  let v = dot(dir, qVec) * inv;
  if (v < 0.0 || u + v > 1.0) { return -1.0; }
  return dot(e2, qVec) * inv;
}

fn pic_circle_antideriv(t: f32, r: f32) -> f32 {
  let root = sqrt(max(0.0, r * r - t * t));
  return 0.5 * (t * root + r * r * atan2(t, root));
}

fn pic_circle_cap(a: f32, b: f32, r: f32, c: f32) -> f32 {
  if (b <= a) { return 0.0; }
  let r2 = r * r;
  let h0 = select(select(sqrt(max(0.0, r2 - c * c)), 0.0, -c >= r), r, -c <= 0.0);
  let lo = max(a, -h0);
  let hi = min(b, h0);
  if (hi <= lo) { return 0.0; }
  let d1 = 1.0 - c;
  let h1 = select(select(sqrt(max(0.0, r2 - d1 * d1)), 0.0, d1 >= r), r, d1 <= 0.0);
  let p = clamp(-h1, lo, hi);
  let q = clamp(h1, lo, hi);
  var area = q - p;
  if (p > lo) {
    area += c * (p - lo) + (pic_circle_antideriv(p, r) - pic_circle_antideriv(lo, r));
  }
  if (hi > q) {
    area += c * (hi - q) + (pic_circle_antideriv(hi, r) - pic_circle_antideriv(q, r));
  }
  return area;
}

// source: exact integral of clamp(dy +/- sqrt(r^2 - (x-dx)^2), 0, 1) over [0, 1]^2.
fn pic_disc_pixel_area(dx: f32, dy: f32, radiusPx: f32) -> f32 {
  let nearX = clamp(dx, 0.0, 1.0) - dx;
  let nearY = clamp(dy, 0.0, 1.0) - dy;
  let r2 = radiusPx * radiusPx;
  if (nearX * nearX + nearY * nearY >= r2) { return 0.0; }
  let farX = max(abs(dx), abs(1.0 - dx));
  let farY = max(abs(dy), abs(1.0 - dy));
  if (farX * farX + farY * farY <= r2) { return 1.0; }
  let a = max(-radiusPx, -dx);
  let b = min(radiusPx, 1.0 - dx);
  if (b <= a) { return 0.0; }
  return max(0.0, pic_circle_cap(a, b, radiusPx, dy) + pic_circle_cap(a, b, radiusPx, 1.0 - dy) - (b - a));
}

fn pic_within(distM: f32, window: vec2f) -> bool {
  return distM >= window.x && distM <= window.y;
}

fn pic_ev_greater(dA: f32, oA: u32, dB: f32, oB: u32) -> bool {
  return dA > dB || (dA == dB && oA > oB);
}

// source: Taylor series of (1 - exp(-tau)) / k below tau = 0.1 to avoid float32 cancellation.
fn pic_eff_len(k: f32, lengthM: f32) -> f32 {
  let tau = k * lengthM;
  if (tau < 0.1) {
    return lengthM * (1.0 - tau * (0.5 - tau * (1.0 / 6.0 - tau * (1.0 / 24.0 - tau * (1.0 / 120.0)))));
  }
  return (1.0 - exp(-tau)) / k;
}

fn pic_eff_vec(k: vec3f, lengthM: f32) -> vec3f {
  return vec3f(pic_eff_len(k.x, lengthM), pic_eff_len(k.y, lengthM), pic_eff_len(k.z, lengthM));
}

fn pic_lamp_scatter(sigma: vec3f, g: f32, selfEmitter: u32, camRay: vec3f, midM: f32) -> vec3f {
  if (!any(sigma > vec3f(0.0)) || compose_cfg.lampCount == 0u) { return vec3f(0.0); }
  let atM = camRay * midM;
  var total = vec3f(0.0);
  for (var i = 0u; i < compose_cfg.lampCount; i++) {
    let v0 = prim_data[2u * i];
    let v1 = prim_data[2u * i + 1u];
    let lampEmitter = bitcast<u32>(v1.w);
    if (selfEmitter != 0u && lampEmitter == selfEmitter) { continue; }
    var toLamp: vec3f;
    var flux: vec3f;
    if (v0.w > 0.5) {
      toLamp = normalize(v0.xyz);
      flux = v1.xyz;
    } else {
      let delta = v0.xyz - atM;
      let dist = pic_len(delta);
      if (dist <= 0.0) { continue; }
      toLamp = delta / dist;
      flux = point_irradiance(v1.xyz, dist);
    }
    let phase = phase_cs(clamp(dot(camRay, toLamp), -1.0, 1.0), g);
    total += sigma * flux * phase;
  }
  return total;
}

fn pic_cloud_crossings(eyeHeightM: f32, surfaceM: f32, projM: f32, heightM: f32) -> vec2f {
  let delta = (eyeHeightM - heightM) * (2.0 * surfaceM + eyeHeightM + heightM);
  let root = sqrt(max(0.0, projM * projM - delta));
  let large = -projM - select(-root, root, projM >= 0.0);
  if (root == 0.0) { return vec2f(-projM); }
  let small = delta / large;
  return vec2f(min(small, large), max(small, large));
}

fn pic_cloud_plane(offset: u32, side: f32, axis: u32, start: u32, point: vec3f) -> vec4f {
  let uv = vec2f(point[(axis + 1u) % 3u], point[(axis + 2u) % 3u]);
  let xy = clamp(uv * side - 0.5, vec2f(0.0), vec2f(side - 1.0));
  let lo = vec2u(u32(xy.x), u32(xy.y));
  let hi = min(lo + 1u, vec2u(u32(side) - 1u));
  let base = offset + start;
  let a = base + lo.y * u32(side);
  let b = base + hi.y * u32(side);
  let frac = fract(xy);
  return mix(
    mix(cloud_bricks[a + lo.x], cloud_bricks[a + hi.x], frac.x),
    mix(cloud_bricks[b + lo.x], cloud_bricks[b + hi.x], frac.x),
    frac.y,
  );
}

fn pic_cloud_voxel(primOff: u32, layerIdx: u32, point: vec3f, heightM: f32) -> vec4f {
  let v2 = prim_data[primOff + 2u];
  let v3 = prim_data[primOff + 3u];
  let side = v2.y;
  let axis = u32(v2.w);
  let offset = bitcast<u32>(v3.z);
  let l0 = cloud_bricks[2u * layerIdx];
  let l1 = cloud_bricks[2u * layerIdx + 1u];
  let baseM = l0.x;
  let topM = l0.y;
  let start = u32(l0.z);
  let thicknessM = l0.w;
  let levels = l1.x;
  let belowM = l1.y;
  let aboveM = l1.z;
  let position = (heightM - baseM) * levels / (topM - baseM) - 0.5;
  let z = clamp(position, 0.0, levels - 1.0);
  let stride = u32(side * side);
  let planeBase = start + u32(z) * stride;
  let low = pic_cloud_plane(offset, side, axis, planeBase, point);
  if (position < 0.0 && belowM > 0.0) {
    let w = -position * 2.0 * thicknessM / (thicknessM + belowM);
    return mix(low, pic_cloud_plane(offset, side, axis, planeBase - stride, point), w);
  }
  if (position > z && aboveM > 0.0) {
    let w = (position - z) * 2.0 * thicknessM / (thicknessM + aboveM);
    return mix(low, pic_cloud_plane(offset, side, axis, planeBase + stride, point), w);
  }
  if (fract(z) == 0.0) { return low; }
  return mix(low, pic_cloud_plane(offset, side, axis, planeBase + stride, point), fract(z));
}

fn pic_air_at(primOff: u32, camRay: vec3f, midM: f32) -> MediumEval {
  let v0 = prim_data[primOff];
  let v1 = prim_data[primOff + 1u];
  let v2 = prim_data[primOff + 2u];
  let v3 = prim_data[primOff + 3u];
  let v4 = prim_data[primOff + 4u];
  let v5 = prim_data[primOff + 5u];
  let pointM = camRay * midM - v0.xyz;
  let dist = pic_len(pointM);
  let altitudeM = max(0.0, dist - v0.w);
  let sun = v2.xyz;
  let up = select(sun, pointM / dist, dist > 0.0);
  if (dot(up, sun) <= 0.0) { return MediumEval(vec3f(0.0), vec3f(0.0), 1u); }
  let densityPerM = exp(-altitudeM / v1.x) / v1.x;
  let trans = max(vec3f(1e-30), v4.xyz);
  let logT = -log(trans);
  let ext = logT * densityPerM;
  let denom = max(vec3f(1e-7), vec3f(1.0) - trans);
  let phase = phase_cs(clamp(dot(camRay, sun), -1.0, 1.0), v1.z);
  let scat = v3.xyz * (logT * v5.xyz / denom) * densityPerM * phase;
  return MediumEval(scat, ext, 1u);
}

fn pic_cloud_at(primOff: u32, frame: u32, frameRay: vec3f, midM: f32) -> MediumEval {
  let v0 = prim_data[primOff];
  let v1 = prim_data[primOff + 1u];
  let v2 = prim_data[primOff + 2u];
  let v3 = prim_data[primOff + 3u];
  let v4 = prim_data[primOff + 4u];
  let isFrameLocal = (bitcast<u32>(v4.w) & 0x40000000u) != 0u;
  let pv = pic_views[frame];
  let leastM = select(v0.xyz, pic_frame_rel(pv, v0.xyz), isFrameLocal);
  let edgeM = v0.w;
  let eyeM = select(v1.xyz, pic_frame_eye(pv), isFrameLocal);
  let surfaceM = v1.w;
  let eyeHeightM = select(v2.x, pic_len(eyeM) - surfaceM, isFrameLocal);
  let firstLayer = bitcast<u32>(v3.x);
  let layerCount = bitcast<u32>(v3.y);
  let wm2 = v4.xyz;
  let projM = dot(eyeM, frameRay);
  let radiusM = surfaceM + eyeHeightM;
  let delta = midM * (midM + 2.0 * projM);
  let heightM = eyeHeightM + delta / (radiusM + sqrt(max(0.0, radiusM * radiusM + delta)));
  let point = (frameRay * midM - leastM) / edgeM;
  for (var j = 0u; j < layerCount; j++) {
    let layerIdx = firstLayer + j;
    let l0 = cloud_bricks[2u * layerIdx];
    if (heightM < l0.x || heightM >= l0.y) { continue; }
    let voxel = pic_cloud_voxel(primOff, layerIdx, point, heightM);
    if (voxel.w <= 0.0) { return MediumEval(vec3f(0.0), vec3f(0.0), 1u); }
    return MediumEval(voxel.xyz * wm2, vec3f(voxel.w), 1u);
  }
  return MediumEval(vec3f(0.0), vec3f(0.0), 0u);
}

// #place volume_functions
fn pic_custom_vol_span(slot: u32, hookId: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  // #place volume_span_cases
  return vec2f(1.0, 0.0);
}

fn pic_custom_vol_go(slot: u32, hookId: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  // #place volume_go_cases
  return VolumePart(vec3f(0.0), vec3f(1.0), 0u);
}

fn pic_here(hookId: u32) -> bool {
  // #place volume_here
  return false;
}

const READ_STEPS_CUT: u32 = 255u;
fn pic_custom_reading(reading: u32) -> u32 {
  // #place volume_reading
  return 0u;
}

var<private> pic_customs: array<RayCustomVol, CUSTOM_VOLS>;
var<private> pic_custom_open: u32;
var<private> pic_custom_seen: vec2f;
var<private> pic_custom_count: u32;
var<private> pic_narrow: bool;

fn pic_custom_add(off: u32, sx: f32, sy: f32, opaqueM: f32, seed: f32) -> bool {
  let v1 = prim_data[off + 1u];
  let frame = bitcast<u32>(v1.y) & 0x3fffffffu;
  let hookId = bitcast<u32>(v1.z);
  if (pic_custom_count >= CUSTOM_VOLS || !pic_here(hookId)) { return false; }
  let frameRay = pic_frame_ray(frame, sx, sy, compose_cfg.focalPx);
  let span = pic_custom_vol_span(pic_custom_count, hookId, off, frameRay, pic_frame_eye(pic_views[frame]), opaqueM, seed);
  if (!(span.y > span.x)) { return false; }
  // source: OURS, a galaxy's cube is about twice as wide as what shines in it
  if (prim_data[off].w * v1.x * compose_cfg.focalPx < 2.0 * f32(compose_cfg.stride) * span.x) { pic_narrow = true; }
  pic_customs[pic_custom_count] = RayCustomVol(off, frame, hookId, bitcast<u32>(v1.w), span.x, span.y);
  pic_custom_count += 1u;
  return true;
}

// source: pack.ts packCustomVolume, five rows a volume, one after another, so that no crowd of stars in a tile can push a body out
fn pic_space_frame() -> u32 {
  var frames: array<u32, CUSTOM_VOLS>;
  var count = 0u;
  for (var k = 0u; k < compose_cfg.customCount; k++) {
    let v1 = prim_data[compose_cfg.customFirst + 5u * k + 1u];
    let frame = bitcast<u32>(v1.y) & 0x3fffffffu;
    var known = !pic_here(bitcast<u32>(v1.z));
    for (var i = 0u; i < count; i++) { known = known || frames[i] == frame; }
    if (known) { continue; }
    if (count == compose_cfg.spaceRun) { return frame; }
    if (count >= CUSTOM_VOLS) { break; }
    frames[count] = frame;
    count += 1u;
  }
  return NO_FRAME;
}

fn pic_space_window(frame: u32, sx: f32, sy: f32, opaqueM: f32, seed: f32) -> vec2f {
  var window = vec2f(FAR_DEPTH_M, -1.0);
  for (var k = 0u; k < compose_cfg.customCount; k++) {
    let off = compose_cfg.customFirst + 5u * k;
    if ((bitcast<u32>(prim_data[off + 1u].y) & 0x3fffffffu) != frame || !pic_custom_add(off, sx, sy, opaqueM, seed)) { continue; }
    let added = pic_customs[pic_custom_count - 1u];
    window = vec2f(min(window.x, added.beginM), max(window.y, added.endM));
  }
  return window;
}

fn pic_customs_to(toM: f32) -> VolumePart {
  var all = VolumePart(vec3f(0.0), vec3f(1.0), 0u);
  for (var i = 0u; i < CUSTOM_VOLS; i++) {
    if ((pic_custom_open & (1u << i)) == 0u) { continue; }
    let cu = pic_customs[i];
    let part = pic_custom_vol_go(i, cu.hookId, cu.primOff, toM, toM >= cu.endM);
    all.light += all.transmission * part.light;
    all.transmission *= part.transmission;
    all.samples += part.samples;
  }
  return all;
}

// source: Rybicki & Lightman 1.4, a segment given by its light and transmission as the source and opacity that would have made it.
fn pic_part_opacity(part: VolumePart, lengthM: f32) -> vec3f {
  return -log(max(part.transmission, vec3f(1e-30))) / lengthM;
}

fn pic_part_source(part: VolumePart, opacity: vec3f, lengthM: f32) -> vec3f {
  return part.light / pic_eff_vec(opacity, lengthM);
}

// source: Jimenez (2014) interleaved gradient noise for the first look; the rounds after it share one step evenly (van der Corput 1935) from a draw of each pixel's own.
fn pic_ray_seed(px: u32, py: u32, round: u32) -> f32 {
  if (round == 0u) { return fract(52.9829189 * fract(0.06711056 * f32(px) + 0.00583715 * f32(py))); }
  return fract(f32(lattice_weather(px, py, 0u, 7u) >> 8u) / 16777216.0 + f32(reverseBits(round - 1u) >> 8u) / 16777216.0);
}

fn pic_slot_m(slot: u32) -> f32 {
  return bitcast<f32>(tile_data[compose_cfg.ptSlotsOffset + 8u * slot + 3u]);
}

var<private> pic_emitters: array<u32, 92>;
var<private> pic_emitter_count: u32;
var<private> pic_slot_cursor: u32;

fn pic_emitter(emitterId: u32) {
  if (emitterId == 0u || pic_emitter_count >= 92u) { return; }
  pic_emitters[pic_emitter_count] = emitterId;
  pic_emitter_count += 1u;
}

const NO_EMITTER: u32 = 0xffffffffu;
fn pic_known(emitterId: u32) -> bool {
  if (emitterId == 0u) { return false; }
  for (var i = 0u; i < pic_emitter_count; i++) { if (pic_emitters[i] == emitterId) { return true; } }
  return false;
}

struct SlotPoint {
  irradiance: vec3f,
  distM: f32,
  coverage: f32,
  emitterId: u32,
  found: u32,
}

fn pic_slot_next(start: u32, count: u32, endM: f32, atEnd: bool, stopM: f32) -> SlotPoint {
  var next = SlotPoint(vec3f(0.0), 0.0, 0.0, 0u, 0u);
  while (next.found == 0u && pic_slot_cursor < count) {
    let base = compose_cfg.ptSlotsOffset + 8u * (start + pic_slot_cursor);
    let distM = bitcast<f32>(tile_data[base + 3u]);
    if (distM > stopM || distM > endM || (!atEnd && distM == endM)) { break; }
    pic_slot_cursor += 1u;
    let emitterId = tile_data[base + 5u];
    if (!pic_known(emitterId)) {
      next = SlotPoint(vec3f(bitcast<f32>(tile_data[base]), bitcast<f32>(tile_data[base + 1u]), bitcast<f32>(tile_data[base + 2u])),
        distM, bitcast<f32>(tile_data[base + 4u]), emitterId, 1u);
    }
  }
  return next;
}

fn pic_laid_samples(spaceCell: u32) -> u32 {
  var all = 0u;
  for (var i = 0u; i < select(compose_cfg.spaceRuns, compose_cfg.spaceRun, IN_BODY_SPACE); i++) {
    let laid = space_pixels[spaceCell + i];
    all += select(0u, laid.samples & SAMPLES_MASK, laid.endM > laid.beginM);
  }
  return all;
}

const LIVE_COVER: u32 = 2u;

// source: Bayer (1973), the order in which the pixels of a block get their first rays: after one, four and sixteen of them the rays stand in even lattices
fn pic_nested_rank(x: u32, y: u32) -> u32 {
  return (((x ^ y) & 1u) << 3u) | ((y & 1u) << 2u) | ((((x ^ y) >> 1u) & 1u) << 1u) | ((y >> 1u) & 1u);
}

fn pic_bayer_rank(dx: u32, dy: u32, stride: u32, phase: u32) -> u32 {
  let n = stride * stride;
  let idx = (dy * stride + dx + phase) % n;
  return (idx * 7u + 3u) % n;
}

// source: Shannon (1949), rays that stand n pixels apart carry nothing finer than 2n: each takes the mean of the light over half of n
var<private> pic_ray_px: f32 = 1.0;

@compute @workgroup_size(8, 8, 1)
fn composeTile(@builtin(global_invocation_id) gid: vec3u) {
  let tilePx = compose_cfg.tilePx;
  let stride = max(1u, compose_cfg.stride);
  let blocksPerSide = max(1u, tilePx / stride);
  let tileOffset = gid.x / blocksPerSide;
  if (tileOffset >= compose_cfg.tileBatch) { return; }
  let live = compose_cfg.liveMode & 3u;
  let narrowPx = 2.0 * f32(max(stride, LEAST_FIXED));
  // source: Roberts (2018), steps of the golden share visit all tiles of a frame evenly
  let tilesWide = (compose_cfg.width + tilePx - 1u) / tilePx;
  let areaSize = select(tilesWide | (((compose_cfg.height + tilePx - 1u) / tilePx) << 16u), compose_cfg.areaSize, compose_cfg.areaSize != 0u);
  let areaWide = areaSize & 0xffffu;
  let areaSlot = ((compose_cfg.firstTile + tileOffset) * max(1u, compose_cfg.liveMode >> 2u)) % (areaWide * (areaSize >> 16u));
  let tileSlot = ((compose_cfg.areaAt >> 16u) + areaSlot / areaWide) * tilesWide + (compose_cfg.areaAt & 0xffffu) + areaSlot % areaWide;
  let hdr = tileSlot * 4u;
  let tileOrigin = tile_data[hdr];
  let tileX = tileOrigin & 0xffffu;
  let tileY = (tileOrigin >> 16u) & 0xffffu;
  let blockX = (gid.x % blocksPerSide) * stride;
  let blockY = gid.y * stride;
  if (blockX >= tilePx || blockY >= tilePx) { return; }

  var px = tileX + blockX;
  var py = tileY + blockY;
  if (live == LIVE_COVER) {
    pic_ray_px = max(1.0, 0.5 * f32(stride));
    if (px >= compose_cfg.width || py >= compose_cfg.height) { return; }
    let first = select(0u, LEAST_FIXED, stride > LEAST_FIXED);
    px = min(px + first, compose_cfg.width - 1u);
    py = min(py + first, compose_cfg.height - 1u);
    if ((radiance_buf[py * compose_cfg.width + px].flags & FLAG_TRACED) != 0u) { return; }
  } else if (stride > 1u && live != 0u) {
    var bestScore: u32 = 0u;
    var found = false;
    let n = stride * stride;
    for (var dy = 0u; dy < stride; dy++) {
      let cy = tileY + blockY + dy;
      if (cy >= compose_cfg.height) { continue; }
      for (var dx = 0u; dx < stride; dx++) {
        let cx = tileX + blockX + dx;
        if (cx >= compose_cfg.width) { continue; }
        let cIdx = cy * compose_cfg.width + cx;
        let cFlags = radiance_buf[cIdx].flags;
        if (compose_cfg.round > 0u) {
          if (pic_bayer_rank(dx, dy, stride, compose_cfg.phase) == 0u) { found = true; px = cx; py = cy; }
          continue;
        }
        if ((cFlags & FLAG_TRACED) != 0u) { continue; }
        let prio = (cFlags >> 16u) & 0xffffu;
        let score = (prio << 5u) + 16u - pic_nested_rank(dx, dy);
        if (!found || score > bestScore) {
          found = true;
          bestScore = score;
          px = cx;
          py = cy;
        }
      }
    }
    if (!found) { return; }
    if (compose_cfg.round == 0u && pic_nested_rank(px - tileX - blockX, py - tileY - blockY) == 0u) { pic_ray_px = max(1.0, 0.5 * f32(min(stride, 4u))); }
  }
  if (px >= compose_cfg.width || py >= compose_cfg.height) { return; }

  let w = f32(compose_cfg.width);
  let h = f32(compose_cfg.height);
  let focalPx = compose_cfg.focalPx;
  let sx = f32(px) + 0.5 - 0.5 * w;
  let sy = f32(py) + 0.5 - 0.5 * h;
  let camRay = normalize(vec3f(sx, sy, focalPx));
  let solidAngleSr = pic_pixel_sr(w, h, focalPx, f32(px), f32(py));
  var turn = 0u;
  if (compose_cfg.round > 0u) { turn = 1u + pic_round(radiance_buf[py * compose_cfg.width + px].samples); }
  let raySeed = pic_ray_seed(px, py, turn);
  let itemStart = tile_data[hdr + 1u];
  let opaqueCount = min(tile_data[hdr + 2u], RAY_MOST_ENTRIES);
  let listed = tile_data[hdr + 2u] + tile_data[hdr + 3u];
  let itemCount = min(listed, RAY_MOST_ENTRIES);
  let pixelIdx = py * compose_cfg.width + px;
  let pxInfo = tile_data[compose_cfg.pxInfoOffset + pixelIdx];
  let pxPtStart = pxInfo >> 4u;
  let pxPtCount = pxInfo & 0xfu;

  var gridStopM = FAR_DEPTH_M;
  var gridEmitter = NO_EMITTER;
  if (compose_cfg.hasSurfaceHits != 0u) {
    let sBase = 5u * pixelIdx;
    let s0 = surface_grid[sBase];
    gridEmitter = select(NO_EMITTER, bitcast<u32>(s0.w), pic_hit(s0.x) && bitcast<u32>(s0.w) != 0u);
    if (pic_hit(s0.x) && pic_opaque(surface_grid[sBase + 4u].xyz)) { gridStopM = s0.x; }
  }

  var opaqueM = gridStopM;
  if ((compose_cfg.flags & 1u) != 0u && opaqueCount > 0u) {
    for (var k = 0u; k < opaqueCount; k++) {
      let entry = tile_data[itemStart + k];
      let kind = (entry >> 28u) & 0xfu;
      let off = entry & 0x0fffffffu;
      if (kind == KIND_SURFACE_HIT) {
        let v0 = prim_data[off];
        let v2 = prim_data[off + 2u];
        let v3 = prim_data[off + 3u];
        if (!pic_in_rect(px, py, bitcast<u32>(v2.w), bitcast<u32>(v3.w))) { continue; }
        if (all(v3.xyz <= vec3f(0.0))) { opaqueM = min(opaqueM, v0.x); }
      } else if (kind == KIND_SURFACE_SPHERE) {
        let v0 = prim_data[off];
        let v3 = prim_data[off + 3u];
        let hit = pic_sphere_hit(camRay, v0.xyz, v0.w);
        if (hit.y > hit.x && all(v3.xyz <= vec3f(0.0))) { opaqueM = min(opaqueM, hit.x); }
      } else if (kind == KIND_SURFACE_TRIANGLE) {
        let v0 = prim_data[off];
        let v1 = prim_data[off + 1u];
        let v2 = prim_data[off + 2u];
        let v5 = prim_data[off + 5u];
        let distM = pic_tri_hit(camRay, v0.xyz, v1.xyz, v2.xyz);
        if (distM > 0.0 && all(v5.xyz <= vec3f(0.0))) { opaqueM = min(opaqueM, distM); }
      } else if (kind == KIND_POINT || kind == KIND_FRAME_POINT) {
        let v0 = prim_data[off];
        let v2 = prim_data[off + 2u];
        let framed = kind == KIND_FRAME_POINT;
        let flags = bitcast<u32>(select(v2.y, v2.z, framed));
        if ((flags & 1u) != 0u || bitcast<u32>(prim_data[off + 1u].w) == gridEmitter) { continue; }
        var centreM = v0.xyz;
        if (framed) { centreM = pic_frame_to_cam(pic_views[bitcast<u32>(v2.y) & 0x3fffffffu], v0.xyz, v2.x); }
        let distM = pic_len(centreM);
        if (centreM.z <= 0.0 || distM <= v0.w) { continue; }
        let ratio = v0.w / distM;
        let radiusPx = focalPx * (v0.w / centreM.z) / sqrt(max(1e-30, (1.0 - ratio) * (1.0 + ratio)));
        let u = 0.5 * w + focalPx * centreM.x / centreM.z;
        let v = 0.5 * h + focalPx * centreM.y / centreM.z;
        if (pic_disc_pixel_area(u - f32(px), v - f32(py), radiusPx) >= 1.0) {
          let deltaPx = length(vec2f(f32(px) + 0.5 - u, f32(py) + 0.5 - v));
          let frac = select(0.0, min(1.0, deltaPx / radiusPx), radiusPx > 0.0);
          opaqueM = min(opaqueM, distM - v0.w * sqrt(max(0.0, 1.0 - frac * frac)));
        }
      }
    }
  }

  var evDist: array<f32, 192>;
  var evOrderArr: array<u32, 192>;
  var evSlotArr: array<u32, 192>;
  var eventCount: u32 = 0u;
  var vols: array<RayVolume, 64>;
  var volCount: u32 = 0u;
  var surfs: array<RaySurface, 16>;
  var surfCount: u32 = 0u;
  var pts: array<RayPoint, 66>;
  var ptDist: array<f32, 66>;
  var ptCount: u32 = 0u;
  // source: OURS, the far web hides nothing and nothing marched lies between its parts, so its lights in a pixel are one light at their mean way
  var webWm2SrAndAt: array<vec4f, 2>;
  var clouds: array<RayCloud, RAY_CLOUDS>;
  var cloudCount: u32 = 0u;
  var leftOut = select(0u, FLAG_LIGHTS_LEFT, listed > itemCount);
  var behindWm2Sr = 0.0;
  var airs: array<RayAir, 4>;
  var airCount: u32 = 0u;
  // #place volume_begin
  pic_custom_open = 0u;
  pic_custom_count = 0u;
  pic_narrow = false;
  pic_custom_seen = vec2f(0.0);
  var window = vec2f(0.0, FAR_DEPTH_M);
  let spaceCell = (gid.y * blocksPerSide * compose_cfg.tileBatch + gid.x) * compose_cfg.spaceRuns;
  let laidSamples = pic_laid_samples(spaceCell);
  ray_worked = itemCount / RAY_ENTRIES_A_STEP + laidSamples;
  if (IN_BODY_SPACE) {
    space_pixels[spaceCell + compose_cfg.spaceRun].endM = -1.0;
    let frame = pic_space_frame();
    if (frame == NO_FRAME) { return; }
    window = pic_space_window(frame, sx, sy, opaqueM, raySeed);
    if (!(window.y > window.x)) { return; }
    for (var i = 0u; i < pic_custom_count; i++) {
      evDist[eventCount] = pic_customs[i].beginM;
      evOrderArr[eventCount] = ORDER_CUSTOM_ENTER;
      evSlotArr[eventCount] = i;
      evDist[eventCount + 1u] = pic_customs[i].endM;
      evOrderArr[eventCount + 1u] = ORDER_CUSTOM_EXIT;
      evSlotArr[eventCount + 1u] = i;
      eventCount += 2u;
    }
  } else {
    for (var i = 0u; i < compose_cfg.spaceRuns; i++) {
      let laid = space_pixels[spaceCell + i];
      if (!(laid.endM > laid.beginM)) { continue; }
      evDist[eventCount] = laid.beginM;
      evOrderArr[eventCount] = ORDER_SPACE;
      evSlotArr[eventCount] = spaceCell + i;
      eventCount += 1u;
    }
  }

  let stopM = min(opaqueM, window.y);

  var gridSlot = 16u;
  if (compose_cfg.hasSurfaceHits != 0u) {
    let sBase = 5u * pixelIdx;
    let s0 = surface_grid[sBase];
    if (pic_hit(s0.x) && s0.x <= opaqueM && pic_within(s0.x, window) && surfCount < 16u && eventCount < 192u) {
      let s1 = surface_grid[sBase + 1u];
      var leaving = vec3f(0.0);
      if (s0.x == gridStopM) { gridSlot = surfCount; }
      else { leaving = surface_grid[sBase + 2u].xyz + surface_grid[sBase + 3u].xyz; }
      let s4 = surface_grid[sBase + 4u];
      let eId = bitcast<u32>(s0.w);
      let sFlags = bitcast<u32>(s1.w);
      surfs[surfCount] = RaySurface(leaving, s4.xyz, eId, s0.yz, sFlags & 1u);
      evDist[eventCount] = s0.x;
      evOrderArr[eventCount] = ORDER_SURFACE;
      evSlotArr[eventCount] = surfCount;
      surfCount += 1u;
      eventCount += 1u;
    }
  }

  for (var k = 0u; k < itemCount; k++) {
    let entry = tile_data[itemStart + k];
    let kind = (entry >> 28u) & 0xfu;
    let off = entry & 0x0fffffffu;

    if (kind == KIND_SURFACE_HIT) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      if (!pic_in_rect(px, py, bitcast<u32>(v2.w), bitcast<u32>(v3.w))) { continue; }
      if (v0.x > opaqueM || !pic_within(v0.x, window)) { continue; }
      if (surfCount >= 16u || eventCount >= 192u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
      let eId = bitcast<u32>(v0.w);
      let sFlags = bitcast<u32>(v1.w);
      surfs[surfCount] = RaySurface(v1.xyz + v2.xyz, v3.xyz, eId, v0.yz, sFlags & 1u);
      evDist[eventCount] = v0.x;
      evOrderArr[eventCount] = ORDER_SURFACE;
      evSlotArr[eventCount] = surfCount;
      surfCount += 1u;
      eventCount += 1u;
    } else if (kind == KIND_SURFACE_SPHERE) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let hit = pic_sphere_hit(camRay, v0.xyz, v0.w);
      if (!(hit.y > hit.x) || hit.x > opaqueM) { continue; }
      behindWm2Sr = max(behindWm2Sr, pic_most(v1.xyz));
      if (!pic_within(hit.x, window)) { continue; }
      if (surfCount >= 16u || eventCount >= 192u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
      var refl = v2.xyz;
      if (v4.w > 0.0) {
        let hitM = camRay * hit.x;
        let nrm = normalize(hitM - v0.xyz);
        refl = refl * (max(0.0, dot(nrm, v4.xyz)) * v4.w);
      }
      let eId = bitcast<u32>(v1.w);
      surfs[surfCount] = RaySurface(v1.xyz + refl, v3.xyz, eId, vec2f(v2.w, v3.w), 0u);
      evDist[eventCount] = hit.x;
      evOrderArr[eventCount] = ORDER_SURFACE;
      evSlotArr[eventCount] = surfCount;
      surfCount += 1u;
      eventCount += 1u;
    } else if (kind == KIND_SURFACE_TRIANGLE) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let v5 = prim_data[off + 5u];
      let distM = pic_tri_hit(camRay, v0.xyz, v1.xyz, v2.xyz);
      if (!(distM > 0.0) || distM > opaqueM || !pic_within(distM, window)) { continue; }
      if (surfCount >= 16u || eventCount >= 192u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
      let eId = bitcast<u32>(v0.w);
      let sFlags = bitcast<u32>(v3.w);
      surfs[surfCount] = RaySurface(v3.xyz + v4.xyz, v5.xyz, eId, vec2f(v1.w, v2.w), sFlags & 1u);
      evDist[eventCount] = distM;
      evOrderArr[eventCount] = ORDER_SURFACE;
      evSlotArr[eventCount] = surfCount;
      surfCount += 1u;
      eventCount += 1u;
    } else if (kind == KIND_VOL_BOX) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v5 = prim_data[off + 5u];
      let frameBits = bitcast<u32>(v5.w);
      let frame = frameBits & 0x3fffffffu;
      let isFrameLocal = (frameBits & 0x40000000u) != 0u;
      let pv = pic_views[frame];
      let leastRel = select(v0.xyz, pic_frame_rel(pv, v0.xyz), isFrameLocal);
      let mostRel = select(v1.xyz, pic_frame_rel(pv, v1.xyz), isFrameLocal);
      let frameRay = pic_frame_ray(frame, sx, sy, focalPx);
      let hit = pic_box_hit(frameRay, leastRel, mostRel);
      let fromM = max(hit.x * v0.w, window.x);
      let toM = min(hit.y * v0.w, stopM);
      if (!(toM > fromM)) { continue; }
      if (volCount >= 64u || eventCount + 2u > 192u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let eId = bitcast<u32>(v4.w);
      vols[volCount] = RayVolume(v2.xyz, v3.xyz, v4.xyz, v5.xyz, v1.w, eId, vec2f(v2.w, v3.w), (frameBits >> 31u) & 1u);
      evDist[eventCount] = fromM;
      evOrderArr[eventCount] = ORDER_VOL_ENTER;
      evSlotArr[eventCount] = volCount;
      evDist[eventCount + 1u] = toM;
      evOrderArr[eventCount + 1u] = ORDER_VOL_EXIT;
      evSlotArr[eventCount + 1u] = volCount;
      volCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_VOL_SPHERE) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let hit = pic_sphere_hit(camRay, v0.xyz, v0.w);
      let fromM = max(hit.x, window.x);
      let toM = min(hit.y, stopM);
      if (!(toM > fromM)) { continue; }
      if (volCount >= 64u || eventCount + 2u > 192u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let v5 = prim_data[off + 5u];
      let eId = bitcast<u32>(v1.x);
      vols[volCount] = RayVolume(v2.xyz, v3.xyz, v4.xyz, v5.xyz, v1.y, eId, v1.zw, bitcast<u32>(v2.w) & 1u);
      evDist[eventCount] = fromM;
      evOrderArr[eventCount] = ORDER_VOL_ENTER;
      evSlotArr[eventCount] = volCount;
      evDist[eventCount + 1u] = toM;
      evOrderArr[eventCount + 1u] = ORDER_VOL_EXIT;
      evSlotArr[eventCount + 1u] = volCount;
      volCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_VOL_SLAB) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      if (!pic_in_rect(px, py, bitcast<u32>(v1.z), bitcast<u32>(v1.w))) { continue; }
      let fromM = max(v0.x, window.x);
      let toM = min(v0.y, stopM);
      if (!(toM > fromM)) { continue; }
      if (volCount >= 64u || eventCount + 2u > 192u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let v5 = prim_data[off + 5u];
      let eId = bitcast<u32>(v0.z);
      vols[volCount] = RayVolume(v2.xyz, v3.xyz, v4.xyz, v5.xyz, v0.w, eId, v1.xy, bitcast<u32>(v2.w) & 1u);
      evDist[eventCount] = fromM;
      evOrderArr[eventCount] = ORDER_VOL_ENTER;
      evSlotArr[eventCount] = volCount;
      evDist[eventCount + 1u] = toM;
      evOrderArr[eventCount + 1u] = ORDER_VOL_EXIT;
      evSlotArr[eventCount + 1u] = volCount;
      volCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_CLOUD) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let v4 = prim_data[off + 4u];
      let frameBits = bitcast<u32>(v4.w);
      let frame = frameBits & 0x3fffffffu;
      let isFrameLocal = (frameBits & 0x40000000u) != 0u;
      let pv = pic_views[frame];
      let leastRel = select(v0.xyz, pic_frame_rel(pv, v0.xyz), isFrameLocal);
      let eyeM = select(v1.xyz, pic_frame_eye(pv), isFrameLocal);
      let eyeHeightM = select(v2.x, pic_len(eyeM) - v1.w, isFrameLocal);
      let frameRay = pic_frame_ray(frame, sx, sy, focalPx);
      let hit = pic_box_hit(frameRay, leastRel, leastRel + vec3f(v0.w));
      if (!(hit.y > hit.x) || hit.x >= opaqueM) { continue; }
      let projM = dot(eyeM, frameRay);
      let ground = pic_cloud_crossings(eyeHeightM, v1.w, projM, 0.0);
      let lands = ground.x >= 0.0 && ground.x < ground.y;
      let fromM = max(hit.x, window.x);
      let toM = min(select(hit.y, min(hit.y, ground.x), lands), stopM);
      if (toM <= fromM) { continue; }
      var slot = cloudCount;
      if (slot >= RAY_CLOUDS || eventCount + 2u > 192u) {
        leftOut |= FLAG_CLOUDS_LEFT;
        if (cloudCount == 0u) { continue; }
        slot = 0u;
        for (var i = 1u; i < cloudCount; i++) { if (clouds[i].startM > clouds[slot].startM) { slot = i; } }
        if (fromM >= clouds[slot].startM) { continue; }
      }
      let added = slot == cloudCount;
      let event = select(clouds[slot].event, eventCount, added);
      let hasGround = select(0u, 1u, v2.z < 1.0 && lands && ground.x > fromM && ground.x <= min(hit.y, stopM));
      clouds[slot] = RayCloud(off, frame, fromM, toM, ground.x, hasGround, event);
      evDist[event] = fromM;
      evOrderArr[event] = ORDER_CLOUD_ENTER;
      evSlotArr[event] = slot;
      evDist[event + 1u] = toM;
      evOrderArr[event + 1u] = ORDER_CLOUD_EXIT;
      evSlotArr[event + 1u] = slot;
      if (added) {
        cloudCount += 1u;
        eventCount += 2u;
      }
    } else if (kind == KIND_ATMOSPHERE) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let outer = pic_sphere_hit(camRay, v0.xyz, v1.y);
      if (!(outer.y > outer.x) || outer.x >= opaqueM || airCount >= 4u || eventCount + 2u > 192u) { continue; }
      let inner = pic_sphere_hit(camRay, v0.xyz, v0.w);
      var endM = outer.y;
      if (inner.y > inner.x && inner.x > outer.x) { endM = min(endM, inner.x); }
      let beginM = max(outer.x, window.x);
      endM = min(endM, stopM);
      if (!(endM > beginM)) { continue; }
      let eId = bitcast<u32>(v1.w);
      airs[airCount] = RayAir(off, beginM, endM, eId);
      evDist[eventCount] = beginM;
      evOrderArr[eventCount] = ORDER_AIR_ENTER;
      evSlotArr[eventCount] = airCount;
      evDist[eventCount + 1u] = endM;
      evOrderArr[eventCount + 1u] = ORDER_AIR_EXIT;
      evSlotArr[eventCount + 1u] = airCount;
      airCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_CUSTOM_VOL) {
      if (IN_BODY_SPACE || eventCount + 2u > 192u || !pic_custom_add(off, sx, sy, opaqueM, raySeed)) { continue; }
      let slot = pic_custom_count - 1u;
      evDist[eventCount] = pic_customs[slot].beginM;
      evOrderArr[eventCount] = ORDER_CUSTOM_ENTER;
      evSlotArr[eventCount] = slot;
      evDist[eventCount + 1u] = pic_customs[slot].endM;
      evOrderArr[eventCount + 1u] = ORDER_CUSTOM_EXIT;
      evSlotArr[eventCount + 1u] = slot;
      eventCount += 2u;
    } else if (kind == KIND_POINT) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let flags = bitcast<u32>(v2.y);
      let u = 0.5 * w + focalPx * v0.x / v0.z;
      let v = 0.5 * h + focalPx * v0.y / v0.z;
      let distM = pic_len(v0.xyz);
      let ratio = v0.w / distM;
      let radiusPx = focalPx * (v0.w / v0.z) / sqrt(max(1e-30, (1.0 - ratio) * (1.0 + ratio)));
      var covered = PI_RAD * radiusPx * radiusPx;
      var share = 1.0;
      if (v2.x > 0.0) {
        covered = pic_disc_pixel_area(u - f32(px), v - f32(py), radiusPx);
        if (covered <= 0.0) { continue; }
        share = covered / max(v2.x, 1e-30);
      } else if (radiusPx > 0.0) {
        let area = covered;
        covered = pic_disc_pixel_area(u - f32(px), v - f32(py), radiusPx);
        if (covered <= 0.0) { continue; }
        share = select(covered / max(area, 1e-30), 1.0, area <= 0.0);
      } else {
        if (u32(floor(u)) != px || u32(floor(v)) != py) { continue; }
      }
      let deltaPx = length(vec2f(f32(px) + 0.5 - u, f32(py) + 0.5 - v));
      let frac = select(0.0, min(1.0, deltaPx / radiusPx), radiusPx > 0.0);
      let nearM = distM - v0.w * sqrt(max(0.0, 1.0 - frac * frac));
      if (nearM > opaqueM) { continue; }
      behindWm2Sr = max(behindWm2Sr, pic_most(v1.xyz) * share / solidAngleSr);
      if (!pic_within(nearM, window)) { continue; }
      if (ptCount >= 64u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
      let cov = select(min(1.0, covered), 0.0, (flags & 1u) != 0u);
      let eId = bitcast<u32>(v1.w);
      pts[ptCount] = RayPoint(v1.xyz * (share / solidAngleSr), cov, eId, v2.zw, select(0u, 1u, (flags & 8u) != 0u), select(0u, 1u, radiusPx < narrowPx));
      ptDist[ptCount] = nearM;
      ptCount += 1u;
    } else if (kind == KIND_FRAME_POINT) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let frame = bitcast<u32>(v2.y) & 0x3fffffffu;
      let flags = bitcast<u32>(v2.z);
      let eId = bitcast<u32>(v1.w);
      let centreM = pic_frame_to_cam(pic_views[frame], v0.xyz, v2.x);
      let distM = pic_len(centreM);
      let radM = v0.w;
      let web = (flags & WEB_POINT_FLAG) != 0u;
      if (web && web_outside(distM, v2.w)) { continue; }
      let resolvedVol = (flags & 2u) != 0u && (radM * focalPx >= 0.5 * distM || radM >= distM);
      if (resolvedVol) {
        let hit = pic_sphere_hit(camRay, centreM, radM);
        let fromM = max(hit.x, window.x);
        let toM = min(hit.y, stopM);
        if (!(toM > fromM)) { continue; }
        if (volCount >= 64u || eventCount + 2u > 192u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
        let em = falloff(max((v1.xyz * v2.w) / ((4.0 * PI_RAD / 3.0) * radM), vec3f(0.0)), radM);
        vols[volCount] = RayVolume(em, vec3f(0.0), vec3f(0.0), vec3f(0.0), 0.0, eId, vec2f(0.0), 0u);
        evDist[eventCount] = fromM;
        evOrderArr[eventCount] = ORDER_VOL_ENTER;
        evSlotArr[eventCount] = volCount;
        evDist[eventCount + 1u] = toM;
        evOrderArr[eventCount + 1u] = ORDER_VOL_EXIT;
        evSlotArr[eventCount + 1u] = volCount;
        volCount += 1u;
        eventCount += 2u;
      } else {
        if (centreM.z <= 0.0 || distM <= radM) { continue; }
        let u = 0.5 * w + focalPx * centreM.x / centreM.z;
        let v = 0.5 * h + focalPx * centreM.y / centreM.z;
        let ratio = radM / distM;
        let radiusPx = focalPx * (radM / centreM.z) / sqrt(max(1e-30, (1.0 - ratio) * (1.0 + ratio)));
        var irrad = point_irradiance(v1.xyz, distM);
        if (web) { irrad = web_irradiance(v1, off, distM, v2.w); }
        let area = PI_RAD * radiusPx * radiusPx;
        var share = 1.0;
        var covered = area;
        if (radiusPx > 0.0) {
          covered = pic_disc_pixel_area(u - f32(px), v - f32(py), radiusPx);
          if (covered <= 0.0) { continue; }
          share = select(covered / max(area, 1e-30), 1.0, area <= 0.0);
        } else {
          if (u32(floor(u)) != px || u32(floor(v)) != py) { continue; }
        }
        let deltaPx = length(vec2f(f32(px) + 0.5 - u, f32(py) + 0.5 - v));
        let frac = select(0.0, min(1.0, deltaPx / radiusPx), radiusPx > 0.0);
        let nearM = distM - radM * sqrt(max(0.0, 1.0 - frac * frac));
        if (nearM > opaqueM) { continue; }
        behindWm2Sr = max(behindWm2Sr, pic_most(irrad) * share / solidAngleSr);
        if (!pic_within(nearM, window)) { continue; }
        if (web) {
          let wm2Sr = irrad * (share / solidAngleSr);
          webWm2SrAndAt[select(0u, 1u, radiusPx < narrowPx)] += vec4f(wm2Sr, dot(wm2Sr, vec3f(nearM)));
          continue;
        }
        if (ptCount >= 64u) { leftOut |= FLAG_LIGHTS_LEFT; continue; }
        let cov = select(min(1.0, covered), 0.0, (flags & 1u) != 0u);
        pts[ptCount] = RayPoint(irrad * (share / solidAngleSr), cov, eId, vec2f(0.0), 0u, select(0u, 1u, radiusPx < narrowPx));
        ptDist[ptCount] = nearM;
        ptCount += 1u;
      }
    }
  }

  pic_emitter_count = 0u;
  for (var i = 0u; i < surfCount; i++) { pic_emitter(surfs[i].emitterId); }
  for (var i = 0u; i < volCount; i++) { pic_emitter(vols[i].emitterId); }
  for (var i = 0u; i < airCount; i++) { pic_emitter(airs[i].emitterId); }
  for (var i = 0u; i < pic_custom_count; i++) { pic_emitter(pic_customs[i].emitterId); }

  for (var narrow = 0u; narrow < 2u; narrow++) {
    let web = webWm2SrAndAt[narrow];
    if (web.w <= 0.0) { continue; }
    pts[ptCount] = RayPoint(web.xyz, 0.0, 0u, vec2f(0.0), 0u, narrow);
    ptDist[ptCount] = web.w / dot(web.xyz, vec3f(1.0));
    ptCount += 1u;
  }
  for (var pIdx = 0u; pIdx < ptCount; pIdx++) {
    let duplicate = pic_known(pts[pIdx].emitterId);
    if (!duplicate && eventCount < 192u) {
      evDist[eventCount] = ptDist[pIdx];
      evOrderArr[eventCount] = ORDER_POINT;
      evSlotArr[eventCount] = pIdx;
      eventCount += 1u;
    }
  }

  var heapStart = eventCount / 2u;
  var heapEnd = eventCount;
  while (heapEnd > 1u) {
    if (heapStart > 0u) {
      heapStart -= 1u;
    } else {
      heapEnd -= 1u;
      let topD = evDist[0u]; evDist[0u] = evDist[heapEnd]; evDist[heapEnd] = topD;
      let topO = evOrderArr[0u]; evOrderArr[0u] = evOrderArr[heapEnd]; evOrderArr[heapEnd] = topO;
      let topS = evSlotArr[0u]; evSlotArr[0u] = evSlotArr[heapEnd]; evSlotArr[heapEnd] = topS;
    }
    var root = heapStart;
    loop {
      let child = 2u * root + 1u;
      if (child >= heapEnd) { break; }
      var swapIdx = root;
      if (pic_ev_greater(evDist[child], evOrderArr[child], evDist[swapIdx], evOrderArr[swapIdx])) { swapIdx = child; }
      if (child + 1u < heapEnd && pic_ev_greater(evDist[child + 1u], evOrderArr[child + 1u], evDist[swapIdx], evOrderArr[swapIdx])) { swapIdx = child + 1u; }
      if (swapIdx == root) { break; }
      let tD = evDist[root]; evDist[root] = evDist[swapIdx]; evDist[swapIdx] = tD;
      let tO = evOrderArr[root]; evOrderArr[root] = evOrderArr[swapIdx]; evOrderArr[swapIdx] = tO;
      let tS = evSlotArr[root]; evSlotArr[root] = evSlotArr[swapIdx]; evSlotArr[swapIdx] = tS;
      root = swapIdx;
    }
  }

  var rad = vec3f(0.0);
  var trans = vec3f(1.0);
  var depthM = FAR_DEPTH_M;
  var motionPx = vec2f(0.0);
  var hasMotion = false;
  var firstEmitter = 0u;
  var samples = 0u;
  var depthOfVolume = false;
  var gridStop = false;
  var lastM = 0.0;
  var openVolLo = 0u;
  var openVolHi = 0u;
  var openCloud = 0u;
  var openAir = 0u;
  pic_slot_cursor = 0u;
  while (IN_BODY_SPACE && pic_slot_cursor < pxPtCount && pic_slot_m(pxPtStart + pic_slot_cursor) < window.x) { pic_slot_cursor += 1u; }
  var laidM = -1.0;
  var pointLight = vec3f(0.0);
  var ownRad = vec3f(0.0);
  if (cloudCount != 0u) {
    for (var i = 0u; i < pxPtCount; i++) {
      let base = compose_cfg.ptSlotsOffset + 8u * (pxPtStart + i);
      behindWm2Sr = max(behindWm2Sr, pic_most(vec3f(bitcast<f32>(tile_data[base]), bitcast<f32>(tile_data[base + 1u]), bitcast<f32>(tile_data[base + 2u]))) / solidAngleSr);
    }
  }

  for (var i = 0u; i <= eventCount; i++) {
    if (cloudCount != 0u && pic_most(trans) < CLOUD_SPENT && pic_most(trans) * behindWm2Sr <= CLOUD_SPENT * pic_most(rad)) { trans = vec3f(0.0); }
    if (!any(trans > vec3f(0.0))) { break; }
    let atEnd = i == eventCount;
    var distM = stopM;
    var allowEq = true;
    var evOrder = 0u;
    var evSlot = 0u;
    if (!atEnd) {
      distM = evDist[i];
      evOrder = evOrderArr[i];
      evSlot = evSlotArr[i];
      allowEq = evOrder > ORDER_POINT;
    }
    let hasVol = openVolLo != 0u || openVolHi != 0u;
    let hasHetero = openCloud != 0u || openAir != 0u || pic_custom_open != 0u;
    if (distM > lastM && hasHetero) {
      let segLen = distM - lastM;
      var homogJ = vec3f(0.0);
      var homogK = vec3f(0.0);
      var homogCount = 0u;
      if (hasVol) {
        let midSeg = 0.5 * (lastM + distM);
        for (var vIdx = 0u; vIdx < volCount; vIdx++) {
          let isOpen = select((openVolHi & (1u << (vIdx - 32u))) != 0u, (openVolLo & (1u << vIdx)) != 0u, vIdx < 32u);
          if (!isOpen) { continue; }
          let vol = vols[vIdx];
          homogJ += vol.emission + vol.scattering + pic_lamp_scatter(vol.scatterPerM, vol.asymmetryG, vol.emitterId, camRay, midSeg);
          homogK += vol.extinction;
          homogCount += 1u;
        }
      }
      var subSteps = 1u;
      if (openAir != 0u) {
        for (var aIdx = 0u; aIdx < airCount; aIdx++) {
          if ((openAir & (1u << aIdx)) == 0u) { continue; }
          let airSpan = max(1e-6, airs[aIdx].endM - airs[aIdx].beginM);
          subSteps = max(subSteps, max(1u, u32(round(16.0 * segLen / airSpan))));
        }
      }
      if (openCloud != 0u) {
        for (var left = openCloud; left != 0u; left &= left - 1u) {
          let cOff = clouds[firstTrailingBit(left)].primOff;
          let edgeM = prim_data[cOff].w;
          let side = prim_data[cOff + 2u].y;
          subSteps = max(subSteps, max(1u, u32(ceil(segLen * side / max(edgeM, 1e-6)))));
        }
      }
      subSteps = min(subSteps, max(1u, compose_cfg.maxSubSteps));
      let stepLen = segLen / f32(subSteps);
      for (var s = 0u; s < subSteps; s++) {
        if (!any(trans > vec3f(0.0))) { break; }
        let subStart = lastM + f32(s) * stepLen;
        let subEnd = lastM + f32(s + 1u) * stepLen;
        let midStep = 0.5 * (subStart + subEnd);
        let subAllowEq = (s + 1u == subSteps) && allowEq;
        var stepJ = homogJ;
        var stepK = homogK;
        if (openAir != 0u) {
          for (var aIdx = 0u; aIdx < airCount; aIdx++) {
            if ((openAir & (1u << aIdx)) == 0u) { continue; }
            let m = pic_air_at(airs[aIdx].primOff, camRay, midStep);
            stepJ += m.emission;
            stepK += m.extinction;
            samples += m.samples;
          }
        }
        if (openCloud != 0u) {
          for (var left = openCloud; left != 0u; left &= left - 1u) {
            let cIdx = firstTrailingBit(left);
            let frameRay = pic_frame_ray(clouds[cIdx].frame, sx, sy, focalPx);
            let m = pic_cloud_at(clouds[cIdx].primOff, clouds[cIdx].frame, frameRay, midStep);
            stepJ += m.emission;
            stepK += m.extinction;
            samples += m.samples;
          }
        }
        var curSub = subStart;
        loop {
          if (!any(trans > vec3f(0.0))) { break; }
          let point = pic_slot_next(pxPtStart, pxPtCount, subEnd, subAllowEq, stopM);
          let toM = select(subEnd, point.distM, point.found != 0u);
          if (toM > curSub) {
            let partLen = toM - curSub;
            let part = pic_customs_to(toM);
            let partK = pic_part_opacity(part, partLen);
            let gained = trans * (stepJ + pic_part_source(part, partK, partLen)) * pic_eff_vec(stepK + partK, partLen);
            rad += gained;
            pic_custom_seen += vec2f(gained.y, gained.y * (curSub + 0.5 * partLen));
            trans *= exp(-stepK * partLen) * part.transmission;
            samples += part.samples;
            curSub = toM;
          }
          if (point.found == 0u) { break; }
          if (IN_BODY_SPACE) { let lit = trans * (point.irradiance / solidAngleSr); rad += lit; ownRad += lit; } else { pointLight += trans * point.irradiance; }
          trans *= vec3f(1.0 - point.coverage);
          samples += 1u;
        }
      }
      samples += homogCount;
    } else {
      var curM = lastM;
      var baseJ = vec3f(0.0);
      var baseK = vec3f(0.0);
      var baseCount = 0u;
      if (hasVol && compose_cfg.lampCount == 0u) {
        for (var vIdx = 0u; vIdx < volCount; vIdx++) {
          let isOpen = select((openVolHi & (1u << (vIdx - 32u))) != 0u, (openVolLo & (1u << vIdx)) != 0u, vIdx < 32u);
          if (!isOpen) { continue; }
          let vol = vols[vIdx];
          baseJ += vol.emission + vol.scattering;
          baseK += vol.extinction;
          baseCount += 1u;
        }
      }
      while (any(trans > vec3f(0.0))) {
        let point = pic_slot_next(pxPtStart, pxPtCount, distM, allowEq, stopM);
        let toM = select(distM, point.distM, point.found != 0u);
        if (hasVol && toM > curM) {
          let subLen = toM - curM;
          var subJ = baseJ;
          var subK = baseK;
          var subCount = baseCount;
          if (compose_cfg.lampCount != 0u) {
            let midSub = 0.5 * (curM + toM);
            for (var vIdx = 0u; vIdx < volCount; vIdx++) {
              let isOpen = select((openVolHi & (1u << (vIdx - 32u))) != 0u, (openVolLo & (1u << vIdx)) != 0u, vIdx < 32u);
              if (!isOpen) { continue; }
              let vol = vols[vIdx];
              subJ += vol.emission + vol.scattering + pic_lamp_scatter(vol.scatterPerM, vol.asymmetryG, vol.emitterId, camRay, midSub);
              subK += vol.extinction;
              subCount += 1u;
            }
          }
          // source: formal solution of dI/ds = j - k I for a homogeneous interval, Rybicki & Lightman §1.4.
          rad += trans * subJ * pic_eff_vec(subK, subLen);
          trans *= exp(-subK * subLen);
          samples += subCount;
          curM = toM;
        }
        if (point.found == 0u) { break; }
        if (IN_BODY_SPACE) { let lit = trans * (point.irradiance / solidAngleSr); rad += lit; ownRad += lit; } else { pointLight += trans * point.irradiance; }
        trans *= vec3f(1.0 - point.coverage);
        samples += 1u;
      }
    }
    if (atEnd) { break; }
    lastM = max(distM, laidM);
    if (distM <= laidM && (evOrder == ORDER_SURFACE || evOrder == ORDER_POINT)) { continue; }

    if (evOrder == ORDER_VOL_EXIT) {
      if (evSlot < 32u) { openVolLo &= ~(1u << evSlot); }
      else { openVolHi &= ~(1u << (evSlot - 32u)); }
    } else if (evOrder == ORDER_CLOUD_EXIT) {
      openCloud &= ~(1u << evSlot);
      let cl = clouds[evSlot];
      if (cl.hasGround != 0u && abs(distM - cl.groundM) <= 1e-3 * max(1.0, cl.groundM)) {
        let v0 = prim_data[cl.primOff];
        let v2 = prim_data[cl.primOff + 2u];
        let v3 = prim_data[cl.primOff + 3u];
        let v4 = prim_data[cl.primOff + 4u];
        let isFrameLocal = (bitcast<u32>(v4.w) & 0x40000000u) != 0u;
        let leastRel = select(v0.xyz, pic_frame_rel(pic_views[cl.frame], v0.xyz), isFrameLocal);
        let frameRay = pic_frame_ray(cl.frame, sx, sy, focalPx);
        let pt = (frameRay * cl.groundM - leastRel) / v0.w;
        let gPass = pic_cloud_plane(bitcast<u32>(v3.z), v2.y, u32(v2.w), bitcast<u32>(v3.w), pt).w;
        trans *= vec3f(gPass);
        samples += 1u;
      }
    } else if (evOrder == ORDER_AIR_EXIT) {
      openAir &= ~(1u << evSlot);
    } else if (evOrder == ORDER_CUSTOM_EXIT) {
      pic_custom_open &= ~(1u << evSlot);
    } else if (evOrder == ORDER_SPACE) {
      let laid = space_pixels[evSlot];
      if (laid.depthM < depthM) {
        depthM = laid.depthM;
        firstEmitter = laid.emitterId;
        depthOfVolume = (laid.flags & FLAG_VOLUME_DEPTH) != 0u;
        if ((laid.flags & FLAG_HAS_MOTION) != 0u) { motionPx = laid.motionPx; hasMotion = true; }
      }
      rad += trans * laid.radiance;
      ownRad += trans * laid.radiance * pic_own(laid.samples);
      pic_custom_seen += trans.y * laid.seen;
      trans *= laid.transmission;
      samples += laid.samples & SAMPLES_MASK;
      leftOut |= laid.flags & FLAGS_COUNTED;
      if ((laid.flags & FLAG_GRID_STOP) != 0u) { gridStop = true; break; }
      laidM = max(laidM, laid.endM);
      lastM = laidM;
      while (pic_slot_cursor < pxPtCount && pic_slot_m(pxPtStart + pic_slot_cursor) <= laidM) { pic_slot_cursor += 1u; }
    } else if (evOrder == ORDER_SURFACE) {
      let srf = surfs[evSlot];
      if (distM < depthM) {
        depthM = distM;
        firstEmitter = srf.emitterId;
        if (srf.hasMotion != 0u) { motionPx = srf.motionPx; hasMotion = true; }
      }
      samples += 1u;
      if (evSlot == gridSlot) { gridStop = true; break; }
      rad += trans * srf.radiance;
      trans *= srf.transmission;
    } else if (evOrder == ORDER_POINT) {
      let pt = pts[evSlot];
      if (distM < depthM) {
        depthM = distM;
        firstEmitter = pt.emitterId;
        if (pt.hasMotion != 0u) { motionPx = pt.motionPx; hasMotion = true; }
      }
      rad += trans * pt.radiance;
      if (pt.narrow != 0u) { ownRad += trans * pt.radiance; }
      trans *= vec3f(1.0 - pt.coverage);
      samples += 1u;
    } else if (evOrder == ORDER_VOL_ENTER) {
      let vol = vols[evSlot];
      if (distM < depthM) {
        depthM = distM;
        firstEmitter = vol.emitterId;
        if (vol.hasMotion != 0u) { motionPx = vol.motionPx; hasMotion = true; }
      }
      if (evSlot < 32u) { openVolLo |= (1u << evSlot); }
      else { openVolHi |= (1u << (evSlot - 32u)); }
    } else if (evOrder == ORDER_CLOUD_ENTER) {
      if (distM < depthM) { depthM = distM; }
      openCloud |= (1u << evSlot);
    } else if (evOrder == ORDER_AIR_ENTER) {
      if (distM < depthM) { depthM = distM; firstEmitter = airs[evSlot].emitterId; }
      openAir |= (1u << evSlot);
    } else if (evOrder == ORDER_CUSTOM_ENTER) {
      if (distM < depthM) { depthM = distM; firstEmitter = pic_customs[evSlot].emitterId; depthOfVolume = true; }
      pic_custom_open |= (1u << evSlot);
    }
  }

  if (ray_cut || pic_custom_reading(READ_STEPS_CUT) != 0u) { leftOut |= FLAG_STEPS_CUT; }
  if (compose_cfg.reading > 1u) { samples = pic_custom_reading(compose_cfg.reading) + select(laidSamples, 0u, IN_BODY_SPACE); }

  var own = pic_most(ownRad) / max(pic_most(rad), 1e-37);
  if (IN_BODY_SPACE) {
    let marks = leftOut | select(0u, FLAG_HAS_MOTION, hasMotion) | select(0u, FLAG_VOLUME_DEPTH, depthOfVolume);
    space_pixels[spaceCell + compose_cfg.spaceRun] = SpacePixel(
      rad, depthM, trans, pic_pack_ray(samples, 0u, own), motionPx, firstEmitter, marks | select(0u, FLAG_GRID_STOP, gridStop), window.x, window.y, pic_custom_seen,
    );
    return;
  }

  let farRad = vec3f(compose_cfg.farR, compose_cfg.farG, compose_cfg.farB);
  if (!gridStop && any(trans > vec3f(0.0)) && any(farRad > vec3f(0.0))) {
    rad += trans * farRad;
    samples += select(0u, 1u, compose_cfg.reading <= 1u);
  }

  var pointsAll = vec3f(0.0);
  for (var i = 0u; i < pxPtCount; i++) {
    let base = compose_cfg.ptSlotsOffset + 8u * (pxPtStart + i);
    pointsAll += vec3f(bitcast<f32>(tile_data[base]), bitcast<f32>(tile_data[base + 1u]), bitcast<f32>(tile_data[base + 2u]));
  }
  var points = 0u;
  if (pxPtCount > 0u) { points = pic_pack_share(pointLight / max(pointsAll, vec3f(1e-37))); }
  if (depthOfVolume && pic_custom_seen.x > 0.0) { depthM = pic_custom_seen.y / pic_custom_seen.x; }
  if (turn > 0u) {
    let before = radiance_buf[pixelIdx];
    let share = 1.0 / f32(turn);
    rad = mix(before.radiance, rad, share);
    trans = mix(before.transmission, trans, share);
    if (points != 0u && before.points != 0u) { points = pic_pack_share(mix(pic_share(before.points), pic_share(points), share)); }
  }

  if (pic_narrow && stride > LEAST_FIXED) { own = 1.0; }
  let outFlags = leftOut | select(0u, FLAG_HAS_MOTION, hasMotion) | FLAG_TRACED | FLAG_HISTORY_VALID;
  radiance_buf[pixelIdx] = SparsePixel(
    rad, depthM, trans, pic_pack_ray(samples, turn, own), pack2x16float(motionPx), points, firstEmitter, outFlags,
  );
}
