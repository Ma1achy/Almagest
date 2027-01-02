// #import ./radiance.wgsl

struct LightHistory {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, flags: u32,
}

@group(0) @binding(2) var<storage, read> surface_grid: array<vec4f>;

const LAYER_OPAQUE = 16u;
const LAYER_TRANSPARENT = 32u;
const LAYER_CROSSING = 64u;
const LAYER_MASK = LAYER_OPAQUE | LAYER_TRANSPARENT | LAYER_CROSSING;

// source: picture reprojection and bilateral resolve use a quarter of the ray depth as their layer tolerance.
const LAYER_TOLERANCE = 0.25;

const SAME_DEPTH = 1e-3;

// source: Rybicki & Lightman §1.4, the light and loss of an even medium along another length of the same ray; no more than sixteen times the length it is known for
fn pic_even_air(known: LightHistory, depthM: f32) -> LightHistory {
  let longer = min(depthM / max(known.depthM, 1e-6), 16.0);
  if (abs(longer - 1.0) <= SAME_DEPTH) { return known; }
  let loss = -log(clamp(known.transmission, vec3f(1e-30), vec3f(1.0)));
  let gone = 1.0 - exp(-loss);
  let light = select(vec3f(longer), (1.0 - exp(-longer * loss)) / max(gone, vec3f(1e-6)), gone > vec3f(1e-3));
  return LightHistory(known.radiance * light, depthM, exp(-longer * loss), known.flags);
}

fn hit_layer(distanceM: f32, through: vec4f) -> u32 {
  var layer = select(0u, LAYER_CROSSING, through.w < 0.0);
  if (pic_hit(distanceM)) {
    layer |= select(LAYER_TRANSPARENT, LAYER_OPAQUE, pic_opaque(through.xyz));
  }
  return layer;
}

fn pic_layer(idx: u32, enabled: u32) -> u32 {
  if (enabled == 0u) { return 0u; }
  return hit_layer(surface_grid[5u * idx].x, surface_grid[5u * idx + 4u]);
}

// source: OURS, what no ray has met yet: water shows what stood in its pixel before it came, with the air before that, until rays near by have met water; and where nothing stood, a solid shows its own light. Never black
fn pic_unmet(layer: u32, depthM: f32, stood: LightHistory) -> LightHistory {
  let solid = LAYER_OPAQUE | FLAG_HISTORY_VALID;
  if ((layer & LAYER_CROSSING) != 0u && (layer & LAYER_OPAQUE) != 0u && (stood.flags & solid) == solid && abs(stood.depthM - depthM) <= LAYER_TOLERANCE * max(depthM, 1e-6)) {
    let even = pic_even_air(stood, depthM);
    return LightHistory(even.radiance, depthM, even.transmission, 0u);
  }
  return LightHistory(vec3f(0.0), depthM, vec3f(1.0), 0u);
}

fn history_flags(flags: u32, before: f32) -> u32 { return (flags & 0xffffu) | (u32(clamp(before, 0.0, 1.0) * 255.0 + 0.5) << 24u); }
fn history_before(flags: u32) -> f32 { return f32(flags >> 24u) / 255.0; }
