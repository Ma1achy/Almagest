// #import ../march/air.wgsl

struct AirPath {
  eyeKm: vec3f,
  direction: vec3f,
  cursorM: f32,
  solidDepth: bool,
  localSky: bool,
  seed: f32,
}

var<private> airPaths: array<AirPath, CUSTOM_VOLS>;
var<private> airHeldBy: array<AirHeld, CUSTOM_VOLS>;
var<private> airSteps: u32;
var<private> airDisplaced: array<vec2f, CUSTOM_VOLS>;

fn airDisplace(slot: u32, frame: u32, toM: f32) {
  airDisplaced[slot] = vec2f(f32(frame + 1u), toM);
}

fn airBegin() {
  airSteps = 0u;
  airDisplaced = array<vec2f, CUSTOM_VOLS>();
}

fn airReading(reading: u32) -> u32 {
  return select(0u, airSteps, reading == 2u);
}

fn airSpan(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let unitM = prim_data[primOff + 1u].x;
  let east = prim_data[primOff + 2u].xyz;
  let up = prim_data[primOff + 4u].xyz;
  let axes = mat3x3f(east, cross(up, east), up);
  let base = bitcast<u32>(prim_data[primOff + 3u].x) * 4u;
  let r = airHead(base, AIR_H_RADIUS_KM);
  let outerKm = prim_data[primOff + 2u].w;
  let o = airLocal(axes, eyeF * unitM - up * (r * 1e3)) * 1e-3;
  let ray = normalize(airLocal(axes, frameRay));
  let ends = airSphereEnds(o, ray, r, outerKm);
  let startM = ends.topNearKm * 1e3;
  let exitM = ends.topFarKm * 1e3;
  if (ends.hitTop == 0u || opaqueM <= startM) { return vec2f(1.0, 0.0); }
  airHeldBy[slot] = AIR_UNASKED;
  airPaths[slot] = AirPath(o, ray, startM, opaqueM <= exitM, airAlt(o, r) <= airHead(base, AIR_H_TOP_KM), seed);
  return vec2f(startM, min(opaqueM, exitM));
}

fn airGo(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let path = airPaths[slot];
  let frame = bitcast<u32>(prim_data[primOff + 1u].y);
  for (var i = 0u; i < CUSTOM_VOLS; i++) {
    if (airDisplaced[i].x == f32(frame + 1u) && toM <= airDisplaced[i].y && (pic_custom_open & (1u << i)) != 0u) {
      airPaths[slot].cursorM = toM;
      return VolumePart(vec3f(0.0), vec3f(1.0), 0u);
    }
  }
  let blocks = bitcast<vec4u>(prim_data[primOff + 3u]);
  let base = blocks.x * 4u;
  let escaped = last && !path.solidDepth && path.localSky;
  let segment = AirSegment(path.cursorM * 1e-3, toM * 1e-3, escaped, path.solidDepth, 4096u, primOff, path.seed, false, true);
  airHeld = airHeldBy[slot];
  let sea = airHeadU32(base, AIR_H_SEA) != 0u;
  let part = airInterval(segment, base, path.eyeKm, path.direction, 1.0 / compose_cfg.focalPx, sea, path.localSky);
  airHeldBy[slot] = airHeld;
  airPaths[slot].cursorM = toM;
  airSteps += part.steps;
  return airCameraBands(blocks.y, part);
}

fn airCameraBands(first: u32, part: AirRayResult) -> VolumePart {
  var light = vec3f(0.0);
  var through = vec3f(1.0);
  for (var c = 0u; c < 3u; c++) {
    let weightsUm = volume_store[first + c];
    let widthUm = dot(weightsUm, vec4f(1.0));
    if (widthUm > 0.0) {
      light[c] = dot(weightsUm, part.radiance);
      through[c] = dot(weightsUm, part.transmission) / widthUm;
    }
  }
  return VolumePart(light, through, part.steps);
}
