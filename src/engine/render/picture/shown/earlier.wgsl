struct EarlierEye {
  right: vec4f, down: vec4f, ahead: vec4f, movedM: vec4f,
  halfPx: vec2f, focalPx: f32, earlierFocalPx: f32,
}

fn earlier_way(eye: EarlierEye, px: u32, py: u32) -> vec3f {
  let way = normalize(vec3f(vec2f(f32(px), f32(py)) + 0.5 - eye.halfPx, eye.focalPx));
  return vec3f(dot(eye.right.xyz, way), dot(eye.down.xyz, way), dot(eye.ahead.xyz, way));
}

fn earlier_place(eye: EarlierEye, way: vec3f, depthM: f32) -> vec3f {
  var at = way;
  if (depthM < 1e37 && any(eye.movedM.xyz != vec3f(0.0))) { at = way * depthM + eye.movedM.xyz; }
  return vec3f(eye.halfPx + eye.earlierFocalPx * at.xy / at.z, at.z);
}
