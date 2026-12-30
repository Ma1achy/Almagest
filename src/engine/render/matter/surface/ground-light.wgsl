fn sampleGround(vertex: SurfaceVertex, fp: f32, channel: u32) -> SurfaceSample {
  var p = vertex;
  let page = p.page;
  let index = pages[page].body;
  let body = atmosphere(index);
  var face = pages[page].facets[p.triangle];
  let restM = face.restM + p.offsetM;
  var pointM = vec3f(face.cell) * GROUND_CELL + restM;
  let up = normalize(pointM);
  var altitudeM = face.altitudeM + dot(up, p.offsetM);
  let area = groundSupport(face.cell, restM);
  let eye = normalize(p.toEyeM);
  var rows: array<u32, 9>;
  for (var i = 0u; i < 9u; i++) { rows[i] = soilRow(index, i); }
  var cover = pageCover(rows, p);
  let cause = Cause(0.0, -1.0, dot(face.normal, up), body.age);
  var skin = groundSkin(cover, area, altitudeM, face.normal, fp, cause);
  // #place intersection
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
    var visible = terrain.visible;
    // #place shadow
    heightM = skin.contact.heightM;
    if (visible > 0.0 && skin.recipe.relief > 0.0) {
      visible *= recipeSun(skin.recipe, local.atM, inBasis(local.basis, face.normal), fp, skin.cause, inBasis(local.basis, shaft.sun), shaft.radiusRad);
    }
    if (body.angles > 0u) {
      throughAir = pow(shaft.vertical, vec3f(columnsTo(body, altitudeM, up, p.toEyeM)));
      fromAir += airLight(shaft, -eye, throughAir);
    }
    open = terrain.open;
    totalSky += terrain.open * shaft.sky + terrain.bounce;
    totalGround += terrain.reflected;
    reflected += mix(terrain.reflected, shaft.sky / 3.14159265, skyShare(view, up) * terrain.open);
    if (i == 0u) {
      visible *= shadeShare(pages[page].frame, -p.toEyeM, face.normal);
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
