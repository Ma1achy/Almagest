// #import ../../debug-picture/pass.wgsl
// #import ../../shaders/srgb.wgsl
// #import ./march.wgsl

struct VolumeVertex {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(flat) tile: u32,
}

@vertex fn volumeVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) tile: u32) -> VolumeVertex {
  let rect = volumeTiles[tile].rect;
  let xy = mix(rect.xy, rect.zw, corner(i));
  return VolumeVertex(vec4f(xy * pixels() + vec2f(-1.0, 1.0), 0.0, 1.0), tile);
}

struct VolumePixel {
  @location(0) colour: vec4f,
  @builtin(frag_depth) depth: f32,
}

@fragment fn volumePixel(vertex: VolumeVertex) -> VolumePixel {
  let tile = volumeTiles[vertex.tile];
  let view = views[tile.frame];
  let xy = vertex.position.xy - vec2f(1.0 / view.pixelX, -1.0 / view.pixelY);
  let ray = normalize(view.right * xy.x + view.down * xy.y - view.back * view.focalPx);
  let jitter = volumeRayJitter(vertex.position.xy, tile.bound);
  let result = marchVolume(tile.bound, ray, tile.pixelRad, jitter, 1e30);
  let meanT = (result.transmission.x + result.transmission.y + result.transmission.z) / 3.0;
  let alpha = clamp(1.0 - meanT, 0.0, 1.0);
  if (alpha <= 1e-5 && dot(result.light, result.light) <= 1e-12) { discard; }
  let premul = linear_to_srgb(result.light * tile.exposure / max(alpha, 1e-4)) * alpha;
  let firstDepthM = select(
    length(volumeBounds[tile.bound].leastM + volumeBounds[tile.bound].sizeM * 0.5),
    result.firstM,
    result.firstM > 0.0,
  );
  return VolumePixel(vec4f(premul, alpha), nearM / max(nearM, -dot(ray, view.back) * firstDepthM));
}
