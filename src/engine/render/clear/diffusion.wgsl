struct ClrDiffusion {
  reflection: vec3f,
  transmission: vec3f,
  wrap: vec3f,
  opticalDepth: vec3f,
}

// source: Farrell, Patterson & Wilson (1992) Med. Phys. 19, 879 diffusion reflectance and effective attenuation.
fn clr_diffusion(index: f32, absorptionPerM: vec3f, scatteringPerM: vec3f, asymmetry: f32, scaleM: f32, chordM: f32) -> ClrDiffusion {
  let fdr = -1.4399 / (index * index) + 0.7099 / index + 0.6681 + 0.0636 * index;
  let boundary = (1.0 + fdr) / max(1e-4, 1.0 - fdr);
  let absorption = max(vec3f(1e-6), absorptionPerM);
  let reduced = max(vec3f(0.0), scatteringPerM * (1.0 - clamp(asymmetry, -0.98, 0.98)));
  let extinction = absorption + reduced;
  let albedo = reduced / extinction;
  let s = sqrt(3.0 * (vec3f(1.0) - albedo));
  let reflection = 0.5 * albedo * (vec3f(1.0) + exp(-(4.0 / 3.0) * boundary * s)) * exp(-s);
  let effectivePerM = sqrt(3.0 * absorption * extinction);
  let pathM = 1.0 / max(vec3f(1e-6), effectivePerM);
  let opticalDepth = effectivePerM * chordM;
  let transmission = select(vec3f(0.0), albedo * exp(-min(vec3f(80.0), opticalDepth)), chordM > 0.0);
  return ClrDiffusion(reflection, transmission, pathM / (pathM + vec3f(scaleM)), opticalDepth);
}
