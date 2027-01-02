struct GroundHit {
  @location(0) geometry: vec4u,
  @location(1) radiance: vec4u,
  @builtin(frag_depth) depth: f32,
}

@fragment fn surfaceHit(p: SurfaceVertex) -> GroundHit {
  var fp = surfacePixelSizeM(dpdx(p.offsetM), dpdy(p.offsetM));
  // #place identity
  let sample = sampleVertex(p, NO_ROW, fp);
  // #place seen
  // #place placement
  let v = views[p.frame];
  let normal = inBasis(mat3x3f(v.right, v.down, v.back), sample.skin.n);
  var leaving = sample.direct + sample.scattered + lightLeft(0u) * sample.glow;
  // #place part
  let distanceM = length(p.toEyeM) + offsetM;
  let depth = p.pos.z * (length(p.toEyeM) / distanceM);
  let geometry = vec4u(pack2x16snorm(normal.xy), bitcast<u32>(normal.z), bitcast<u32>(fp), bitcast<u32>(distanceM));
  return GroundHit(geometry, vec4u(bitcast<vec3u>(leaving), row), depth);
}
