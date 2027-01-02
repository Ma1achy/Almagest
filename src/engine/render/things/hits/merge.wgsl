// #import ../../shaders/surface-hit.wgsl
fn nearerThing(prior: PictureHit, shape: vec4u, light: vec4u, scale: vec3f) -> PictureHit {
  let distanceM = bitcast<f32>(shape.w);
  if (distanceM < 0.0) {
    // source: waters/pass.wgsl crossingHit, how far the water lies. Land that stands before it is no water (waters/column.wgsl waterSpan, the same law for a ray): marked as such it was shown as the plain sea until a ray came, black where the corners under it are dry
    let priorM = prior.depthMotionEmitter.x;
    if ((bitcast<u32>(prior.normalFlags.w) & 4u) != 0u || (priorM > 0.0 && priorM <= bitcast<f32>(shape.z))) { return prior; }
    var layered = prior;
    layered.emitted.w = bitcast<f32>(shape.x);
    layered.reflected.w = bitcast<f32>(shape.y);
    layered.transmission.w = distanceM;
    return layered;
  }
  return nearerSolid(prior, distanceM, normalize(vec3f(unpack2x16snorm(shape.x), unpack2x16snorm(shape.y).x)), unpack2x16unorm(shape.y).y, unpack2x16float(shape.z), light, scale);
}

fn nearerSolid(prior: PictureHit, distanceM: f32, normal: vec3f, share: f32, motionPx: vec2f, light: vec4u, scale: vec3f) -> PictureHit {
  let priorM = prior.depthMotionEmitter.x;
  if (distanceM <= 0.0 || (priorM > 0.0 && priorM <= distanceM)) { return prior; }
  var hit = opaqueHit(distanceM, normal, light.w, scale * bitcast<vec3f>(light.xyz));
  if (any(motionPx != vec2f(0.0))) {
    hit.depthMotionEmitter.y = motionPx.x;
    hit.depthMotionEmitter.z = motionPx.y;
    hit.normalFlags.w = bitcast<f32>(bitcast<u32>(hit.normalFlags.w) | 1u); // source: picture/radiance.wgsl FLAG_HAS_MOTION
  }
  if (share < 0.999) {
    let behind = prior.emitted.xyz + prior.reflected.xyz;
    let own = share * hit.reflected.xyz;
    if (priorM > 0.0 && share < 0.5) {
      var mixed = prior;
      mixed.emitted = vec4f((1.0 - share) * prior.emitted.xyz, prior.emitted.w);
      mixed.reflected = vec4f((1.0 - share) * prior.reflected.xyz + own, prior.reflected.w);
      return mixed;
    }
    hit.reflected = vec4f(own + (1.0 - share) * behind, 0.0);
    hit.transmission = vec4f(vec3f((1.0 - share) * select(1.0, 0.0, priorM > 0.0)), 0.0);
  }
  if (prior.transmission.w < 0.0) {
    hit.emitted.w = prior.emitted.w;
    hit.reflected.w = prior.reflected.w;
    hit.transmission.w = prior.transmission.w;
  }
  return hit;
}

fn nearerGround(prior: PictureHit, shape: vec4u, light: vec4u, scale: vec3f) -> PictureHit {
  let normal = normalize(vec3f(unpack2x16snorm(shape.x), bitcast<f32>(shape.y)));
  var next = nearerSolid(prior, bitcast<f32>(shape.w), normal, 1.0, vec2f(0.0), vec4u(light.xyz, 0u), scale);
  if (next.depthMotionEmitter.x != prior.depthMotionEmitter.x) {
    next.emitted.w = bitcast<f32>(shape.z);
    next.reflected.w = bitcast<f32>(light.w);
  }
  return next;
}

struct HitSlice { wm2PerNmgy: vec3f, rowStart: u32, ground: u32 }
@group(0) @binding(0) var geometry: texture_2d<u32>;
@group(0) @binding(1) var radiance: texture_2d<u32>;
@group(0) @binding(2) var<storage, read_write> hits: array<PictureHit>;
@group(0) @binding(3) var<uniform> slice: HitSlice;
// #place hits

@compute @workgroup_size(8, 8)
fn joinThingHits(@builtin(global_invocation_id) index: vec3u) {
  let id = index + vec3u(0u, slice.rowStart, 0u);
  let size = textureDimensions(geometry);
  if (any(id.xy >= size)) { return; }
  let shape = textureLoad(geometry, id.xy, 0);
  if (shape.w == 0u) { return; }
  let pixel = id.y * size.x + id.x;
  let light = textureLoad(radiance, id.xy, 0);
  if (slice.ground != 0u) { putHit(pixel, nearerGround(hitAt(pixel), shape, light, slice.wm2PerNmgy)); }
  else { putHit(pixel, nearerThing(hitAt(pixel), shape, light, slice.wm2PerNmgy)); }
}
