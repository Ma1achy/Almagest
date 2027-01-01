struct ShadeSquare { clip: mat4x4f, texelM: f32, wide: f32, edge: f32, fades: f32 }
// source: shade/index.ts shadeWords, `at` is the way to a sun, or with one in its fourth number the place of a lamp from the eye
struct ShadeLight { at: vec4f, row: u32, first: u32, end: u32, looks: u32 }
struct ShadeView { leaf: vec3f, frame: u32, lights: array<ShadeLight, 2>, square: array<ShadeSquare, 9> }

fn shadeClip(fromEyeM: vec3f, square: u32) -> vec4f { return shadeView.square[square].clip * vec4f(fromEyeM, 1.0); }

fn shadeShare(frame: u32, fromEyeM: vec3f, n: vec3f, light: u32) -> f32 {
  let lit = shadeView.lights[min(light, 1u)];
  let end = lit.end * u32(all(vec2u(frame, light) == vec2u(shadeView.frame, lit.row)));
  let toward = normalize(lit.at.xyz - fromEyeM * lit.at.w);
  for (var i = lit.first; i < end; i++) {
    let square = shadeView.square[i];
    let texelM = square.texelM * shadeClip(fromEyeM, i).w;
    let at = shadeClip(fromEyeM + texelM * (n * (2.0 - 1.5 * abs(dot(n, toward))) + toward), i);
    let edge = max(abs(at.x), abs(at.y));
    if (edge > square.edge * at.w) { continue; }
    let uv = 0.5 + vec2f(0.5, -0.5) * at.xy / at.w;
    let depth = at.z / at.w;
    var open = 0.0;
    var stands = vec2f(0.0);
    for (var k = lit.looks * u32(lit.at.w == 0.0); k < 2u * lit.looks; k++) {
      // source: Fernando (2005), Percentage-Closer Soft Shadows; a lamp is as far across as its near plane is off, so a depth is half its width as seen there
      let wide = mix(0.5 * depth, clamp(0.5 * stands.x / max(stands.y, 1.0), square.wide, 0.05), f32(k >= lit.looks));
      let spot = uv + sqrt(f32(k % lit.looks) / f32(lit.looks - 1u)) * wide * vec2f(cos(2.4 * f32(k)), sin(2.4 * f32(k)));
      if (k >= lit.looks) { open += textureSampleCompareLevel(shadeDepth, shadeNear, spot, i, depth) / f32(lit.looks); continue; }
      let over = textureLoad(shadeDepth, vec2u(clamp(spot, vec2f(0.0), vec2f(0.999)) * vec2f(textureDimensions(shadeDepth))), i, 0) - depth;
      stands += vec2f(over, 1.0) * f32(over > 0.0);
    }
    return mix(open, 1.0, square.fades * smoothstep(0.8, 0.96, edge));
  }
  return 1.0;
}
