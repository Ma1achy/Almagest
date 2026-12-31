fn apartM(a: Point, b: Point) -> vec3f { return apart(a.high, a.low, b.high, b.low, views[a.frame].spare) * views[a.frame].metres; }

fn nodeUV(node: u32) -> vec2f {
  let side = u32(SOIL_SIDE);
  return vec2f(vec2u(node % (side + 1u), node / (side + 1u))) / f32(side);
}
// source: dual basis of the two edges of a triangle, the gradient of a linear function over it
fn uvPerM(first: u32, nodes: vec3u) -> mat2x3f {
  let a = apartM(vertices[first + 1u], vertices[first]);
  let b = apartM(vertices[first + 2u], vertices[first]);
  let n = cross(a, b);
  let origin = nodeUV(nodes.x);
  let dualA = cross(b, n) / dot(n, n);
  let dualB = cross(n, a) / dot(n, n);
  let toA = nodeUV(nodes.y) - origin;
  let toB = nodeUV(nodes.z) - origin;
  return mat2x3f(toA.x * dualA + toB.x * dualB, toA.y * dualA + toB.y * dualB);
}

// source: 1 where the ground is traced from the shell of its page, 0 where the bare facets are drawn
override raised: f32 = 0.0;
fn shellRiseM(page: u32, i: u32) -> f32 {
  let foot = i >= 3u * FACETS && select(i % 3u == 2u, i % 3u != 1u, (i / 3u) % 2u == 1u);
  return raised * select(pages[page].shell.y, pages[page].shell.x, foot);
}

// the bare facets of a quarter that a finer page stands on; a page drawn from its shell leaves the quarter out along each ray; one covered whole is left out too, or lies under the finer ones where they have no texels
fn leftOut(page: u32, facet: u32) -> bool {
  let gone = (pages[page].edges >> COVERED_AT) & 15u;
  if (gone == 15u) { return pages[page].relief != 0u; }
  if (gone == 0u || (raised > 0.0 && pages[page].relief != 0u)) { return false; }
  let square = facet / 2u;
  let middle = u32(SOIL_SIDE) / 2u;
  let quarter = u32(square % u32(SOIL_SIDE) >= middle) + 2u * u32(square / u32(SOIL_SIDE) >= middle);
  return ((gone >> quarter) & 1u) != 0u;
}

@vertex fn surfaceVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) base: u32) -> SurfaceVertex {
  var result: SurfaceVertex;
  result.page = NO_ROW;
  var vertex = i;
  result.triangle = (i - base) / 3u;
  var first = i - i % 3u;
  if (base >= 0x80000000u) {
    let page = base - 0x80000000u;
    if (i >= pages[page].count) { result.pos = vec4f(0,0,-1,1); return result; }
    vertex += pages[page].first;
    result.page = page;
    let face = facing(page, i / 3u);
    result.triangle = face.facet;
    first = pages[page].first + 3u * face.facet;
    let at = face.nodes[i % 3u];
    let node = pages[page].nodes[at];
    result.low = node.low;
    result.high = node.high;
    result.fields = node.fields;
    result.pageUV = nodeUV(at);
    let slopes = uvPerM(first, facetNodes(page, face.facet));
    result.uPerM = slopes[0];
    result.vPerM = slopes[1];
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
  var p = vertices[vertex];
  let v = views[p.frame];
  var offsetM = (apartM(p, vertices[first]) + apartM(p, vertices[first + 1u]) + apartM(p, vertices[first + 2u])) / 3.0;
  if (result.page != NO_ROW) {
    let face = pages[result.page].facets[result.triangle];
    let up = normalize(vec3f(face.cell) * GROUND_CELL + face.restM + offsetM);
    let riseM = up * shellRiseM(result.page, i);
    offsetM += riseM;
    p.low += riseM / v.metres;
  }
  let toEyeM = (apart(v.origin, v.residual, p.high, p.low, v.spare) + v.shift * v.back) * v.metres;
  result.frame = p.frame;
  result.pos = clip(p);
  if (result.page != NO_ROW && leftOut(result.page, result.triangle)) { result.pos = vec4f(0.0, 0.0, -1.0, 1.0); }
  result.offsetM = offsetM;
  result.toEyeM = toEyeM;
  return result;
}
