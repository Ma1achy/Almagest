struct Atmosphere {
  radiusM: f32, scaleM: f32, age: f32, exposure: f32,
  first: u32, spheres: u32, stars: u32, angles: u32,
  swell: vec3f, shear: vec3f,
}
fn atmosphere(index: u32) -> Atmosphere {
  let body = bitcast<vec4f>(sunlight[7u * index]);
  let info = sunlight[7u * index + 1u];
  return Atmosphere(body.x, body.y, body.z, body.w, info.x, info.y, info.z, info.w,
    bitcast<vec4f>(sunlight[7u * index + 5u]).xyz, bitcast<vec4f>(sunlight[7u * index + 6u]).xyz);
}
// source: swellOf in datum-radius.ts, what a place gains where the figure is a ball
fn swollen(body: Atmosphere, v: vec3f) -> vec3f { return body.swell * v + body.shear.zzy * v.yxx + body.shear.yxx * v.zzy; }
fn onBall(body: Atmosphere, v: vec3f) -> vec3f { return v + swollen(body, v); }
// source: the radius of an ellipsoid along a direction and the normal on it; 1/sqrt(1+e) - 1 without the difference of two near numbers
fn figureRiseM(body: Atmosphere, way: vec3f) -> f32 {
  let gain = swollen(body, way);
  let e = dot(gain, 2.0 * way + gain);
  let s = sqrt(1.0 + e);
  return -body.radiusM * e / (s * (1.0 + s));
}
fn levelUp(body: Atmosphere, way: vec3f) -> vec3f { return normalize(onBall(body, onBall(body, way))); }
struct Shaft {
  sun: vec3f, radiusRad: f32, flux: vec3f, visible: f32,
  sky: vec3f, g: f32, vertical: vec3f, spread: vec3f,
}

// source: area of a circular segment divided by the area of its disc
fn discAbove(height: f32, radius: f32) -> f32 {
  if (height <= -radius) { return 0.0; }
  if (height >= radius) { return 1.0; }
  let x = height / radius;
  return (acos(clamp(-x, -1.0, 1.0)) + x * sqrt(max(0.0, 1.0 - x * x))) / 3.14159265;
}

// source: intersection of two circles as segments about their common chord
fn visibleDisc(r: f32, other: f32, gap: f32) -> f32 {
  if (gap >= r + other) { return 1.0; }
  if (gap <= abs(r - other)) { return clamp(1.0 - other * other / (r * r), 0.0, 1.0); }
  let x = (gap * gap + r * r - other * other) / (2.0 * gap);
  return clamp(discAbove(x, r) - discAbove(x - gap, other) * (other * other / (r * r)), 0.0, 1.0);
}

// source: drawnOut in makers/shared/light/sources.ts, where a flattened body is a ball
fn drawnOut(v: vec3f, stretch: vec3f) -> vec3f { return v + stretch * dot(stretch, v); }

// source: uniform stellar radiance, projected area integration over the union of foreground silhouettes and the horizon.
// source: Vogel equal-area disc sequence, 256 rays for overlapping partial silhouettes, checked against circle segments.
fn maskedDisc(body: Atmosphere, source: u32, pointM: vec3f, up: vec3f, dip: f32, sun: vec3f, sine: f32, distanceM: f32) -> f32 {
  let axis = normalize(cross(sun, select(vec3f(1,0,0), vec3f(0,1,0), abs(sun.x) > 0.5)));
  let across = cross(sun, axis);
  var visible = 0.0;
  for (var k = 0u; k < 256u; k++) {
    let angle = 2.39996323 * f32(k);
    let r = sine * sqrt((f32(k) + 0.5) / 256.0);
    let ray = sun * sqrt(1.0 - r*r) + r * (axis * cos(angle) + across * sin(angle));
    var clear = dot(up, ray) > -dip;
    for (var i = 0u; i < body.spheres && clear; i++) {
      if (i == source) { continue; }
      let sphere = bitcast<vec4f>(sunlight[body.first + 2u * i]);
      let stretch = bitcast<vec4f>(sunlight[body.first + 2u * i + 1u]).xyz;
      let d = sphere.xyz - pointM;
      clear = dot(d, ray) <= 0.0 || length(d) >= distanceM || length(cross(drawnOut(d, stretch), normalize(drawnOut(ray, stretch)))) >= sphere.w;
    }
    visible += f32(clear);
  }
  return visible / 256.0;
}

fn starStart(body: Atmosphere, star: u32) -> u32 {
  return body.first + 2u * body.spheres + star * (2u + 2u * body.angles + select(0u, 1u, body.angles > 0u));
}
fn shaftAt(body: Atmosphere, star: u32, pointM: vec3f, up: vec3f, altitudeM: f32, overlooksM: f32) -> Shaft {
  let start = starStart(body, star);
  let disc = bitcast<vec4f>(sunlight[start]);
  let power = sunlight[start + 1u];
  let toSun = disc.xyz - pointM;
  let sun = normalize(toSun);
  let radius = asin(clamp(disc.w / length(toSun), 0.0, 1.0));
  let elevation = dot(up, sun);
  // source: the sine of the angle by which the horizon of a ball lies below level for one who stands above it, cos a = R / (R + h)
  let dip = sqrt(overlooksM * (2.0 * body.radiusM + overlooksM)) / max(body.radiusM + overlooksM, 1.0);
  var visible = discAbove(elevation + dip, sin(radius));
  var clear = 1.0;
  for (var i = 0u; i < body.spheres && clear > 0.0; i++) {
    let blocker = bitcast<vec4f>(sunlight[body.first + 2u * i]);
    let stretch = bitcast<vec4f>(sunlight[body.first + 2u * i + 1u]).xyz;
    let offset = blocker.xyz - pointM;
    if (i == power.w || dot(offset, sun) <= 0.0 || length(offset) >= length(toSun)) { continue; }
    let toward = drawnOut(offset, stretch);
    let other = asin(clamp(blocker.w / length(toward), 0.0, 1.0));
    let gap = 2.0 * asin(clamp(0.5 * length(normalize(toward) - normalize(drawnOut(sun, stretch))), 0.0, 1.0));
    let part = visibleDisc(radius, other, gap);
    clear = min(clear, part);
    if (visible > 0.0 && visible < 1.0 && part > 0.0 && part < 1.0) {
      visible = maskedDisc(body, power.w, pointM, up, dip, sun, sin(radius), length(toSun));
      break;
    }
    visible = min(visible, part);
  }
  let flux = bitcast<vec3f>(power.xyz) * (dot(disc.xyz, disc.xyz) / dot(toSun, toSun));
  if (body.angles == 0u) {
    return Shaft(sun, radius, flux, visible, vec3f(0.0), 0.0, vec3f(1.0), vec3f(0.0));
  }
  // source: daylight.ts DUSK_FROM, knots even in the signed root of the sine of the elevation, from dusk to the zenith
  let angle = clamp((sign(elevation) * sqrt(abs(elevation)) + 0.6) / 1.6, 0.0, 1.0) * f32(body.angles - 1u);
  let a = start + 2u + 2u * min(u32(angle), body.angles - 2u);
  let f = angle - f32((a - start) / 2u - 1u);
  // source: (1 - b^d) / (1 - b) goes to d as b goes to 1, for air that takes nothing
  let beam = min(mix(bitcast<vec4f>(sunlight[a]), bitcast<vec4f>(sunlight[a + 2u]), f), vec4f(0.9999));
  let spread = mix(bitcast<vec4f>(sunlight[a + 1u]), bitcast<vec4f>(sunlight[a + 3u]), f);
  // source: hydrostatic exponential column and Beer-Lambert attenuation
  let through = pow(beam.xyz, vec3f(exp(-max(0.0, altitudeM) / body.scaleM)));
  let sky = spread.xyz * (1.0 - through) / (1.0 - beam.xyz);
  return Shaft(sun, radius, flux * through, visible, flux * clear * sky, beam.w,
    bitcast<vec4f>(sunlight[start + 2u * body.angles]).xyz, bitcast<vec4f>(sunlight[start + 2u * body.angles + 2u]).xyz);
}

// source: single scattering along an exponential air column, Cornette-Shanks phase function
fn airLight(shaft: Shaft, ray: vec3f, transmission: vec3f) -> vec3f {
  let scattered = shaft.spread * (1.0 - transmission) / max(vec3f(1e-7), 1.0 - shaft.vertical);
  return shaft.flux * shaft.visible * scattered * phase_cs(clamp(dot(ray, shaft.sun), -1.0, 1.0), shaft.g);
}

fn columnsTo(body: Atmosphere, altitudeM: f32, up: vec3f, toEyeM: vec3f) -> f32 {
  let radius = body.radiusM + altitudeM;
  let riseM = (2.0 * radius * dot(up, toEyeM) + dot(toEyeM, toEyeM)) / (length(radius * up + toEyeM) + radius);
  let rise = max(0.0, riseM) / body.scaleM;
  var mean = 1.0 - 0.5 * rise;
  if (rise > 0.001) { mean = (1.0 - exp(-rise)) / rise; }
  return length(toEyeM) * mean * exp(-max(0.0, altitudeM) / body.scaleM) / body.scaleM;
}
