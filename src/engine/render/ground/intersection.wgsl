    let offset = -eye * contactPoint.offsetM;
    p.toEyeM -= offset;
    p.offsetM += offset;
    pointM += offset;
    altitudeM += dot(up, offset);
    face.normal = contactPoint.normal;
    if (contactPoint.stoneM > 0.0 && cover.rows[8] != NO_ROW) {
      cover.weights = array<f32, 9>();
      cover.weights[8] = 1.0;
    }
    area = groundSupport(face.cell, restM + offset);
