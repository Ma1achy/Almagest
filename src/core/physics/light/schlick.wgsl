// source: Schlick (1994), the mirrored share of a front that sends back `front` head on
fn schlick(front: f32, cosine: f32) -> f32 {
  let aside = clamp(1.0 - cosine, 0.0, 1.0);
  let square = aside * aside;
  return front + (1.0 - front) * square * square * aside;
}
