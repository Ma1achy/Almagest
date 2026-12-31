@fragment fn groundGeometry(vertex: SurfaceVertex) -> GroundGeometry {
  let p = enterPage(vertex);
  if (pages[p.page].relief != 0u && !pagePlace.met) { discard; return GroundGeometry(); }
  let facet = pages[p.page].facets[p.triangle];
  let basis = pageBasis(uprightAt(p));
  let chord = inBasis(basis, facet.normal);
  let bare = basis * normalize(vec3f(chord.xy / chord.z + ballLean(p.page, inBasis(basis, p.offsetM)), 1.0));
  let normal = select(bare, pagePlace.normal, pagePlace.met);
  let distanceM = length(p.toEyeM);
  return GroundGeometry(bitcast<vec4u>(vec4f(normal, distanceM)), vec4u(p.page + 1u, vertex.triangle, NO_ROW, 0u), vertex.pos.z * (length(vertex.toEyeM) / distanceM));
}
