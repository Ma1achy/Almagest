// #import ./sample.wgsl
const LAMP_LOOKS = 8u;
// source: Fernando (2005), Percentage-Closer Soft Shadows: what stands between is looked for over the width of the lamp, then the half shade is as wide as the lamp is seen past it
fn lampShare(frame: u32, fromEyeM: vec3f, n: vec3f, light: u32) -> f32 {
  if (frame != u32(shadeView.frame) || light != shadeView.lampLight) { return 1.0; }
  let wideM = shadeView.lampWideM;
  let first = fromEyeM - shadeView.lampM;
  let texelM = 2.0 * length(first) / shadeView.texels;
  let v = first + n * texelM * (2.0 - 1.5 * abs(dot(n, normalize(first))));
  let face = lampFace(v);
  let at = lampClip(v, face, wideM);
  if (at.w <= wideM) { return 1.0; }
  let layer = u32(shadeView.squares) + face;
  let depth = wideM / max(at.w - texelM, wideM);
  let least = 1.0 / shadeView.texels;
  var wide = clamp(0.5 * wideM / at.w, 2.0 * least, 0.05);
  var stands = vec2f(0.0);
  var open = 0.0;
  for (var i = 0u; i < 2u * LAMP_LOOKS; i++) {
    let turn = 2.39996 * f32(i);
    let off = vec2f(cos(turn), sin(turn)) * sqrt((f32(i % LAMP_LOOKS) + 0.5) / f32(LAMP_LOOKS));
    let uv = clamp(0.5 + vec2f(0.5, -0.5) * at.xy / at.w + off * wide, vec2f(least), vec2f(1.0 - least));
    if (i >= LAMP_LOOKS) { open += textureSampleCompareLevel(shadeDepth, shadeNear, uv, layer, depth) / f32(LAMP_LOOKS); continue; }
    let held = textureLoad(shadeDepth, vec2u(uv * shadeView.texels), layer, 0);
    if (held > depth) { stands += vec2f(wideM / held, 1.0); }
    if (i + 1u < LAMP_LOOKS) { continue; }
    if (stands.y == 0.0) { return 1.0; }
    wide = clamp(0.5 * wideM * max(stands.y / stands.x - 1.0 / at.w, 0.0), 2.0 * least, 0.05);
  }
  return open;
}
