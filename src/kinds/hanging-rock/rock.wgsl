// A column of rock that hangs over. HANGING_COLOURS comes from index.ts. Colours are kept as square roots.
fn hanging_rock_pose(it: Head, piece: u32, v: u32) -> Vertex {
  if (it.level == 0u) {
    // The box it was found in: six sides of two triangles, wound to look out.
    let row = hanging_rock_read(it.row);
    let side = v / 6u;
    let axis = side / 2u;
    let up = side % 2u;
    let c = array<vec2u, 6>(vec2u(0u, 0u), vec2u(1u, 0u), vec2u(1u, 1u), vec2u(0u, 0u), vec2u(1u, 1u), vec2u(0u, 1u))[v % 6u];
    let e = select(c.yx, c, up == 1u);
    var t = vec3f(0.0);
    var n = vec3f(0.0);
    t[axis] = f32(up);
    t[(axis + 1u) % 3u] = f32(e.x);
    t[(axis + 2u) % 3u] = f32(e.y);
    n[axis] = f32(up) * 2.0 - 1.0;
    return Vertex(mix(row.low, row.high, t), n, row.sent.rg, 0u, row.sent.b, 0.0);
  }
  let o = it.made + v * 5u;
  let c = unpack4x8unorm(pool[o + 4u]);
  corner_sky = c.a;
  return Vertex(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), unfolded(unpack2x16snorm(pool[o + 3u])), c.rg, 0u, c.b, 0.0);
}

fn hanging_rock_matter(it: Head, h: Hit, fp: f32) -> Matter {
  var c = vec3f(h.uv, h.edge);
  c *= c;
  let all = c.r + c.g + c.b;
  let most = max(all, 1.0);
  return Matter(HANGING_COLOURS, vec4f(c, max(1.0 - all, 0.0)) / most, normalize(h.n), 0.45, 0.0, most, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}
