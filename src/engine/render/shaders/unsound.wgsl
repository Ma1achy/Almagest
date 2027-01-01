// source: IEEE 754 binary32, infinity and what is no number have every bit of the exponent; read by the bits, since a shader may take it that neither exists
fn pic_unsound(light: vec3f) -> bool {
  return any((bitcast<vec3u>(light) & vec3u(0x7f800000u)) == vec3u(0x7f800000u));
}
