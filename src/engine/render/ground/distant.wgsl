@fragment fn groundGeometry(vertex: SurfaceVertex) -> GroundGeometry {
  let p = enterPage(vertex);
  if (pages[p.page].relief != 0u && !pagePlace.met) { discard; }
  let normal = select(pages[p.page].facets[p.triangle].normal, pagePlace.normal, pagePlace.met);
  let distanceM = length(p.toEyeM);
  return GroundGeometry(bitcast<vec4u>(vec4f(normal, distanceM)), vec4u(p.page + 1u, vertex.triangle, NO_ROW, 0u), vertex.pos.z * (length(vertex.toEyeM) / distanceM));
}
