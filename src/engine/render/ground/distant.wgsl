@fragment fn groundGeometry(vertex: SurfaceVertex) -> GroundGeometry {
  let p = enterPage(vertex);
  if (pages[p.page].relief != 0u && !pagePlace.met) { discard; return GroundGeometry(); }
  let facet = pages[p.page].facets[p.triangle];
  var normal = pagePlace.normal;
  if (!pagePlace.met) {
    pagePlace.basis = pageBasis(uprightAt(p));
    let chord = inBasis(pagePlace.basis, facet.normal);
    pagePlace.du = acrossGround(p.uPerM, chord);
    pagePlace.dv = acrossGround(p.vPerM, chord);
    let lean = ballLean(pages[p.page].shell.w + facet.altitudeM, p.triangle, p.pageUV * RELIEF_CELLS);
    normal = pagePlace.basis * normalize(vec3f(chord.xy / chord.z + lean, 1.0));
  }
  let distanceM = length(p.toEyeM);
  return GroundGeometry(bitcast<vec4u>(vec4f(normal, distanceM)), vec4u(p.page + 1u, vertex.triangle, NO_ROW, 0u), vertex.pos.z * (length(vertex.toEyeM) / distanceM));
}
