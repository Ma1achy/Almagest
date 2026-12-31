// #import ./surface/shade.wgsl
// #import ./surface/waves.wgsl
// #import ./surface/ripples.wgsl

struct WaterPatch {
  tables: vec3u,
  eastM: vec3f,
  northM: vec3f,
  tilt: vec3f,
  weights: vec3f,
}

fn wavePatch(anchors: WaterPatch, shiftM: vec2f, foot: WaterFoot) -> Sea {
  var sea = Sea(vec2f(0.0), 0.0, 0.0, 0.0, 0.0, vec2f(0.0));
  for (var i = 0u; i < 3u; i++) {
    let atM = vec2f(anchors.eastM[i], anchors.northM[i]) + shiftM;
    let s = sea_tilt(anchors.tables[i], atM, foot, anchors.tilt[i]);
    sea.heightM += anchors.weights[i] * s.heightM;
    sea.slope += anchors.weights[i] * s.slope;
    sea.spread += anchors.weights[i] * s.spread;
    sea.fold += anchors.weights[i] * s.fold;
    sea.folded += anchors.weights[i] * s.folded;
    sea.leanM += anchors.weights[i] * s.leanM;
  }
  return sea;
}

// source: OURS, corners on one chart read the short waves once at the mean of their strengths; charts that meet share them as the patches of one chart do
fn waterRipples(anchors: WaterPatch, shiftM: vec2f, foot: WaterFoot, long: Sea) -> Sea {
  var sea = long;
  var all = 0.0;
  var slope = vec2f(0.0);
  var spread = 0.0;
  for (var i = 0u; i < 3u; i++) {
    let place = sea_row(anchors.tables[i] + RIPPLE_PLACE);
    var share = 0.0;
    var strengths = vec3f(0.0);
    var told = false;
    for (var j = 0u; j < 3u; j++) {
      if (sea_row(anchors.tables[j] + RIPPLE_PLACE).w != place.w) { continue; }
      if (j < i) { told = true; break; }
      let much = anchors.weights[j] * anchors.tilt[j];
      share += anchors.weights[j];
      strengths += much * sea_row(anchors.tables[j] + RIPPLE_STRENGTH).xyz;
    }
    if (told || share <= 0.0) { continue; }
    strengths /= share;
    let atM = place.xy + vec2f(anchors.eastM[i], anchors.northM[i]) + shiftM;
    let r = ripple_sum(u32(place.w), place.z, atM, strengths, foot, long.fold, long.folded);
    slope += share * r.slope;
    spread += share * share * r.spread;
    for (var k = 0u; k < RIPPLE_BANDS; k++) { sea.spread -= share * strengths[k] * strengths[k] * ripple_band(k).variance; }
    all += share * share;
  }
  sea.slope += slope / sqrt(all);
  sea.spread = max(sea.spread, 0.0) + spread / all;
  return sea;
}

// source: sea-maker/core foam.rs read, foam where the waves of this place fold and folded; what the pixel does not resolve of them has the mean cover, and the wash of a shore lies over both
fn waterFroth(anchors: WaterPatch, shiftM: vec2f, foot: WaterFoot, foam: vec4f, torn: f32) -> Froth {
  var recent = vec4f(0.0);
  var older = vec4f(0.0);
  var drawn = 0.0;
  for (var i = 0u; i < 3u; i++) {
    let broken = sea_broken(anchors.tables[i], vec2f(anchors.eastM[i], anchors.northM[i]) + shiftM, foot);
    recent += anchors.weights[i] * broken.recent;
    older += anchors.weights[i] * broken.older;
    drawn += anchors.weights[i] * broken.drawn;
  }
  let level = froth_level(foam.x);
  recent += torn * (0.35 + 0.65 * smoothstep(vec4f(0.0), vec4f(0.8), BROKE_RECENT_S));
  older += torn;
  let near = froth_of(recent, recent.xxyz, BROKE_RECENT_S, BROKE_RECENT_S.xxyz, level);
  let far = froth_of(older, vec4f(recent.w, older.xyz), BROKE_OLDER_S, vec4f(BROKE_RECENT_S.w, BROKE_OLDER_S.xyz), level);
  let resolved = smoothstep(0.1, 0.6, drawn);
  let share = foam.x;
  return Froth(max(foam.y, mix(share, max(near.life, far.life), resolved)),
    max(foam.z, mix(0.3, max(near.fresh, far.fresh), resolved)),
    max(foam.y, mix(share, max(near.plume, far.plume), resolved)), 0.0);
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
  plume: f32,
  bubbles: u32,
  heightM: f32,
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
  return (apart(high, low, view.origin, view.residual, view.spare) - view.shift * view.back) * view.metres;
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
  if (straightM <= 0.0 || sinks <= 0.0 || dot(frameRay, w.up) >= 0.0) { return straight; }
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
  // source: OURS, a bed that the bent ray meets outside the picture lies as deep as the one straight behind the surface
  let lengthM = select(max(openM, straightM * -dot(frameRay, w.up) / sinks), 0.5 * (openM + shutM), shutM > 0.0);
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
  // source: OURS, past the horizon a ray meets the water from its far side, and an eye in the air is still in the air
  let below = !crossed || (immersed.x != 0.0 && dot(frameRay, up) > 0.0);
  let location = waterCornerRow(first, weights, WATER_LOCATION);
  let sun = waterCornerRow(first, weights, WATER_SUN);
  let beam = waterCornerRow(first, weights, WATER_BEAM);
  let sky = waterCornerRow(first, weights, WATER_SKY);
  let loss = waterCornerRow(first, weights, WATER_EXTINCTION);
  let deep = waterCornerRow(first, weights, WATER_DEEP);
  let boundary = waterCornerRow(first, weights, WATER_BOUNDARY);
  let table = blocks.y + u32(volume_store[first + WATER_LOCATION].x);
  // source: cloud/ocean-2 render.rs surface, a pixel seen along the water is read at the mean of its two sides
  let footM = surfaceM / (compose_cfg.focalPx * sqrt(max(abs(dot(frameRay, up)), 1.0 / compose_cfg.focalPx)));
  let spectrum = waterCornerRow(first, weights, WATER_SPECTRUM);
  let grain = waterCornerRow(first, weights, WATER_GRAINS);
  var sea = Sea(vec2f(0.0), spectrum.x, 0.0, 0.0, 0.0, vec2f(0.0));
  var anchors: WaterPatch;
  anchors.weights = weights;
  var atM = vec2f(0.0);
  var normal = up;
  var foot = water_round_foot(footM);
  rippleFirst = blocks.z;
  let resolved = boundary.w > 0.0 && wave_filter(6.2831853 / boundary.w, footM) > 0.0;
  if (resolved) {
    let east = sea_row(table).xyz;
    let north = sea_row(table + 1u).xyz;
    // source: cloud/ocean-2 render.rs light, no strip is taken longer than forty times its width
    let acrossM = surfaceM / compose_cfg.focalPx;
    let flatRay = vec2f(dot(frameRay, east), dot(frameRay, north));
    foot = WaterFoot(normalize(flatRay + vec2f(1e-9)) * acrossM / clamp(abs(dot(frameRay, up)), 0.025, 1.0), acrossM);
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
      if (crossed) { planeM += weights[i] * sea_tilt(anchor, loc.yz, foot, anchors.tilt[i]).heightM; }
    }
    sea = wavePatch(anchors, atM, foot);
    let along = vec2f(dot(frameRay, east), dot(frameRay, north));
    let still = dot(frameRay, up);
    let flatM = surfaceM;
    for (var i = 0u; i < 2u; i++) {
      if (crossed) {
        // source: Newton intersection with the height remaining above the interpolated triangle; OURS, where the water runs along the ray a whole step lands on another wave, so it is taken as if the ray sank as in still water
        let slope = select(still - dot(along, sea.slope), still, (still - dot(along, sea.slope)) * sign(still) < abs(still));
        if (slope == 0.0) { break; }
        let deltaM = (sea.heightM - planeM - (surfaceM - flatM) * still) / slope;
        if (surfaceM + deltaM <= 0.0) { break; }
        surfaceM += deltaM;
      }
      // source: cloud/ocean-2 render.rs light, the strip is as long as the face of the wave under it lets it be
      foot.along = normalize(flatRay + vec2f(1e-9)) * acrossM / clamp(abs(still - dot(along, sea.slope)), 0.025, 1.0);
      atM = along * (surfaceM - flatM) - sea.leanM;
      sea = wavePatch(anchors, atM, foot);
    }
    sea = waterRipples(anchors, atM, foot, sea);
    // source: cloud/ocean-2 render.rs one, slopes stand steeper where the water is drawn together
    sea.slope /= max(1.0 - sea.fold, 0.25);
    normal = normalize(up - east * sea.slope.x - north * sea.slope.y);
    // source: cloud/ocean-2 render.rs (water), a slope turned from the eye lies behind the one before it
    let facing = -dot(normal, frameRay);
    if (!below && facing < 0.02) { normal = normalize(normal - (0.02 - facing) * frameRay); }
  }
  var water = WaterAt(up, location.w, normal, sea.spread, normalize(sun.xyz), loss.w,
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
  let foam = waterCornerRow(first, weights, WATER_FOAM);
  var froth = Froth(water.foam, water.fresh, foam.w, 0.0);
  var lace = vec2f(water.foam, 0.0);
  if (bands.w > 0.0 && footM < 31.0 / 4.0 && max(foam.x, foam.y) > 0.0) {
    laceFirst = blocks.w;
    let highM = view.origin * view.metres;
    let lowM = fract(highM) + (view.residual + view.shift * view.back) * view.metres + relative;
    let baseM = vec3i(floor(highM));
    var plane = lowM.xy;
    var origin = baseM.xy;
    if (abs(up.x) > abs(up.z)) { plane = lowM.yz; origin = baseM.yz; }
    if (abs(up.y) > max(abs(up.x), abs(up.z))) { plane = lowM.zx; origin = baseM.zx; }
    let place = lace_drawn_out(origin, plane, u32(volume_store[first + WATER_SPECTRUM].z));
    if (resolved) { froth = waterFroth(anchors, atM, foot, foam, foam_torn(place.originM, place.x, footM)); }
    lace = lace_local(place.originM, place.x, froth.life, footM);
  }
  water.foam = froth.life;
  water.fresh = froth.fresh;
  var bed = WaterBed(frameRay, endM - beginM, 1.0, vec2f(pixel) + 0.5);
  if (!below) { bed = waterBed(view, water, frameRay, surfaceM, endM - beginM); }
  waterPaths[slot] = WaterPath(water, -frameRay, surfaceM, beginM, boundary.x, boundary.y, below, crossed && below && surfaceM <= opaqueM,
    table, atM, anchors, grain, u32(spectrum.y), immersed.w, hit, resolved, lace, froth.plume, blocks.y + u32(volume_store[first + WATER_SPECTRUM].w), sea.heightM, bed);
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
  let path = waterPaths[slot];
  let foot = water_round_foot(footprintM);
  let sea = waterRipples(path.anchors, atM, foot, wavePatch(path.anchors, atM, foot));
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

// source: makers/land/waters/light/bubbles.ts, its rows from `start` on, then what the water turns aside (1/m) and the height of its waves (m)
fn sea_bubbles(start: u32, share: f32, depthM: f32) -> vec4f {
  let much = clamp(share, 0.0, 0.9999);
  let row = much * min(1.0, depthM / (0.4 + 1.4 * much)) * f32(BUBBLE_ROWS - 1u);
  let i = u32(row);
  return mix(sea_row(start + i), sea_row(start + i + 1u), row - f32(i));
}

// source: cloud/ocean-2 render.rs wet, the star through the thin top of a wave that stands between it and the eye
fn waterCrest(path: WaterPath) -> vec3f {
  let w = path.water;
  let turned = sea_row(path.bubbles + BUBBLE_ROWS);
  let waveM = turned.w;
  let eyeFlat = path.eye - w.up * dot(path.eye, w.up);
  let sunFlat = w.sun - w.up * dot(w.sun, w.up);
  let back = max(-dot(sunFlat, eyeFlat), 0.0);
  if (waveM <= 0.2 || back <= 0.0 || path.surfaceM >= 900.0 || dot(w.sun, w.up) <= 0.0) { return vec3f(0.0); }
  let toEye = dot(w.normal, normalize(eyeFlat)) / max(dot(w.normal, w.up), 0.05);
  let top = path.heightM / waveM;
  let thickM = waveM * clamp(0.9 - 0.8 * top, 0.12, 2.0);
  let much = 0.45 * min(thickM, 2.5) * clamp(0.25 + 1.8 * toEye, 0.0, 1.0) * smoothstep(-0.2, 0.7, top) * back;
  let toward = min(0.55 + 0.42 * back, 0.99);
  let sent = 0.62 * phase_hg(toward, 0.90) + 0.34 * phase_hg(toward, 0.55) + 0.04 * INV_FOUR_PI;
  return w.beam * (turned.xyz + 0.35 * path.plume * path.plume) * exp(-water_loss_depth(w.loss, 2.2 * thickM)) * sent * much
    * (1.0 - clamp(path.lace.x, 0.0, 1.0)) * water_leads(w);
}

fn waterGo(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let path = waterPaths[slot];
  let w = path.water;
  let frame = bitcast<u32>(prim_data[primOff + 1u].y);
  let distanceM = toM - path.cursorM;
  waterPaths[slot].cursorM = toM;
  let midM = path.cursorM + 0.5 * distanceM;
  // source: cloud/ocean-2 views.rs nets, the net of light is drawn on a bed and by an eye in the water; from above its many knots along one ray are their mean
  var focus = 1.0;
  if (path.below) { focus = waterFocus(slot, midM); }
  var density = 1.0;
  // source: OURS, from above the water its waves break up the light of single grains
  if (path.below && path.grain.z > 0.0 && path.cursorM < 2.0 * path.grain.y * compose_cfg.focalPx) {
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
    seen = water_column(w.loss, interior, (path.cursorM - path.surfaceM) * there, distanceM * there);
    if (entering) {
      // source: cloud/ocean-2 render.rs wet, 0.48 of the plume at its fullest
      let bubbles = sea_bubbles(path.bubbles, 0.48 * path.plume, w.depthM);
      let under = water_join(water_bubbles(bubbles, water_down(w, path.iceTransmission, 1.0)), seen);
      seen = water_join(water_entry(w, path.eye, sky, path.radiusRad, path.lace), under);
      seen.light += waterCrest(path);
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
