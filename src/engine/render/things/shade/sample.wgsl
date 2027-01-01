// #import ./faces.wgsl
struct ShadeSquare { middle: vec3f, halfM: f32 }
struct ShadeView {
  x: vec3f, squares: f32,
  y: vec3f, texels: f32,
  z: vec3f, deepM: f32,
  leaf: vec3f, frame: f32,
  square: array<ShadeSquare, 3>,
  lampM: vec3f, lampWideM: f32,
  lampLight: u32,
}
fn onLight(fromEyeM: vec3f) -> vec3f { return vec3f(dot(shadeView.x, fromEyeM), dot(shadeView.y, fromEyeM), dot(shadeView.z, fromEyeM)); }

fn shadeClip(fromEyeM: vec3f, square: u32) -> vec4f {
  if (square >= u32(shadeView.squares)) { return lampClip(fromEyeM - shadeView.lampM, square - u32(shadeView.squares), shadeView.lampWideM); }
  let s = shadeView.square[square];
  let at = onLight(fromEyeM) - s.middle;
  return vec4f(at.x / s.halfM, at.y / s.halfM, 0.5 + 0.5 * at.z / shadeView.deepM, 1.0);
}

fn shadeShare(frame: u32, fromEyeM: vec3f, n: vec3f) -> f32 {
  if (frame != u32(shadeView.frame)) { return 1.0; }
  for (var i = 0u; i < u32(shadeView.squares); i++) {
    let s = shadeView.square[i];
    let texelM = 2.0 * s.halfM / shadeView.texels;
    let slant = clamp(1.0 - abs(dot(n, shadeView.z)), 0.0, 1.0);
    let at = onLight(fromEyeM + n * texelM * (0.5 + 1.5 * slant)) - s.middle;
    let edge = max(abs(at.x), abs(at.y)) / s.halfM;
    if (edge > 0.96) { continue; }
    let uv = vec2f(0.5 + 0.5 * at.x / s.halfM, 0.5 - 0.5 * at.y / s.halfM);
    let depth = 0.5 + 0.5 * (at.z + texelM) / shadeView.deepM;
    let step = 0.75 / shadeView.texels;
    var open = textureSampleCompareLevel(shadeDepth, shadeNear, uv, i, depth);
    open += textureSampleCompareLevel(shadeDepth, shadeNear, uv + vec2f(step, step), i, depth);
    open += textureSampleCompareLevel(shadeDepth, shadeNear, uv + vec2f(-step, step), i, depth);
    open += textureSampleCompareLevel(shadeDepth, shadeNear, uv + vec2f(step, -step), i, depth);
    open += textureSampleCompareLevel(shadeDepth, shadeNear, uv - vec2f(step, step), i, depth);
    let share = 0.2 * open;
    if (i + 1u == u32(shadeView.squares)) { return mix(share, 1.0, smoothstep(0.8, 0.96, edge)); }
    return share;
  }
  return 1.0;
}
