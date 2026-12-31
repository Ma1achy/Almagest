@fragment fn groundGeometry(vertex: SurfaceVertex) -> GroundGeometry {
  // #place base
  let skin = groundSkin(cover, area, altitudeM, face.normal, fp, cause);
  // #place family
  contactPoint = groundContact(body, pointM, p, face, skin.local, skin.recipe, skin.cause, fp);
  // #place cliff
  var row = cover.rows[skin.index];
  let stone = contactPoint.stoneM > 0.0 && cover.rows[8] != NO_ROW;
  if (stone) { row = cover.rows[8]; }
  let offsetM = contactPoint.offsetM;
  let distanceM = length(p.toEyeM) + offsetM;
  let triangle = vertex.triangle | (u32(stone) << 31u);
  let identity = vec4u(page + 1u, triangle, row, contactPoint.blocked);
  return GroundGeometry(bitcast<vec4u>(vec4f(contactPoint.normal, distanceM)), identity, vertex.pos.z * (length(vertex.toEyeM) / distanceM));
}
