// #import ../march/air.wgsl

struct AirPath {
  eyeKm: vec3f,
  direction: vec3f,
  cursorM: f32,
  solidDepth: bool,
  localSky: bool,
  seed: f32,
  kmPerM: f32,
}

var<private> airPaths: array<AirPath, CUSTOM_VOLS>;
var<private> airHeldBy: array<AirHeld, CUSTOM_VOLS>;
var<private> airSteps: u32;
var<private> airDisplaced: array<vec2f, CUSTOM_VOLS>;

fn airDisplace(slot: u32, frame: u32, toM: f32) {
  airDisplaced[slot] = vec2f(f32(frame + 1u), toM);
}

// source: OURS, a second way through the same air, bent or thrown back where a volume says, so that one march of the text serves both. `wideRad` is the width of all the ways that one pixel sends out there, `wideM` how wide the place is that they start from: what is finer than they are is not marched
struct AirAsk {
  held: u32,
  direction: vec3f,
  atM: f32,
  wideRad: f32,
  wideM: f32,
  stride: f32,
  closes: bool,
}
var<private> airAsk: AirAsk;
var<private> airAnswer: vec3f;

fn airBegin() {
  airAsk = AirAsk();
  airAnswer = vec3f(0.0);
  airSteps = 0u;
  airDisplaced = array<vec2f, CUSTOM_VOLS>();
}

fn airReading(reading: u32) -> u32 {
  return select(select(0u, airSteps, reading == 2u), u32(airMoves), reading == 254u);
}

fn airSpan(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let unitM = prim_data[primOff + 1u].x;
  let east = prim_data[primOff + 2u].xyz;
  let up = prim_data[primOff + 4u].xyz;
  let axes = mat3x3f(east, cross(up, east), up);
  let base = bitcast<u32>(prim_data[primOff + 3u].x) * 4u;
  let r = airHead(base, AIR_H_RADIUS_KM);
  let outerKm = prim_data[primOff + 2u].w;
  let toBall = airToBall(primOff);
  let o = airLocal(axes, toBall * eyeF * unitM - up * (r * 1e3)) * 1e-3;
  let way = airLocal(axes, toBall * frameRay);
  let kmPerM = length(way) * 1e-3;
  let ray = normalize(way);
  let ends = airSphereEnds(o, ray, r, outerKm);
  let startM = ends.topNearKm / kmPerM;
  let exitM = ends.topFarKm / kmPerM;
  if (ends.hitTop == 0u || opaqueM <= startM) { return vec2f(1.0, 0.0); }
  airHeldBy[slot] = AIR_UNASKED;
  airPaths[slot] = AirPath(o, ray, startM, opaqueM <= exitM, airAlt(o, r) <= airHead(base, AIR_H_TOP_KM), seed, kmPerM);
  return vec2f(startM, min(opaqueM, exitM));
}

// source: OURS, the air of a flattened world is marched in the space where its figure is a ball, see toBall in datum-radius.ts
fn airToBall(primOff: u32) -> vec3f { return volume_store[bitcast<u32>(prim_data[primOff + 3u].y) + AIR_ROW_TOBALL].xyz; }

fn airGo(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let path = airPaths[slot];
  let frame = bitcast<u32>(prim_data[primOff + 1u].y);
  var own = true;
  for (var i = 0u; i < CUSTOM_VOLS; i++) {
    if (airDisplaced[i].x == f32(frame + 1u) && toM <= airDisplaced[i].y && (pic_custom_open & (1u << i)) != 0u) { own = false; }
  }
  airPaths[slot].cursorM = toM;
  let asks = airAsk.held == frame + 1u && toM >= airAsk.atM;
  if (!own && !asks) { return VolumePart(vec3f(0.0), vec3f(1.0), 0u); }
  let blocks = bitcast<vec4u>(prim_data[primOff + 3u]);
  let base = blocks.x * 4u;
  let clouds = volume_store[blocks.y + AIR_ROW_SHOWN].yz;
  airCloudsShown = clouds.x;
  airCloudsTurned = clouds.y;
  // source: OURS, a lot of its own for each ray, drawn from the same seed as the place of its steps and even within any part of it
  airLot = fract(path.seed * 97.0);
  let escaped = last && !path.solidDepth && path.localSky;
  let sea = airHeadU32(base, AIR_H_SEA) != 0u;
  var seen = VolumePart(vec3f(0.0), vec3f(1.0), 0u);
  for (var way = select(1u, 0u, own); way < select(1u, 2u, asks); way++) {
    let asked = way == 1u;
    var segment = AirSegment(path.cursorM * path.kmPerM, toM * path.kmPerM, escaped, path.solidDepth, 4096u, primOff, path.seed, false, true, 0.0, 1.0);
    var fromKm = path.eyeKm;
    var direction = path.direction;
    var wideRad = 1.0 / compose_cfg.focalPx;
    if (asked) {
      wideRad = airAsk.wideRad;
      fromKm += path.direction * (airAsk.atM * path.kmPerM);
      let east = prim_data[primOff + 2u].xyz;
      let up = prim_data[primOff + 4u].xyz;
      direction = normalize(airLocal(mat3x3f(east, cross(up, east), up), airToBall(primOff) * airAsk.direction));
      let ends = airSphereEnds(fromKm, direction, airHead(base, AIR_H_RADIUS_KM), airHead(base, AIR_H_TOP_KM));
      segment = AirSegment(0.0, ends.topFarKm, true, true, 4096u, primOff, path.seed, false, false, airAsk.wideM * path.kmPerM, airAsk.stride);
    } else { airHeld = airHeldBy[slot]; }
    cloudsWide = asked && airAsk.stride > 1.0;
    let part = airInterval(segment, base, fromKm, direction, wideRad, sea && !asked, path.localSky && !asked);
    cloudsWide = false;
    airSteps += part.steps;
    let light = airCameraBands(blocks.y, part);
    if (asked) {
      airAnswer = light.light;
      airAsk.held = 0u;
      if (airAsk.closes) { return VolumePart(light.light, vec3f(0.0), seen.samples + light.samples); }
      seen.samples += light.samples;
    } else {
      airHeldBy[slot] = airHeld;
      seen = light;
    }
  }
  return seen;
}

fn airCameraBands(first: u32, part: AirRayResult) -> VolumePart {
  var light = vec3f(0.0);
  var through = vec3f(1.0);
  // source: OURS, an air that comes after its world was seen passes in over it
  let shown = volume_store[first + AIR_ROW_SHOWN].x;
  for (var c = 0u; c < 3u; c++) {
    let letsUm = volume_store[first + AIR_ROW_THROUGH + c];
    let widthUm = dot(letsUm, vec4f(1.0));
    if (widthUm > 0.0) {
      light[c] = shown * max(0.0, dot(volume_store[first + AIR_ROW_LIGHT + c], part.radiance));
      through[c] = mix(1.0, dot(letsUm, part.transmission) / widthUm, shown);
    }
  }
  return VolumePart(light, through, part.steps);
}
