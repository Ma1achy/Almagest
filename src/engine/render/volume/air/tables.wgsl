// source: ported from planet-air/src/{air,view}.rs, planet-air-2/edge/src/glow.rs, and sky-light/src/{field,grid,look,phase}.rs.

const AIR_PI: f32 = 3.141592653589793;
const AIR_TAU: f32 = 6.283185307179586;
const AIR_NN: u32 = 768u;
const AIR_NT: u32 = 1024u;
const AIR_NA: u32 = 256u;
const AIR_NB: u32 = 24u;
const AIR_BK: u32 = 8u;
const AIR_PLATE_N: u32 = 360u;
const AIR_DOME_NA: u32 = 64u;
const AIR_DOME_NE: u32 = 24u;

const AIR_PHASE_WORDS: u32 = 16u;
const AIR_DENSE_WORDS: u32 = 20u;
const AIR_WATER_ALBEDO: vec4f = vec4f(0.045, 0.034, 0.008, 0.002);

struct AirRayResult {
  radiance: vec4f,
  transmission: vec4f,
  hitGround: u32,
  firstKm: f32,
  steps: u32,
  mediumReads: u32,
  lightReads: u32,
  shadowSteps: u32,
}

struct AirEnds {
  hitGround: u32,
  groundKm: f32,
  hitTop: u32,
  topNearKm: f32,
  topFarKm: f32,
}

struct AirMom {
  m0: vec4f,
  m1: vec4f,
  m2: vec4f,
  m3: vec4f,
}

struct AirNode {
  ext: vec4f,
  sca0: vec4f,
  sca1: vec4f,
  sca2: vec4f,
  sca3: vec4f,
  sca4: vec4f,
  sca5: vec4f,
}

struct AirSrc {
  a: vec4f,
  b: vec4f,
}

struct AirLocalSample {
  radiance: vec4f,
  ext: vec4f,
}

struct AirSoil {
  albedo: vec4f,
  normal: vec3f,
  wet: u32,
}

struct AirWaves {
  gx: f32,
  gy: f32,
  left: f32,
  v2: f32,
  cv: f32,
  east: vec3f,
  north: vec3f,
  ahead: vec3f,
  side: vec3f,
  nr: vec3f,
}

struct AirWalk {
  hit: u32,
  idx: u32,
  endKm: f32,
}

fn airWord(idx: u32) -> f32 {
  return volume_store[idx / 4u][idx % 4u];
}

fn airU32(idx: u32) -> u32 {
  return bitcast<u32>(airWord(idx));
}

fn airV3(idx: u32) -> vec3f {
  return volume_store[idx / 4u].xyz;
}

fn airLoose3(idx: u32) -> vec3f {
  return vec3f(airWord(idx), airWord(idx + 1u), airWord(idx + 2u));
}

fn airV4(idx: u32) -> vec4f {
  return volume_store[idx / 4u];
}

fn airLoose4(idx: u32) -> vec4f {
  return vec4f(airWord(idx), airWord(idx + 1u), airWord(idx + 2u), airWord(idx + 3u));
}

// source: OURS, the head of an air and of its near level are the same all along a ray, and a compiler pays for every read of the store it is shown
var<private> airHeadRows: array<vec4f, AIR_HEAD_ROWS>;
var<private> airLevelRows: array<vec4f, 4>;

fn airOpen(base: u32) {
  let at = base / 4u;
  airHeadRows = array<vec4f, AIR_HEAD_ROWS>(
    volume_store[at], volume_store[at + 1u], volume_store[at + 2u], volume_store[at + 3u],
    volume_store[at + 4u], volume_store[at + 5u], volume_store[at + 6u], volume_store[at + 7u],
    volume_store[at + 8u], volume_store[at + 9u], volume_store[at + 10u], volume_store[at + 11u],
    volume_store[at + 12u], volume_store[at + 13u], volume_store[at + 14u], volume_store[at + 15u],
  );
  let level = at + airHeadU32(AIR_H_OFF_LEVEL) / 4u;
  airLevelRows = array<vec4f, 4>(volume_store[level], volume_store[level + 1u], volume_store[level + 2u], volume_store[level + 3u]);
}

fn airHead(field: u32) -> f32 { return airHeadRows[field / 4u][field % 4u]; }
fn airHeadU32(field: u32) -> u32 { return bitcast<u32>(airHead(field)); }
fn airHeadRow(field: u32) -> vec4f { return airHeadRows[field / 4u]; }
fn airLevelHead(field: u32) -> f32 { return airLevelRows[field / 4u][field % 4u]; }
fn airLevelHeadU32(field: u32) -> u32 { return bitcast<u32>(airLevelHead(field)); }

fn airBand(v: vec4f, b: u32) -> f32 {
  if (b == 0u) { return v.x; }
  if (b == 1u) { return v.y; }
  if (b == 2u) { return v.z; }
  return v.w;
}

fn airEx(x: f32) -> f32 {
  return exp(clamp(x, -87.0, 87.0));
}

fn airEx4(x: vec4f) -> vec4f {
  return exp(clamp(x, vec4f(-87.0), vec4f(87.0)));
}

fn airSmooth(a: f32, b: f32, x: f32) -> f32 {
  let t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn airBmax(v: vec4f) -> f32 {
  return max(max(v.x, v.y), max(v.z, v.w));
}

struct AirBasis {
  east: vec3f,
  north: vec3f,
}

fn airAround(d: vec3f) -> AirBasis {
  let s = select(-1.0, 1.0, d.z >= 0.0);
  let a = -1.0 / (s + d.z);
  let b = d.x * d.y * a;
  let u = vec3f(1.0 + s * d.x * d.x * a, s * b, -s * d.x);
  let v = vec3f(b, s + d.y * d.y * a, -d.y);
  return AirBasis(u, v);
}

fn airAlt(p: vec3f, r: f32) -> f32 {
  let q = dot(p, p);
  let s = q + 2.0 * p.z * r;
  return s / (sqrt(max(0.0, s + r * r)) + r);
}

fn airUp(p: vec3f, r: f32) -> vec3f {
  return normalize(vec3f(p.x, p.y, p.z + r));
}

fn airArc(p: vec3f, r: f32) -> vec3f {
  let h = airAlt(p, r);
  let k = r / (r + h);
  return vec3f(p.x * k, p.y * k, h);
}

// source: rationalized sphere crossings keeping full f32 precision from surface to orbit.
fn airSphereEnds(o: vec3f, d: vec3f, r: f32, topKm: f32) -> AirEnds {
  var res = AirEnds(0u, 0.0, 0u, 0.0, 0.0);
  let h0 = airAlt(o, r);
  let b = dot(o, d) + r * d.z;
  let deltaG = h0 * (2.0 * r + h0);
  let qG = b * b - deltaG;
  if (qG >= 0.0) {
    let sG = sqrt(qG);
    let largeG = -b - select(-sG, sG, b >= 0.0);
    let smallG = select(-b, deltaG / largeG, abs(largeG) > 1e-12);
    let aG = min(smallG, largeG);
    let eG = max(smallG, largeG);
    if (aG > -1e-6 && b < 0.0) {
      res.hitGround = 1u;
      res.groundKm = max(aG, 0.0);
    } else if (eG > 0.0 && aG < 0.0 && b < 0.0 && h0 < 0.0) {
      res.hitGround = 1u;
      res.groundKm = 0.0;
    }
  }
  let deltaT = (h0 - topKm) * (2.0 * r + h0 + topKm);
  let qT = b * b - deltaT;
  if (qT >= 0.0) {
    let sT = sqrt(qT);
    let largeT = -b - select(-sT, sT, b >= 0.0);
    let smallT = select(-b, deltaT / largeT, abs(largeT) > 1e-12);
    let aT = min(smallT, largeT);
    let eT = max(smallT, largeT);
    if (eT > 0.0) {
      res.hitTop = 1u;
      res.topNearKm = max(aT, 0.0);
      res.topFarKm = eT;
    }
  }
  return res;
}

fn airBandsToRgb(base: u32, bands: vec4f) -> vec3f {
  let rRow = airHeadRow(AIR_H_RGB);
  let gRow = airHeadRow(AIR_H_RGB + 4u);
  let bRow = airHeadRow(AIR_H_RGB + 8u);
  return vec3f(dot(bands, rRow), dot(bands, gRow), dot(bands, bRow));
}

// source: sky-light/planet-clouds/src/render.rs Air::load, white card under incident starlight at unchanged Rec.709 luminance.
fn airDaylightRgb(base: u32, bands: vec4f) -> vec3f {
  let sunBase = base + airHeadU32(AIR_H_OFF_SUNS);
  let count = airHeadU32(AIR_H_SUN_COUNT);
  var incident = vec4f(0.0);
  for (var i = 0u; i < count; i++) {
    incident += airV4(sunBase + i * AIR_SUN_WORDS + 4u);
  }
  let white = airBandsToRgb(base, incident);
  let rgb = airBandsToRgb(base, bands);
  if (all(white > vec3f(0.0))) { return rgb * (rec709_luma(white) / white); }
  return rgb;
}

fn airTransToRgb(base: u32, tr: vec4f) -> vec3f {
  return clamp(airBandsToRgb(base, tr) / airBandsToRgb(base, vec4f(1.0)), vec3f(0.0), vec3f(1.0));
}

fn airLocal(axes: mat3x3f, v: vec3f) -> vec3f {
  return vec3f(dot(axes[0], v), dot(axes[1], v), dot(axes[2], v));
}
