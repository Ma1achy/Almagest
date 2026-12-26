// A square of a rock roof. ROOF_COLOURS comes from index.ts. Colours are kept as square roots.
fn rock_roof_pose(it: Head, piece: u32, v: u32) -> Vertex {
  if (it.level == 0u) { return Vertex(vec3f(0.0), vec3f(0.0, 0.0, 1.0), vec2f(0.3), 0u, 0.3, 0.0); }
  let o = it.made + v * 5u;
  let c = unpack4x8unorm(pool[o + 4u]);
  corner_sky = c.a;
  return Vertex(vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])), unfolded(unpack2x16snorm(pool[o + 3u])), c.rg, 0u, c.b, 0.0);
}

fn rock_roof_matter(it: Head, h: Hit, fp: f32) -> Matter {
  var c = vec3f(h.uv, h.edge);
  c *= c;
  let all = c.r + c.g + c.b;
  let most = max(all, 1.0);
  return Matter(ROOF_COLOURS, vec4f(c, max(1.0 - all, 0.0)) / most, normalize(h.n), 0.9, 0.0, most, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}
