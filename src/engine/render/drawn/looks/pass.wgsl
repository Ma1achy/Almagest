// #import ../../shaders/srgb.wgsl
// #import ./law.wgsl

struct Drawn {
  right: vec4f, down: vec4f, back: vec4f,
  info: vec4u,
  mark: vec4f,
  press: vec4f,
  ink: vec4f, field: vec4f,
  size: vec4f,
  shares: array<vec4f, 64>,
}
struct Anchor { cell: vec3u, frac: vec3f }
@group(0) @binding(0) var<uniform> d: Drawn;
@group(0) @binding(1) var<storage, read> anchors: array<Anchor, 128>;
@group(0) @binding(2) var light: texture_2d<f32>;
@group(0) @binding(3) var depth: texture_depth_2d;

@vertex fn vs_drawn(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn within(p: vec2i) -> vec2i { return clamp(p, vec2i(0), vec2i(d.size.xy) - 1); }
fn light_at(p: vec2i) -> vec3f { return textureLoad(light, within(p), 0).rgb; }
fn tone_at(p: vec2i) -> f32 { return rec709_luma(light_at(p)); }
fn depth_at(p: vec2i) -> f32 { let z = textureLoad(depth, within(p), 0); return select(0.0, d.press.w / z, z > 0.0); }
fn ray(at: vec2f) -> vec3f {
  let s = (at - vec2f(d.down.w, d.back.w)) / d.right.w;
  return s.x * d.right.xyz + s.y * d.down.xyz - d.back.xyz;
}
fn page_noise(p: vec2i, lane: u32) -> f32 { return f32(lattice_terrain(u32(p.x), u32(p.y), lane, 0x50617065u) >> 8u) / 16777216.0; }

fn normal_at(p: vec2i, z: f32) -> vec3f {
  let at = vec2f(p) + 0.5;
  let here = ray(at) * z;
  let east = depth_at(p + vec2i(1, 0));
  let west = depth_at(p - vec2i(1, 0));
  let south = depth_at(p + vec2i(0, 1));
  let north = depth_at(p - vec2i(0, 1));
  let dx = select(here - ray(at - vec2f(1.0, 0.0)) * west, ray(at + vec2f(1.0, 0.0)) * east - here, abs(east - z) <= abs(west - z));
  let dy = select(here - ray(at - vec2f(0.0, 1.0)) * north, ray(at + vec2f(0.0, 1.0)) * south - here, abs(south - z) <= abs(north - z));
  var n = cross(dx, dy);
  if (dot(n, n) <= 0.0) { return normalize(-ray(at)); }
  n = normalize(n);
  return select(n, -n, dot(n, here) > 0.0);
}

fn level_anchor(level: i32, sky: bool) -> Anchor {
  if (sky) { return Anchor(vec3u(0u), vec3f(0.0)); }
  return anchors[clamp(level - i32(d.info.w), 0, 127)];
}

fn marks(pixel: vec2f, r: vec3f, n: vec3f, spacing: f32, sky: bool) -> vec4f {
  let spacing_log = log2(spacing);
  let level = i32(floor(spacing_log));
  var cells: array<vec3u, 5>;
  var fracs: array<vec3f, 5>;
  for (var k = 0; k < 5; k = k + 1) {
    let a = level_anchor(level + k, sky);
    cells[k] = a.cell;
    fracs[k] = a.frac;
  }
  let half_length = d.mark.y;
  let half_width = d.mark.z;
  var bare = 1.0;
  var colour = vec3f(0.0);
  var weight = 0.0;
  for (var way = 0u; way < d.info.y; way = way + 1u) {
    for (var cell = 0; cell < 27; cell = cell + 1) {
      let offset = vec3f(vec3i(cell % 3, (cell / 3) % 3, cell / 9) - 1);
      let m = drawn_mark(r, cells, fracs, level, offset, d.info.x + way * 0x632be59bu + select(0u, 0x85157af5u, sky));
      var grown = drawn_grown(m.w, spacing_log, level);
      if (grown <= 0.0) { continue; }
      let height = dot(m.xyz - r, n);
      grown *= drawn_slab(height, spacing);
      if (grown <= 0.0) { continue; }
      let on = m.xyz - height * n;
      let screen = drawn_screen(on, d.right.xyz, d.down.xyz, d.back.xyz, d.right.w, vec2f(d.down.w, d.back.w));
      if (screen.z <= 0.0) { continue; }
      var off = pixel - screen.xy;
      if (dot(off, off) > (half_length + half_width + 1.0) * (half_length + half_width + 1.0)) { continue; }
      let centre = vec2i(floor(screen.xy));
      let shown = d.shares[u32(clamp(tone_at(centre), 0.0, 1.0) * 63.0 + 0.5)][way];
      grown *= clamp((shown - fract(m.w) * 0.9999) * 8.0 + 0.5, 0.0, 1.0) * select(1.0, 0.0, shown <= 0.0);
      if (grown <= 0.0) { continue; }
      if (half_length > 0.0) {
        let axis = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), way == 1u);
        var along = cross(n, axis);
        if (dot(along, along) < 0.04) { along = cross(n, vec3f(0.0, 0.0, 1.0)); }
        let tip = drawn_screen(on + normalize(along) * spacing * 0.01, d.right.xyz, d.down.xyz, d.back.xyz, d.right.w, vec2f(d.down.w, d.back.w)).xy - screen.xy;
        let way_px = tip / max(length(tip), 1.0e-6);
        off -= way_px * clamp(dot(off, way_px), -half_length, half_length);
      }
      let cover = clamp(half_width * sqrt(grown) - length(off) + 0.5, 0.0, 1.0);
      if (cover <= 0.0) { continue; }
      bare *= 1.0 - cover;
      colour += light_at(centre) * cover;
      weight += cover;
    }
  }
  return vec4f(1.0 - bare, colour / max(weight, 1.0e-6));
}

fn edge_at(p: vec2i, z: f32, n: vec3f) -> f32 {
  var edge = 0.0;
  for (var k = 0; k < 4; k = k + 1) {
    let q = p + vec2i(select(0, select(-1, 1, k == 0), k < 2), select(0, select(-1, 1, k == 2), k >= 2));
    let other = depth_at(q);
    if (z <= 0.0) { continue; }
    if (other <= 0.0) { edge = 1.0; continue; }
    let off = abs(dot(ray(vec2f(q) + 0.5) * other - ray(vec2f(p) + 0.5) * z, n)) * d.right.w / z;
    edge = max(edge, clamp(off - 2.0, 0.0, 1.0) * select(0.0, 1.0, other > z));
  }
  return edge;
}

fn star_at(p: vec2i) -> f32 {
  var cover = 0.0;
  for (var y = -3; y <= 3; y = y + 1) {
    for (var x = -3; x <= 3; x = x + 1) {
      let q = p + vec2i(x, y);
      let t = tone_at(q);
      if (t < 0.25 || depth_at(q) > 0.0) { continue; }
      var top = true;
      var around = 0.0;
      for (var j = -1; j <= 1; j = j + 1) {
        for (var i = -1; i <= 1; i = i + 1) {
          let other = tone_at(q + vec2i(i, j));
          around += other;
          if (other > t || (other == t && (j < 0 || (j == 0 && i < 0)))) { top = false; }
        }
      }
      if (top && t > around / 9.0 + 0.1) {
        cover = max(cover, clamp(0.7 + 2.0 * t - length(vec2f(f32(x), f32(y))), 0.0, 1.0));
      }
    }
  }
  return cover;
}

@fragment fn fs_drawn(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let z = depth_at(p);
  let sky = z <= 0.0;
  let toward = ray(pos.xy);
  var r = toward * z;
  var n = vec3f(0.0);
  var footprint = z / d.right.w;
  if (sky) {
    r = normalize(toward);
    n = r;
    footprint = 1.0 / d.right.w;
  } else {
    n = normal_at(p, z);
  }
  let found = marks(pos.xy, r, n, d.mark.x * footprint, sky);

  var page = d.field.rgb * (1.0 + d.ink.w * 0.08 * (page_noise(p, 0u) - 0.5));
  let edge_px = min(pos.xy, d.size.xy - pos.xy);
  page *= 1.0 - d.field.w * 0.7 * (1.0 - (1.0 - exp(-pow(edge_px.x / 60.0, 1.4))) * (1.0 - exp(-pow(edge_px.y / 60.0, 1.4))));

  if (d.info.z > 0u) {
    let layers = f32(d.info.z);
    let seen = light_at(p);
    let wet = floor(clamp(rec709_luma(seen), 0.0, 1.0) * layers + 0.5) / layers;
    let pigment = seen / max(max(seen.r, max(seen.g, seen.b)), 1.0e-4);
    if (rec709_luma(d.field.rgb) < 0.5) {
      page = mix(page, seen, 0.7);
    } else {
      page = mix(page, d.field.rgb * pigment, wet * 0.7);
    }
  }

  var cover = found.x * d.mark.w;
  let tooth = d.press.z;
  cover = mix(cover, cover * clamp((page_noise(p, 1u) - 0.5 + cover) * 2.0, 0.0, 1.0), tooth);
  page = mix(page, mix(d.ink.rgb, found.yzw, d.press.x), cover);
  page = mix(page, d.ink.rgb, edge_at(p, z, n) * d.press.y);
  if (sky) {
    let faint = abs(rec709_luma(d.ink.rgb) - rec709_luma(d.field.rgb)) < 0.15;
    page = mix(page, select(d.ink.rgb, vec3f(1.0), faint), star_at(p));
  }
  return vec4f(clamp(page, vec3f(0.0), vec3f(1.0)), 1.0);
}
