// #import ../../../../core/random/lattice.wgsl
// #import ../foam/froth.wgsl
// #import ../foam/store.wgsl
// #import ../foam/lace.wgsl
// #import ./waves.wgsl
// #import ./tiles/sheets.wgsl
// #import ./corner.wgsl
// #import ./found.wgsl
// #import ./search.wgsl
// #import ./shore/noise.wgsl
// #import ./shore/map.wgsl
// #import ./shore/surf.wgsl
// #import ./shore/near.wgsl
fn sea_row(row: u32) -> vec4f { return volume_store[row]; }
fn shore_row(row: u32) -> vec4f { return volume_store[row]; }
fn wave_row(row: u32) -> vec4f { return volume_store[find.waves + row]; }

// source: sea-maker/core foam.rs read, foam where the waves of this place fold and folded; what the pixel does not resolve of them has the mean cover, and the wash of a shore lies over both
fn waterFroth(slot: u32, atM: vec2f, footM: f32, foam: vec4f, torn: f32) -> Froth {
  let broken = sea_broken(slot, atM, footM);
  let level = froth_level(foam.x);
  let recent = broken.recent + torn * (0.35 + 0.65 * smoothstep(vec4f(0.0), vec4f(0.8), BROKE_RECENT_S));
  let older = broken.older + torn;
  let near = froth_of(recent, recent.xxyz, BROKE_RECENT_S, BROKE_RECENT_S.xxyz, level);
  let far = froth_of(older, vec4f(recent.w, older.xyz), BROKE_OLDER_S, vec4f(BROKE_RECENT_S.w, BROKE_OLDER_S.xyz), level);
  let resolved = smoothstep(0.1, 0.6, broken.drawn);
  let share = foam.x;
  return Froth(max(foam.y, mix(share, max(near.life, far.life), resolved)),
    max(foam.z, mix(0.3, max(near.fresh, far.fresh), resolved)),
    max(foam.y, mix(share, max(near.plume, far.plume), resolved)), 0.0);
}

const SEA_STEPS = 9u;
const SEA_HALVES = 4u;
// source: OURS, where a ray that has `rise` metres of height a metre of its way first goes under a wave, as metres along it from where it meets the mean sea; only the last few waves before that are looked at, each step a quarter of the main one
fn water_first_wave(way: vec2f, rise: f32, acrossM: f32, mostM: f32) -> f32 {
  let highM = 0.65 * seaPlaces[0].significantM;
  let spanM = min(min(2.0 * highM / max(-rise, 1e-6), mostM), 0.25 * f32(SEA_STEPS) * seaPlaces[0].peakM);
  let stepM = spanM / f32(SEA_STEPS);
  let foot = water_round_foot(max(acrossM, 0.25 * stepM));
  var openM = -spanM;
  var shutM = 0.0;
  var atM = 0.5 * stepM - spanM;
  var met = false;
  for (var i = 0u; i < SEA_STEPS + SEA_HALVES; i++) {
    if (sea_read(0u, way * atM, foot, WAVE_HEIGHTS).heightM < rise * atM) { openM = atM; } else {
      // source: OURS, a ray that begins under a wave has met it before the stretch that is looked at
      if (i == 0u) { return 0.0; }
      shutM = atM;
      met = true;
      i = max(i, SEA_STEPS - 1u);
    }
    atM = select(atM + stepM, 0.5 * (openM + shutM), met);
    if (atM >= 0.0) { break; }
  }
  return atM * f32(met);
}

fn water_with(a: Froth, b: Froth) -> Froth { return Froth(max(a.life, b.life), max(a.fresh, b.fresh), max(a.plume, b.plume), 0.0); }

const WATER_FILM_M = 0.002;
const SURF_STEPS = 12u;
const SURF_HALVES = 10u;
struct Surfed { alongM: f32, slope: vec3f }
const SURF_CALM = 0u;
const SURF_SEARCH = 1u;
const SURF_FACE = 2u;
// source: OURS, in the surf a front is narrower than any step that a pixel can pay for, but the map tells when each wave comes, so between two steps the ray is held against the crest that lies there; how far along the ray from the mean sea it first meets water, and the slope of the surf there by three places `apartM` from each other, with the foam of the first
// source: OURS, the surf is the largest law of the water and a compiler lays every call of it out again, so how far it calms the sea, the search and the slope ask it in one loop
fn water_surf(way: vec2f, rise: f32, acrossM: f32, nearestM: f32, farthestM: f32) -> Surfed {
  let apartM = max(2.0 * acrossM, 0.12);
  var o = Surfed(0.0, vec3f(0.0));
  var phase = SURF_CALM;
  var fromM = 0.0;
  var toM = 0.0;
  var stepM = 0.0;
  var foot = WaterFoot(vec2f(0.0), 0.0);
  var openM = 0.0;
  var shutM = 0.0;
  var before = 0.0;
  var next = 0.0;
  var begun = false;
  var step = 0u;
  var halves = 0u;
  var crested = false;
  var looks = 0u;
  var side = 0u;
  var middleM = 0.0;
  for (var i = 0u; i < 2u * SURF_STEPS + SURF_HALVES + 6u; i++) {
    var atM = 0.0;
    var halving = false;
    if (phase == SURF_SEARCH) {
      atM = 0.5 * (openM + shutM);
      halving = halves > 0u;
      if (!halving && !crested) {
        if (step == SURF_STEPS) {
          o.alongM = toM;
          phase = SURF_FACE;
        } else {
          step += u32(begun);
          before = next;
          next = shores_beat(fromM + stepM * f32(step));
          if (!begun) {
            begun = true;
            continue;
          }
        }
      }
      if (!halving && phase == SURF_SEARCH) {
        let endM = fromM + stepM * f32(step);
        let crestM = shores_crest(endM - stepM, endM, before, next);
        crested = !crested && crestM > openM && crestM < endM;
        atM = select(endM, crestM, crested);
      }
    }
    let faces = phase == SURF_FACE;
    let aside = nearShores[0].axes[side >> 1u] * f32(faces && side > 0u);
    if (faces) { atM = o.alongM; }
    shoreAside = aside * apartM;
    let surf = shores_here(atM, faces && side == 0u, halving || faces);
    if (phase == SURF_CALM) {
      sea_ashore(0u, surf.share, mix(1.0, surf.calm, surf.share), 0.3 * shoreLongestM);
      let highM = 1.6 * shoreHighM + 0.65 * seaPlaces[0].significantM;
      let reachM = min(highM / max(abs(rise), 1e-6), 2.0 * shoreLongestM);
      fromM = max(-reachM, nearestM);
      toM = min(reachM, farthestM);
      stepM = (toM - fromM) / f32(SURF_STEPS);
      foot = water_round_foot(max(acrossM, 0.25 * stepM));
      openM = fromM;
      shutM = fromM;
      phase = SURF_SEARCH;
      continue;
    }
    if (faces) {
      if (side == 0u) { middleM = surf.heightM; }
      o.slope += aside * (surf.heightM - middleM) / apartM;
      side++;
      if (side == 3u) { break; }
      continue;
    }
    let under = surf.heightM + sea_read(0u, way * atM, foot, WAVE_HEIGHTS).heightM >= rise * atM;
    if (under) { shutM = atM; } else { openM = atM; }
    looks++;
    if (halving) { halves--; } else if (under) { halves = SURF_HALVES; }
    let met = halving && halves == 0u;
    if (met || looks == 2u * SURF_STEPS + SURF_HALVES) {
      o.alongM = select(toM, 0.5 * (openM + shutM), met);
      phase = SURF_FACE;
    }
  }
  shoreAside = vec3f(0.0);
  return o;
}

fn water_find(pixel: vec2u) -> array<vec4f, 2> {
  let none = array<vec4f, 2>(vec4f(0.0), vec4f(0.0));
  let mark = water_marked(pixel);
  if (!mark.there) { return none; }
  let hit = 5u * (pixel.y * find.width + pixel.x);
  let view = views[find.view];
  let first = mark.spot.first;
  let weights = mark.spot.weights;
  let relative = mark.spot.relative;
  var surfaceM = mark.surfaceM;
  let frameRay = mark.frameRay;
  let up = mark.up;
  let below = dot(frameRay, up) > 0.0;
  let raisedM = waterCornerRow(first, weights, WATER_SUN).w;
  let groundM = hits[hit].x;
  let beam = waterCornerRow(first, weights, WATER_BEAM);
  let sky = waterCornerRow(first, weights, WATER_SKY);
  let boundary = waterCornerRow(first, weights, WATER_BOUNDARY);
  let spectrum = waterCornerRow(first, weights, WATER_SPECTRUM);
  // source: cloud/ocean-2 render.rs surface, a pixel seen along the water is read at the mean of its two sides
  let footM = surfaceM / (view.focalPx * sqrt(max(abs(dot(frameRay, up)), 1.0 / view.focalPx)));
  let resolved = boundary.w > 1.2 * footM;
  var sea = Sea(vec2f(0.0), spectrum.x, 0.0, 0.0, 0.0, vec2f(0.0));
  var along = vec3f(0.0);
  var across = vec3f(0.0);
  var atM = vec2f(0.0);
  var ashoreSlope = vec3f(0.0);
  var normal = up;
  if (resolved) {
    waterPlace(0u, find.tables, first, weights);
    along = seaPlaces[0].along;
    across = seaPlaces[0].across;
    let acrossM = surfaceM / view.focalPx;
    let flatRay = vec2f(dot(frameRay, along), dot(frameRay, across));
    let still = dot(frameRay, up);
    // source: cloud/ocean-2 render.rs light, no strip is taken longer than forty times its width
    var foot = WaterFoot(normalize(flatRay + vec2f(1e-9)) * acrossM / clamp(abs(still), 0.025, 1.0), acrossM);
    let flatM = surfaceM;
    shores_open(relative, up, frameRay, groundM);
    // source: OURS, a wave can hide what lies behind it only where the ray sinks more slowly than waves rise; the front of a breaker stands steeper than any ray
    if (!below && still < 0.0 && shoreCount == 0u && -still < 1.5 * sqrt(spectrum.x)) {
      surfaceM += water_first_wave(flatRay, still, acrossM, 0.95 * surfaceM);
    }
    if (shoreCount > 0u) {
      let surf = water_surf(flatRay, still, acrossM, 0.05 - flatM, select(1e9, groundM - flatM, groundM > 0.0));
      surfaceM += surf.alongM;
      ashoreSlope = surf.slope;
    }
    for (var i = 0u; i < 3u; i++) {
      let surfs = shoreCount > 0u;
      atM = flatRay * (surfaceM - flatM) - sea.leanM;
      sea = sea_read(0u, atM, foot, WAVE_SLOPES | WAVE_HEIGHTS | (u32(i == 2u || surfs) * WAVE_FINE));
      if (surfs) {
        atM = flatRay * (surfaceM - flatM) - sea.leanM;
        break;
      }
      // source: Newton intersection with the height remaining above the mean sea; OURS, where the water runs along the ray a whole step lands on another wave, so it is taken as if the ray sank as in still water
      let slope = select(still - dot(flatRay, sea.slope), still, (still - dot(flatRay, sea.slope)) * sign(still) < abs(still));
      let deltaM = (sea.heightM - (surfaceM - flatM) * still) / (slope - f32(slope == 0.0));
      surfaceM += select(0.0, deltaM, surfaceM + deltaM > 0.0);
      // source: cloud/ocean-2 render.rs light, the strip is as long as the face of the wave under it lets it be; OURS, never longer than on still water, for then the pixel above would see the same water
      foot.along = normalize(flatRay + vec2f(1e-9)) * acrossM / clamp(max(abs(still), abs(still - dot(flatRay, sea.slope))), 0.025, 1.0);
    }
    // source: cloud/ocean-2 render.rs one, slopes stand steeper where the water is drawn together
    sea.slope /= max(1.0 - sea.fold, 0.25);
    normal = normalize(up - along * sea.slope.x - across * sea.slope.y - ashoreSlope);
    // source: cloud/ocean-2 render.rs (water), a slope turned from the eye lies behind the one before it
    let facing = -dot(normal, frameRay);
    if (!below && facing < 0.02) { normal = normalize(normal - (0.02 - facing) * frameRay); }
  }
  // source: OURS, the mean foam of the surf that the corners tell gives way to the breakers themselves
  let foam = waterCornerRow(first, weights, WATER_FOAM) * vec4f(1.0, vec3f(1.0 - shoreShare));
  var froth = Froth(mix(beam.w, foam.x, shoreShare), sky.w * (1.0 - shoreShare), foam.w, 0.0);
  var lace = vec2f(beam.w, 0.0);
  if (find.lace > 0u && footM < 31.0 / 4.0 && max(max(foam.x, foam.y), shoreShare) > 0.0) {
    laceFirst = find.lace - 1u;
    let highM = view.origin * view.metres;
    let lowM = fract(highM) + (view.residual + view.shift * view.back) * view.metres + relative - shoreLean;
    let baseM = vec3i(floor(highM));
    var plane = lowM.xy;
    var origin = baseM.xy;
    if (abs(up.x) > abs(up.z)) { plane = lowM.yz; origin = baseM.yz; }
    if (abs(up.y) > max(abs(up.x), abs(up.z))) { plane = lowM.zx; origin = baseM.zx; }
    let place = lace_drawn_out(origin, plane, u32(volume_store[first + WATER_SPECTRUM].z));
    if (resolved) { froth = waterFroth(0u, atM, footM, foam, foam_torn(place.originM, place.x, footM)); }
    froth = water_with(froth, shoreFroth);
    lace = lace_local(place.originM, place.x, froth.life, footM);
  }
  froth = water_with(froth, shoreFroth);
  var foamed = vec3f(froth.life, froth.fresh, froth.plume);
  // source: OURS, the waves rise over the even sea that stood until they could be found; the slopes that are not there yet lie in the roughness as their squares do, so that the light the sea sends back is as wide all the way
  if (find.rise < 1.0) {
    surfaceM = mix(mark.surfaceM, surfaceM, find.rise);
    normal = normalize(mix(up, normal / max(dot(normal, up), 0.02), find.rise));
    ashoreSlope *= find.rise;
    sea.spread = mix(spectrum.x, sea.spread, find.rise * find.rise);
    sea.heightM *= find.rise;
    atM *= find.rise;
    foamed = mix(vec3f(beam.w, sky.w, waterCornerRow(first, weights, WATER_FOAM).w), foamed, find.rise);
    lace = mix(vec2f(beam.w, 0.0), lace, find.rise);
    shoreShine *= find.rise;
  }
  if (raisedM > 0.0 && groundM > 0.0 && (shoreCount == 0u || surfaceM > groundM - WATER_FILM_M)) {
    if (shoreShine < 0.04 || !resolved) { return none; }
    // source: OURS, sand that a wash has left keeps a film for some seconds, a mirror at first and rougher as it sinks in
    surfaceM = groundM - WATER_FILM_M;
    normal = normalize(up - ashoreSlope);
    sea.spread = 0.06 * (1.0 - shoreShine) * (1.0 - shoreShine);
    sea.heightM = 0.0;
  }
  let found = WaterFound(surfaceM, normal, sea.spread, sea.heightM, atM, foamed.x, foamed.y, foamed.z, lace, resolved);
  return array<vec4f, 2>(water_found_first(found, up), water_found_second(found));
}

@compute @workgroup_size(8, 8) fn findWater(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= find.width || id.y >= find.rowCount) { return; }
  let pixel = vec2u(id.x, find.rowStart + id.y);
  water_tell(pixel, water_find(pixel));
}
