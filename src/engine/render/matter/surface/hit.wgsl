struct GroundHit {
  @location(0) geometry: vec4u,
  @location(1) radiance: vec4u,
  @builtin(frag_depth) depth: f32,
}

@fragment fn surfaceHit(p: SurfaceVertex) -> GroundHit {
  let fp = surfacePixelSizeM(dpdx(p.offsetM), dpdy(p.offsetM));
  acrossPage = dpdx(p.pageUV);
  downPage = dpdy(p.pageUV);
  let sample = sampleVertex(p, NO_ROW, fp);
  let v = views[p.frame];
  let normal = inBasis(mat3x3f(v.right, v.down, v.back), sample.skin.n);
  let leaving = sample.direct + sample.scattered + sample.glow;
  let distanceM = length(p.toEyeM) + contactPoint.offsetM;
  let depth = p.pos.z * (length(p.toEyeM) / distanceM);
  var row: u32;
  if (p.page == NO_ROW) { row = triangles[p.triangle].row; }
  else { row = soilRow(pages[p.page].body, u32(sample.placement)); }
  let geometry = vec4u(pack2x16snorm(normal.xy), bitcast<u32>(normal.z), bitcast<u32>(fp), bitcast<u32>(distanceM));
  return GroundHit(geometry, vec4u(bitcast<vec3u>(leaving), row), depth);
}
