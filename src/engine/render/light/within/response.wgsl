struct WithinExit {
  ballistic: vec3f,
  single: vec3f,
  multiple: vec3f,
  radialMomentM: vec3f,
}

struct WithinLight {
  singleWm2Sr: vec3f,
  diffuseWm2Sr: vec3f,
  radiusPx: vec3f,
  transmission: vec3f,
  reflection: vec3f,
}

fn within_at_length(shorter: WithinExit, longer: WithinExit, limitsM: vec2f, chordM: f32) -> WithinExit {
  if (limitsM.x == limitsM.y) { return shorter; }
  let weight = clamp((chordM - limitsM.x) / (limitsM.y - limitsM.x), 0.0, 1.0);
  return WithinExit(mix(shorter.ballistic, longer.ballistic, weight), mix(shorter.single, longer.single, weight),
    mix(shorter.multiple, longer.multiple, weight), mix(shorter.radialMomentM, longer.radialMomentM, weight));
}

// source: Lambertian exitance divided by pi. Christensen & Burley (2015) radial mean = (d + 3 * 3d) / 4.
fn within_light(front: WithinExit, rear: WithinExit, frontWm2: vec3f, rearWm2: vec3f, pixelM: f32) -> WithinLight {
  let single = front.single * frontWm2 + rear.single * rearWm2;
  let multiple = front.multiple * frontWm2 + rear.multiple * rearWm2;
  let energy = front.multiple + rear.multiple;
  let moment = front.radialMomentM + rear.radialMomentM;
  var radiusPx = vec3f(0.0);
  for (var band = 0u; band < 3u; band++) {
    if (multiple[band] > 0.0) {
      let weighted = front.radialMomentM[band] * frontWm2[band] + rear.radialMomentM[band] * rearWm2[band];
      radiusPx[band] = weighted / (2.5 * pixelM * multiple[band]);
    } else if (energy[band] > 0.0) {
      radiusPx[band] = moment[band] / (2.5 * pixelM * energy[band]);
    }
  }
  return WithinLight(single / 3.14159265359, multiple / 3.14159265359, radiusPx, rear.ballistic, front.ballistic);
}
