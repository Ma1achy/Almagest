struct GroundGeometry {
  @location(0) shape: vec4u,
  @location(1) identity: vec4u,
  @builtin(frag_depth) depth: f32,
}

@fragment fn groundGeometry(vertex: SurfaceVertex) -> GroundGeometry {
  let fp = surfacePixelSizeM(dpdx(vertex.offsetM), dpdy(vertex.offsetM));
  acrossPage = dpdx(vertex.pageUV);
  downPage = dpdy(vertex.pageUV);
  // #place base
  let skin = groundSkin(cover, area, altitudeM, face.normal, fp, cause);
  // #place family
  contactPoint = groundContact(p, face, skin.local, skin.recipe, skin.cause, fp);
  // #place cliff
  var row = cover.rows[skin.index];
  if (contactPoint.stoneM > 0.0 && cover.rows[8] != NO_ROW) { row = cover.rows[8]; }
  let offsetM = contactPoint.offsetM;
  let shape = bitcast<vec4u>(vec4f(contactPoint.normal, offsetM));
  var blocked = 0u;
  if (contactPoint.found) {
    pointM -= eye * offsetM;
    for (var i = 0u; i < body.stars; i++) {
      let disc = bitcast<vec4f>(sunlight[starStart(body, i)]);
      let sun = normalize(disc.xyz - pointM);
      if (groundShadow(sun, fp) == 0.0) { blocked |= 1u << i; }
    }
  }
  let distanceM = length(p.toEyeM);
  let triangle = p.triangle | (u32(contactPoint.stoneM > 0.0) << 31u);
  let identity = vec4u(page + 1u, triangle, row, blocked);
  return GroundGeometry(shape, identity, p.pos.z * (distanceM / (distanceM + offsetM)));
}
