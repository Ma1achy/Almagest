fn waterCoat(r: MaterialRow, m: Matter, macroN: vec3f) {
  let subpixelVar = max(0.0, m.rough * m.rough - r.rough * r.rough);
  surfaceOptics.coat = clamp(m.wet, 0.0, 1.0);
  surfaceOptics.coatRough = sqrt(LEAST_ROUGH * LEAST_ROUGH + subpixelVar);
  surfaceOptics.coatN = macroN;
}
