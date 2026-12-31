// #import ./tight.wgsl
// #import ./surface-hit.wgsl
fn hitLook(hit: PictureHit) -> vec4u {
  let through = vec3u(clamp(hit.transmission.xyz, vec3f(0.0), vec3f(1.0)) * 1023.0 + 0.5);
  let marks = (u32(hit.transmission.w < 0.0) << 30u) | (((bitcast<u32>(hit.normalFlags.w) >> 2u) & 1u) << 31u);
  return vec4u(bitcast<u32>(hit.depthMotionEmitter.x), tight(hit.emitted.xyz + hit.reflected.xyz, 0u), through.x | (through.y << 10u) | (through.z << 20u) | marks);
}
fn lookHit(word: vec4u) -> PictureHit {
  let through = vec3f(vec3u(word.w, word.w >> 10u, word.w >> 20u) & vec3u(1023u)) / 1023.0;
  return PictureHit(vec4f(bitcast<f32>(word.x), 0.0, 0.0, 0.0), vec4f(0.0, 0.0, 0.0, bitcast<f32>((word.w >> 31u) << 2u)), vec4f(0.0),
    vec4f(loose(word.yz), 0.0), vec4f(through, -f32((word.w >> 30u) & 1u)));
}
