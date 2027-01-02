fn surfaceSample(row: u32, pointM: vec3f, shape: vec3f, eye: vec3f, footprintM: f32, cause: Cause, placement: f32, light: Incident) -> SurfaceSample {
  let s = surfaceIn(unpack_material(row), pointM, shape, eye, footprintM, cause, placement, light, mat3x3f(vec3f(1,0,0), vec3f(0,1,0), vec3f(0,0,1)));
  return sunOn(s, light.sun, light.angularRadiusRad, light.direct * (1.0 - light.shadow), 0u);
}
fn surfaceIn(recipe: MaterialRow, pointM: vec3f, shape: vec3f, eye: vec3f, footprintM: f32, cause: Cause, placement: f32, light: Incident, basis: mat3x3f) -> SurfaceSample {
  reliefSlope2 = 0.0;
  let young = mat_young(recipe, pointM, inBasis(basis, shape), footprintM, cause);
  let lost = reliefSlope2;
  let aged = mat_aged(recipe, young, pointM, footprintM, cause);
  var matter = surfaceMaterial(recipe, pointM, inBasis(basis, shape), footprintM, aged);
  matter.n = basis * matter.n;
  surfaceOptics.coatN = basis * surfaceOptics.coatN;
  surfaceOptics.glintN = basis * surfaceOptics.glintN;
  surfaceOptics.macroN = basis * surfaceOptics.macroN;
  var skin = matter_skin(matter);
  skin.loose = recipe.loose;
  return lightMatter(recipe, matter, skin, shape, eye, footprintM, cause, placement, light, lost);
}
