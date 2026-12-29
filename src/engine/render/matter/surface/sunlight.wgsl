// #import ../../shaders/phase.wgsl
@group(0) @binding(9) var<storage, read> sunlight: array<vec4u>;
struct Atmosphere {
  radiusM: f32, scaleM: f32, age: f32, exposure: f32,
  first: u32, spheres: u32, stars: u32, angles: u32,
}
fn atmosphere(index: u32) -> Atmosphere {
  let body = bitcast<vec4f>(sunlight[5u * index]);
  let info = sunlight[5u * index + 1u];
  return Atmosphere(body.x, body.y, body.z, body.w, info.x, info.y, info.z, info.w);
}
struct Shaft {
  sun: vec3f, radiusRad: f32, flux: vec3f, visible: f32,
  sky: vec3f, g: f32, vertical: vec3f, spread: vec3f,
}

// source: area of a circular segment divided by the area of its disc
fn discAbove(height: f32, radius: f32) -> f32 {
  if (height <= -radius) { return 0.0; }
  if (height >= radius) { return 1.0; }
  let x = height / radius;
  return (acos(-x) + x * sqrt(max(0.0, 1.0 - x * x))) / 3.14159265;
}

// source: intersection of two circles as segments about their common chord
fn visibleDisc(r: f32, other: f32, gap: f32) -> f32 {
  if (gap >= r + other) { return 1.0; }
  if (gap <= abs(r - other)) { return clamp(1.0 - other * other / (r * r), 0.0, 1.0); }
  let x = (gap * gap + r * r - other * other) / (2.0 * gap);
  return clamp(discAbove(x, r) - discAbove(x - gap, other) * (other * other / (r * r)), 0.0, 1.0);
}

fn shaftAt(body: Atmosphere, star: u32, pointM: vec3f, up: vec3f, altitudeM: f32) -> Shaft {
  let start = body.first + body.spheres + star * (2u + 2u * body.angles + select(0u, 1u, body.angles > 0u));
  let disc = bitcast<vec4f>(sunlight[start]);
  let power = sunlight[start + 1u];
  let toSun = disc.xyz - pointM;
  let sun = normalize(toSun);
  let radius = asin(clamp(disc.w / length(toSun), 0.0, 1.0));
  let elevation = dot(up, sun);
  var visible = discAbove(elevation, sin(radius));
  for (var i = 0u; i < body.spheres && visible > 0.0; i++) {
    if (i == power.w) { continue; }
    let blocker = bitcast<vec4f>(sunlight[body.first + i]);
    let offset = blocker.xyz - pointM;
    if (dot(offset, sun) <= 0.0 || length(offset) >= length(toSun)) { continue; }
    let other = asin(clamp(blocker.w / length(offset), 0.0, 1.0));
    let gap = 2.0 * asin(clamp(0.5 * length(normalize(offset) - sun), 0.0, 1.0));
    visible *= visibleDisc(radius, other, gap);
  }
  let flux = bitcast<vec3f>(power.xyz) * (dot(disc.xyz, disc.xyz) / dot(toSun, toSun));
  if (body.angles == 0u) {
    return Shaft(sun, radius, flux, visible, vec3f(0.0), 0.0, vec3f(1.0), vec3f(0.0));
  }
  let angle = sqrt(clamp(elevation, 0.0, 1.0)) * f32(body.angles - 1u);
  let left = min(u32(angle), body.angles - 2u);
  let f = angle - f32(left);
  let a = start + 2u + 2u * left;
  let beam = mix(bitcast<vec4f>(sunlight[a]), bitcast<vec4f>(sunlight[a + 2u]), f);
  let spread = mix(bitcast<vec4f>(sunlight[a + 1u]), bitcast<vec4f>(sunlight[a + 3u]), f);
  let vertical = start + 2u * body.angles;
  let trans = bitcast<vec4f>(sunlight[vertical]).xyz;
  let scatter = bitcast<vec4f>(sunlight[vertical + 2u]).xyz;
  // source: hydrostatic exponential column and Beer-Lambert attenuation
  let density = exp(-max(0.0, altitudeM) / body.scaleM);
  let through = pow(beam.xyz, vec3f(density));
  let sky = spread.xyz * (1.0 - through) / max(vec3f(1e-7), 1.0 - beam.xyz);
  return Shaft(sun, radius, flux * through, visible, flux * visible * sky, beam.w, trans, scatter);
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

// source: ray chords through an exponential spherical atmosphere, midpoint quadrature to a remaining column below float32 epsilon
fn skyColour(body: Atmosphere, eyeM: vec3f, ray: vec3f) -> vec4f {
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
    let pointM = eyeM + ray * (begin + (f32(i) + 0.5) * stepM);
    let altitudeM = max(0.0, length(pointM) - body.radiusM);
    let columns = exp(-altitudeM / body.scaleM) * stepM / body.scaleM;
    var layer = vec3f(1.0);
    for (var j = 0u; j < body.stars; j++) {
      let shaft = shaftAt(body, j, pointM, normalize(pointM), altitudeM);
      layer = pow(shaft.vertical, vec3f(columns));
      light += through * airLight(shaft, ray, layer);
    }
    through *= layer;
  }
  return vec4f(linear_to_srgb(light * body.exposure), 1.0 - rec709_luma(through));
}
