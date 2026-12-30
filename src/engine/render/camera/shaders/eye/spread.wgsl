struct SpreadPass {
  size: vec4u,
  scale: vec4f,
  glare: vec4f,
  shares: vec4f,
  to_red: vec4f,
  to_green: vec4f,
  to_blue: vec4f,
  lamp: vec4f,
  light: vec4f,
  view: vec4f,
  mean_wave: vec4f,
  colours: array<vec4f, 14>,
}

@group(0) @binding(0) var<uniform> spread: SpreadPass;
@group(0) @binding(1) var<storage, read> anatomy: array<vec4f>;
@group(0) @binding(2) var<storage, read> sheet: array<vec4f>;
@group(0) @binding(3) var<storage, read> veil_in: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> spread_out: array<vec4f>;

// #import anatomy.wgsl
// #import across.wgsl

const TURNS = 720u;
const RADII = 72u;
const NEAREST_DEG = 0.03;
const FURTHEST_DEG = 60.0;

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

fn to_rgb(xyz: vec3f) -> vec3f {
  return vec3f(dot(spread.to_red.xyz, xyz), dot(spread.to_green.xyz, xyz), dot(spread.to_blue.xyz, xyz));
}

// source: Fraunhofer amplitude of a straight edge, wavelength length / (4 pi^2 angle^2 area) for each radian across it
fn edge_streak(angle: f32) -> vec3f {
  return spread.mean_wave.rgb / (39.4784176 * angle * angle);
}

// source: Babinet, a stopped strip of width w spreads as w^2 / wavelength sinc^2(w angle / wavelength)
fn strip_streak(angle: f32, width: f32) -> vec3f {
  var xyz = vec3f(0.0);
  for (var i = 0u; i < 14u; i++) {
    let colour = spread.colours[i].w;
    let x = 3.14159265 * width * angle / colour;
    let s = sin(x) / max(x, 1e-4);
    xyz += spread.colours[i].xyz * width * width / colour * s * s;
  }
  return to_rgb(xyz);
}

fn streaks_from() -> u32 { return spread.size.w * spread.size.w + 1u; }

fn parts_from() -> u32 { return streaks_from() + TURNS * RADII; }

@compute @workgroup_size(64)
fn streak_parts(@builtin(global_invocation_id) gid: vec3u) {
  let chord = u32(spread.mean_wave.w);
  let edges = lid_count() * chord;
  if (gid.x >= u32(spread.shares.w)) { return; }
  let area = max(spread_out[spread.size.w * spread.size.w].z, 1e-6);
  var part = vec4f(0.0);
  if (gid.x < edges) {
    let i = gid.x / chord;
    let lid = lid_of(i);
    let reach = 1.1 * pupil_radius();
    let piece = 2.0 * reach / f32(chord);
    let u = (f32(gid.x % chord) + 0.5) * piece - reach;
    let margin = margin_of(lid, u);
    let rise = (margin_of(lid, u + 0.2).x - margin_of(lid, u - 0.2).x) / 0.4;
    let across = vec2f(lid.turn.y, -lid.turn.x);
    let p = across * u + lid.turn * margin.x - toward() * margin.y;
    var open = select(pupil_opening(p, 0.12), 0.0, lid.passes.y > 0.0);
    for (var j = 0u; j < lid_count(); j++) {
      if (j != i) { open *= 1.0 - lid_shade(lid_of(j), p, toward(), 0.1); }
    }
    let normal = normalize(lid.turn - across * rise);
    part = vec4f(atan2(normal.y, normal.x), piece * length(vec2f(1.0, rise)) * open / area, 0.0, 0.0);
  } else {
    let lash = lash_of(gid.x - edges);
    let p = lash.at.xy - toward() * lash.at.z;
    var open = pupil_opening(p, 0.12);
    for (var j = 0u; j < lid_count(); j++) { open *= 1.0 - lid_shade(lid_of(j), p, toward(), 0.1); }
    let run = lash.along.xy - toward() * lash.along.z;
    part = vec4f(atan2(run.x, -run.y), open * length(run) * lash.span / area, lash.radius + lash.far_radius, 0.0);
  }
  spread_out[parts_from() + gid.x] = part;
}

// source: past its own grid the wave of the opening goes on as the light of its edges and of the strips that lashes stop
@compute @workgroup_size(8, 8)
fn far_streaks(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= TURNS || gid.y >= RADII) { return; }
  let turn = (f32(gid.x) + 0.5) * 6.2831853 / f32(TURNS);
  let angle = ring_deg(f32(gid.y)) * 0.01745329;
  let core = max(spread.shares.y / angle, 0.6 * 6.2831853 / f32(TURNS));
  let edge_light = edge_streak(angle);
  var light = vec3f(0.0);
  for (var i = 0u; i < u32(spread.shares.w); i++) {
    let part = spread_out[parts_from() + i];
    if (part.y <= 0.0) { continue; }
    let toward_here = fan(turn, part.x, core) + fan(turn, part.x + 3.14159265, core);
    if (toward_here <= 0.0) { continue; }
    if (part.z > 0.0) { light += part.y * toward_here * strip_streak(angle, part.z); } else { light += part.y * toward_here * edge_light; }
  }
  spread_out[streaks_from() + gid.y * TURNS + gid.x] = vec4f(light / angle, 0.0);
}

fn streaks_at(turn: f32, deg: f32) -> vec3f {
  let k = clamp(log(deg / NEAREST_DEG) / log(FURTHEST_DEG / NEAREST_DEG), 0.0, 1.0) * f32(RADII - 1u);
  let row = min(u32(k), RADII - 2u);
  let place = fract(turn / 6.2831853) * f32(TURNS) + f32(TURNS) - 0.5;
  let a = u32(place) % TURNS;
  let b = (a + 1u) % TURNS;
  let first = streaks_from() + row * TURNS;
  let low = mix(sheet[first + a].rgb, sheet[first + b].rgb, fract(place));
  let high = mix(sheet[first + TURNS + a].rgb, sheet[first + TURNS + b].rgb, fract(place));
  return mix(low, high, k - f32(row));
}

fn sheet_at(cell: vec2i) -> vec3f {
  let n = i32(spread.size.w);
  if (cell.x < 0 || cell.y < 0 || cell.x >= n || cell.y >= n) { return vec3f(0.0); }
  return sheet[u32(cell.y * n + cell.x)].xyz;
}

fn sheet_over(away: vec2f, step_rad: f32) -> vec3f {
  let wide = step_rad / spread.scale.z;
  let place = away / spread.scale.z + 0.5 * f32(spread.size.w);
  if (any(place < vec2f(-wide)) || any(place > vec2f(f32(spread.size.w) + wide))) { return vec3f(0.0); }
  if (wide <= 1.0) {
    let c = vec2i(floor(place));
    let f = fract(place);
    return wide * wide * mix(mix(sheet_at(c), sheet_at(c + vec2i(1, 0)), f.x), mix(sheet_at(c + vec2i(0, 1)), sheet_at(c + vec2i(1, 1)), f.x), f.y);
  }
  let low = place + 0.5 - 0.5 * wide;
  let high = low + wide;
  let from_cell = max(vec2i(floor(low)), vec2i(0));
  let to_cell = min(vec2i(floor(high)), vec2i(i32(spread.size.w) - 1));
  var sum = vec3f(0.0);
  for (var y = from_cell.y; y <= to_cell.y; y++) {
    let tall = min(high.y, f32(y) + 1.0) - max(low.y, f32(y));
    for (var x = from_cell.x; x <= to_cell.x; x++) {
      sum += sheet_at(vec2i(x, y)) * tall * (min(high.x, f32(x) + 1.0) - max(low.x, f32(x)));
    }
  }
  return sum;
}

fn past_grid(away: vec2f) -> f32 {
  return smoothstep(spread.shares.z, 1.0, max(abs(away.x), abs(away.y)) / (0.5 * f32(spread.size.w) * spread.scale.z));
}

fn far_laws(away: vec2f) -> vec3f {
  let r = length(away);
  let deg = r * 57.2957795;
  var light = vec3f(spread.glare.x / (deg * deg * deg) + spread.glare.y / (deg * deg) + spread.glare.z / deg + spread.glare.w) * smoothstep(0.1, 0.3, deg);
  let beyond = past_grid(away);
  if (beyond > 0.0) {
    // source: Airy's rings evened out far from the middle: wavelength / (pi^3 diameter angle^3) of the light for each steradian
    let rim = spread.mean_wave.rgb / (62.012553 * pupil_radius() * r * r * r);
    light += beyond * (rim + streaks_at(atan2(away.y, away.x), deg));
  }
  return light;
}

// source: the lens turns the picture on the retina half round and the mind turns it back, so light of the wave's slope (x, y) is seen at (-x, -y)
fn spread_at(d: vec2f, step_rad: f32) -> vec3f {
  let away = vec2f(-d.x, d.y) * step_rad;
  let xyz = sheet_over(away, step_rad);
  var laws = vec3f(0.0);
  if (dot(d, d) > 64.0) {
    laws = far_laws(away);
  } else {
    for (var k = 0u; k < 9u; k++) {
      let part = away + (vec2f(f32(k % 3u), f32(k / 3u)) - 1.0) * step_rad / 3.0;
      laws += far_laws(part + vec2f(select(0.0, 0.2 * step_rad, dot(part, part) < 1e-3 * step_rad * step_rad), 0.0)) / 9.0;
    }
  }
  return (1.0 - spread.shares.x) * (1.0 - past_grid(away)) * to_rgb(xyz) + step_rad * step_rad * laws;
}

fn near_share(r: f32) -> f32 {
  return 1.0 - smoothstep(0.4, 0.98, r / spread.scale.w);
}

fn from_middle(cell: vec2u) -> vec2f {
  let grid = spread.size.xy;
  return vec2f(vec2i(cell) - select(vec2i(0), vec2i(grid), cell >= (grid >> vec2u(1u))));
}

@compute @workgroup_size(8, 8)
fn near_spread(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= spread.size.x || gid.y >= spread.size.y) { return; }
  let d = from_middle(gid.xy);
  let share = near_share(length(d));
  var light = vec3f(0.0);
  if (share > 0.0) { light = share * spread_at(d, spread.scale.x); }
  spread_out[gid.y * spread.size.x + gid.x] = vec4f(light, 0.0);
}

@compute @workgroup_size(8, 8)
fn far_spread(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= spread.size.x || gid.y >= spread.size.y) { return; }
  let d = from_middle(gid.xy);
  let share = (1.0 - near_share(length(d) * spread.scale.y)) * (1.0 - smoothstep(0.8, 1.0, length(d) / spread.scale.w));
  var light = vec3f(0.0);
  if (share > 0.0) { light = share * spread_at(d, spread.scale.x * spread.scale.y); }
  spread_out[gid.y * spread.size.x + gid.x] = vec4f(light, 0.0);
}

@compute @workgroup_size(1)
fn middle_spread(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x > 0u) { return; }
  spread_out[0] = vec4f(spread_at(vec2f(0.0), spread.scale.x), 1.0);
}

@compute @workgroup_size(8, 8)
fn lamp_seen(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= spread.size.x || gid.y >= spread.size.y) { return; }
  let at = gid.y * spread.size.z + gid.x;
  let pixel = vec2f(facet_pixel(gid.xy, spread.size.xy, spread.lamp.z));
  let veil = veil_between((spread.lamp.xy + 0.5) / vec2f(spread.size.xy), spread.view.xy, 0u);
  spread_out[at] = max(spread_out[at] + vec4f(spread.light.rgb * veil * spread_at(pixel - spread.lamp.xy, spread.scale.x), 0.0), vec4f(0.0));
}
