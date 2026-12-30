fn apartM(a: Point, b: Point) -> vec3f { return difference(a.high, a.low, b.high, b.low) * views[a.frame].metres; }

@vertex fn surfaceVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) base: u32) -> SurfaceVertex {
  var result: SurfaceVertex;
  result.page = NO_ROW;
  var vertex = i;
  result.triangle = (i - base) / 3u;
  if (base >= 0x80000000u) {
    let page = base - 0x80000000u;
    if (i >= pages[page].count) { result.pos = vec4f(0,0,-1,1); return result; }
    vertex += pages[page].first;
    result.page = page;
    result.triangle = facingFacet(page, i / 3u);
    let node = soilNode(page, result.triangle, i % 3u);
    result.low = node.low;
    result.high = node.high;
    result.fields = node.fields;
    let at = nodeIndex(page, result.triangle, i % 3u);
    let side = u32(SOIL_SIDE);
    result.pageUV = vec2f(vec2u(at % (side + 1u), at / (side + 1u))) / f32(side);
    let deposits = pages[page].deposits[at];
    result.bed = deposits.bed;
    result.climate = deposits.climate;
    result.flow = deposits.flow;
    result.shoreM = deposits.shoreM;
  } else if (base >= 0x40000000u) {
    let index = base - 0x40000000u;
    let v = views[sunlight[index * 5u + 4u].z];
    let ndc = 4.0 * corner(i) - 1.0;
    let pixel = ndc / (pixels() * v.focalPx);
    result.pos = vec4f(ndc, 0, 1);
    result.triangle = index;
    result.page = 0x40000000u;
    result.toEyeM = (v.origin + v.residual + v.back * v.shift) * v.metres;
    result.offsetM = pixel.x * v.right + pixel.y * v.down - v.back;
    return result;
  }
  if (result.page == NO_ROW) {
    let start = cornerOffset(result.triangle);
    if (start > 0u) {
      let node = start + 4u * (1u + (i - base) % 3u);
      result.low = environment(node);
      result.high = environment(node + 2u);
      let extra = start + 16u + 10u * ((i - base) % 3u);
      result.fields = environment(extra);
      result.bed = environment(extra + 2u);
      result.climate = environment(extra + 4u);
      result.flow = environment(extra + 6u);
      result.shoreM = environment(extra + 8u);
    }
  }
  let p = vertices[vertex];
  let first = vertex - vertex % 3u;
  let v = views[p.frame];
  let offsetM = (apartM(p, vertices[first]) + apartM(p, vertices[first + 1u]) + apartM(p, vertices[first + 2u])) / 3.0;
  let toEyeM = ((v.origin - p.high) + (v.residual - p.low) + v.shift * v.back) * v.metres;
  result.frame = p.frame;
  result.pos = clip(p);
  result.offsetM = offsetM;
  result.toEyeM = toEyeM;
  return result;
}
