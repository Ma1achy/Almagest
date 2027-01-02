struct Transect {
  normal: vec3f, flowMS: vec3f, grade: f32, age: f32, wet: f32,
}

// source: test conditions. A 256 m catchment, 10 cm relief at one metre, one metre per second downhill at unit slope. Water table through the origin.
fn transect(p: vec3f, n: vec3f, fp: f32, age: f32, wet: f32, seed: u32) -> Transect {
  let sizeM = 256.0;
  let relief = 0.1;
  heightM = 0.0;
  let current = bumps(vec3f(0.0), relief, sizeM, 1.0, seed);
  let flowMS = n * dot(n, current.xyz) - current.xyz;
  heightM = 0.0;
  let datum = bumps(vec3f(0.0), relief, sizeM, fp, seed);
  let originM = heightM;
  heightM = 0.0;
  let terrain = bumps(p, relief, sizeM, fp, seed);
  let levelM = heightM;
  let altitudeM = levelM - originM;
  heightM = 0.0;
  let fall = n * dot(n, terrain.xyz) - terrain.xyz;
  let shape = bend(n, terrain.xyz);
  let bandM = max(2.0 * relief, max(fp * length(fall), 0.9 * fp));
  let grade = 2.0 * smoothstep(-bandM, bandM, altitudeM) - 1.0;
  let damp = select(wet, 0.5 - 0.5 * grade, wet < 0.0);
  let wear = age + min(age, 1.0 - age) * grade;
  return Transect(shape, flowMS, grade, wear, damp);
}
