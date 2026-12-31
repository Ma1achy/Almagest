// #import ./radiance.wgsl

struct LightHistory {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, flags: u32,
}

@group(0) @binding(2) var<storage, read> surface_grid: array<vec4f>;

// source: OURS, light that no ray of this pixel has met: it is shown until one has, and is no sample for the pictures after it
const FLAG_FILLED = 128u;
const LAYER_OPAQUE = 16u;
const LAYER_TRANSPARENT = 32u;
const LAYER_CROSSING = 64u;
const LAYER_MASK = LAYER_OPAQUE | LAYER_TRANSPARENT | LAYER_CROSSING;

// source: picture reprojection and bilateral resolve use a quarter of the ray depth as their layer tolerance.
const LAYER_TOLERANCE = 0.25;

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

fn history_real(flags: u32) -> bool { return (flags & (FLAG_HISTORY_VALID | FLAG_FILLED)) == FLAG_HISTORY_VALID; }

fn history_flags(flags: u32, before: f32) -> u32 { return (flags & 0xffffu) | (u32(clamp(before, 0.0, 1.0) * 255.0 + 0.5) << 24u); }
fn history_before(flags: u32) -> f32 { return f32(flags >> 24u) / 255.0; }
