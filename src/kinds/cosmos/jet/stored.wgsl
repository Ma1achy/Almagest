// source: live-jets/bake.py decode, logarithmic 8-bit code to normalised emissivity.
fn fl_decode_log(code: vec4f, decades: f32) -> vec4f {
  let powered = pow(vec4f(10.0), (code - vec4f(1.0)) * decades);
  return select(vec4f(0.0), powered, code > vec4f(0.0));
}

fn fl_box_bounds(ro: vec3f, rd: vec3f, dims: vec3f) -> vec2f {
  let safe_rd = select(rd, vec3f(1e-9), abs(rd) < vec3f(1e-9));
  let inv_rd = vec3f(1.0) / safe_rd;
  let t_a = -ro * inv_rd;
  let t_b = (dims - ro) * inv_rd;
  let t_lo = min(t_a, t_b);
  let t_hi = max(t_a, t_b);
  return vec2f(max(t_lo.x, max(t_lo.y, t_lo.z)), min(t_hi.x, min(t_hi.y, t_hi.z)));
}
