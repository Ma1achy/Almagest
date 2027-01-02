struct SurfaceTriangle {
  pointM: vec3f, row: u32,
  shape: vec3f, placement: f32,
  cause: Cause,
  incident: Incident,
}
@group(0) @binding(4) var<storage, read> triangles: array<SurfaceTriangle>;
struct Passage { transmission: vec3f, first: u32, scattered: vec3f, end: u32 }
@group(0) @binding(6) var<storage, read> paths: array<Passage>;
// source: first diffuse reflection in the rendering equation, with projected solid angles divided by pi.
fn groundReturn(index: u32) -> vec3f {
  let face = triangles[index];
  let light = face.incident;
  let skin = matter_skin(matter_of(unpack_material(face.row), face.shape));
  var irradiance = light.sky + light.direct * ((1.0 - light.shadow) * max(0.0, dot(face.shape, light.sun)));
  let path = paths[index];
  for (var i = path.first; i < path.end; i++) {
    let beam = paths[i];
    irradiance += beam.scattered * ((1.0 - bitcast<f32>(beam.end)) * max(0.0, dot(face.shape, beam.transmission)));
  }
  return irradiance * skin.sent;
}

fn sampleTriangle(p: SurfaceVertex, channel: u32, footprintM: f32) -> SurfaceSample {
  let face = triangles[p.triangle];
  var light = face.incident;
  var openSky = 1.0;
  var bounced = vec3f(0.0);
  let first = p.triangle * SURROUNDING;
  let above = environment(first + 3u);
  let ground = environment(first + 5u);
  let behind = environment(first + 7u);
  let water = environment(first + 9u);
  surfaceWeather = vec2f(ground.w, behind.w);
  let range = surrounding[first];
  for (var i = range.x; i < range.y; i++) {
    let item = surrounding[i];
    let share = bitcast<f32>(item.y);
    openSky -= share;
    bounced += share * groundReturn(item.x);
  }
  light.sky = max(openSky, 0.0) * light.sky + bounced;
  let last = surrounding[first + 2u];
  var s: SurfaceSample;
  var basis = mat3x3f(vec3f(1,0,0), vec3f(0,1,0), vec3f(0,0,1));
  var atM = face.pointM + p.offsetM;
  if (last.y == NO_ROW) {
    s = surfaceIn(unpack_material(face.row), face.pointM + p.offsetM, face.shape, normalize(p.toEyeM), footprintM, face.cause, face.placement, light, basis);
  } else {
    let cell = bitcast<vec3i>(vec3u(surrounding[first + 1u], last.x));
    let up = normalize(vec3f(cell) * GROUND_CELL + face.pointM);
    let altitudeM = bitcast<f32>(last.y) + dot(up, p.offsetM);
    let area = groundSupport(cell, face.pointM + p.offsetM);
    var cover: GroundCover;
    let start = cornerOffset(p.triangle);
    var cause = face.cause;
    if (start > 0u) {
      var rows: array<u32, 9>;
      for (var i = 0u; i < 8u; i++) { rows[i] = surrounding[start + i / 2u][i % 2u]; }
      rows[8] = surrounding[first + 11u].y;
      cover = pageCover(rows, p);
      cause.own = -1.0;
    } else {
      cover.rows[0] = face.row;
      cover.weights[0] = 1.0;
    }
    let skin = groundSkin(cover, area, altitudeM, face.shape, footprintM, cause);
    basis = skin.local.basis;
    atM = skin.local.atM;
    s = lightMatter(skin.recipe, skin.matter, skin.optics, face.shape, normalize(p.toEyeM), footprintM, skin.cause, select(face.placement, f32(skin.index), start > 0u), light, skin.lost);
  }
  let up = select(face.shape.xyz, above.xyz, above.w > 0.0);
  var irradiance = light.sky;
  let path = paths[p.triangle];
  throughAir = path.transmission;
  fromAir = path.scattered;
  for (var i = path.first; i <= max(path.end, path.first); i++) {
    let isFirst = i == path.first;
    var sun = light.sun;
    var width = light.angularRadiusRad;
    var clear = 1.0 - light.shadow;
    var flux = light.direct;
    var cause = s.cause;
    if (!isFirst) {
      let beam = paths[i - 1u];
      sun = beam.transmission;
      width = bitcast<f32>(beam.first);
      clear = 1.0 - bitcast<f32>(beam.end);
      flux = beam.scattered;
      cause = face.cause;
    } else {
      clear *= shadeShare(p.frame, -p.toEyeM, face.shape, 0u, true);
    }
    clear *= recipeSun(s.recipe, atM, inBasis(basis, face.shape), footprintM, cause, inBasis(basis, sun), width);
    if (isFirst) { s.incident.shadow = 1.0 - clear; }
    irradiance += flux * clear * clamp(dot(up, sun), 0.0, 1.0);
    s = sunOn(s, sun, width, flux * clear, select(channel, 0u, isFirst));
  }
  transmission = rec709_luma(matter_sky_behind(s.skin, vec3f(3.14159265), s.eye));
  if (above.w > 0.0 || water.w > 0.0) {
    let view = mirrorView(s.skin, face.shape, s.eye);
    let reflected = mix(ground.xyz, light.sky / 3.14159265, skyShare(view, up));
    let back = select(behind.xyz, water.xyz * irradiance / 3.14159265, water.w > 0.0);
    let ambient = hemisphereAmbient(s.skin.n, up, light.sky, ground.xyz);
    s.scattered = matterSurroundings(s.skin, s.eye, ambient, reflected, back);
    transmission = 0.0;
  }
  s.skin.open *= max(openSky, 0.0);
  return s;
}
