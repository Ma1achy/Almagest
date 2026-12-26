@group(0) @binding(0) var layer_distance: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> distances_km: array<f32>;

@compute @workgroup_size(8, 8)
fn copy_distances(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(layer_distance);
  if (any(id.xy >= size)) { return; }
  distances_km[id.y * size.x + id.x] = textureLoad(layer_distance, id.xy, 0).x;
}
