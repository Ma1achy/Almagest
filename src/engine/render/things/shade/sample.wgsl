// source: shade/index.ts squareSeen, `across` and `down` are what a depth grows by over the whole square on a plane, for each part of its normal
struct ShadeSquare { clip: mat4x4f, texelM: f32, wide: f32, edge: f32, fades: f32, across: vec3f, down: vec3f }
// source: shade/index.ts shadeWords, `at` is the way to a sun, or with one in its fourth number the place of a lamp from the eye
struct ShadeLight { at: vec4f, row: u32, first: u32, end: u32, looks: u32 }
struct ShadeView { leaf: vec3f, frame: u32, lights: array<ShadeLight, 2>, square: array<ShadeSquare, 9> }

fn shadeClip(fromEyeM: vec3f, square: u32) -> vec4f { return shadeView.square[square].clip * vec4f(fromEyeM, 1.0); }

// source: OURS, `bare` is the ground, which stands in no square and so cannot shade itself
fn shadeShare(frame: u32, fromEyeM: vec3f, n: vec3f, light: u32, bare: bool) -> f32 {
  let lit = shadeView.lights[min(light, 1u)];
  let toward = normalize(lit.at.xyz - fromEyeM * lit.at.w);
  let faces = dot(n, toward);
  var open = 1.0;
  var left = 1.0;
  for (var i = lit.first; i < lit.end * u32(all(vec2u(frame, light) == vec2u(shadeView.frame, lit.row))) && left > 0.0; i++) {
    let square = shadeView.square[i];
    let here = shadeClip(fromEyeM, i);
    let edge = max(abs(here.x), abs(here.y));
    if (edge > square.edge * here.w) { continue; }
    let at = shadeClip(fromEyeM + f32(!bare || lit.at.w > 0.0) * square.texelM * here.w * (n * (2.0 - 1.5 * abs(faces)) + toward), i);
    let uv = 0.5 + vec2f(0.5, -0.5) * at.xy / at.w;
    // source: Microsoft Learn, Cascaded Shadow Maps (opened 2027-01-01), each look is held against the plane of what is lit; ESTIMATE, a face steeper to the sun than twenty to one takes next to no light
    let tilt = f32(bare) * vec2f(dot(n, square.across), dot(n, square.down)) / (max(abs(faces), 0.05) * select(-1.0, 1.0, faces > 0.0));
    // source: OURS, a look is the mean of four cells about it, and what stands on the plane counts in each, however low it is
    let depth = at.z / at.w - (abs(tilt.x) + abs(tilt.y)) / f32(textureDimensions(shadeDepth).x);
    let part = left * (1.0 - square.fades * smoothstep(0.8, 0.96, edge / here.w));
    left -= part;
    var stands = vec2f(0.0);
    for (var k = lit.looks * u32(lit.at.w == 0.0); k < 2u * lit.looks; k++) {
      // source: Fernando (2005), Percentage-Closer Soft Shadows; a lamp is as far across as its near plane is off, so a depth is half its width as seen there
      let wide = mix(0.5 * depth, clamp(0.5 * stands.x / max(stands.y, 1.0), square.wide, 0.05), f32(k >= lit.looks));
      let way = sqrt(f32(k % lit.looks) / f32(lit.looks - 1u)) * wide * vec2f(cos(2.4 * f32(k)), sin(2.4 * f32(k)));
      if (k >= lit.looks) { open -= part * (1.0 - textureSampleCompareLevel(shadeDepth, shadeNear, uv + way, i, depth + dot(tilt, way))) / f32(lit.looks); continue; }
      let over = textureLoad(shadeDepth, vec2u(clamp(uv + way, vec2f(0.0), vec2f(0.999)) * vec2f(textureDimensions(shadeDepth))), i, 0) - depth;
      stands += vec2f(over, 1.0) * f32(over > 0.0);
    }
  }
  return open;
}
