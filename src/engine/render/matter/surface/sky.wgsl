// source: two-point Gauss-Legendre quadrature on each interval of a spherical exponential atmosphere
fn chordColumns(body: Atmosphere, midM: vec3f, stepM: vec3f) -> f32 {
  let offsetM = stepM / sqrt(12.0);
  let heightsM = max(vec2f(0.0), vec2f(length(midM - offsetM), length(midM + offsetM)) - body.radiusM);
  let densities = exp(-heightsM / body.scaleM);
  return (densities.x + densities.y) * (0.5 * length(stepM) / body.scaleM);
}

// source: ray chords through an exponential spherical atmosphere, 16 transport samples to a remaining column below float32 epsilon
fn skyColour(body: Atmosphere, seenFromM: vec3f, seenAlong: vec3f) -> vec4f {
  let eyeM = onBall(body, seenFromM);
  let bent = onBall(body, seenAlong);
  let ray = normalize(bent);
  let edgeM = body.radiusM + 16.0 * body.scaleM;
  let along = dot(eyeM, ray);
  let side = length(cross(eyeM, ray));
  if (side >= edgeM) { return vec4f(0.0); }
  let halfM = sqrt((edgeM - side) * (edgeM + side));
  let begin = max(0.0, -along - halfM);
  var end = halfM - along;
  if (along < 0.0 && side < body.radiusM) {
    end = min(end, -along - sqrt((body.radiusM - side) * (body.radiusM + side)));
  }
  if (end <= begin) { return vec4f(0.0); }
  let stepM = (end - begin) / 16.0;
  var light = vec3f(0.0);
  var through = vec3f(1.0);
  for (var i = 0u; i < 16u; i++) {
    let goneM = begin + (f32(i) + 0.5) * stepM;
    let pointM = eyeM + ray * goneM;
    let altitudeM = max(0.0, length(pointM) - body.radiusM);
    let columns = chordColumns(body, pointM, ray * stepM);
    var layer = vec3f(1.0);
    for (var j = 0u; j < body.stars; j++) {
      let shaft = shaftAt(body, j, seenFromM + seenAlong * (goneM / length(bent)), normalize(onBall(body, pointM)), altitudeM, altitudeM);
      layer = pow(shaft.vertical, vec3f(columns));
      light += through * airLight(shaft, seenAlong, layer);
    }
    through *= layer;
  }
  return vec4f(linear_to_srgb(light * body.exposure), 1.0 - rec709_luma(through));
}
