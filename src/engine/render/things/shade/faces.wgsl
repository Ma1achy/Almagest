// source: OURS, the six faces of a cube about a lamp: along each axis and back, in the axes of the frame that is lit
fn lampFace(fromLampM: vec3f) -> u32 {
  let far = abs(fromLampM);
  let axis = select(select(2u, 1u, far.y >= far.z), 0u, far.x >= max(far.y, far.z));
  return 2u * axis + select(0u, 1u, fromLampM[axis] < 0.0);
}

fn lampClip(fromLampM: vec3f, face: u32, nearM: f32) -> vec4f {
  let axis = face / 2u;
  let side = 1.0 - 2.0 * f32(face & 1u);
  return vec4f(fromLampM[(axis + 1u) % 3u], -side * fromLampM[(axis + 2u) % 3u], nearM, side * fromLampM[axis]);
}
