// #import ./surface/shade.wgsl
// #import ./surface/waves.wgsl

struct WaterPatch {
  tables: vec3u,
  eastM: vec3f,
  northM: vec3f,
  tilt: vec3f,
  weights: vec3f,
}

fn wavePatch(anchors: WaterPatch, shiftM: vec2f, footM: f32) -> Sea {
  var sea = Sea(vec2f(0.0), 0.0, 0.0);
  for (var i = 0u; i < 3u; i++) {
    let atM = vec2f(anchors.eastM[i], anchors.northM[i]) + shiftM;
    let s = sea_tilt(anchors.tables[i], atM, footM, anchors.tilt[i]);
    sea.heightM += anchors.weights[i] * s.heightM;
    sea.slope += anchors.weights[i] * s.slope;
    sea.spread += anchors.weights[i] * s.spread;
  }
  return sea;
}

struct WaterPath {
  water: WaterAt,
  eye: vec3f,
  surfaceM: f32,
  cursorM: f32,
  radiusRad: f32,
  iceTransmission: f32,
  below: bool,
  exits: bool,
  table: u32,
  atM: vec2f,
  anchors: WaterPatch,
  grain: vec4f,
  seed: u32,
  eyeDepthM: f32,
  hit: u32,
  resolved: bool,
  lace: vec2f,
  bed: WaterBed,
}
struct WaterBed { ray: vec3f, lengthM: f32, perM: f32, atPx: vec2f }

var<private> waterPaths: array<WaterPath, CUSTOM_VOLS>;
var<private> waterSteps: u32;

fn waterBegin() { waterSteps = 0u; }
fn waterReading(reading: u32) -> u32 { return select(0u, waterSteps, reading == 2u); }
fn sea_row(row: u32) -> vec4f { return volume_store[row]; }

fn waterCornerRow(first: u32, weights: vec3f, row: u32) -> vec4f {
  let offset = first + row;
  return weights.x * volume_store[offset] + weights.y * volume_store[offset + WATER_ROWS]
    + weights.z * volume_store[offset + 2u * WATER_ROWS];
}

fn waterRelative(first: u32, view: PictureView) -> vec3f {
  let high = volume_store[first + WATER_HIGH].xyz;
  let low = volume_store[first + WATER_LOW].xyz;
  return ((high - view.origin) + (low - view.residual) - view.shift * view.back) * view.metres;
}

struct WaterSpot { first: u32, weights: vec3f, relative: vec3f }
fn waterSpot(corners: u32, tag: f32, uv: vec2f, view: PictureView) -> WaterSpot {
  let first = corners + (u32(tag) - 1u) * 3u * WATER_ROWS;
  let weights = vec3f(1.0 - uv.x - uv.y, uv);
  return WaterSpot(first, weights, weights.x * waterRelative(first, view) + weights.y * waterRelative(first + WATER_ROWS, view)
    + weights.z * waterRelative(first + 2u * WATER_ROWS, view));
}

struct BedPlace { atPx: vec2f, overM: f32, wet: bool }
fn waterBedAt(view: PictureView, placeM: vec3f, surfaceM: vec3f, up: vec3f) -> BedPlace {
  let size = vec2f(f32(compose_cfg.width), f32(compose_cfg.height));
  let away = dot(view.back, placeM);
  let atPx = 0.5 * size - vec2f(dot(view.right, placeM), dot(view.down, placeM)) * compose_cfg.focalPx / away;
  if (away >= 0.0 || any(atPx < vec2f(0.0)) || any(atPx >= size)) { return BedPlace(atPx, 0.0, false); }
  let pixel = vec2u(atPx);
  let bedM = surface_grid[5u * (pixel.y * compose_cfg.width + pixel.x)].x;
  let farM = length(placeM);
  return BedPlace(atPx, bedM - farM, bedM > 0.0 && dot(placeM * (bedM / farM) - surfaceM, up) < 0.0);
}

const BED_STEPS = 32u;
const BED_REFINE = 6u;
// source: Snell law at the surface, then the first bed of the picture that the bent ray meets; a bed hidden from the eye leaves the last one seen
fn waterBed(view: PictureView, w: WaterAt, frameRay: vec3f, surfaceM: f32, straightM: f32) -> WaterBed {
  let size = vec2f(f32(compose_cfg.width), f32(compose_cfg.height));
  let straightPx = 0.5 * size - vec2f(dot(view.right, frameRay), dot(view.down, frameRay)) * compose_cfg.focalPx / dot(view.back, frameRay);
  let ray = refract(frameRay, w.normal, 1.0 / w.ior);
  let sinks = -dot(ray, w.up);
  let straight = WaterBed(frameRay, straightM, 1.0, straightPx);
  if (straightM <= 0.0 || sinks <= 0.0) { return straight; }
  let start = frameRay * surfaceM;
  // source: the bed under the straight ray, met by the bent one after an eighth of the steps for each of its depths
  let stepM = 8.0 * straightM * max(-dot(frameRay, w.up), 1e-3) / (sinks * f32(BED_STEPS));
  var openM = 0.0;
  var openPx = straightPx;
  var shutM = 0.0;
  for (var i = 1u; i <= BED_STEPS; i++) {
    let atM = f32(i) * stepM;
    let place = waterBedAt(view, start + ray * atM, start, w.up);
    if (!place.wet) { break; }
    if (place.overM <= 0.0) { shutM = atM; break; }
    openM = atM;
    openPx = place.atPx;
  }
  if (shutM > 0.0) {
    for (var i = 0u; i < BED_REFINE; i++) {
      let atM = 0.5 * (openM + shutM);
      let place = waterBedAt(view, start + ray * atM, start, w.up);
      if (place.wet && place.overM > 0.0) { openM = atM; openPx = place.atPx; } else { shutM = atM; }
    }
  }
  let lengthM = max(openM, 0.5 * (openM + shutM));
  if (lengthM <= 0.0) { return straight; }
  return WaterBed(ray, lengthM, lengthM / straightM, openPx);
}

struct BedLight { given: vec3f, lit: vec3f, found: bool }
fn waterBedLight(path: WaterPath) -> BedLight {
  let size = vec2u(compose_cfg.width, compose_cfg.height);
  let corner = path.bed.atPx - 0.5;
  let low = floor(corner);
  let f = corner - low;
  var light = BedLight(vec3f(0.0), vec3f(0.0), false);
  var all = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let step = vec2f(f32(i & 1u), f32(i >> 1u));
    let pixel = vec2u(clamp(low + step, vec2f(0.0), vec2f(size) - 1.0));
    let hit = 5u * (pixel.y * size.x + pixel.x);
    let share = mix(1.0 - f.x, f.x, step.x) * mix(1.0 - f.y, f.y, step.y);
    let wet = surface_grid[hit + 4u].w == surface_grid[path.hit + 4u].w || surface_grid[hit + 4u].w <= -1.0;
    if (share <= 0.0 || surface_grid[hit].x <= 0.0 || !wet || any(surface_grid[hit + 4u].xyz != vec3f(0.0))) { continue; }
    light.given += share * surface_grid[hit + 2u].xyz;
    light.lit += share * surface_grid[hit + 3u].xyz;
    all += share;
  }
  if (all <= 0.0) { return light; }
  return BedLight(light.given / all, light.lit / all, true);
}

fn waterSpan(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  if (compose_cfg.hasSurfaceHits == 0u) { return vec2f(0.0); }
  let frame = bitcast<u32>(prim_data[primOff + 1u].y);
  let view = pic_views[frame];
  let size = vec2f(f32(compose_cfg.width), f32(compose_cfg.height));
  let xy = vec2f(dot(view.right, frameRay), dot(view.down, frameRay));
  let pixel = vec2u(0.5 * size - xy * compose_cfg.focalPx / dot(view.back, frameRay));
  let hit = 5u * (pixel.y * compose_cfg.width + pixel.x);
  let tag = -surface_grid[hit + 4u].w;
  let bands = prim_data[primOff + 2u];
  let blocks = bitcast<vec4u>(prim_data[primOff + 3u]);
  let immersed = prim_data[primOff + 4u];
  let uv = vec2f(surface_grid[hit + 2u].w, surface_grid[hit + 3u].w);
  var crossed = tag >= 1.0 && tag <= abs(bands.w);
  if (crossed) {
    let offset = blocks.x + (u32(tag) - 1u) * 3u * WATER_ROWS;
    crossed = bitcast<u32>(volume_store[offset + WATER_LOW].w) == frame;
  }
  var place = WaterSpot(0u, vec3f(0.0), vec3f(0.0));
  if (crossed) {
    place = waterSpot(blocks.x, tag, uv, view);
    // source: OURS, a ray that meets the ground first has crossed no water after it; the sea on the far side of the world lies behind every ray that looks down
    crossed = length(place.relative) < opaqueM;
  }
  if (!crossed) {
    if (immersed.x == 0.0) { return vec2f(0.0); }
    place = waterSpot(blocks.x, immersed.x, immersed.yz, view);
  }
  let first = place.first;
  let weights = place.weights;
  let relative = place.relative;
  var surfaceM = length(relative);
  let up = normalize(waterCornerRow(first, weights, WATER_HIGH).xyz);
  let below = !crossed || dot(frameRay, up) > 0.0;
  let location = waterCornerRow(first, weights, WATER_LOCATION);
  let sun = waterCornerRow(first, weights, WATER_SUN);
  let beam = waterCornerRow(first, weights, WATER_BEAM);
  let sky = waterCornerRow(first, weights, WATER_SKY);
  let loss = waterCornerRow(first, weights, WATER_EXTINCTION);
  let deep = waterCornerRow(first, weights, WATER_DEEP);
  let boundary = waterCornerRow(first, weights, WATER_BOUNDARY);
  let table = blocks.y + u32(volume_store[first + WATER_LOCATION].x);
  let footM = surfaceM / (compose_cfg.focalPx * max(abs(dot(frameRay, up)), 1.0 / compose_cfg.focalPx));
  let spectrum = waterCornerRow(first, weights, WATER_SPECTRUM);
  let grain = waterCornerRow(first, weights, WATER_GRAINS);
  var sea = Sea(vec2f(0.0), spectrum.x, 0.0);
  var anchors: WaterPatch;
  anchors.weights = weights;
  var atM = vec2f(0.0);
  var normal = up;
  let resolved = boundary.w > 0.0 && wave_filter(6.2831853 / boundary.w, footM) > 0.0;
  if (resolved) {
    let east = sea_row(table).xyz;
    let north = sea_row(table + 1u).xyz;
    var planeM = 0.0;
    for (var i = 0u; i < 3u; i++) {
      let vertex = first + i * WATER_ROWS;
      let loc = volume_store[vertex + WATER_LOCATION];
      let anchor = blocks.y + u32(loc.x);
      let delta = relative - waterRelative(vertex, view);
      anchors.tables[i] = anchor;
      anchors.eastM[i] = loc.y + dot(delta, sea_row(anchor).xyz);
      anchors.northM[i] = loc.z + dot(delta, sea_row(anchor + 1u).xyz);
      anchors.tilt[i] = volume_store[vertex + WATER_SUN].w;
      if (crossed) { planeM += weights[i] * sea_tilt(anchor, loc.yz, footM, anchors.tilt[i]).heightM; }
    }
    sea = wavePatch(anchors, atM, footM);
    if (crossed) {
      // source: Newton intersection with the height remaining above the interpolated triangle.
      let flatM = surfaceM;
      let along = vec2f(dot(frameRay, east), dot(frameRay, north));
      for (var i = 0u; i < 2u; i++) {
        let slope = dot(frameRay, up) - dot(along, sea.slope);
        if (slope == 0.0) { break; }
        let deltaM = (sea.heightM - planeM - (surfaceM - flatM) * dot(frameRay, up)) / slope;
        if (surfaceM + deltaM <= 0.0) { break; }
        surfaceM += deltaM;
        atM += along * deltaM;
        sea = wavePatch(anchors, atM, footM);
      }
    }
    normal = normalize(up - east * sea.slope.x - north * sea.slope.y);
  }
  let water = WaterAt(up, location.w, normal, sea.spread, normalize(sun.xyz), loss.w,
    beam.xyz * bands.xyz, beam.w, sky.xyz * bands.xyz, sky.w, water_loss(loss, waterCornerRow(first, weights, WATER_SPREAD),
    waterCornerRow(first, weights, WATER_RETURNED), waterCornerRow(first, weights, WATER_RETURNED_SPREAD)), deep.w, deep.xyz);
  let bottomM = surfaceM + location.w / water_below_cos(max(0.0, dot(-frameRay, up)), loss.w);
  let beginM = select(surfaceM, 0.0, below);
  // source: OURS, water reaches to what the ray meets; the bed read at the corners stands in only where nothing is met, for the ground between them lies deeper or higher
  var endM = select(select(bottomM, opaqueM, opaqueM < FAR_DEPTH_M), min(opaqueM, surfaceM), below);
  if (!crossed) {
    let down = -dot(frameRay, up);
    endM = opaqueM;
    if (down > 0.0 && opaqueM >= FAR_DEPTH_M) { endM = (location.w - immersed.w) / down; }
    if (endM >= FAR_DEPTH_M) { return vec2f(0.0); }
  }
  if (endM <= beginM) { return vec2f(0.0); }
  var lace = vec2f(water.foam, 0.0);
  if (bands.w > 0.0 && footM < 31.0 / 4.0 && water.foam > 0.0) {
    laceFirst = blocks.z;
    let highM = view.origin * view.metres;
    let lowM = fract(highM) + (view.residual + view.shift * view.back) * view.metres + relative;
    let baseM = vec3i(floor(highM));
    var plane = lowM.xy;
    var origin = baseM.xy;
    if (abs(up.x) > abs(up.z)) { plane = lowM.yz; origin = baseM.yz; }
    if (abs(up.y) > max(abs(up.x), abs(up.z))) { plane = lowM.zx; origin = baseM.zx; }
    lace = lace_local(origin, plane, water.foam, footM);
  }
  var bed = WaterBed(frameRay, endM - beginM, 1.0, vec2f(pixel) + 0.5);
  if (!below) { bed = waterBed(view, water, frameRay, surfaceM, endM - beginM); }
  waterPaths[slot] = WaterPath(water, -frameRay, surfaceM, beginM, boundary.x, boundary.y, below, crossed && below && surfaceM <= opaqueM,
    table, atM, anchors, grain, u32(spectrum.y), immersed.w, hit, resolved, lace, bed);
  airDisplace(slot, frame, endM);
  let skyward = water_sky_ray(water, -frameRay, below);
  // source: the air is marched after the water of the same stretch, so a mirror finds its sky ready and a window hands its share on
  if ((!below || (crossed && surfaceM <= opaqueM)) && dot(skyward, up) > 0.0) { airAsk = AirAsk(frame + 1u, skyward, surfaceM, !resolved, below); }
  return vec2f(beginM, endM);
}

fn waterUnderAir(frame: u32) -> bool {
  for (var i = 0u; i < CUSTOM_VOLS; i++) {
    let air = pic_customs[i];
    if ((pic_custom_open & (1u << i)) != 0u && air.hookId == WATER_AIR_HOOK && air.frame == frame) { return true; }
  }
  return false;
}

fn clr_focus_surface(slot: u32, atM: vec2f, footprintM: f32) -> vec3f {
  let sea = wavePatch(waterPaths[slot].anchors, atM, footprintM);
  return vec3f(sea.slope, sea.spread);
}

// source: Born and Wolf ray tubes, projected solar diameter and camera pixel set the footprint.
fn waterFocus(slot: u32, alongM: f32) -> f32 {
  let path = waterPaths[slot];
  let w = path.water;
  let high = dot(w.sun, w.up);
  if (!path.resolved || high <= 0.0 || water_leads(w) == 0.0) { return 1.0; }
  let east = sea_row(path.table).xyz;
  let north = sea_row(path.table + 1u).xyz;
  let sun = vec3f(dot(w.sun, east), dot(w.sun, north), high);
  let bentM = (alongM - path.surfaceM) * path.bed.perM;
  let depthM = select(-bentM * dot(path.bed.ray, w.up), path.eyeDepthM + alongM * dot(path.eye, w.up), path.below);
  if (depthM <= 0.0) { return 1.0; }
  let reachM = select(alongM - path.surfaceM, alongM, path.below && !path.exits) * path.bed.perM;
  let pointM = path.atM + reachM * vec2f(dot(path.bed.ray, east), dot(path.bed.ray, north));
  let footprintM = max(alongM / compose_cfg.focalPx, depthM * 2.0 * tan(path.radiusRad));
  return clr_wave_caustic(slot, pointM, depthM, sun, w.ior, footprintM);
}

fn waterGo(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let path = waterPaths[slot];
  let w = path.water;
  let frame = bitcast<u32>(prim_data[primOff + 1u].y);
  let distanceM = toM - path.cursorM;
  waterPaths[slot].cursorM = toM;
  let midM = path.cursorM + 0.5 * distanceM;
  let focus = waterFocus(slot, midM);
  var density = 1.0;
  if (path.grain.z > 0.0 && path.cursorM < 2.0 * path.grain.y * compose_cfg.focalPx) {
    let east = sea_row(path.table).xyz;
    let north = sea_row(path.table + 1u).xyz;
    let ray = vec3f(-dot(path.eye, east), -dot(path.eye, north), -dot(path.eye, w.up));
    let origin = vec3f(path.atM + vec2f(path.anchors.eastM.x, path.anchors.northM.x), path.grain.w) - select(path.surfaceM, 0.0, path.below && !path.exits) * ray;
    density += path.grain.z * clr_grain_excess(origin, ray, path.cursorM, toM, path.seed, path.grain.x, path.grain.y, compose_cfg.focalPx);
  }
  let interior = w.deep * water_down(w, path.iceTransmission, focus) * (density / CLR_PI);
  let entering = !path.below && path.cursorM == path.surfaceM;
  let leaving = path.below && path.exits && last;
  let skyward = dot(water_sky_ray(w, path.eye, path.below), w.up) > 0.0;
  let aired = (entering || leaving) && waterUnderAir(frame);
  var sky = vec3f(0.0);
  if (skyward && aired) { sky = airAnswer; }
  if (skyward && !aired) { sky = vec3f(compose_cfg.farR, compose_cfg.farG, compose_cfg.farB); }
  var seen: WaterSeen;
  if (path.below) {
    seen = water_column(w.loss, interior, path.cursorM, distanceM);
  } else {
    let downCos = water_below_cos(max(dot(w.up, w.sun), 0.0), w.ior);
    let there = path.bed.perM * (1.0 - dot(path.bed.ray, w.up) / downCos);
    seen = water_column(w.loss, interior / (w.ior * w.ior), (path.cursorM - path.surfaceM) * there, distanceM * there);
    if (entering) {
      seen = water_join(water_entry(w, path.eye, sky, path.radiusRad, path.lace), seen);
    }
  }
  if (leaving) {
    let handed = skyward && aired;
    let window = water_window(w, path.eye, select(sky, vec3f(0.0), handed), path.radiusRad, path.iceTransmission);
    seen = water_join(seen, WaterSeen(window, select(vec3f(0.0), water_window_share(w, path.eye), handed)));
  }
  if (last && !leaving && surface_grid[path.hit].x == toM && all(surface_grid[path.hit + 4u].xyz == vec3f(0.0))) {
    let bedFocus = waterFocus(slot, toM);
    let illumination = water_down(w, path.iceTransmission, bedFocus);
    var ratio = illumination / max(vec3f(1e-30), water_below_beam(w, 1.0));
    if (path.below) {
      let depthM = max(0.0, path.eyeDepthM + toM * dot(w.up, path.eye));
      let downM = depthM / water_below_cos(max(0.0, dot(w.sun, w.up)), w.ior);
      ratio *= exp(water_loss_depth(w.loss, toM) - water_loss_depth(w.loss, toM + downM));
    }
    var light = BedLight(surface_grid[path.hit + 2u].xyz, surface_grid[path.hit + 3u].xyz, true);
    if (!path.below) {
      let bent = waterBedLight(path);
      if (bent.found) { light = bent; }
    }
    seen = water_join(seen, WaterSeen(light.given + light.lit * ratio, vec3f(0.0)));
  }
  waterSteps++;
  return VolumePart(seen.light, seen.lets, 1u);
}
