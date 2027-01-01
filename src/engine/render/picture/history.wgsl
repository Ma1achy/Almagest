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

fn pic_layer(idx: u32, enabled: u32) -> u32 {
  if (enabled == 0u) { return 0u; }
  let base = 5u * idx;
  let through = surface_grid[base + 4u];
  var layer = select(0u, LAYER_CROSSING, through.w < 0.0);
  if (pic_hit(surface_grid[base].x)) {
    layer |= select(LAYER_TRANSPARENT, LAYER_OPAQUE, pic_opaque(through.xyz));
  }
  return layer;
}
