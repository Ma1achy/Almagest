// #import ./soil.wgsl
// #import ./sunlight.wgsl
// #import ../../things/shade.wgsl
var<private> throughAir: vec3f = vec3f(1.0);
var<private> fromAir: vec3f;
var<private> transmission: f32;

fn sampleGround(p: SurfaceVertex, fp: f32, channel: u32) -> SurfaceSample {
  let page = p.page;
  let index = pages[page].body;
  let body = atmosphere(index);
  let face = pages[page].facets[p.triangle];
  let restM = face.restM + p.offsetM;
  let pointM = vec3f(face.cell) * GROUND_CELL + restM;
  let up = normalize(pointM);
  let altitudeM = face.altitudeM + dot(up, p.offsetM);
  let area = groundSupport(face.cell, restM);
  let eye = normalize(p.toEyeM);
  var rows: array<u32, 9>;
  for (var i = 0u; i < 9u; i++) { rows[i] = soilRow(index, i); }
  let cover = pageCover(rows, p);
  let cause = Cause(0.0, -1.0, dot(face.normal, up), body.age);
  let skin = groundSkin(cover, area, altitudeM, face.normal, fp, cause);
  let local = skin.local;
  let view = mirrorView(skin.optics, face.normal, eye);
  let mirrorRay = groundRay(view, up);
  var sample: SurfaceSample;
  var totalSky = vec3f(0.0);
  var totalGround = vec3f(0.0);
  var reflected = vec3f(0.0);
  var open = 1.0;
  for (var i = 0u; i < body.stars; i++) {
    let shaft = shaftAt(body, i, pointM, up, altitudeM);
    let terrain = terrainLight(page, p.triangle, shaft, mirrorRay);
    heightM = skin.contact.heightM;
    var visible = terrain.visible;
    if (visible > 0.0 && skin.recipe.relief > 0.0) {
      visible *= recipeSun(skin.recipe, local.atM, inBasis(local.basis, face.normal), fp, skin.cause, inBasis(local.basis, shaft.sun), shaft.radiusRad);
    }
    if (i == 0u && visible > 0.0) { visible *= shadeShare(pages[page].frame, -p.toEyeM, face.normal); }
    if (body.angles > 0u) {
      throughAir = pow(shaft.vertical, vec3f(columnsTo(body, altitudeM, up, p.toEyeM)));
      fromAir += airLight(shaft, -eye, throughAir);
    }
    open = terrain.open;
    totalSky += terrain.open * shaft.sky + terrain.bounce;
    totalGround += terrain.reflected;
    reflected += mix(terrain.reflected, shaft.sky / 3.14159265, skyShare(view, up) * terrain.open);
    if (i == 0u) {
      let light = Incident(shaft.sun, shaft.radiusRad, shaft.flux, 1.0 - visible, totalSky, body.exposure);
      sample = lightMatter(skin.recipe, skin.matter, skin.optics, face.normal, eye, fp, skin.cause, f32(skin.index), light, skin.lost);
    } else {
      sample = anotherSun(sample, shaft.sun, shaft.radiusRad, visible * shaft.flux, channel);
    }
  }
  sample.incident.sky = totalSky;
  let ambient = hemisphereAmbient(sample.skin.n, up, totalSky, totalGround);
  sample.scattered = matterSurroundings(sample.skin, eye, ambient, reflected, vec3f(0.0));
  transmission = rec709_luma(matter_sky_behind(sample.skin, vec3f(3.14159265), eye));
  sample.skin.open *= open;
  return sample;
}

fn pageCover(rows: array<u32, 9>, p: SurfaceVertex) -> GroundCover {
  let shares = soilWeights(SoilNode(p.low, p.high, p.fields));
  let pebbles = select(clamp(p.fields.z, 0.0, 1.0), 0.0, rows[8] == NO_ROW);
  var cover: GroundCover;
  cover.rows = rows;
  var total = 0.0;
  for (var i = 0u; i < 8u; i++) {
    if (cover.rows[i] != NO_ROW) { total += shares[i]; }
  }
  for (var i = 0u; i < 8u; i++) { cover.weights[i] = (1.0 - pebbles) * shares[i] / max(total, 1e-6); }
  cover.weights[8] = pebbles;
  surfaceWeather = p.fields.xy;
  cover.deposits = Deposits(p.bed, p.climate, p.flow, p.shoreM);
  if (p.fields.y <= 0.0 && p.climate.y > 0.0) { surfaceWeather = p.climate.xy; }
  surfaceWeather.x = max(surfaceWeather.x, p.flow.w);
  return cover;
}
