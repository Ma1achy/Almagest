// #import ../../tree/walk.wgsl
// #import ./record.wgsl
// #import ./profile.wgsl
// #import ./threads.wgsl
// #import ./gas.wgsl
// #import ./stars.wgsl
// #import ./scatter.wgsl
// #import ./clouds.wgsl

const GAL_RAYS: u32 = 8u;
const GAL_LONG_PLAIN: f32 = 96.0;
const GAL_SHORT_PLAIN: f32 = 224.0;
const GAL_DOUBLE_IN: f32 = 6.0;
const GAL_ROUNDS: u32 = 512u;
const GAL_LEAST_FOOT: f32 = 1e-7;
const GAL_THIN: f32 = 1e-4;
const GAL_DARK: f32 = 7.0;
const GAL_LONG_SIDE: f32 = 0.13;
const GAL_LONG_UP: f32 = 0.7;
const GAL_SHORT_SIDE: f32 = 0.022;
const GAL_SHORT_UP: f32 = 0.3;
const GAL_STEP_DEPTH: f32 = 0.01;
const GAL_STEP_SOFTEN: f32 = 0.1;
const GAL_STEP_WIDER: f32 = 3.0;

struct GalRay {
  base: u32,
  colour: u32,
  tree: u32,
  list: u32,
  o: vec3f,
  at: f32,
  d: vec3f,
  stop: f32,
  pixel: f32,
  jitter: f32,
  dark: f32,
  dusty: f32,
  leaveAt: f32,
  dustMost: f32,
  youngMost: f32,
  sheet: f32,
  sheetAt: f32,
  leastH: f32,
  depth: f32,
  long: u32,
  short: u32,
  screens: u32,
  cells: u32,
  empty: u32,
  level: u32,
  cloudCount: u32,
  cloudNext: u32,
  clouds: array<GalScreen, GAL_CLOUDS_A_CELL>,
}

var<private> gal_rays: array<GalRay, GAL_RAYS>;

fn galOpen(slot: u32, base: u32, colour: u32, tree: u32, o: vec3f, d: vec3f, begin: f32, to: f32, pixel: f32, jitter: f32) {
  var ray: GalRay;
  ray.base = base;
  ray.colour = colour;
  ray.tree = tree;
  ray.o = o;
  ray.d = d;
  ray.at = begin;
  ray.stop = to;
  ray.pixel = pixel;
  ray.jitter = jitter;
  ray.leaveAt = begin;
  ray.sheetAt = -1.0;
  ray.leastH = 0.02;
  ray.dusty = 1.0;
  gal_rays[slot] = ray;
}

fn galEnter(slot: u32) {
  let ray = gal_rays[slot];
  let cell = tree_cell(ray.tree, ray.o, ray.d, ray.at);
  gal_rays[slot].leaveAt = cell.leaveAt;
  gal_rays[slot].dustMost = cell.row.z;
  gal_rays[slot].youngMost = cell.row.w;
  gal_rays[slot].level = max(ray.level, cell.level);
  gal_rays[slot].cells = ray.cells + 1u;
  gal_rays[slot].cloudCount = 0u;
  gal_rays[slot].cloudNext = 0u;
  let listed = bitcast<u32>(cell.row.y);
  let count = listed & 1023u;
  let lists = bitcast<vec4u>(volume_store[ray.tree + TREE_CHIP_LISTS]).x;
  var held = 0u;
  for (var i = 0u; i < count && held < GAL_CLOUDS_A_CELL; i++) {
    let screen = galCloudScreen(ray.base, tree_words(ray.tree, lists, (listed >> 10u) + i), ray.o, ray.d, ray.at, cell.leaveAt, ray.pixel);
    gal_rays[slot].screens += 1u;
    if (screen.at < 0.0) { continue; }
    var j = held;
    while (j > 0u && gal_rays[slot].clouds[j - 1u].at > screen.at) {
      gal_rays[slot].clouds[j] = gal_rays[slot].clouds[j - 1u];
      j -= 1u;
    }
    gal_rays[slot].clouds[j] = screen;
    held += 1u;
  }
  gal_rays[slot].cloudCount = held;
}

fn galScreensTo(slot: u32, to: f32) -> f32 {
  var depth = 0.0;
  while (gal_rays[slot].cloudNext < gal_rays[slot].cloudCount) {
    let screen = gal_rays[slot].clouds[gal_rays[slot].cloudNext];
    if (screen.at >= to) { break; }
    depth += gal_rays[slot].dusty * screen.depth;
    gal_rays[slot].cloudNext += 1u;
  }
  return depth;
}

// source: good-march dust-volume-march.wgsl b_self, mean of exp(-kx) over a step.
fn galStepMean(x: vec3f) -> vec3f {
  let small = vec3f(1.0) - 0.5 * x + x * x * 0.16666667;
  return select((vec3f(1.0) - exp(-min(x, vec3f(60.0)))) / max(x, vec3f(1e-4)), small, x < vec3f(1e-3));
}

// source: Roberts (2018), the golden ratio keeps the draws of one ray evenly spread.
fn galDraw(slot: u32) -> f32 {
  let next = fract(gal_rays[slot].jitter + 0.618033989);
  gal_rays[slot].jitter = next;
  return next;
}

// source: steps double every few once a ray has had its share, so that any ray ends within a known count.
fn galHurry(taken: u32, plain: f32) -> f32 {
  return exp2(max(0.0, f32(taken) - plain) / GAL_DOUBLE_IN);
}

fn galLongStep(ray: GalRay) -> f32 {
  let p = ray.o + ray.d * ray.at;
  let height = galHead(ray.base, GALAXY_HEAD_STELLAR_DISC).x;
  let side = GAL_LONG_SIDE * max(length(p), 0.06);
  let up = GAL_LONG_UP * max(0.25 * height, 0.5 * abs(p.z)) / max(abs(ray.d.z), 1e-6);
  return max(min(side, up), 1.4 * ray.pixel * ray.at) * galHurry(ray.long, GAL_LONG_PLAIN);
}

fn galShortStep(ray: GalRay, behind: f32) -> f32 {
  let p = ray.o + ray.d * ray.at;
  let side = GAL_SHORT_SIDE * max(length(p.xy), 0.12);
  let up = GAL_SHORT_UP * max(ray.leastH, 0.5 * abs(ray.sheet)) / max(abs(ray.d.z), 1e-6);
  let plain = min(side, up);
  let seen = ray.dustMost * volume_store[ray.colour + GALAXY_COLOUR_EXTINCTION].w * exp(-min(behind, 40.0));
  let wide = clamp(GAL_STEP_DEPTH / max(seen * plain, 1e-9), 1.0, GAL_STEP_WIDER);
  return max(wide * plain, 1.4 * ray.pixel * ray.at) * galHurry(ray.short, GAL_SHORT_PLAIN);
}

fn galGo(slot: u32, stop: f32, last: bool) -> VolumePart {
  var part = VolumePart(vec3f(0.0), vec3f(1.0), 0u);
  let extinction = volume_store[gal_rays[slot].colour + GALAXY_COLOUR_EXTINCTION];
  let hii = volume_store[gal_rays[slot].colour + GALAXY_COLOUR_HII].xyz;
  let dig = volume_store[gal_rays[slot].colour + GALAXY_COLOUR_DIG].xyz;
  let least = min(extinction.x, min(extinction.y, extinction.z));
  let to = min(stop, gal_rays[slot].stop);
  for (var n = 0u; n < GAL_ROUNDS; n++) {
    if (gal_rays[slot].at >= to || least * gal_rays[slot].depth > GAL_DARK) { break; }
    if (gal_rays[slot].at >= gal_rays[slot].leaveAt) { galEnter(slot); }
    let long = galLongStep(gal_rays[slot]);
    let start = gal_rays[slot].at;
    if (!last && to - start < 0.5 * long) { break; }
    var end = min(min(start + long, gal_rays[slot].leaveAt), to);
    if (n + 1u == GAL_ROUNDS) { end = to; }
    gal_rays[slot].long += 1u;
    part.samples += 1u;

    let base = gal_rays[slot].base;
    let colour = gal_rays[slot].colour;
    let o = gal_rays[slot].o;
    let d = gal_rays[slot].d;
    let jitter = galDraw(slot);
    let whole = end - start;
    let foot = max(start * gal_rays[slot].pixel, GAL_LEAST_FOOT);
    let middle = o + d * (start + 0.5 * whole);
    let drawn = o + d * (start + jitter * whole);
    let stars = galStarlight(base, colour, vec3f(drawn.xy, middle.z), foot, max(foot, whole * abs(d.z))) + gal_rays[slot].dark * galDarkMatter(base, middle);
    let haze = galHaloColumn(base, o + d * start, o + d * end, whole, jitter) / whole;
    let gassy = gal_rays[slot].dustMost * extinction.w * (gal_rays[slot].leaveAt - start) > GAL_THIN || gal_rays[slot].youngMost > 0.0;
    if (!gassy) { gal_rays[slot].empty += 1u; }
    var lit = vec3f(0.0);
    var litKnown = false;
    for (var m = 0u; m < GAL_ROUNDS; m++) {
      let begin = gal_rays[slot].at;
      if (begin >= end) { break; }
      var upTo = end;
      let clouds = galScreensTo(slot, begin);
      if (gassy) {
        if (gal_rays[slot].sheetAt != begin) { gal_rays[slot].sheet = galSheetD(base, o + d * begin, foot); }
        let short = galShortStep(gal_rays[slot], least * gal_rays[slot].depth);
        if (begin + 1.35 * short < end && m + 1u < GAL_ROUNDS) { upTo = begin + short; }
      }
      let stepLen = upTo - begin;
      let a = o + d * begin;
      let b = o + d * upTo;
      var depth = haze * stepLen;
      var glow = stars * stepLen;
      var sampled = mix(a, b, jitter);
      var coldH = 0.03;
      if (gassy) {
        let stepFoot = max(max(begin * gal_rays[slot].pixel, GAL_LEAST_FOOT), GAL_STEP_SOFTEN * stepLen);
        let sheetB = galSheetD(base, b, stepFoot);
        let column = galGasColumn(base, a, b, gal_rays[slot].sheet, sheetB, stepLen, stepFoot, galDraw(slot));
        depth += column.dust;
        glow += hii * column.hii + dig * column.dig;
        if (column.dust > haze * stepLen) { sampled = mix(a, b, column.at); }
        coldH = column.coldH;
        gal_rays[slot].sheet = sheetB;
        gal_rays[slot].sheetAt = upTo;
        gal_rays[slot].leastH = column.leastH;
        gal_rays[slot].short += 1u;
        part.samples += 1u;
      }
      depth *= gal_rays[slot].dusty;
      if (depth > 1e-7) {
        if (!litKnown) { lit = galDustLight(base, colour, sampled, d, coldH); litKnown = true; }
        glow += lit * depth;
      }
      let screens = clouds + galScreensTo(slot, 0.5 * (begin + upTo));
      part.transmission *= exp(-min(extinction.xyz * screens, vec3f(60.0)));
      let thick = extinction.xyz * depth;
      part.light += part.transmission * galStepMean(thick) * glow;
      let after = galScreensTo(slot, upTo);
      part.transmission *= exp(-min(thick + extinction.xyz * after, vec3f(60.0)));
      gal_rays[slot].depth += screens + depth + after;
      gal_rays[slot].at = upTo;
    }
  }
  return part;
}
