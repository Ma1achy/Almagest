export const cracks = `
fn crackShare(r: MaterialRow, p: vec3f, fp: f32, far: f32, wide: f32) -> f32 {
  let f = shows(far, fp);
  var crack = min(1.0, 2.8 * wide / far);
  if (f > 0.0 && wide > 0.0) {
    let k = cells3(p / far + 0.05 * wave3(p * (2.0 / far), r.seed + 8u).xyz, r.seed + 7u);
    crack = mix(crack, line_of(k.edge * far, wide * 2.0 * mr(k.id, 1), fp), f);
  }
  return crack;
}
`;
