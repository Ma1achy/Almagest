struct SpreadPass {
  grid: vec4u,
  layers: vec4u,
  scale: vec4f,
  glare: vec4f,
  shares: vec4f,
  to_red: vec4f,
  to_green: vec4f,
  to_blue: vec4f,
  waves_mm: array<vec4f, 4>,
  weights: array<vec4f, 14>,
}

@group(0) @binding(0) var<uniform> spread: SpreadPass;
@group(0) @binding(1) var<storage, read> anatomy: array<vec4f>;
@group(0) @binding(2) var<storage, read> colours_in: array<vec4f>;
@group(0) @binding(3) var<storage, read> streaks_in: array<vec4f>;
@group(0) @binding(4) var<storage, read> totals_in: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> spread_out: array<vec4f>;

// #import anatomy.wgsl
// #import noise.wgsl
// #import ../../../../../core/random/lattice.wgsl

var<private> step_rad: f32;

const TURNS = 720u;
const RADII = 72u;
const NEAREST_DEG = 0.03;
const FURTHEST_DEG = 60.0;
const CHORD = 128u;
const RED_GREEN_BLUE_MM = vec3f(0.00061, 0.00055, 0.00046);
// source: tears and water, index 1.3315 at 610, 1.3340 at 550 and 1.3380 at 460 nm
const TEAR_BENDS = vec3f(0.3315, 0.3340, 0.3380);

fn ring_deg(k: f32) -> f32 {
  return NEAREST_DEG * pow(FURTHEST_DEG / NEAREST_DEG, k / f32(RADII - 1u));
}

fn near_turn(a: f32, b: f32) -> f32 {
  let d = a - b;
  return d - 6.2831853 * round(d / 6.2831853);
}

fn fan(turn: f32, middle: f32, wide: f32) -> f32 {
  let x = near_turn(turn, middle) / wide;
  if (abs(x) > 3.5) { return 0.0; }
  return 0.3989423 * exp(-0.5 * x * x) / wide;
}

// source: circular meniscus meeting the film without a corner, Snell for a thin prism: light bent by (n - 1) tan(slope)
fn tear_streak(bend: f32, tear: vec2f) -> vec3f {
  let slope = bend / TEAR_BENDS;
  let cosine = 1.0 / sqrt(1.0 + slope * slope);
  let steepest = min(tear.x / max(tear.y, 1e-6), 0.985);
  let sine = slope * cosine;
  return tear.y * cosine * cosine * cosine / TEAR_BENDS * (1.0 - smoothstep(vec3f(0.3 * steepest), vec3f(steepest), sine));
}

// source: Fraunhofer amplitude of a straight edge, wavelength length / (4 pi^2 angle^2 area) for each radian across it
fn edge_streak(angle: f32) -> vec3f {
  return RED_GREEN_BLUE_MM / (39.4784176 * angle * angle);
}

// source: Babinet, a stopped strip of width w spreads as w^2 / wavelength sinc^2(w angle / wavelength)
fn strip_streak(angle: f32, width: f32) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < 4u; i++) {
    let colour = RED_GREEN_BLUE_MM * (0.94 + 0.04 * f32(i));
    let x = 3.14159265 * width * angle / colour;
    let s = sin(x) / max(x, vec3f(1e-4));
    sum += 0.25 * width * width / colour * s * s;
  }
  return sum;
}

// source: ESTIMATE: the wedge is drawn into small wells between the lash roots, some .6 mm apart and .03 mm deep; they gather its light into threads
fn well(u: f32, lid: u32) -> f32 {
  let row = f32(lid) * 9.7;
  return 2.0 * smooth_chance(vec2f(u / 0.62, row), 41u) + 0.7 * smooth_chance(vec2f(u / 0.23, row), 43u);
}

@compute @workgroup_size(8, 8)
fn far_streaks(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= TURNS || gid.y >= 2u * RADII) { return; }
  let turn = (f32(gid.x) + 0.5) * 6.2831853 / f32(TURNS);
  let tears = gid.y >= RADII;
  let angle = ring_deg(f32(gid.y % RADII)) * 0.01745329;
  let core = max(spread.scale.z / angle, 0.6 * 6.2831853 / f32(TURNS));
  let area = max(totals_in[0].z, 1e-6);
  var light = vec3f(0.0);
  for (var i = 0u; i < lid_count(); i++) {
    let lid = lid_of(i);
    if (lid.passes.y > 0.0) { continue; }
    let reach = 1.1 * pupil_radius();
    let piece = 2.0 * reach / f32(CHORD);
    for (var k = 0u; k < CHORD; k++) {
      let u = (f32(k) + 0.5) * piece - reach;
      let margin = margin_of(lid, u);
      let rise = (margin_of(lid, u + 0.2).x - margin_of(lid, u - 0.2).x) / 0.4;
      let depth = well(u, i);
      let lean = 0.03 * (well(u + 0.03, i) - well(u - 0.03, i)) / 0.06;
      let v = margin.x - 0.4 * lid.tear.x;
      let across = vec2f(lid.turn.y, -lid.turn.x);
      let p = across * u + lid.turn * v - toward() * margin.y;
      var open = pupil_opening(p, 0.12);
      if (open <= 0.0) { continue; }
      for (var j = 0u; j < lid_count(); j++) {
        if (j != i) { open *= 1.0 - lid_shade(lid_of(j), p, toward(), 0.1); }
      }
      let normal = normalize(lid.turn - across * rise);
      let length_mm = piece * length(vec2f(1.0, rise)) * open;
      let up = atan2(normal.y, normal.x);
      let wide = max(core, 0.05 * piece);
      if (tears) {
        light += length_mm / area * (1.0 + 0.35 * depth) * tear_streak(angle, lid.tear * vec2f(1.0 + 0.35 * depth, 1.0)) * fan(turn, up + 3.14159265 + atan2(lean, 1.0), wide);
      } else {
        light += length_mm / area * edge_streak(angle) * (fan(turn, up, wide) + fan(turn, up + 3.14159265, wide));
      }
    }
  }
  if (!tears) {
    for (var i = 0u; i < lash_near_count(); i++) {
      let lash = lash_of(i);
      let p = lash.at.xy - toward() * lash.at.z;
      var open = pupil_opening(p, 0.12);
      if (open <= 0.0) { continue; }
      for (var j = 0u; j < lid_count(); j++) { open *= 1.0 - lid_shade(lid_of(j), p, toward(), 0.1); }
      let run = lash.along.xy - toward() * lash.along.z;
      let across = atan2(run.x, -run.y);
      let wide = max(core, 0.05);
      light += open * length(run) * lash.span / area * strip_streak(angle, 2.0 * lash.radius) * (fan(turn, across, wide) + fan(turn, across + 3.14159265, wide));
    }
  }
  spread_out[gid.y * TURNS + gid.x] = vec4f(light / angle, 0.0);
}

fn streaks_at(turn: f32, deg: f32, tears: bool) -> vec3f {
  let k = clamp(log(deg / NEAREST_DEG) / log(FURTHEST_DEG / NEAREST_DEG), 0.0, 1.0) * f32(RADII - 1u);
  let row = min(u32(k), RADII - 2u);
  let place = fract(turn / 6.2831853) * f32(TURNS) + f32(TURNS) - 0.5;
  let a = u32(place) % TURNS;
  let b = (a + 1u) % TURNS;
  let base = select(0u, RADII, tears) + row;
  let low = mix(streaks_in[base * TURNS + a].rgb, streaks_in[base * TURNS + b].rgb, fract(place));
  let high = mix(streaks_in[(base + 1u) * TURNS + a].rgb, streaks_in[(base + 1u) * TURNS + b].rgb, fract(place));
  return mix(low, high, k - f32(row));
}

fn needle(turn: f32, along: f32, doubling: f32, salt: u32) -> f32 {
  let cells = i32(floor(6.2831853 * exp2(doubling)));
  let place = vec2f(turn * f32(cells), along);
  let c = vec2i(floor(place));
  let f = smoothstep(vec2f(0.0), vec2f(1.0), fract(place));
  let next = (c.x + 1) % cells;
  let low = mix(chance(c, salt), chance(vec2i(next, c.y), salt), f.x);
  let high = mix(chance(c + vec2i(0, 1), salt), chance(vec2i(next, c.y + 1), salt), f.x);
  return mix(low, high, f.y) - 0.5;
}

// source: speckle of many small particles before the retina, its grain wavelength / pupil and its pattern growing with the wavelength, so that the colours draw each grain out into a needle along the radius: the ciliary corona, van den Berg et al. (2005) PMID 15980257
fn grain(away: vec2f, wavelength: f32) -> f32 {
  let r = length(away);
  let finest = max(2.2 * step_rad, 0.00055 / (2.0 * pupil_radius()));
  let doubling = max(log2(r / finest), 0.0);
  let turn = fract(atan2(away.y, away.x) / 6.2831853);
  let along = log(r / wavelength) / 0.045;
  var sum = 0.0;
  for (var k = 0u; k < 2u; k++) {
    let level = floor(doubling) + f32(k);
    let a = needle(turn, along, level, 11u + 16u * u32(level));
    let b = needle(turn, along, level, 12u + 16u * u32(level));
    sum += (a * a + b * b) * 10.87 * select(1.0 - fract(doubling), fract(doubling), k == 1u);
  }
  return sum;
}

fn balanced(xyz: vec3f) -> vec3f {
  let rgb = vec3f(dot(spread.to_red.xyz, xyz), dot(spread.to_green.xyz, xyz), dot(spread.to_blue.xyz, xyz));
  let low = min(rgb.r, min(rgb.g, rgb.b));
  if (low >= 0.0) { return rgb; }
  let grey = max(xyz.y, 0.0);
  return mix(vec3f(grey), rgb, grey / max(grey - low, 1e-20));
}

fn corona(away: vec2f, deg: f32) -> vec3f {
  let base = spread.glare.x / (deg * deg * deg) + spread.glare.y / (deg * deg) + spread.glare.z / deg + spread.glare.w;
  let coarse = step_rad * 2.0 * pupil_radius() / 0.00055;
  // source: ESTIMATE of the reach: the needles are described as a crown some degrees across, and run into an even haze further out
  let contrast = spread.shares.y / max(1.0, sqrt(coarse / 6.0)) * (1.0 - smoothstep(2.0, 6.0, deg));
  let ramp = smoothstep(0.1, 0.3, deg);
  if (ramp <= 0.0) { return vec3f(0.0); }
  // source: halo of the lens fibres, 6 degrees across, not seen with a pupil under 3 mm (Emsley & Fincham, from later reviews); its strength is an ESTIMATE
  let ring_share = 0.16 * spread.shares.y * smoothstep(1.5, 2.6, pupil_radius());
  if (contrast < 0.02 && ring_share < 0.002) { return vec3f(base * ramp); }
  var xyz = vec3f(0.0);
  for (var i = 0u; i < 14u; i++) {
    let colour = spread.waves_mm[i / 4u][i % 4u];
    let ring = (deg - 3.0 * colour / 0.00055) / (0.3 * colour / 0.00055);
    var amount = 1.0 + ring_share * exp(-0.5 * ring * ring);
    if (contrast >= 0.02) { amount *= max(0.0, 1.0 + contrast * (grain(away, colour) - 1.0)); }
    xyz += spread.weights[i].xyz * amount;
  }
  return balanced(xyz) * base * ramp;
}

fn spread_at(cell: vec2i, layer_at: u32) -> vec3f {
  let size = i32(spread.layers.x);
  let d = vec2f(cell - vec2i(size >> 1u));
  let away = vec2f(d.x, -d.y) * step_rad;
  let r = max(length(away), 0.35 * step_rad);
  let deg = r * 57.2957795;
  let solid = step_rad * step_rad;
  var xyz = vec3f(0.0);
  for (var k = 0u; k < spread.layers.y; k++) {
    xyz += colours_in[(layer_at + k) * u32(size * size) + u32(cell.y * size + cell.x)].xyz;
  }
  let open = max(totals_in[0].z, 1e-6);
  let wedge = clamp(totals_in[0].w / open, 0.0, 1.0);
  let kept = max(0.0, 1.0 - spread.shares.x - wedge);
  let reach = 0.5 * f32(spread.layers.w) * 0.00055 / window_mm();
  let beyond = smoothstep(0.62, 0.92, r / reach);
  // source: beyond .1 degree the CIE function gives the whole spread without colour; how much of the wave's own colour is still noticed there is an ESTIMATE of the record
  let coloured = mix(1.0, spread.shares.w, smoothstep(0.02, 0.1, deg));
  var light = kept * mix(vec3f(xyz.y), balanced(xyz), coloured);
  for (var k = 0u; k < 9u; k++) {
    let part = away + (vec2f(f32(k % 3u), f32(k / 3u)) - 1.0) * step_rad / 3.0;
    let part_deg = max(length(part), 0.2 * step_rad) * 57.2957795;
    let part_turn = atan2(part.y, part.x);
    light += solid / 9.0 * (streaks_at(part_turn, part_deg, true) + beyond * streaks_at(part_turn, part_deg, false));
  }
  return light + solid * corona(away, deg);
}

fn near_share(r: f32) -> f32 {
  return 1.0 - smoothstep(0.4, 0.98, r / (0.5 * f32(spread.layers.x - 1u)));
}

fn from_middle(cell: vec2u) -> vec2i {
  let grid = spread.grid.xy;
  return vec2i(cell) - select(vec2i(0), vec2i(grid), cell >= (grid >> vec2u(1u)));
}

fn near_light(d: vec2i) -> vec3f {
  return spread_at(d + vec2i(i32(spread.layers.x) / 2), 0u) * near_share(length(vec2f(d)));
}

fn far_light(d: vec2i) -> vec3f {
  let half = i32(spread.layers.x) / 2;
  let r = length(vec2f(d));
  let taken = near_share(r * spread.scale.y);
  if (taken >= 1.0) { return vec3f(0.0); }
  return spread_at(d + vec2i(half), spread.layers.z) * (1.0 - taken) * (1.0 - smoothstep(0.8, 1.0, r / f32(half)));
}

@compute @workgroup_size(8, 8)
fn near_spread(@builtin(global_invocation_id) gid: vec3u) {
  step_rad = spread.scale.x;
  if (gid.x >= spread.grid.x || gid.y >= spread.grid.y) { return; }
  let half = i32(spread.layers.x) / 2;
  let d = from_middle(gid.xy);
  var light = vec3f(0.0);
  if (max(abs(d.x), abs(d.y)) <= half) {
    light = near_light(d);
  }
  spread_out[gid.y * spread.grid.x + gid.x] = vec4f(light, 0.0);
}

@compute @workgroup_size(8, 8)
fn far_spread(@builtin(global_invocation_id) gid: vec3u) {
  step_rad = spread.scale.x * spread.scale.y;
  if (gid.x >= spread.grid.x || gid.y >= spread.grid.y) { return; }
  let half = i32(spread.layers.x) / 2;
  let d = from_middle(gid.xy);
  var light = vec3f(0.0);
  if (max(abs(d.x), abs(d.y)) <= half) { light = far_light(d); }
  spread_out[gid.y * spread.grid.x + gid.x] = vec4f(light, 0.0);
}

@compute @workgroup_size(1)
fn middle_spread(@builtin(global_invocation_id) gid: vec3u) {
  step_rad = spread.scale.x;
  if (gid.x > 0u) { return; }
  spread_out[0] = vec4f(spread_at(vec2i(i32(spread.layers.x) / 2), 0u), 1.0);
}

fn lamp_cells(lamp: u32) -> u32 { return 64u + lamp * 2u * spread.layers.x * spread.layers.x; }

@compute @workgroup_size(8, 8)
fn lamp_spread(@builtin(global_invocation_id) gid: vec3u) {
  let size = spread.layers.x;
  if (gid.x >= size || gid.y >= 2u * size) { return; }
  let far = gid.y >= size;
  step_rad = spread.scale.x * select(1.0, spread.scale.y, far);
  let d = vec2i(vec2u(gid.x, gid.y % size)) - vec2i(i32(size) / 2);
  var light: vec3f;
  if (far) { light = far_light(d); } else { light = near_light(d); }
  spread_out[lamp_cells(spread.grid.z) + gid.y * size + gid.x] = vec4f(light, 0.0);
}

@compute @workgroup_size(1)
fn lamp_sum(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x > 0u) { return; }
  let first = lamp_cells(spread.grid.z);
  var sum = vec3f(0.0);
  for (var i = 0u; i < 2u * spread.layers.x * spread.layers.x; i++) { sum += spread_out[first + i].rgb; }
  spread_out[spread.grid.z] = vec4f(sum, 1.0);
}
