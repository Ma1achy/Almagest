// #import ../shaders/phase.wgsl
// #import ./ring-law.wgsl

struct ComposeParams {
  width: u32, height: u32, tilePx: u32, firstTile: u32,
  tileBatch: u32, lampCount: u32, hasSurfaceHits: u32, flags: u32,
  focalPx: f32, farR: f32, farG: f32, farB: f32,
}

struct PictureView {
  origin: vec3f, pixelX: f32,
  residual: vec3f, pixelY: f32,
  right: vec3f, focalPx: f32,
  down: vec3f, metres: f32,
  back: vec3f, shift: f32,
  nowS: f32, growS: f32, inGalaxy: f32, spare: f32,
}

struct RadiancePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
}

struct RayEvent {
  distanceM: f32,
  order: u32,
  slot: u32,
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
}

struct RayCloud {
  primOff: u32,
  frame: u32,
  startM: f32,
  stopM: f32,
  groundM: f32,
  hasGround: u32,
}

struct RayAir {
  primOff: u32,
  beginM: f32,
  endM: f32,
  emitterId: u32,
}

@group(0) @binding(0) var<uniform> compose_cfg: ComposeParams;
@group(0) @binding(1) var<storage, read> pic_views: array<PictureView>;
@group(0) @binding(2) var<storage, read> tile_data: array<u32>;
@group(0) @binding(3) var<storage, read> prim_data: array<vec4f>;
@group(0) @binding(4) var<storage, read> cloud_layers: array<vec4f>;
@group(0) @binding(5) var<storage, read> cloud_density: array<vec4f>;
@group(0) @binding(6) var<storage, read> surface_grid: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> radiance_buf: array<RadiancePixel>;

const KIND_SURFACE_HIT: u32 = 0u;
const KIND_VOL_BOX: u32 = 1u;
const KIND_VOL_SPHERE: u32 = 2u;
const KIND_VOL_SLAB: u32 = 3u;
const KIND_POINT: u32 = 4u;
const KIND_CLOUD: u32 = 5u;
const KIND_ATMOSPHERE: u32 = 6u;
const KIND_SURFACE_SPHERE: u32 = 7u;
const KIND_SURFACE_TRIANGLE: u32 = 8u;
const KIND_RING: u32 = 9u;

const ORDER_VOL_EXIT: u32 = 0u;
const ORDER_CLOUD_EXIT: u32 = 1u;
const ORDER_AIR_EXIT: u32 = 2u;
const ORDER_SURFACE: u32 = 3u;
const ORDER_POINT: u32 = 4u;
const ORDER_VOL_ENTER: u32 = 5u;
const ORDER_CLOUD_ENTER: u32 = 6u;
const ORDER_AIR_ENTER: u32 = 7u;

const FAR_DEPTH_M: f32 = 1e38;
const PI_RAD: f32 = 3.14159265359;

// source: solid angle of a rectangle from its four signed corner pyramids, van Oosterom & Strackee (1983).
fn pic_corner_sr(a: f32, b: f32, focalPx: f32) -> f32 {
  return atan2(a * b, focalPx * length(vec3f(a, b, focalPx)));
}

fn pic_pixel_sr(width: f32, height: f32, focalPx: f32, px: f32, py: f32) -> f32 {
  let u = px - 0.5 * width;
  let v = py - 0.5 * height;
  return pic_corner_sr(u, v, focalPx) + pic_corner_sr(u + 1.0, v + 1.0, focalPx)
    - pic_corner_sr(u + 1.0, v, focalPx) - pic_corner_sr(u, v + 1.0, focalPx);
}

fn pic_frame_ray(frame: u32, sx: f32, sy: f32, focalPx: f32) -> vec3f {
  let v = pic_views[frame];
  return normalize(v.right * sx + v.down * sy - v.back * focalPx);
}

fn pic_in_rect(px: u32, py: u32, loBits: u32, hiBits: u32) -> bool {
  let left = loBits & 0xffffu;
  let top = loBits >> 16u;
  let right = hiBits & 0xffffu;
  let bottom = hiBits >> 16u;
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

fn pic_disc_pixel_area(dx: f32, dy: f32, radiusPx: f32) -> f32 {
  let nearX = clamp(dx, 0.0, 1.0) - dx;
  let nearY = clamp(dy, 0.0, 1.0) - dy;
  let r2 = radiusPx * radiusPx;
  if (nearX * nearX + nearY * nearY >= r2) { return 0.0; }
  let farX = max(abs(dx), abs(1.0 - dx));
  let farY = max(abs(dy), abs(1.0 - dy));
  if (farX * farX + farY * farY <= r2) { return 1.0; }
  let loY = max(dy - radiusPx, 0.0);
  let hiY = min(dy + radiusPx, 1.0);
  if (hiY <= loY) { return 0.0; }
  let rows = 64u;
  let dyStep = (hiY - loY) / f32(rows);
  var sum = 0.0;
  for (var i = 0u; i < rows; i++) {
    let vy = loY + (f32(i) + 0.5) * dyStep - dy;
    let halfW = sqrt(max(r2 - vy * vy, 0.0));
    sum += max(min(dx + halfW, 1.0) - max(dx - halfW, 0.0), 0.0);
  }
  return sum * dyStep;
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
      flux = (v1.xyz / (4.0 * PI_RAD * dist)) / dist;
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
    mix(cloud_density[a + lo.x], cloud_density[a + hi.x], frac.x),
    mix(cloud_density[b + lo.x], cloud_density[b + hi.x], frac.x),
    frac.y,
  );
}

fn pic_cloud_voxel(primOff: u32, layerIdx: u32, point: vec3f, heightM: f32) -> vec4f {
  let v2 = prim_data[primOff + 2u];
  let v3 = prim_data[primOff + 3u];
  let side = v2.y;
  let axis = u32(v2.w);
  let offset = bitcast<u32>(v3.z);
  let l0 = cloud_layers[2u * layerIdx];
  let l1 = cloud_layers[2u * layerIdx + 1u];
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

fn ring_texel(i: u32) -> vec4f { return prim_data[i]; }

struct RingAt { hit: f32, at: vec3f, r: f32 }
fn ring_cross(off: u32, dir: vec3f, start: vec3f) -> RingAt {
  let centre = prim_data[off];
  let pole = prim_data[off + 1u].xyz;
  let down = dot(dir, pole);
  if (abs(down) < 1e-9) { return RingAt(-1.0, vec3f(0.0), 0.0); }
  let t = dot(centre.xyz - start, pole) / down;
  if (!(t > 0.0)) { return RingAt(-1.0, vec3f(0.0), 0.0); }
  let at = (start + dir * t - centre.xyz) / centre.w;
  return RingAt(t, at, length(at - dot(at, pole) * pole));
}

struct RingSeen { distanceM: f32, radiance: vec3f, passes: f32 }
fn ring_seen(off: u32, dir: vec3f, focalPx: f32) -> RingSeen {
  let none = RingSeen(-1.0, vec3f(0.0), 1.0);
  let c_ = ring_cross(off, dir, vec3f(0.0));
  if (c_.hit < 0.0) { return none; }
  let head = prim_data[off];
  let v1 = prim_data[off + 1u];
  let v2 = prim_data[off + 2u];
  let ex = prim_data[off + 3u];
  let ey = prim_data[off + 4u];
  let sun = prim_data[off + 5u].xyz;
  let pole = v1.xyz;
  let across = bitcast<u32>(v2.y);
  let toEye = -dir;
  let q = vec3f(dot(c_.at, ex.xyz), dot(c_.at, ey.xyz), 0.0);
  let v = vec3f(dot(toEye, ex.xyz), dot(toEye, ey.xyz), dot(toEye, pole));
  let s = vec3f(dot(sun, ex.xyz), dot(sun, ey.xyz), dot(sun, pole));
  let r = length(q.xy);
  let mu = clamp(abs(v.z), RING_LOW, 1.0);
  let outward = dot(q.xy, v.xy) / max(r * length(v.xy), 1e-9);
  let w = c_.hit / (focalPx * head.w) * sqrt(max(sq(outward / mu) + 1.0 - outward * outward, 0.0));
  if (r + w < v1.w || r - w > v1.w + v2.x) { return none; }
  let span = ring_span(across, v1.w, v2.x, r, w);
  if (!(span.z > 0.0)) { return none; }
  let look = bitcast<vec4u>(prim_data[off + 9u]);
  var rows = ring_rungs(look, 4u * across, across, span, mu);
  rows.a.x += 1.0 - span.z;
  let cosine = dot(toEye, sun);
  let law = prim_data[off + 8u];
  let bright = ring_stones(law.xyz, cosine);
  let dusty = ring_dust(cosine) * rows.b.x;
  let tail = prim_data[off + 7u];
  let edge = bitcast<u32>(tail.w);
  var lit = ring_eclipse(edge, v2.z, v2.w, q, s, ex.w);
  let moons = bitcast<u32>(law.w);
  for (var i = 0u; i < moons; i++) {
    let m = prim_data[off + 10u + i];
    let to = vec3f(dot(m.xyz, ex.xyz), dot(m.xyz, ey.xyz), dot(m.xyz, pole)) - q;
    lit *= ring_moon_share(to, m.w, s, ex.w);
  }
  let irradiance = prim_data[off + 6u].xyz;
  let radiance = (rows.a.yzw * bright + tail.xyz * dusty + rows.b.yzw) * lit * irradiance / PI_RAD;
  return RingSeen(c_.hit, radiance, rows.a.x);
}

fn ring_over_globe(off: u32, atM: vec3f, focalPx: f32) -> f32 {
  let head = prim_data[off];
  let v1 = prim_data[off + 1u];
  let v2 = prim_data[off + 2u];
  let sun = prim_data[off + 5u].xyz;
  if (abs(dot(sun, v1.xyz)) < 1e-6) { return 1.0; }
  let c_ = ring_cross(off, sun, atM);
  if (c_.hit < 0.0) { return 1.0; }
  // source: cloud/ringed-giants scene.py, the rings' shadow on the globe.
  let pole = v1.xyz;
  let width = prim_data[off + 3u].w;
  let across = bitcast<u32>(v2.y);
  let q = c_.at - dot(c_.at, pole) * pole;
  let lean = abs(dot(q, sun)) / max(c_.r, 1e-9);
  let height = max(abs(dot(sun, pole)), 1e-4);
  let far = pic_len(atM) / head.w;
  let facing = max(-dot(normalize(atM - head.xyz), atM) / pic_len(atM), 0.15);
  let w = sqrt(0.5 * sq(far / focalPx / facing * lean / height) + sq(1.6 * width * c_.hit / head.w * sqrt(sq(lean / height) + 1.0)));
  let span = ring_span(across, v1.w, v2.x, c_.r, w);
  if (!(span.z > 0.0)) { return 1.0; }
  let means = bitcast<u32>(prim_data[off + 6u].w);
  return ring_mean(means, across, span.x, span.y, span.w).b.x + 1.0 - span.z;
}

struct MediumEval {
  emission: vec3f,
  extinction: vec3f,
  samples: u32,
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

fn pic_cloud_at(primOff: u32, frameRay: vec3f, midM: f32) -> MediumEval {
  let v0 = prim_data[primOff];
  let v1 = prim_data[primOff + 1u];
  let v2 = prim_data[primOff + 2u];
  let v3 = prim_data[primOff + 3u];
  let v4 = prim_data[primOff + 4u];
  let leastM = v0.xyz;
  let edgeM = v0.w;
  let eyeM = v1.xyz;
  let surfaceM = v1.w;
  let eyeHeightM = v2.x;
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
    let l0 = cloud_layers[2u * layerIdx];
    if (heightM < l0.x || heightM >= l0.y) { continue; }
    let voxel = pic_cloud_voxel(primOff, layerIdx, point, heightM);
    if (voxel.w <= 0.0) { return MediumEval(vec3f(0.0), vec3f(0.0), 1u); }
    return MediumEval(voxel.xyz * wm2, vec3f(voxel.w), 1u);
  }
  return MediumEval(vec3f(0.0), vec3f(0.0), 0u);
}

@compute @workgroup_size(8, 8, 1)
fn composeTile(@builtin(global_invocation_id) gid: vec3u) {
  let tilePx = compose_cfg.tilePx;
  let tileOffset = gid.x / tilePx;
  if (tileOffset >= compose_cfg.tileBatch) { return; }
  let tileSlot = compose_cfg.firstTile + tileOffset;
  let hdr = tileSlot * 4u;
  let tileOrigin = tile_data[hdr];
  let px = (tileOrigin & 0xffffu) + (gid.x % tilePx);
  let py = (tileOrigin >> 16u) + gid.y;
  if (px >= compose_cfg.width || py >= compose_cfg.height) { return; }

  let w = f32(compose_cfg.width);
  let h = f32(compose_cfg.height);
  let focalPx = compose_cfg.focalPx;
  let sx = f32(px) + 0.5 - 0.5 * w;
  let sy = f32(py) + 0.5 - 0.5 * h;
  let camRay = normalize(vec3f(sx, sy, focalPx));
  let solidAngleSr = pic_pixel_sr(w, h, focalPx, f32(px), f32(py));
  let itemStart = tile_data[hdr + 1u];
  let itemCount = tile_data[hdr + 2u];
  let singlePtStart = itemStart + itemCount;
  let singlePtCount = tile_data[hdr + 3u];
  let pixelIdx = py * compose_cfg.width + px;

  var opaqueM = FAR_DEPTH_M;
  if (compose_cfg.hasSurfaceHits != 0u) {
    let sBase = 4u * pixelIdx;
    let s0 = surface_grid[sBase];
    if (s0.x > 0.0 && s0.x < 1e37) {
      let sTrans = surface_grid[sBase + 3u].xyz;
      if (all(sTrans <= vec3f(0.0))) { opaqueM = min(opaqueM, s0.x); }
    }
  }

  if ((compose_cfg.flags & 1u) != 0u) {
    for (var k = 0u; k < itemCount; k++) {
      let entry = tile_data[itemStart + k];
      let kind = entry >> 28u;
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
      } else if (kind == KIND_POINT) {
        let v2 = prim_data[off + 2u];
        let flags = bitcast<u32>(v2.y);
        if ((flags & 1u) != 0u) { continue; }
        let v0 = prim_data[off];
        let distM = pic_len(v0.xyz);
        let ratio = v0.w / distM;
        let radiusPx = focalPx * (v0.w / v0.z) / sqrt(max(1e-30, (1.0 - ratio) * (1.0 + ratio)));
        let u = 0.5 * w + focalPx * v0.x / v0.z;
        let v = 0.5 * h + focalPx * v0.y / v0.z;
        let cov = pic_disc_pixel_area(u - f32(px), v - f32(py), radiusPx);
        if (cov >= 1.0) {
          let deltaPx = length(vec2f(f32(px) + 0.5 - u, f32(py) + 0.5 - v));
          let frac = select(0.0, min(1.0, deltaPx / radiusPx), radiusPx > 0.0);
          opaqueM = min(opaqueM, distM - v0.w * sqrt(max(0.0, 1.0 - frac * frac)));
        }
      }
    }
  }

  var events: array<RayEvent, 192>;
  var eventCount: u32 = 0u;
  var vols: array<RayVolume, 64>;
  var volCount: u32 = 0u;
  var surfs: array<RaySurface, 16>;
  var surfCount: u32 = 0u;
  var pts: array<RayPoint, 64>;
  var ptDist: array<f32, 64>;
  var ptCount: u32 = 0u;
  var clouds: array<RayCloud, 4>;
  var cloudCount: u32 = 0u;
  var airs: array<RayAir, 4>;
  var airCount: u32 = 0u;

  if (compose_cfg.hasSurfaceHits != 0u) {
    let sBase = 4u * pixelIdx;
    let s0 = surface_grid[sBase];
    if (s0.x > 0.0 && s0.x <= opaqueM && surfCount < 16u && eventCount < 192u) {
      let s1 = surface_grid[sBase + 1u];
      let s2 = surface_grid[sBase + 2u];
      let s3 = surface_grid[sBase + 3u];
      let eId = bitcast<u32>(s0.w);
      let sFlags = bitcast<u32>(s1.w);
      surfs[surfCount] = RaySurface(s1.xyz + s2.xyz, s3.xyz, eId, s0.yz, sFlags & 1u);
      events[eventCount] = RayEvent(s0.x, ORDER_SURFACE, surfCount);
      surfCount += 1u;
      eventCount += 1u;
    }
  }

  for (var k = 0u; k < itemCount; k++) {
    let entry = tile_data[itemStart + k];
    let kind = entry >> 28u;
    let off = entry & 0x0fffffffu;

    if (kind == KIND_SURFACE_HIT) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      if (!pic_in_rect(px, py, bitcast<u32>(v2.w), bitcast<u32>(v3.w))) { continue; }
      if (v0.x > opaqueM || surfCount >= 16u || eventCount >= 192u) { continue; }
      let eId = bitcast<u32>(v0.w);
      let sFlags = bitcast<u32>(v1.w);
      surfs[surfCount] = RaySurface(v1.xyz + v2.xyz, v3.xyz, eId, v0.yz, sFlags & 1u);
      events[eventCount] = RayEvent(v0.x, ORDER_SURFACE, surfCount);
      surfCount += 1u;
      eventCount += 1u;
    } else if (kind == KIND_SURFACE_SPHERE) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let hit = pic_sphere_hit(camRay, v0.xyz, v0.w);
      if (!(hit.y > hit.x) || hit.x > opaqueM || surfCount >= 16u || eventCount >= 192u) { continue; }
      var refl = v2.xyz;
      if (v4.w > 0.0) {
        let hitM = camRay * hit.x;
        let nrm = normalize(hitM - v0.xyz);
        refl = refl * (max(0.0, dot(nrm, v4.xyz)) * v4.w);
      }
      let eId = bitcast<u32>(v1.w);
      surfs[surfCount] = RaySurface(v1.xyz + refl, v3.xyz, eId, vec2f(v2.w, v3.w), 0u);
      events[eventCount] = RayEvent(hit.x, ORDER_SURFACE, surfCount);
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
      if (!(distM > 0.0) || distM > opaqueM || surfCount >= 16u || eventCount >= 192u) { continue; }
      let eId = bitcast<u32>(v0.w);
      let sFlags = bitcast<u32>(v3.w);
      surfs[surfCount] = RaySurface(v3.xyz + v4.xyz, v5.xyz, eId, vec2f(v1.w, v2.w), sFlags & 1u);
      events[eventCount] = RayEvent(distM, ORDER_SURFACE, surfCount);
      surfCount += 1u;
      eventCount += 1u;
    } else if (kind == KIND_VOL_BOX) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v5 = prim_data[off + 5u];
      let frameBits = bitcast<u32>(v5.w);
      let frame = frameBits & 0x7fffffffu;
      let frameRay = pic_frame_ray(frame, sx, sy, focalPx);
      let hit = pic_box_hit(frameRay, v0.xyz, v1.xyz);
      let fromM = hit.x * v0.w;
      let toM = min(hit.y * v0.w, opaqueM);
      if (!(toM > fromM) || volCount >= 64u || eventCount + 2u > 192u) { continue; }
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let eId = bitcast<u32>(v4.w);
      vols[volCount] = RayVolume(v2.xyz, v3.xyz, v4.xyz, v5.xyz, v1.w, eId, vec2f(v2.w, v3.w), frameBits >> 31u);
      events[eventCount] = RayEvent(fromM, ORDER_VOL_ENTER, volCount);
      events[eventCount + 1u] = RayEvent(toM, ORDER_VOL_EXIT, volCount);
      volCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_VOL_SPHERE) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let hit = pic_sphere_hit(camRay, v0.xyz, v0.w);
      let fromM = hit.x;
      let toM = min(hit.y, opaqueM);
      if (!(toM > fromM) || volCount >= 64u || eventCount + 2u > 192u) { continue; }
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let v5 = prim_data[off + 5u];
      let eId = bitcast<u32>(v1.x);
      vols[volCount] = RayVolume(v2.xyz, v3.xyz, v4.xyz, v5.xyz, v1.y, eId, v1.zw, bitcast<u32>(v2.w) & 1u);
      events[eventCount] = RayEvent(fromM, ORDER_VOL_ENTER, volCount);
      events[eventCount + 1u] = RayEvent(toM, ORDER_VOL_EXIT, volCount);
      volCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_VOL_SLAB) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      if (!pic_in_rect(px, py, bitcast<u32>(v1.z), bitcast<u32>(v1.w))) { continue; }
      let fromM = v0.x;
      let toM = min(v0.y, opaqueM);
      if (!(toM > fromM) || volCount >= 64u || eventCount + 2u > 192u) { continue; }
      let v2 = prim_data[off + 2u];
      let v3 = prim_data[off + 3u];
      let v4 = prim_data[off + 4u];
      let v5 = prim_data[off + 5u];
      let eId = bitcast<u32>(v0.z);
      vols[volCount] = RayVolume(v2.xyz, v3.xyz, v4.xyz, v5.xyz, v0.w, eId, v1.xy, bitcast<u32>(v2.w) & 1u);
      events[eventCount] = RayEvent(fromM, ORDER_VOL_ENTER, volCount);
      events[eventCount + 1u] = RayEvent(toM, ORDER_VOL_EXIT, volCount);
      volCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_RING) {
      let seen = ring_seen(off, camRay, focalPx);
      if (seen.distanceM < 0.0 || seen.distanceM > opaqueM || surfCount >= 16u || eventCount >= 192u) { continue; }
      let eId = bitcast<u32>(prim_data[off + 4u].w);
      surfs[surfCount] = RaySurface(seen.radiance, vec3f(seen.passes), eId, vec2f(0.0), 0u);
      events[eventCount] = RayEvent(seen.distanceM, ORDER_SURFACE, surfCount);
      surfCount += 1u;
      eventCount += 1u;
    } else if (kind == KIND_CLOUD) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let v4 = prim_data[off + 4u];
      let frame = bitcast<u32>(v4.w);
      let frameRay = pic_frame_ray(frame, sx, sy, focalPx);
      let hit = pic_box_hit(frameRay, v0.xyz, v0.xyz + vec3f(v0.w));
      if (!(hit.y > hit.x) || hit.x >= opaqueM || cloudCount >= 4u || eventCount + 2u > 192u) { continue; }
      let projM = dot(v1.xyz, frameRay);
      let ground = pic_cloud_crossings(v2.x, v1.w, projM, 0.0);
      let lands = ground.x >= 0.0 && ground.x < ground.y;
      let stopM = min(select(hit.y, min(hit.y, ground.x), lands), opaqueM);
      if (stopM <= hit.x) { continue; }
      let hasGround = select(0u, 1u, v2.z < 1.0 && lands && ground.x > hit.x && ground.x <= min(hit.y, opaqueM));
      clouds[cloudCount] = RayCloud(off, frame, hit.x, stopM, ground.x, hasGround);
      events[eventCount] = RayEvent(hit.x, ORDER_CLOUD_ENTER, cloudCount);
      events[eventCount + 1u] = RayEvent(stopM, ORDER_CLOUD_EXIT, cloudCount);
      cloudCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_ATMOSPHERE) {
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let outer = pic_sphere_hit(camRay, v0.xyz, v1.y);
      if (!(outer.y > outer.x) || outer.x >= opaqueM || airCount >= 4u || eventCount + 2u > 192u) { continue; }
      let inner = pic_sphere_hit(camRay, v0.xyz, v0.w);
      var endM = outer.y;
      if (inner.y > inner.x && inner.x > outer.x) { endM = min(endM, inner.x); }
      endM = min(endM, opaqueM);
      if (!(endM > outer.x)) { continue; }
      let eId = bitcast<u32>(v1.w);
      airs[airCount] = RayAir(off, outer.x, endM, eId);
      events[eventCount] = RayEvent(outer.x, ORDER_AIR_ENTER, airCount);
      events[eventCount + 1u] = RayEvent(endM, ORDER_AIR_EXIT, airCount);
      airCount += 1u;
      eventCount += 2u;
    } else if (kind == KIND_POINT) {
      if (ptCount >= 64u || eventCount >= 192u) { continue; }
      let v0 = prim_data[off];
      let v1 = prim_data[off + 1u];
      let v2 = prim_data[off + 2u];
      let flags = bitcast<u32>(v2.y);
      let u = 0.5 * w + focalPx * v0.x / v0.z;
      let v = 0.5 * h + focalPx * v0.y / v0.z;
      let distM = pic_len(v0.xyz);
      let ratio = v0.w / distM;
      let radiusPx = focalPx * (v0.w / v0.z) / sqrt(max(1e-30, (1.0 - ratio) * (1.0 + ratio)));
      let covered = pic_disc_pixel_area(u - f32(px), v - f32(py), radiusPx);
      if (covered <= 0.0) { continue; }
      let share = covered / max(v2.x, 1e-30);
      let deltaPx = length(vec2f(f32(px) + 0.5 - u, f32(py) + 0.5 - v));
      let frac = select(0.0, min(1.0, deltaPx / radiusPx), radiusPx > 0.0);
      let nearM = distM - v0.w * sqrt(max(0.0, 1.0 - frac * frac));
      if (nearM > opaqueM) { continue; }
      let cov = select(min(1.0, covered), 0.0, (flags & 1u) != 0u);
      let eId = bitcast<u32>(v1.w);
      var lit = 1.0;
      if ((flags & 4u) == 0u) {
        let shade = bitcast<u32>(prim_data[off + 3u].x);
        if (shade != 0u && v0.w > 0.0) {
          let hit = pic_sphere_hit(camRay, v0.xyz, v0.w);
          lit = ring_over_globe(shade - 1u, camRay * select(dot(camRay, v0.xyz), hit.x, hit.y > hit.x), focalPx);
        }
      }
      pts[ptCount] = RayPoint(v1.xyz * (share * lit / solidAngleSr), cov, eId, v2.zw, select(0u, 1u, (flags & 8u) != 0u));
      ptDist[ptCount] = nearM;
      ptCount += 1u;
    }
  }

  for (var pIdx = 0u; pIdx < ptCount; pIdx++) {
    let eId = pts[pIdx].emitterId;
    var duplicate = false;
    if (eId != 0u) {
      for (var sIdx = 0u; sIdx < surfCount; sIdx++) {
        if (surfs[sIdx].emitterId == eId) { duplicate = true; break; }
      }
      if (!duplicate) {
        for (var vIdx = 0u; vIdx < volCount; vIdx++) {
          if (vols[vIdx].emitterId == eId) { duplicate = true; break; }
        }
      }
      if (!duplicate) {
        for (var aIdx = 0u; aIdx < airCount; aIdx++) {
          if (airs[aIdx].emitterId == eId) { duplicate = true; break; }
        }
      }
    }
    if (!duplicate && eventCount < 192u) {
      events[eventCount] = RayEvent(ptDist[pIdx], ORDER_POINT, pIdx);
      eventCount += 1u;
    }
  }

  for (var i = 1u; i < eventCount; i++) {
    let key = events[i];
    var j = i;
    while (j > 0u) {
      let prev = events[j - 1u];
      if (prev.distanceM < key.distanceM || (prev.distanceM == key.distanceM && prev.order <= key.order)) { break; }
      events[j] = prev;
      j -= 1u;
    }
    events[j] = key;
  }

  var rad = vec3f(0.0);
  var trans = vec3f(1.0);
  var depthM = FAR_DEPTH_M;
  var motionPx = vec2f(0.0);
  var hasMotion = false;
  var firstEmitter = 0u;
  var samples = 0u;
  var lastM = 0.0;
  var openVolLo = 0u;
  var openVolHi = 0u;
  var openCloud = 0u;
  var openAir = 0u;
  var ptCursor = 0u;

  for (var i = 0u; i <= eventCount; i++) {
    if (!any(trans > vec3f(0.0))) { break; }
    let atEnd = i == eventCount;
    var distM = opaqueM;
    var allowEq = true;
    var evOrder = 0u;
    var evSlot = 0u;
    if (!atEnd) {
      let ev = events[i];
      distM = ev.distanceM;
      evOrder = ev.order;
      evSlot = ev.slot;
      allowEq = evOrder > ORDER_POINT;
    }
    let hasVol = openVolLo != 0u || openVolHi != 0u;
    if (distM > lastM && (openCloud != 0u || openAir != 0u)) {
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
        for (var cIdx = 0u; cIdx < cloudCount; cIdx++) {
          if ((openCloud & (1u << cIdx)) == 0u) { continue; }
          let cOff = clouds[cIdx].primOff;
          let edgeM = prim_data[cOff].w;
          let side = prim_data[cOff + 2u].y;
          subSteps = max(subSteps, max(1u, u32(ceil(segLen * side / max(edgeM, 1e-6)))));
        }
      }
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
          for (var cIdx = 0u; cIdx < cloudCount; cIdx++) {
            if ((openCloud & (1u << cIdx)) == 0u) { continue; }
            let frameRay = pic_frame_ray(clouds[cIdx].frame, sx, sy, focalPx);
            let m = pic_cloud_at(clouds[cIdx].primOff, frameRay, midStep);
            stepJ += m.emission;
            stepK += m.extinction;
            samples += m.samples;
          }
        }
        var curSub = subStart;
        while (ptCursor < singlePtCount && any(trans > vec3f(0.0))) {
          let pOff = tile_data[singlePtStart + ptCursor];
          let p0 = prim_data[pOff];
          let cell = bitcast<u32>(p0.z);
          if (px != (cell & 0xffffu) || py != (cell >> 16u)) { ptCursor += 1u; continue; }
          let pDistM = p0.x;
          if (pDistM > opaqueM || pDistM > subEnd || (!subAllowEq && pDistM == subEnd)) { break; }
          ptCursor += 1u;
          let p1 = prim_data[pOff + 1u];
          let eId = bitcast<u32>(p1.w);
          var dup = false;
          if (eId != 0u) {
            for (var sIdx = 0u; sIdx < surfCount; sIdx++) { if (surfs[sIdx].emitterId == eId) { dup = true; break; } }
            if (!dup) { for (var vIdx = 0u; vIdx < volCount; vIdx++) { if (vols[vIdx].emitterId == eId) { dup = true; break; } } }
            if (!dup) { for (var aIdx = 0u; aIdx < airCount; aIdx++) { if (airs[aIdx].emitterId == eId) { dup = true; break; } } }
          }
          if (dup) { continue; }
          if (pDistM > curSub) {
            let partLen = pDistM - curSub;
            rad += trans * stepJ * pic_eff_vec(stepK, partLen);
            trans *= exp(-stepK * partLen);
            curSub = pDistM;
          }
          if (pDistM < depthM) {
            depthM = pDistM;
            firstEmitter = eId;
            if ((bitcast<u32>(p0.w) & 8u) != 0u) { motionPx = prim_data[pOff + 2u].xy; hasMotion = true; }
          }
          rad += trans * (p1.xyz / solidAngleSr);
          trans *= vec3f(1.0 - p0.y);
          samples += 1u;
        }
        if (any(trans > vec3f(0.0)) && subEnd > curSub) {
          let partLen = subEnd - curSub;
          rad += trans * stepJ * pic_eff_vec(stepK, partLen);
          trans *= exp(-stepK * partLen);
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
      while (ptCursor < singlePtCount && any(trans > vec3f(0.0))) {
        let pOff = tile_data[singlePtStart + ptCursor];
        let p0 = prim_data[pOff];
        let cell = bitcast<u32>(p0.z);
        if (px != (cell & 0xffffu) || py != (cell >> 16u)) { ptCursor += 1u; continue; }
        let pDistM = p0.x;
        if (pDistM > opaqueM || pDistM > distM || (!allowEq && pDistM == distM)) { break; }
        ptCursor += 1u;
        let p1 = prim_data[pOff + 1u];
        let eId = bitcast<u32>(p1.w);
        var dup = false;
        if (eId != 0u) {
          for (var sIdx = 0u; sIdx < surfCount; sIdx++) { if (surfs[sIdx].emitterId == eId) { dup = true; break; } }
          if (!dup) { for (var vIdx = 0u; vIdx < volCount; vIdx++) { if (vols[vIdx].emitterId == eId) { dup = true; break; } } }
          if (!dup) { for (var aIdx = 0u; aIdx < airCount; aIdx++) { if (airs[aIdx].emitterId == eId) { dup = true; break; } } }
        }
        if (dup) { continue; }
        if (hasVol && pDistM > curM) {
          let subLen = pDistM - curM;
          var subJ = baseJ;
          var subK = baseK;
          var subCount = baseCount;
          if (compose_cfg.lampCount != 0u) {
            let midSub = 0.5 * (curM + pDistM);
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
          curM = pDistM;
        }
        if (pDistM < depthM) {
          depthM = pDistM;
          firstEmitter = eId;
          if ((bitcast<u32>(p0.w) & 8u) != 0u) { motionPx = prim_data[pOff + 2u].xy; hasMotion = true; }
        }
        rad += trans * (p1.xyz / solidAngleSr);
        trans *= vec3f(1.0 - p0.y);
        samples += 1u;
      }
      if (any(trans > vec3f(0.0)) && hasVol && distM > curM) {
        let subLen = distM - curM;
        var subJ = baseJ;
        var subK = baseK;
        var subCount = baseCount;
        if (compose_cfg.lampCount != 0u) {
          let midSub = 0.5 * (curM + distM);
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
      }
    }
    if (atEnd) { break; }
    lastM = distM;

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
        let frameRay = pic_frame_ray(cl.frame, sx, sy, focalPx);
        let pt = (frameRay * cl.groundM - v0.xyz) / v0.w;
        let gPass = pic_cloud_plane(bitcast<u32>(v3.z), v2.y, u32(v2.w), bitcast<u32>(v3.w), pt).w;
        trans *= vec3f(gPass);
        samples += 1u;
      }
    } else if (evOrder == ORDER_AIR_EXIT) {
      openAir &= ~(1u << evSlot);
    } else if (evOrder == ORDER_SURFACE) {
      let srf = surfs[evSlot];
      if (distM < depthM) {
        depthM = distM;
        firstEmitter = srf.emitterId;
        if (srf.hasMotion != 0u) { motionPx = srf.motionPx; hasMotion = true; }
      }
      rad += trans * srf.radiance;
      trans *= srf.transmission;
      samples += 1u;
    } else if (evOrder == ORDER_POINT) {
      let pt = pts[evSlot];
      if (distM < depthM) {
        depthM = distM;
        firstEmitter = pt.emitterId;
        if (pt.hasMotion != 0u) { motionPx = pt.motionPx; hasMotion = true; }
      }
      rad += trans * pt.radiance;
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
    }
  }

  let farRad = vec3f(compose_cfg.farR, compose_cfg.farG, compose_cfg.farB);
  if (any(trans > vec3f(0.0)) && any(farRad > vec3f(0.0))) {
    rad += trans * farRad;
    samples += 1u;
  }

  radiance_buf[pixelIdx] = RadiancePixel(
    rad, depthM, trans, samples, motionPx, firstEmitter, select(0u, 1u, hasMotion),
  );
}
