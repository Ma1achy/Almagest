fn sampleGround(vertex: SurfaceVertex, givenM: f32, channel: u32) -> SurfaceSample {
  // #place base
  // #place lying
  // #place contact
// #place soils-begin
  var skin = groundSkin(cover, area, altitudeM, face.normal, fp, cause);
// #place soils-end
  // #place law
  // #place intersection
  let local = skin.local;
  let view = mirrorView(skin.optics, face.normal, eye);
  let mirrorRay = groundRay(view, up);
  var sample: SurfaceSample;
  readSoils(index);
  var totalSky = vec3f(0.0);
  var totalGround = vec3f(0.0);
  var reflected = vec3f(0.0);
  var open = 1.0;
  for (var i = 0u; i < body.stars; i++) {
    let shaft = shaftAt(body, i, pointM, up, altitudeM);
    // #place around
    var visible = terrain.visible;
    // #place shadow
    heightM = skin.contact.heightM;
// #place bumps-begin
    if (visible > 0.0 && largestFeatureM(skin.recipe) > fp) {
      visible *= recipeSun(skin.recipe, local.atM, inBasis(local.basis, face.normal), fp, skin.cause, inBasis(local.basis, shaft.sun), shaft.radiusRad);
    }
// #place bumps-end
// #place air-begin
    if (body.angles > 0u) {
      throughAir = pow(shaft.vertical, vec3f(columnsTo(body, altitudeM, up, p.toEyeM)));
      fromAir += airLight(shaft, -eye, throughAir);
    }
// #place air-end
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
// #place transmission-begin
  transmission = rec709_luma(matter_sky_behind(sample.skin, vec3f(3.14159265), eye));
// #place transmission-end
  sample.skin.open *= open;
  return sample;
}
