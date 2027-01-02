fn volumeBoxSpan(leastM: vec3f, sizeM: vec3f, ray: vec3f) -> vec2f {
  var startM = 0.0;
  var endM = length(leastM) + length(sizeM) + 1.0;
  for (var i = 0u; i < 3u; i++) {
    let lo = leastM[i];
    let hi = lo + sizeM[i];
    if (abs(ray[i]) < 1e-12) {
      if (lo > 0.0 || hi <= 0.0) { return vec2f(1.0, 0.0); }
    } else {
      let a = lo / ray[i];
      let b = hi / ray[i];
      startM = max(startM, min(a, b));
      endM = min(endM, max(a, b));
    }
  }
  return vec2f(startM, endM);
}

