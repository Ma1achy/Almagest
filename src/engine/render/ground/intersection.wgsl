contactPoint = groundContact(p, face, skin.local, skin.recipe, skin.cause, fp);
  if (contactPoint.found) {
    let offset = -eye * contactPoint.offsetM;
    p.toEyeM -= offset;
    p.offsetM += offset;
    pointM += offset;
    altitudeM += dot(up, offset);
    face.normal = contactPoint.normal;
    if (contactPoint.stoneM > 0.0 && cover.rows[8] != NO_ROW) {
      for (var i = 0u; i < 8u; i++) { cover.weights[i] = 0.0; }
      cover.weights[8] = 1.0;
    }
    skin = groundSkin(cover, groundSupport(face.cell, restM + offset), altitudeM, face.normal, fp, cause);
  }
