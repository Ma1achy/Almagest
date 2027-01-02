@fragment fn groundGeometry(p: SurfaceVertex) -> GroundGeometry {
  let normal = pages[p.page].facets[p.triangle].normal;
  return GroundGeometry(bitcast<vec4u>(vec4f(normal, length(p.toEyeM))), vec4u(p.page + 1u, p.triangle, NO_ROW, 0u), p.pos.z);
}
