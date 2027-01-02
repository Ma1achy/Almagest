// #import ../../../../../core/math/integration/ray-step.wgsl
// #import ../../../../../core/math/integration/ray-work.wgsl
// #import ../../../../../core/math/numbers.wgsl
// #import ../../tree/walk.wgsl
// #import ./record.wgsl
// #import ./profile.wgsl
// #import ./threads.wgsl
// #import ./gas.wgsl
// #import ./stars.wgsl
// #import ./scatter.wgsl
// #import ./clouds.wgsl
// #import ../../nebulae/shaders/ray.wgsl

const GAL_RAYS: u32 = 8u;
const GAL_LEAST_FOOT: f32 = 1e-7;
const GAL_THIN: f32 = 1e-4;
// source: OURS, the depth past which less than a 256th of any light comes through
const GAL_DARK: f32 = 5.545177;
const GAL_LONG_UP: f32 = 0.35;
const GAL_STEP_ACROSS: f32 = 0.35;
// source: OURS, natively from the Sun a step share of .002 takes 735 steps a ray and .006 takes 433, .028 brighter in the mean, for the exponential of a depth drawn at random lies high. So the first round and a moving eye take the wide share, and a standing eye settles on the fine one
const GAL_READ_SHARE: f32 = 0.002;
const GAL_FIRST_READ_SHARE: f32 = 0.006;
const GAL_MOST_READS: f32 = 256.0;
const GAL_STAR_STEPS: f32 = 2.0;
// source: OURS, the end of the discs of young stars; cloud/galaxy-real gives grain to galaxies seen from outside only, and nearer than a whole disc the brightest stars are drawn one by one
const GAL_GRAIN_FROM: f32 = 4.6;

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
  leaveAt: f32,
  dustMost: f32,
  youngMost: f32,
  sheet: f32,
  sheetAt: f32,
  leastH: f32,
  depth: f32,
  smooth_depth: f32,
  dusty: f32,
  long: u32,
  short: u32,
  screens: u32,
  cells: u32,
  empty: u32,
  level: u32,
  start: f32,
  nebulae: u32,
  darkClouds: u32,
  draw: f32,
  own: vec3f,
  measures: bool,
  bare: vec3f,
  starry: vec3f,
  grain: vec3f,
  rate: f32,
  near: u32,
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
  ray.start = begin;
  ray.stop = to;
  ray.pixel = pixel;
  ray.jitter = jitter;
  ray.leaveAt = begin;
  ray.sheetAt = -1.0;
  ray.leastH = 0.02;
  ray.draw = galGrainDraw(base, o, d, pixel);
  gal_rays[slot] = ray;
}

// source: e0d9805e3 sample/screens.wgsl screen_add: past the length of the list the nearest one takes it in, so no dust is lost
fn galScreenTaken(slot: u32, added: GalScreen) {
  var nearest = 0u;
  for (var i = 1u; i < GAL_CLOUDS_A_CELL; i++) {
    if (abs(gal_rays[slot].clouds[i].at - added.at) < abs(gal_rays[slot].clouds[nearest].at - added.at)) { nearest = i; }
  }
  let held = gal_rays[slot].clouds[nearest];
  let sum = held.depth + added.depth;
  gal_rays[slot].clouds[nearest] = GalScreen(mix(held.at, added.at, added.depth / max(sum, 1e-30)), sum);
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
  let clouds = galHeadU(ray.base, GALAXY_HEAD_GAS_MISC).w;
  let drawn = bitcast<vec4u>(volume_store[ray.darkClouds + DARK_CLOUDS_COUNTS]);
  var held = 0u;
  neb_galaxy = ray.base;
  neb_draw = ray.jitter;
  for (var i = 0u; i < count; i++) {
    let item = tree_words(ray.tree, lists, (listed >> 10u) + i);
    var row = ray.base + galHeadU(ray.base, GALAXY_HEAD_PARTS).y + GAL_CLOUD_ROWS * item;
    if (item >= clouds + drawn.x && ray.darkClouds > 0u) { row = ray.darkClouds + drawn.y + GAL_CLOUD_ROWS * (item - clouds - drawn.x); }
    else if (item >= clouds) {
      if (ray.nebulae > 0u) { neb_meet(slot, ray.nebulae + NEBULA_ROWS * (item - clouds), ray.o, ray.d, ray.start, vec2f(ray.at, cell.leaveAt), ray.pixel); }
      continue;
    }
    let screen = galCloudScreen(ray.base, row, ray.o, ray.d, ray.start, ray.at, cell.leaveAt, ray.pixel);
    gal_rays[slot].screens += 1u;
    if (screen.at < 0.0) { continue; }
    if (held >= GAL_CLOUDS_A_CELL) { galScreenTaken(slot, screen); continue; }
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

// source: e0d9805e3 march/light.wgsl dv_hit_light: the light table is the light round a cloud, its inside is in its own shade. A Gaussian cloud in an even field (Monte Carlo, albedo .67, g .54) sends out the mean of exp(-x) along a third of the depth through its centre.
fn galScreenNext(slot: u32, part: ptr<function, VolumePart>) -> f32 {
  let extinction = volume_store[gal_rays[slot].colour + GALAXY_COLOUR_EXTINCTION].xyz;
  let screen = gal_rays[slot].clouds[gal_rays[slot].cloudNext];
  gal_rays[slot].cloudNext += 1u;
  let p = gal_rays[slot].o + gal_rays[slot].d * screen.at;
  let thick = extinction * screen.depth;
  let lit = galDustLight(gal_rays[slot].base, gal_rays[slot].colour, p, gal_rays[slot].d);
  (*part).light += (*part).transmission * galStepMean(thick) * galStepMean(thick / 3.0) * lit * screen.depth;
  (*part).transmission *= exp(-min(thick, vec3f(60.0)));
  return screen.depth;
}

// source: Roberts (2018), the golden ratio keeps the draws of one ray evenly spread.
fn galDraw(slot: u32) -> f32 {
  let next = fract(gal_rays[slot].jitter + 0.618033989);
  gal_rays[slot].jitter = next;
  return next;
}

// source: e0d9805e3 stars.wgsl local_level, the grid that grows away from the middle of a galaxy, as its content does.
fn galLevel(base: u32, p: vec3f) -> f32 {
  let least = galHead(base, GALAXY_HEAD_MAP_EXTENTS).y / 2048.0;
  let unit = 1.0 / (61.44 * least);
  let up = 4.0 * abs(p.z) * unit;
  return least * clamp(max(max(abs(p.x), abs(p.y)) * unit, min(up, sqrt(8.0 * up))), 1.0, 32.0);
}

// source: OURS, the share of a usual step that a ray takes; the rounds of a still picture take half.
var<private> gal_share: f32 = 1.0;
var<private> gal_read_share: f32 = GAL_READ_SHARE;

// source: e0d9805e3 march/dense.wgsl and m_sheet_step: 1.4 cells of that grid, or .35 of the thinnest layer across it, but never less than a pixel.
fn galPlainStep(ray: GalRay) -> f32 {
  let pixel = ray.pixel * ray.at;
  let along = 1.4 * max(pixel, galLevel(ray.base, ray.o + ray.d * ray.at));
  let across = GAL_STEP_ACROSS * max(ray.leastH, 0.5 * abs(ray.sheet)) / max(abs(ray.d.z), 1e-6);
  return gal_share * max(min(along, across), pixel);
}

fn galLongStep(ray: GalRay) -> f32 {
  let p = ray.o + ray.d * ray.at;
  let along = GAL_STAR_STEPS * 1.4 * max(ray.pixel * ray.at, galLevel(ray.base, p));
  let up = GAL_LONG_UP * max(0.25 * galHead(ray.base, GALAXY_HEAD_STELLAR_DISC).x, 0.5 * abs(p.z)) / max(abs(ray.d.z), 1e-6);
  return max(min(along, up), ray.pixel * ray.at) * ray_hurry();
}

// source: e0d9805e3 dust-reads.wgsl with its candidate share .03 and most reads 64: light varies slowly along a ray and dust fast, so each read may change the picture by at most that share, or stand a pixel from the last. A step that turns out to hold more is taken again, shorter.
fn galReads(ray: GalRay, step: f32, rate: f32) -> f32 {
  let k = volume_store[ray.colour + GALAXY_COLOUR_EXTINCTION].w;
  let shows = k * exp(-min(k * ray.smooth_depth, 40.0)) * rate * step;
  return exp2(round(log2(clamp(min(shows / gal_read_share, step / max(ray.pixel * ray.at, 1e-9)), 1.0, GAL_MOST_READS))));
}

fn galShortStep(ray: GalRay, step: f32, rate: f32) -> f32 {
  return step / galReads(ray, step, rate) * ray_hurry();
}

// source: OURS, a first step of a drawn length, so that the rays of one row do not all step at the same distances and draw a line.
fn galFirst(taken: u32, draw: f32) -> f32 { return select(1.0, 0.1 + 0.9 * draw, taken == 0u); }

// source: e0d9805e3 march/light.wgsl dv_step_light: a strand lies in its own shade and the gaps between are lit from all round, (density / mean)^-e with e = .053 (k tau_V)^.75, a fit within a tenth to a Monte Carlo of this noise in slabs of depth 1, 2.5 and 5.
fn galStrandShade(k: vec3f, strand: f32, deep: f32) -> vec3f {
  return exp(-min(pow(k, vec3f(0.75)) * (log(max(strand, 0.05)) * 0.053 * pow(max(deep, 0.0), 0.75)), vec3f(60.0)));
}

// source: e0d9805e3 march/stars.wgsl star_local: the stars near the eye that are drawn one by one are not in the light of their field.
fn galFieldKeeps(near: u32, distance: f32) -> vec4f {
  let inverse = volume_store[max(near, 1u) - 1u].x;
  let x = 15.0 * sqrt(distance * max(inverse, 0.0));
  if (near == 0u || inverse <= 0.0 || !(x < 15.0)) { return vec4f(1.0); }
  let i = min(u32(x), 14u);
  return mix(volume_store[near + i], volume_store[near + i + 1u], x - f32(i));
}

// source: OURS, the clouds that stand in the picture one by one are not in the gas of the map
fn galGasKeeps(head: u32, distance: f32) -> f32 {
  let x = 15.0 * sqrt(distance / max(volume_store[head + DARK_CLOUDS_COUNTS].z, 1e-9));
  if (head == 0u || !(x < 15.0)) { return 1.0; }
  let i = u32(x);
  let a = volume_store[head + DARK_CLOUDS_KEEPS + (i >> 2u)][i & 3u];
  let b = volume_store[head + DARK_CLOUDS_KEEPS + ((i + 1u) >> 2u)][(i + 1u) & 3u];
  return mix(a, b, x - f32(i));
}

fn galGrainCell(p: vec3f, level: f32) -> f32 {
  let cell = vec3i(floor(p * exp2(-level)));
  let u = volHash(cell, 401u + bitcast<u32>(i32(level)));
  let v = volHash(cell, 7919u + bitcast<u32>(i32(level)));
  return normal_radius((f32(u >> 8u) + 0.5) / 16777216.0) * cos(GAL_TWO_PI * f32(v >> 8u) / 16777216.0);
}

fn galGrainDraw(base: u32, o: vec3f, d: vec3f, pixel: f32) -> f32 {
  let at = max(-dot(o, d), 1.0);
  let level = log2(at * pixel);
  let low = floor(level);
  let f = level - low;
  let p = galOwnSide(base, o + d * at);
  let weights = vec2f(1.0 - f, f);
  var cells = vec2f(0.0);
  for (var i = 0u; i < 2u; i++) { cells[i] = galGrainCell(p, low + f32(i)); }
  return dot(weights, cells) / length(weights);
}

// source: cloud/galaxy-real develop.py grain: the light of finitely many stars. Each place holds a draw about its mean with the scatter of its stars, the same in every band, for the same stars shine in all; a lognormal here instead of its gamma. The draw stands in the galaxy, where the ray passes nearest its middle, in cells of a pixel there.
fn galGrain(slot: u32) -> vec3f {
  let mean = gal_rays[slot].starry;
  let spread = gal_rays[slot].grain;
  gal_rays[slot].starry = vec3f(0.0);
  gal_rays[slot].grain = vec3f(0.0);
  if (gal_rays[slot].measures || !any(spread > vec3f(0.0))) { return vec3f(0.0); }
  let draw = gal_rays[slot].draw;
  let variance = min(log_one_plus3(spread / max(mean * mean, vec3f(1e-30))), vec3f(1.0));
  return mean * (exp(sqrt(variance) * draw - 0.5 * variance) - vec3f(1.0));
}

fn galGo(slot: u32, stop: f32, last: bool) -> VolumePart {
  var part = VolumePart(vec3f(0.0), vec3f(1.0), 0u);
  let extinction = volume_store[gal_rays[slot].colour + GALAXY_COLOUR_EXTINCTION];
  let hii = volume_store[gal_rays[slot].colour + GALAXY_COLOUR_HII].xyz;
  let dig = volume_store[gal_rays[slot].colour + GALAXY_COLOUR_DIG].xyz;
  let least = min(extinction.x, min(extinction.y, extinction.z));
  let to = min(stop, gal_rays[slot].stop);
  loop {
    if (gal_rays[slot].at >= to || (!gal_rays[slot].measures && least * gal_rays[slot].depth > GAL_DARK) || ray_cut) { break; }
    if (gal_rays[slot].at >= gal_rays[slot].leaveAt) { galEnter(slot); }
    let long = galLongStep(gal_rays[slot]) * galFirst(gal_rays[slot].long, gal_rays[slot].jitter);
    let start = gal_rays[slot].at;
    if (!last && to - start < 0.5 * long) { break; }
    // source: OURS, the closing step crosses all cells that are left: their stars, haze and sheet of gas at their mean, without the clouds that are listed in them
    let closes = ray_closes() && to > gal_rays[slot].leaveAt;
    ray_meant = ray_meant || closes;
    let end = min(min(start + ray_step(start, long, 0.0), select(gal_rays[slot].leaveAt, to, closes)), to);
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
    let stars = galStarlight(base, colour, vec3f(drawn.xy, middle.z), foot, 1.0 - d.z * d.z, max(foot, whole * abs(d.z)), galFieldKeeps(gal_rays[slot].near, start + jitter * whole)) + gal_rays[slot].dark * galDarkMatter(base, middle);
    let young = gal_young_light;
    let far = smoothstep(0.5 * GAL_GRAIN_FROM, GAL_GRAIN_FROM, start + 0.5 * whole);
    let grainy = far * (max(stars - young, vec3f(0.0)) * volume_store[colour + GALAXY_COLOUR_GRAIN_OLD].xyz + young * volume_store[colour + GALAXY_COLOUR_GRAIN_YOUNG].xyz) / (foot * foot);
    let haze = galHaloColumn(base, o + d * start, o + d * end, whole, jitter) / whole;
    let gassy = gal_rays[slot].dustMost * extinction.w * (gal_rays[slot].leaveAt - start) > GAL_THIN || gal_rays[slot].youngMost > 0.0 || closes;
    gal_rays[slot].empty += u32(!gassy);
    loop {
      let begin = gal_rays[slot].at;
      // source: OURS, past the plain steps the clouds that a step has passed are taken in together, and no step is taken again
      let hurries = ray_hurries();
      let passed = hurries && gal_rays[slot].cloudNext < gal_rays[slot].cloudCount && gal_rays[slot].clouds[gal_rays[slot].cloudNext].at <= begin;
      if (!passed && (begin >= end || !ray_may_step())) { break; }
      var upTo = select(end, begin, passed);
      var plain = 0.0;
      if (gassy && !passed) {
        if (gal_rays[slot].sheetAt != begin) { gal_rays[slot].sheet = galSheetD(base, o + d * begin, foot); }
        plain = galPlainStep(gal_rays[slot]);
        let short = galShortStep(gal_rays[slot], plain, gal_rays[slot].rate) * galFirst(gal_rays[slot].short, galDraw(slot));
        if (begin + 1.35 * short < end) { upTo = begin + ray_step(begin, short, 0.0); }
      }
      if (!hurries && gal_rays[slot].cloudNext < gal_rays[slot].cloudCount) { upTo = min(upTo, max(begin, gal_rays[slot].clouds[gal_rays[slot].cloudNext].at)); }
      if (upTo <= begin) {
        let screened = galScreenNext(slot, &part);
        gal_rays[slot].depth += screened;
        gal_rays[slot].dusty += screened * begin;
        continue;
      }
      let stepLen = upTo - begin;
      let a = o + d * begin;
      let b = o + d * upTo;
      var depth = haze * stepLen;
      var glow = stars * stepLen;
      var sampled = mix(a, b, jitter);
      var strand = vec2f(1.0, 0.0);
      if (gassy) {
        let stepFoot = max(begin * gal_rays[slot].pixel, GAL_LEAST_FOOT);
        let sheetB = galSheetD(base, b, stepFoot);
        let column = galGasColumn(base, a, b, gal_rays[slot].sheet, sheetB, stepLen, stepFoot, galDraw(slot), galGasKeeps(gal_rays[slot].darkClouds, begin + 0.5 * stepLen));
        gal_rays[slot].rate = column.plain / stepLen;
        gal_rays[slot].short += 1u;
        part.samples += 1u;
        if (!hurries && ray_step(begin, galShortStep(gal_rays[slot], plain, gal_rays[slot].rate), 0.0) < 0.5 * stepLen) { continue; }
        depth += column.dust;
        glow += hii * column.hii + dig * column.dig;
        if (column.dust > haze * stepLen) { sampled = mix(a, b, column.at); }
        strand = vec2f(column.strand, column.deep);
        gal_rays[slot].sheet = sheetB;
        gal_rays[slot].smooth_depth += column.plain;
        gal_rays[slot].sheetAt = upTo;
        gal_rays[slot].leastH = column.leastH;
      }
      gal_rays[slot].bare += glow * f32(gal_rays[slot].measures);
      if (depth > 1e-7) {
        glow += galDustLight(base, colour, sampled, d) * galStrandShade(extinction.xyz, strand.x, strand.y) * depth;
      }
      var held = 0.0;
      var back = begin;
      for (var piece = 0u; piece < NEB_EDGES && back < upTo; piece++) {
        let next = neb_until(slot, back, upTo);
        let within = neb_step(slot, back, next);
        let share = (next - back) / stepLen;
        let thick = extinction.xyz * depth * share + within.depth;
        let through = part.transmission * galStepMean(thick);
        part.light += through * glow * share;
        let starry = through * share * stepLen;
        gal_rays[slot].starry += starry * stars;
        gal_rays[slot].grain += through * starry * grainy;
        gal_rays[slot].own += through * within.glow;
        part.transmission *= exp(-min(thick, vec3f(60.0)));
        held += min(within.depth.x, min(within.depth.y, within.depth.z)) / max(least, 1e-6);
        back = next;
      }
      gal_rays[slot].depth += depth + held;
      gal_rays[slot].dusty += (depth + held) * (begin + 0.5 * stepLen);
      gal_rays[slot].at = upTo;
    }
  }
  part.light += galGrain(slot);
  return part;
}
