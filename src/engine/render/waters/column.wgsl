// #import ./surface/shade.wgsl
// #import ./surface/waves.wgsl
// #import ./surface/tiles/rows.wgsl
// #import ./surface/corner.wgsl
// #import ./surface/plain.wgsl
// #import ./surface/found.wgsl

// source: ESTIMATE, a lobe of six degrees already takes in more sky than its clouds are wide
const EVEN_LOBE = 0.1;
// source: MEASURED on Earth's own sky over 15 places, steps of 2.5 times the length for a lobe of a quarter change the mirror's light by 1.8 % in the mean and 5.8 % at most, for 14 % fewer words
const LOBE_STRIDES = 6.0;
// source: OURS, a thousandth of the light of a bed is not seen
const BED_SEEN = 1e-3;
struct WaterPath {
  water: WaterAt,
  eye: vec3f,
  surfaceM: f32,
  cursorM: f32,
  radiusRad: f32,
  iceTransmission: f32,
  below: bool,
  exits: bool,
  along: vec3f,
  across: vec3f,
  atM: vec2f,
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
  waves: u32,
  thrown: f32,
}
struct WaterBed { ray: vec3f, lengthM: f32, perM: f32, atPx: vec2f }

var<private> waterPaths: array<WaterPath, CUSTOM_VOLS>;
var<private> waterSteps: u32;

fn waterBegin() { waterSteps = 0u; }
fn waterReading(reading: u32) -> u32 { return select(0u, waterSteps, reading == 2u); }
var<private> waveFirst: u32;
fn sea_row(row: u32) -> vec4f { return volume_store[row]; }
fn wave_row(row: u32) -> vec4f { return volume_store[waveFirst + row]; }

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
fn waterBed(view: PictureView, w: WaterAt, frameRay: vec3f, surfaceM: f32, straightM: f32, waveM: f32) -> WaterBed {
  let size = vec2f(f32(compose_cfg.width), f32(compose_cfg.height));
  let straightPx = 0.5 * size - vec2f(dot(view.right, frameRay), dot(view.down, frameRay)) * compose_cfg.focalPx / dot(view.back, frameRay);
  let ray = refract(frameRay, w.normal, 1.0 / w.ior);
  let sinks = -dot(ray, w.up);
  let straight = WaterBed(frameRay, straightM, 1.0, straightPx);
  // source: OURS, the steep face of a breaker bends even a level ray down to the bed
  let falls = -dot(frameRay, w.up);
  if (straightM <= 0.0 || sinks <= 0.0 || (falls <= 0.0 && (w.coast == 0.0 || sinks < 0.05))) { return straight; }
  let underM = select(straightM * max(falls, 1e-3), w.depthM + max(waveM, 0.0), falls < 0.02 && w.coast > 0.0);
  let start = frameRay * surfaceM;
  // source: the bed under the straight ray, met by the bent one after an eighth of the steps for each of its depths
  let stepM = 8.0 * underM / (sinks * f32(BED_STEPS));
  var openM = 0.0;
  var openPx = straightPx;
  var shutM = 0.0;
  var atM = stepM;
  for (var i = 0u; i < BED_STEPS + BED_REFINE; i++) {
    let place = waterBedAt(view, start + ray * atM, start, w.up);
    if (!place.wet && shutM == 0.0) { break; }
    if (place.wet && place.overM > 0.0) {
      openM = atM;
      openPx = place.atPx;
    } else {
      shutM = atM;
      i = max(i, BED_STEPS - 1u);
    }
    atM = select(atM + stepM, 0.5 * (openM + shutM), shutM > 0.0);
  }
  // source: OURS, a bed that the bent ray meets outside the picture lies as deep as the one straight behind the surface
  let lengthM = select(max(openM, underM / sinks), 0.5 * (openM + shutM), shutM > 0.0);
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
  var crossed = tag >= 1.0 && tag <= bands.w;
  if (crossed) {
    let offset = blocks.x + (u32(tag) - 1u) * 3u * WATER_ROWS;
    crossed = bitcast<u32>(volume_store[offset + WATER_LOW].w) == frame;
  }
  var place = WaterSpot(0u, vec3f(0.0), vec3f(0.0));
  if (crossed) {
    place = waterMet(blocks.x, tag, uv, view);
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
  let up = waterUp(first, weights);
  // source: OURS, past the horizon a ray meets the water from its far side, and an eye in the air is still in the air
  let below = !crossed || (immersed.x != 0.0 && dot(frameRay, up) > 0.0);
  var water = water_of(first, weights, up, bands.xyz);
  let boundary = waterCornerRow(first, weights, WATER_BOUNDARY);
  // source: cloud/ocean-2 render.rs surface, a pixel seen along the water is read at the mean of its two sides
  let footM = surfaceM / (compose_cfg.focalPx * sqrt(max(abs(dot(frameRay, up)), 1.0 / compose_cfg.focalPx)));
  let spectrum = waterCornerRow(first, weights, WATER_SPECTRUM);
  // source: OURS, the fall of the grains moves with the clock, and stands beside the corners, which do not
  let grain = vec4f(waterCornerRow(first, weights, WATER_GRAINS).xyz, volume_store[blocks.w].z);
  var found = WaterFound(surfaceM, up, spectrum.x, 0.0, vec2f(0.0), water.foam, water.fresh, 0.0, vec2f(water.foam, 0.0), boundary.w > 1.2 * footM, 0.0, false);
  if (crossed) {
    let rows = volume_store[blocks.w].x;
    if (rows >= 0.0) {
      let at = u32(rows) + WATER_FOUND_ROWS * (pixel.y * compose_cfg.width + pixel.x);
      found = water_found(volume_store[at], volume_store[at + 1u], up);
    } else {
      // source: even.wgsl, water with no wave as wide as a pixel is that of its corners
      found.plume = waterCornerRow(first, weights, WATER_FOAM).w;
      found.resolved = false;
    }
    surfaceM = found.surfaceM;
    if (surfaceM == 0.0) { return vec2f(0.0); }
  }
  waveFirst = blocks.z;
  if (below && found.resolved) { waterPlace(slot, blocks.y, first, weights); }
  water.normal = found.normal;
  water.spread = found.spread;
  water.foam = found.life;
  water.fresh = found.fresh;
  water.coast = found.coast;
  water.wet = select(1.0, found.atM.x, found.film);
  water.mirrors = select(1.0, found.atM.y, found.film);
  let bottomM = surfaceM + water.depthM / water_below_cos(max(0.0, dot(-frameRay, up)), water.ior);
  let beginM = select(surfaceM, 0.0, below);
  // source: OURS, water reaches to what the ray meets; the bed read at the corners stands in only where nothing is met, for the ground between them lies deeper or higher
  var endM = select(select(bottomM, opaqueM, opaqueM < FAR_DEPTH_M), min(opaqueM, surfaceM), below);
  if (!crossed) {
    let down = -dot(frameRay, up);
    endM = opaqueM;
    if (down > 0.0 && opaqueM >= FAR_DEPTH_M) { endM = (water.depthM - immersed.w) / down; }
    if (endM >= FAR_DEPTH_M) { return vec2f(0.0); }
  }
  // source: OURS, a film and the mist of a breaker have no water of their own depth behind them, only the sky
  if (found.film && opaqueM >= FAR_DEPTH_M) { endM = beginM + 0.01; }
  if (endM <= beginM) { return vec2f(0.0); }
  var bed = WaterBed(frameRay, endM - beginM, 1.0, vec2f(pixel) + 0.5);
  // source: OURS, water that lets none of its bed through needs no search for it
  if (!below && pic_most(exp(-water_loss_depth(water.loss, endM - beginM))) > BED_SEEN) { bed = waterBed(view, water, frameRay, surfaceM, endM - beginM, found.heightM); }
  // source: OURS, a level ray that no bed stops stays in the water of its wave, whatever the depth under the still sea
  if (!below && found.coast > 0.0 && !found.film && opaqueM >= FAR_DEPTH_M && bed.perM == 1.0) { bed.perM = 60.0 / (endM - beginM); }
  waterPaths[slot] = WaterPath(water, -frameRay, surfaceM, beginM, boundary.x, boundary.y, below, crossed && below && surfaceM <= opaqueM,
    seaPlaces[slot].along, seaPlaces[slot].across, select(found.atM, vec2f(9.0, 0.0), found.film), grain, u32(spectrum.y), immersed.w, hit, found.resolved, found.lace, found.plume, blocks.y + u32(volume_store[first + WATER_SPECTRUM].w), found.heightM, bed, blocks.z, 1.0);
  airDisplace(slot, frame, endM);
  var skyward = water_sky_ray(water, -frameRay, below);
  let steep = sqrt(0.5 * max(water.spread, 0.0));
  // source: OURS, the slopes of waves too fine for the pixel throw its ray about a lobe twice as wide as they are steep, and bend it by the third part of that from below; the sky is read as wide as the pixel and that lobe are
  let lobe = select(2.0, water.ior - 1.0, below) * steep;
  // source: OURS, the first ray of a pixel reads the mean light of the sky where the lobe is wide, and what comes after it marches
  let even = !below && lobe > EVEN_LOBE && pic_turn == 0u;
  waterPaths[slot].thrown = select(1.0, -1.0, even);
  // source: the air is marched after the water of the same stretch, so a mirror finds its sky ready and a window hands its share on
  if (!even && (!below || (crossed && surfaceM <= opaqueM)) && dot(skyward, up) > 0.0) {
    if (!below) {
      let draw = lattice_weather(pixel.x, pixel.y, 0u, 31u);
      // source: OURS, each round a step further, so that the rays of a pixel lie evenly in the lobe
      let thrown = water_thrown(water, -frameRay, fract(vec2f(f32(draw & 0xffffu), f32(draw >> 16u)) / 65536.0 + pic_plastic(pic_turn)));
      skyward = thrown.ray;
      waterPaths[slot].thrown = thrown.share;
    }
    let wideRad = 1.0 / compose_cfg.focalPx + lobe;
    airAsk = AirAsk(frame + 1u, skyward, surfaceM, wideRad, surfaceM / compose_cfg.focalPx, 1.0 + LOBE_STRIDES * wideRad, below);
  }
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
  let sea = sea_read(slot, atM, water_round_foot(footprintM), WAVE_SLOPES | WAVE_FINE);
  return vec3f(sea.slope, sea.spread);
}

// source: Born and Wolf ray tubes, projected solar diameter and camera pixel set the footprint.
fn waterFocus(slot: u32, alongM: f32) -> f32 {
  let path = waterPaths[slot];
  let w = path.water;
  let high = dot(w.sun, w.up);
  if (!path.resolved || high <= 0.0 || water_leads(w) == 0.0) { return 1.0; }
  let sun = vec3f(dot(w.sun, path.along), dot(w.sun, path.across), high);
  let bentM = (alongM - path.surfaceM) * path.bed.perM;
  let depthM = select(-bentM * dot(path.bed.ray, w.up), path.eyeDepthM + alongM * dot(path.eye, w.up), path.below);
  if (depthM <= 0.0) { return 1.0; }
  let reachM = select(alongM - path.surfaceM, alongM, path.below && !path.exits) * path.bed.perM;
  let pointM = path.atM + reachM * vec2f(dot(path.bed.ray, path.along), dot(path.bed.ray, path.across));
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
  waveFirst = path.waves;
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
    let ray = vec3f(-dot(path.eye, path.along), -dot(path.eye, path.across), -dot(path.eye, w.up));
    let origin = vec3f(path.atM + seaPlaces[slot].charts[0].local, path.grain.w) - select(path.surfaceM, 0.0, path.below && !path.exits) * ray;
    density += path.grain.z * clr_grain_excess(origin, ray, path.cursorM, toM, path.seed, path.grain.x, path.grain.y, compose_cfg.focalPx);
  }
  let interior = w.deep * water_down(w, path.iceTransmission, focus) * (density / CLR_PI);
  let entering = !path.below && path.cursorM == path.surfaceM;
  let leaving = path.below && path.exits && last;
  let skyward = dot(water_sky_ray(w, path.eye, path.below), w.up) > 0.0;
  let aired = (entering || leaving) && waterUnderAir(frame);
  let sky = f32(skyward) * select(vec3f(compose_cfg.farR, compose_cfg.farG, compose_cfg.farB), select(airAnswer * max(path.thrown, 0.0), w.sky / CLR_PI, path.thrown < 0.0), aired);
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
      let lip = f32(w.coast > 0.0) * smoothstep(2.6, 1.2, path.atM.x) * smoothstep(0.2, 0.8, path.atM.y);
      let thin = WaterSeen(mix(under.light, water_lip(w, path.eye, path.atM.x, path.atM.y, path.plume), lip), under.lets * (1.0 - lip));
      seen = water_join(water_entry(w, path.eye, sky, path.radiusRad, path.lace), thin);
      seen.light += waterCrest(path);
    }
  }
  if (leaving) {
    let handed = skyward && aired;
    let window = water_window(w, path.eye, select(sky, vec3f(0.0), handed), path.radiusRad, path.iceTransmission);
    seen = water_join(seen, WaterSeen(window, select(vec3f(0.0), water_window_share(w, path.eye), handed)));
  }
  // source: OURS, a level ray that the front of a breaker has bent down ends on a bed that stands lower in the picture
  let bentDown = w.coast > 0.0 && !path.below && surface_grid[path.hit].x <= 0.0 && dot(path.bed.ray, path.eye) > -0.9999;
  if (last && !leaving && (path.below || pic_most(seen.lets) > BED_SEEN) && (surface_grid[path.hit].x == toM || bentDown) && all(surface_grid[path.hit + 4u].xyz == vec3f(0.0))) {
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
      light.lit *= water_wet_ground(w, light.lit);
    }
    seen = water_join(seen, WaterSeen(light.given + light.lit * ratio, vec3f(0.0)));
  }
  waterSteps++;
  return VolumePart(seen.light, seen.lets, 1u);
}
