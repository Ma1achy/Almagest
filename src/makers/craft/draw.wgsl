// What all craft share (src/makers/craft): corners as solid.ts packs them, plain bodies for far off, and what a stuff looks like at a point.
fn craft_corner(first: u32, v: u32) -> Vertex {
  let o = first + 6u * v;
  let what = pool[o + 4u];
  return Vertex(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), unfolded(unpack2x16snorm(pool[o + 3u])),
    unpack2x16unorm(pool[o + 5u]) * 64.0, what & 255u, 0.0, f32((what >> 16u) & 255u) / 255.0);
}
// A drum of six sides along z, or a box; 72 corners.
fn craft_body(half: vec3f, round: bool, stuff: u32, v: u32) -> Vertex {
  let c = v % 6u;
  let x = f32(c == 1u || c == 2u || c == 4u);
  let y = f32(c == 2u || c == 4u || c == 5u);
  let k = v / 6u;
  if (round) {
    // As wide as shows the same breadth on average as the drum.
    let grow = 1.0471976;
    let a = 1.0471976 * (f32(k % 6u) + x);
    let side = vec3f(cos(a), sin(a), 0.0);
    if (k < 6u) { return Vertex(vec3f(side.xy * half.xy * grow, (2.0 * y - 1.0) * half.z), side, vec2f(0.0), stuff, 0.0, 0.5); }
    let top = k >= 9u;
    // Each end is a fan of six; two of its triangles to six corners.
    let t = (v - 36u) % 18u / 3u;
    let e = 1.0471976 * f32(t + v % 3u - 1u);
    let rim = select(vec2f(cos(e), sin(e)) * half.xy * grow, vec2f(0.0), v % 3u == 0u);
    let face = select(-1.0, 1.0, top);
    return Vertex(vec3f(rim, face * half.z), vec3f(0.0, 0.0, face), vec2f(0.0), stuff, 0.0, 0.5);
  }
  if (k >= 6u) { return Vertex(half, vec3f(0.0, 0.0, 1.0), vec2f(0.0), stuff, 0.0, 0.5); }
  let far = 2.0 * f32(k & 1u) - 1.0;
  let u = 2.0 * x - 1.0;
  let w = 2.0 * y - 1.0;
  switch k / 2u {
    case 0u: { return Vertex(half * vec3f(far, u, w), vec3f(far, 0.0, 0.0), vec2f(0.0), stuff, 0.0, 0.5); }
    case 1u: { return Vertex(half * vec3f(u, far, w), vec3f(0.0, far, 0.0), vec2f(0.0), stuff, 0.0, 0.5); }
    default: { return Vertex(half * vec3f(u, w, far), vec3f(0.0, 0.0, far), vec2f(0.0), stuff, 0.0, 0.5); }
  }
}

// Share of a pixel fp wide that lines `wide` m broad take, one every `step` m, at x.
fn craft_lines(x: f32, step: f32, wide: f32, fp: f32) -> f32 {
  let d = abs(fract(x / step + 0.5) - 0.5) * step;
  let here = clamp((0.5 * (wide + fp) - d) / max(fp, 1e-6), 0.0, min(1.0, wide / max(fp, 1e-6)));
  return mix(here, wide / step, smoothstep(0.3, 0.8, fp / step));
}
// A sheet has two faces and is drawn once: the one that is looked at. `it.at` is the thing's origin from the eye on the view's axes.
fn craft_facing(it: Head, p: vec3f, n: vec3f) -> vec3f {
  let eye = -vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z));
  return select(n, -n, dot(n, normalize(eye - p)) < -0.15);
}
// `with`: what the lines of its pattern are made of. `hot`: how warm the coolers of a drive are, K; 0: as warm as the place.
// `lit`: colour temperature of the lamps in its rooms, K; 0: dark.
fn craft_matter(row: u32, line: u32, h: Hit, n: vec3f, up: f32, fp: f32, hot: f32, lit: f32) -> Matter {
  let cause = Cause(h.edge, h.own, up, 0.3);
  if (h.part == CRAFT_CELL) {
    // Cells 8 cm across, with the thread of metal that gathers their current.
    let thread = max(craft_lines(h.uv.x, 0.08, 0.003, fp), craft_lines(h.uv.y, 0.08, 0.003, fp));
    var m = mat_mixed(vec4u(row, line, row, row), vec4f(1.0 - thread, thread, 0.0, 0.0), h.p, n, fp, cause);
    m.shade *= 0.9 + 0.2 * h.own;
    return m;
  }
  var m = mat_at(row, h.p, n, fp, cause);
  switch h.part {
    // Quilted: seams that lie deeper.
    case CRAFT_BLANKET: { let seam = max(craft_lines(h.uv.x, 0.75, 0.02, fp), craft_lines(h.uv.y, 0.75, 0.02, fp)); m.shade *= (1.0 - 0.45 * seam) * (0.93 + 0.14 * h.own); }
    // Tubes under the plate.
    case CRAFT_COOLER, CRAFT_HOT: { m.shade *= (1.0 - 0.3 * craft_lines(h.uv.x, 0.22, 0.03, fp)) * (0.95 + 0.1 * h.own); }
    default: {}
  }
  if (h.part == CRAFT_HOT) { m.kelvin = hot; }
  // A lit room behind the pane: about 100 cd/m2.
  if (h.part == CRAFT_GLASS && lit > 0.0) { m.lamp = vec2f(lit, 1e-5); }
  return m;
}
