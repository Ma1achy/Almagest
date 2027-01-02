// #import ../../../../core/random/lattice.wgsl
// #import ../foam/froth.wgsl
// #import ../foam/store.wgsl
// #import ../foam/lace.wgsl
// #import ./waves.wgsl
// #import ./tiles/sheets.wgsl
// #import ./corner.wgsl
// #import ./found.wgsl
// #import ./search.wgsl
// #import ./turns.wgsl
// #import ./shore/noise.wgsl
// #import ./shore/look.wgsl
// #import ./shore/net.wgsl
// #import ./shore/map.wgsl
// #import ./shore/known.wgsl
// #import ./shore/surf.wgsl
// #import ./shore/near.wgsl
// #import ./stood.wgsl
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

var<private> seaSlid: vec2f;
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
    if (sea_read(0u, seaSlid + way * atM, foot, WAVE_HEIGHTS).heightM < rise * atM) { openM = atM; } else {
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
const SURF_STEPS = 16u;
// source: OURS, ESTIMATE, a step goes on for six tenths of a wave, and where no wave comes no further than this many of the even steps
const SURF_STRIDE = 4.0;
const SURF_WAVES = 0.6;
const SURF_MEETS = 4u;
// source: OURS, MEASURED against steps of 6 mm: a front changes its shape along its crest, so a ray that runs along it meets another front than the one it was told of; each metre along the crest counts as this many towards it
const SURF_LEANS = 0.6;
// source: OURS, ESTIMATE, water without a front rises no steeper than this towards a ray
const SURF_RISES = 0.5;
const SURF_LATE = 20.0;
// source: OURS, MEASURED in march.test.ts: a ray low along the crests needs up to 220 looks, one towards a beach some 20
const SURF_LOOKS = 256u;
const SURF_CALM = 0u;
const SURF_BEGIN = 1u;
const SURF_SEARCH = 2u;
const SURF_SOLVE = 3u;
const SURF_FACE = 4u;
struct Surfed { alongM: f32, facing: vec3f, sea: Sea }
// source: OURS, in the surf a front is narrower than any step that a pixel can pay for, but the map tells when each wave comes, so between two steps the ray is held against the crest that lies there; how far along the ray from the mean sea it first meets water, and how that faces.
fn water_surf(way: vec2f, rise: f32, acrossM: f32, nearestM: f32, farthestM: f32, ray: vec3f) -> Surfed {
  let highM = 1.6 * shoreHighM + 0.65 * seaPlaces[0].significantM;
  let spanM = highM / max(abs(rise), 1e-6);
  let beginM = max(max(select(-spanM, nearestM, shoreBaseM > 0.0), nearestM), shoreFromM);
  let fromM = select(beginM, stoodM, stoodLooks > 0u);
  let toM = min(min(select(spanM, 0.0, shoreBaseM > 0.0), farthestM), shoreToM);
  // source: OURS, a ray that no crest has met over the squares goes on to the open sea beyond them, or over the mean sea to the sky
  let past = select(select(0.0, toM, shoreToM > 0.0), 1e9, shoreBaseM > 0.0);
  // source: OURS, steps grow with their way from the eye, for a crest near by is passed sooner than one far off
  let eyeM = nearestM - 0.45;
  let ratio = pow(max((toM - eyeM) / (beginM - eyeM), 1.0), 1.0 / f32(SURF_STEPS));
  // source: OURS, a pixel is as wide at a breaker as the breaker is far, and not as at the still sea behind it, which a level ray meets only at the horizon
  let flatM = 0.05 - nearestM;
  let wideRad = acrossM / flatM;
  let near = nearShores[0];
  let runs = near.axes[0] * near.map.way.x + near.axes[1] * near.map.way.y;
  let crest = cross(shoreUp, runs);
  var o = Surfed(past, shoreUp, Sea(vec2f(0.0), 0.0, 0.0, 0.0, 0.0, vec2f(0.0)));
  var closing = 1.0;
  var perM = 1e6;
  var phase = SURF_CALM;
  var openM = fromM;
  var shutM = fromM;
  var openOff = 1.0;
  var shutOff = -1.0;
  var before = 0.0;
  var next = 0.0;
  var step = 0u;
  var endM = fromM;
  var startM = fromM;
  var meets = 0u;
  var looks = stoodLooks;
  var clearM = 0.0;
  var thickPerM = 0.0;
  var deepWas = -1.0;
  // source: OURS, how far the shore calms the sea is asked where the ray is, for one that runs nearly level meets the still sea hundreds of metres behind the breaker
  var calms = vec2f(0.0, 1.0);
  var swellFromM = fromM - 1.0;
  var swellToM = fromM;
  var swellFrom = 0.0;
  var swellTo = 0.0;
  var splitM = 0.0;
  var strode = false;
  var readM = 0.0;
  var readOff = 0.0;
  var nearing = 0.0;
  var side = 0u;
  var apartM = 0.12;
  var here: Ashore;
  var draws = vec2f(0.0);
  var slope = vec2f(0.0);
  for (var i = 0u; i < SURF_LOOKS + 6u; i++) {
    let meeting = phase == SURF_SEARCH && meets > 0u;
    let faces = phase == SURF_FACE;
    var atM = fromM;
    var counts = phase == SURF_BEGIN;
    if (phase == SURF_SEARCH && !meeting && looks > stoodLooks && openM >= endM - 1e-3) {
      if (step == SURF_STEPS || endM >= toM - 1e-3) {
        if (past > 1e8 || (past == 0.0 && shoreToM <= 0.0)) { break; }
        phase = SURF_SOLVE;
        continue;
      }
      step++;
      before = next;
      startM = endM;
      let evenM = (startM - eyeM) * (ratio - 1.0);
      let strideM = SURF_WAVES / max(perM, 1e-6);
      endM = min(startM + clamp(strideM, evenM, SURF_STRIDE * evenM), toM);
      counts = true;
    }
    if (counts) {
      next = shores_beat(endM);
      // source: OURS, how many waves come to a metre of the ray, by the last step; before the first one a step is even
      if (step > 0u) { perM = abs(next - before) / max(endM - startM, 1e-3); }
    }
    if (meeting) { atM = mix(openM, shutM, clamp(openOff / (openOff - shutOff), 0.08, 0.92)); } else if (phase == SURF_SEARCH) {
      let crestM = shores_crest(startM, endM, before, next);
      // source: OURS, before a front the ray goes on no further than the front is away, for its lip and the hollow behind that are narrower than any step
      atM = select(min(select(endM, crestM, crestM > openM + 1e-3 && crestM < endM), openM + clearM), fromM, looks == stoodLooks);
    }
    let solves = phase == SURF_SOLVE;
    if (faces || solves) { atM = o.alongM; }
    shoreFootM = wideRad * (flatM + atM);
    // source: OURS, while a ray looks for the surf only the swells count that are long against the metre, or the fortieth of the way from the eye, between two places where they are asked, so that they run on straight between those; where it has met water all waves are read, and the place is solved with them
    let knots = phase == SURF_BEGIN || (phase == SURF_SEARCH && atM > swellToM);
    let evenM = max(1.0, 0.025 * (atM - eyeM));
    // source: OURS, a stride can be longer than the swell runs on straight, and the shore calms it by how it lay where the stride began, so where a ray went under within one the swell is asked at each place between
    let splits = meeting && (strode || swellToM - swellFromM > 1.5 * evenM);
    if (knots || solves || splits) {
      let fromHere = mix(swellFrom, swellTo, (openM - swellFromM) / (swellToM - swellFromM));
      let askM = select(select(max(atM, openM + evenM), fromM, phase == SURF_BEGIN), atM, solves || splits);
      let strip = WaterFoot(normalize(way + vec2f(1e-9)) * shoreFootM / clamp(abs(rise), 0.025, 1.0), shoreFootM);
      let longFoot = water_round_foot(max(shoreFootM, 3.0 * evenM));
      sea_ashore(0u, calms.x, calms.y, 0.3 * shoreLongestM);
      let sea = sea_read(0u, seaSlid + way * askM, WaterFoot(select(longFoot.along, strip.along, solves), select(longFoot.acrossM, strip.acrossM, solves)), select(WAVE_HEIGHTS, WAVE_SLOPES | WAVE_HEIGHTS | WAVE_FINE, solves));
      if (splits) { splitM = sea.heightM; } else {
        swellFrom = select(fromHere, sea.heightM, solves);
        swellFromM = select(openM - f32(phase == SURF_BEGIN), atM - 1.0, solves);
        swellToM = askM;
        swellTo = sea.heightM;
      }
      if (solves) { o.sea = sea; }
    }
    if (phase == SURF_BEGIN) {
      phase = SURF_SEARCH;
      continue;
    }
    shoreRayM = select(shoreBaseM + shore_climb(rise, atM) - select(mix(swellFrom, swellTo, (atM - swellFromM) / (swellToM - swellFromM)), splitM, splits), 1e9, phase == SURF_CALM);
    shoreSeeks = phase == SURF_SEARCH;
    if (faces && side == 0u) { apartM = max(1.5 * shoreFootM, 0.04); }
    shoreAside = apartM * (crest * f32(side == 1u) + runs * f32(side == 2u));
    let surf = shores_here(atM, faces && side == 0u, faces || solves || meeting);
    if (!faces || side == 0u) { calms = vec2f(surf.share, mix(1.0, surf.calm, surf.share)); }
    if (phase == SURF_CALM) {
      phase = SURF_BEGIN;
      if (toM <= fromM) {
        if (past == 0.0 || past > 1e8) { break; }
        phase = SURF_SOLVE;
      }
      continue;
    }
    if (faces) {
      if (side == 0u) { here = surf; }
      if (side > 0u) {
        let k = side & 1u;
        slope[k] = surf.heightM - here.heightM;
        draws[k] = select(dot(here.facing, runs) * f32(k == 0u), clamp((surf.awayM - here.awayM) / apartM, -1.2, 1.2), surf.front > 0.5 && surf.awayM < 1e8);
      }
      side++;
      if (side == 3u) { break; }
      continue;
    }
    // source: OURS, the water of a wave's back can be nearer than its front, and the last move goes to the nearer of the two
    let off = select(1.0, -1.0, surf.under) * min(abs(shoreRayM - surf.heightM), select(1e9, abs(surf.awayM), surf.front > 0.0 && surf.awayM < 1e8));
    if (solves) {
      // source: OURS, the short waves move the place by their own height over how fast the ray closes in on the water there; where only the mist of a breaker hides it, no water has been met that could be closer
      if (mistClear >= 0.03) { o.alongM += clamp(off / closing, -0.3, 0.3); }
      phase = SURF_FACE;
      continue;
    }
    looks++;
    if (meeting || surf.under) {
      // source: OURS, how fast the water nears by the two last readings, for an end that closes in can be old
      if (meeting && abs(atM - readM) > 1e-4) { nearing = (readOff - off) / (atM - readM); }
      readM = atM;
      readOff = off;
      if (surf.under) {
        shutM = atM;
        shutOff = min(off, -1e-4);
        if (splits) {
          swellTo = splitM;
          swellToM = atM;
        }
      } else {
        openM = atM;
        openOff = max(off, 1e-4);
        if (splits) {
          swellFrom = splitM;
          swellFromM = atM;
        }
      }
      if (!meeting) { strode = shutM - openM > 1.0; }
      meets = select(SURF_MEETS, meets - 1u, meeting);
    }
    if (!meeting && surf.mistPerM + thickPerM > 0.0) {
      let hidden = mistClear * (1.0 - exp(-min(0.5 * (surf.mistPerM + thickPerM) * (atM - openM), 1.6)));
      if (mistClear == 1.0) { mistAtM = atM; }
      // source: OURS, ESTIMATE, a drop deep in the heap sees less light than one at its rim
      mistLight += hidden * (1.0 - 0.6 * smoothstep(-0.9, 0.9, mix(deepWas, surf.deepShare, 0.7)));
      mistClear -= hidden;
      // source: OURS, only the outer half of a heap tells which way it faces
      mistFacing += hidden * surf.facing * smoothstep(0.4, -0.4, surf.deepShare);
    }
    let hides = mistClear < 0.03;
    let met = meeting && meets == 0u;
    if (met || hides || looks >= SURF_LOOKS) {
      // source: OURS, a sinking ray that has spent its looks before a front has as good as met it; one that climbs skims over its top
      let spent = select(atM, past, rise > 0.0 && clearM > 0.25 * shoreHighM);
      o.alongM = select(select(spent, atM, hides), mix(openM, shutM, openOff / (openOff - shutOff)), met);
      if (o.alongM > 1e8 || (o.alongM == 0.0 && shoreToM <= 0.0)) { break; }
      closing = select(max(abs(rise), 0.3), max(nearing, 0.3), met);
      phase = SURF_SOLVE;
      continue;
    }
    if (meeting || surf.under) { continue; }
    if (looks - stoodLooks >= stretchLooks) {
      stoodM = atM;
      stoodLooks = looks;
      stoodWaits = true;
      break;
    }
    thickPerM = surf.mistPerM;
    deepWas = select(-1.0, surf.deepShare, surf.mistPerM > 0.0);
    openM = atM;
    openOff = max(off, 1e-4);
    // source: OURS, a ray that has used up half its looks goes on in longer steps, for a coarse answer is nearer to the truth than a hole
    let late = SURF_LATE * smoothstep(0.5, 1.0, f32(looks) / f32(SURF_LOOKS));
    let leastM = (0.015 * shoreHighM + 0.002 * (atM - eyeM)) * (1.0 + late);
    // source: OURS, MEASURED on a landed wave: a least step longer than this leaps through clots and rims in one row of pixels and not in the next, which combs them into level lines
    clearM = max(mix(0.3, 1.0, smoothstep(12.0, 90.0, flatM + atM)) * leastM, 0.85 * select(surf.frontM + 0.3 * shoreHighM, min(surf.stepM / (1.0 + SURF_LEANS * abs(dot(ray, crest))), SHORE_FACE * shoreHighM), surf.frontM <= 0.0));
    // source: OURS, how far a front is says nothing of the water behind it and at its foot, which a low ray meets first; it may pass over what stands some pixels above it, on a back as round as two heights of the sea
    let overM = shoreRayM - surf.heightM;
    if (overM > 0.0) { clearM = min(clearM, max(overM / (SURF_RISES + abs(rise)), 12.0 * sqrt(shoreFootM * shoreHighM))); }
  }
  shoreAside = vec3f(0.0);
  shoreRayM = 1e9;
  shoreSeeks = false;
  // source: OURS, a ray that met nothing here goes on over the open sea
  if (phase != SURF_FACE) { calms = vec2f(0.0, 1.0); }
  sea_ashore(0u, calms.x, calms.y, 0.3 * shoreLongestM);
  if (phase != SURF_FACE) { return o; }
  shoreThickM = here.thickM;
  shoreCrestM = here.crestM;
  o.facing = shores_facing(here, draws, slope / apartM, runs, crest, ray);
  return o;
}

// source: OURS, a face turns from level to where it stands by even steps of its angle, for one that rose by its slope would stand nearly upright in the first of them
fn water_tilted(up: vec3f, normal: vec3f, share: f32) -> vec3f {
  let across = normal - dot(normal, up) * up;
  let wide = length(across);
  let turn = share * atan2(wide, dot(normal, up));
  return cos(turn) * up + sin(turn) * across / max(wide, 1e-9);
}

// source: OURS, a ray that goes through the mist of a breaker and meets no water after it
fn water_only_mist(up: vec3f, surfaceM: f32) -> array<vec4f, 2> {
  if (mistClear > 0.98) { return array<vec4f, 2>(vec4f(0.0), vec4f(0.0)); }
  let hidden = 1.0 - mistClear;
  let found = WaterFound(surfaceM, normalize(mistFacing + 0.05 * hidden * up), 0.0, 0.0, vec2f(0.0), 0.95, 1.0, 0.0, vec2f(hidden, mistLight / hidden - 1.0), true, 1.0, true);
  return array<vec4f, 2>(water_found_first(found, up), water_found_second(found));
}

fn water_find(pixel: vec2u, stood: array<vec4f, 2>) -> array<vec4f, 2> {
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
  let below = mark.below;
  let raisedM = waterCornerRow(first, weights, WATER_SUN).w;
  let slidM = mark.slidM;
  shoreBaseM = mark.baseM;
  let groundM = hits[hit].x;
  let beam = waterCornerRow(first, weights, WATER_BEAM);
  let sky = waterCornerRow(first, weights, WATER_SKY);
  let boundary = waterCornerRow(first, weights, WATER_BOUNDARY);
  let spectrum = waterCornerRow(first, weights, WATER_SPECTRUM);
  // source: cloud/ocean-2 render.rs surface, a pixel seen along the water is read at the mean of its two sides
  var footM = surfaceM / (view.focalPx * sqrt(max(abs(dot(frameRay, up)), 1.0 / view.focalPx)));
  shoreRadiusM = length(waterCornerRow(first, weights, WATER_HIGH).xyz) * view.metres;
  shores_open(relative, up, frameRay, groundM);
  // source: OURS, a breaker near the eye is resolved though the sea that it hides is not
  let resolved = boundary.w > 1.2 * footM || shoreCount > 0u;
  var sea = Sea(vec2f(0.0), spectrum.x, 0.0, 0.0, 0.0, vec2f(0.0));
  var along = vec3f(0.0);
  var across = vec3f(0.0);
  var atM = vec2f(0.0);
  var surf = up;
  var normal = up;
  if (resolved) {
    let acrossM = surfaceM / view.focalPx;
    var flatRay = vec2f(0.0);
    let still = dot(frameRay, up);
    let flatM = surfaceM;
    shoreFootM = acrossM;
    var breaksM = 0.0;
    var surfed: Surfed;
    stretchLooks = find.stretch;
    if (find.claims > 0u) { water_stands(stood, flatM); }
    // source: OURS, what a shore takes from the waves and gives back is rounded, so each stretch begins with the waves as they came
    loop {
      waterPlace(0u, find.tables, first, weights);
      seaLeft = vec2f(1.0);
      along = seaPlaces[0].along;
      across = seaPlaces[0].across;
      flatRay = vec2f(dot(frameRay, along), dot(frameRay, across));
      seaSlid = flatRay * slidM;
      if (shoreCount == 0u) { break; }
      surfed = water_surf(flatRay, still, acrossM, 0.05 - flatM, select(1e9, groundM - flatM, groundM > 0.0), frameRay);
      if (!stoodWaits) { break; }
      let waits = water_waits(flatM, spectrum.x);
      if (!water_claims(stretchLooks)) {
        water_calls();
        return waits;
      }
      water_stands(waits, flatM);
    }
    // source: cloud/ocean-2 render.rs light, no strip is taken longer than forty times its width
    var foot = WaterFoot(normalize(flatRay + vec2f(1e-9)) * acrossM / clamp(abs(still), 0.025, 1.0), acrossM);
    if (shoreCount > 0u) {
      breaksM = surfed.alongM;
      surf = surfed.facing;
      sea = surfed.sea;
      if (breaksM == 0.0 && shoreToM <= 0.0) { shoreCount = 0u; }
    }
    // source: OURS, a wave can hide what lies behind it only where the ray sinks more slowly than waves rise; the front of a breaker stands steeper than any ray
    if (!below && still < 0.0 && shoreCount == 0u && -still < 1.5 * sqrt(spectrum.x)) {
      surfaceM += water_first_wave(flatRay, still, acrossM, 0.95 * surfaceM);
    }
    if (shoreCount == 0u && shoreBaseM > 0.0) { return water_only_mist(up, flatM + mistAtM); }
    if (shoreCount > 0u) {
      surfaceM += breaksM;
      if (surfaceM > 1e8) { return water_only_mist(up, flatM + mistAtM); }
      shoreFootM = surfaceM / view.focalPx;
      foot = WaterFoot(foot.along * surfaceM / flatM, shoreFootM);
      // source: OURS, a breaker is seen where it stands and as it faces, and not from as far off as the still sea that it hides
      footM = surfaceM / (view.focalPx * sqrt(max(abs(dot(surf, frameRay)), 0.1)));
    }
    for (var i = 0u; i < 3u; i++) {
      if (shoreCount > 0u) {
        atM = seaSlid + flatRay * (surfaceM - flatM) - sea.leanM;
        sea.heightM = shoreBaseM + shore_climb(still, surfaceM - flatM);
        break;
      }
      atM = seaSlid + flatRay * (surfaceM - flatM) - sea.leanM;
      sea = sea_read(0u, atM, foot, WAVE_SLOPES | WAVE_HEIGHTS | (u32(i == 2u) * WAVE_FINE));
      // source: Newton intersection with the height remaining above the mean sea; OURS, where the water runs along the ray a whole step lands on another wave, so it is taken as if the ray sank as in still water
      let slope = select(still - dot(flatRay, sea.slope), still, (still - dot(flatRay, sea.slope)) * sign(still) < abs(still));
      let deltaM = (sea.heightM - (surfaceM - flatM) * still) / (slope - f32(slope == 0.0));
      surfaceM += select(0.0, deltaM, surfaceM + deltaM > 0.0);
      // source: cloud/ocean-2 render.rs light, the strip is as long as the face of the wave under it lets it be; OURS, never longer than on still water, for then the pixel above would see the same water
      foot.along = normalize(flatRay + vec2f(1e-9)) * acrossM / clamp(max(abs(still), abs(still - dot(flatRay, sea.slope))), 0.025, 1.0);
    }
    // source: cloud/ocean-2 render.rs one, slopes stand steeper where the water is drawn together
    sea.slope /= max(1.0 - sea.fold, 0.25);
    normal = normalize(up - along * sea.slope.x - across * sea.slope.y);
    if (shoreCount > 0u) { normal = normalize(surf + 0.5 * (normal - up)); }
    // source: cloud/ocean-2 render.rs (water), a slope turned from the eye lies behind the one before it
    let facing = -dot(normal, frameRay);
    if (!below && facing < 0.02) { normal = normalize(normal - (0.02 - facing) * frameRay); }
  }
  // source: OURS, the mean foam of the surf that the corners tell gives way to the breakers themselves
  var film = false;
  var relief = vec3f(0.0);
  let foam = waterCornerRow(first, weights, WATER_FOAM) * vec4f(1.0, vec3f(1.0 - shoreShare));
  var froth = Froth(mix(beam.w, foam.x, shoreShare), sky.w * (1.0 - shoreShare), foam.w, 0.0);
  var lace = vec2f(beam.w, 0.0);
  if (find.lace > 0u && footM < 31.0 / 4.0 && max(max(foam.x, foam.y), shoreShare) > 0.0) {
    laceFirst = find.lace - 1u;
    let highM = view.origin * view.metres;
    let lowM = fract(highM) + (view.residual + view.shift * view.back) * view.metres + relative;
    let baseM = vec3i(floor(highM));
    var plane = lowM.xy;
    var origin = baseM.xy;
    if (abs(up.x) > abs(up.z)) { plane = lowM.yz; origin = baseM.yz; }
    if (abs(up.y) > max(abs(up.x), abs(up.z))) { plane = lowM.zx; origin = baseM.zx; }
    let place = lace_drawn_out(origin, plane, u32(volume_store[first + WATER_SPECTRUM].z));
    if (resolved) { froth = waterFroth(0u, atM, footM, foam, foam_torn(place.originM, place.x, footM)); }
    // source: OURS, no whitecap of the open sea breaks in the calm behind the surf, nor does one leave its bubbles there
    froth = Froth(froth.life * shoreCalm, froth.fresh * shoreCalm * (1.0 - shoreShare), froth.plume * shoreCalm * (1.0 - shoreShare), froth.drawn);
    lace = lace_local(place.originM, place.x, froth.life, footM);
    if (shoreFroth.life > 0.0) {
      var own = shore_lace(footM);
      // source: OURS, foam on a front lies along its curve, so its lumps are counted by the height as well
      let lumpsAt = shoreFoamAt + vec2f(-1.4 * sea.heightM, 0.0);
      let stepM = max(0.5 * footM, 0.004);
      let highM = shore_heap(lumpsAt, footM);
      let heap = vec2f(shore_heap(lumpsAt + vec2f(stepM, 0.0), footM), shore_heap(lumpsAt + vec2f(0.0, stepM), footM)) - highM;
      let runs = nearShores[0].axes[0] * nearShores[0].map.way.x + nearShores[0].axes[1] * nearShores[0].map.way.y;
      own.y = mix(own.y + clamp(5.0 * highM, -0.75, 0.6), 0.6 * shoreHollow, shoreFroth.fresh);
      let much = own.x * 0.5 * (1.0 - shoreFroth.fresh) / stepM;
      let crest = cross(up, runs);
      relief = -much * (heap.x * cross(crest, normal) + heap.y * crest);
      normal = normalize(normal + relief);
      lace = select(lace, own, own.x > lace.x);
    }
  }
  froth = water_with(froth, shoreFroth);
  var foamed = vec3f(froth.life, froth.fresh, froth.plume);
  // source: OURS, the waves rise over the even sea that stood until they could be found; the slopes that are not there yet lie in the roughness as their squares do, so that the light the sea sends back is as wide all the way
  if (find.rise < 1.0) {
    surfaceM = mix(mark.surfaceM, surfaceM, find.rise);
    normal = water_tilted(up, normal, find.rise);
    surf = water_tilted(up, surf, find.rise);
    sea.spread = mix(spectrum.x, sea.spread, find.rise * find.rise);
    sea.heightM *= find.rise;
    atM *= find.rise;
    foamed = mix(vec3f(beam.w, sky.w, waterCornerRow(first, weights, WATER_FOAM).w), foamed, find.rise);
    lace = mix(vec2f(beam.w, 0.0), lace, find.rise);
    shoreShine *= find.rise;
    shoreWet *= find.rise;
    shoreShare *= find.rise;
    mistLight *= find.rise;
    mistClear = mix(1.0, mistClear, find.rise);
  }
  if (raisedM > 0.0 && groundM > 0.0 && (shoreCount == 0u || surfaceM > groundM - WATER_FILM_M)) {
    if (max(shoreShine, shoreWet) < 0.02 || !resolved) { return water_only_mist(up, groundM - WATER_FILM_M); }
    // source: coast/draw.rs strand, sand that a wash has left keeps a film for some seconds, a mirror at first and rougher as it sinks in, and stays dark with water
    film = true;
    let wet = max(shoreWet, shoreShine);
    atM = vec2f(wet, 0.93 * shoreShine + 0.22 * wet * (1.0 - shoreShine));
    surfaceM = groundM - WATER_FILM_M;
    normal = surf;
    sea.spread = 0.06 * (1.0 - shoreShine) * (1.0 - shoreShine);
    sea.heightM = 0.0;
  }
  if (mistClear < 1.0) {
    let hidden = 1.0 - (1.0 - lace.x) * mistClear;
    lace = vec2f(hidden, (mistClear * lace.x * lace.y + mistLight - (1.0 - mistClear)) / hidden);
    foamed.y = mix(foamed.y, 1.0, (1.0 - mistClear) / hidden);
    normal = normalize((mistClear + f32(mistClear < 0.05)) * normal + mistFacing + (1.0 - mistClear) * relief + 0.02 * up);
  }
  // source: OURS, water that stands between the eye and the light is seen through by its thickness
  if (shoreShare > 0.0 && !film && !below) { atM = vec2f(shoreThickM / max(abs(dot(normal, frameRay)), 0.25), shoreCrestM); }
  let found = WaterFound(surfaceM, normal, sea.spread, sea.heightM, atM, foamed.x, foamed.y, foamed.z, lace, resolved, max(shoreShare, 1.0 - mistClear), film);
  return array<vec4f, 2>(water_found_first(found, up), water_found_second(found));
}

@compute @workgroup_size(8, 8) fn findWater(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= find.wide || id.y >= find.rowCount) { return; }
  let pixel = vec2u(find.left + id.x, find.rowStart + id.y);
  let at = water_row(pixel);
  let stood = array<vec4f, 2>(volume_store[at], volume_store[at + 1u]);
  if (find.claims > 0u) {
    if (!water_waiting(stood[1])) { return; }
    if (!water_claims(water_stretch(stood[1]))) {
      water_calls();
      return;
    }
  }
  water_tell(pixel, water_find(pixel, stood));
}
