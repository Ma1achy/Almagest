struct Facet {
  restM: vec3f, altitudeM: f32,
  cell: vec3i, corners: u32,
  normal: vec3f, spanM: f32,
}
struct SoilNode { low: vec4f, high: vec4f, fields: vec4f }
struct Deposits { bed: vec4f, climate: vec4f, flow: vec4f, shoreM: vec4f }
struct SoilPage {
  first: u32, count: u32, body: u32, frame: u32,
  tile: vec4u,
  halo: array<u32, HALO_SIZE>,
  facets: array<Facet, FACETS>,
  nodes: array<SoilNode, NODES>,
  deposits: array<Deposits, NODES>,
}
@group(0) @binding(8) var<storage, read> pages: array<SoilPage>;
fn soilRow(body: u32, index: u32) -> u32 {
  return sunlight[5u * body + 2u + index / 4u][index % 4u];
}
fn soilWeights(node: SoilNode) -> array<f32, 8> {
  return array<f32, 8>(node.low.x, node.low.y, node.low.z, node.low.w, node.high.x, node.high.y, node.high.z, node.high.w);
}
fn nodeIndex(page: u32, triangle: u32, vertex: u32) -> u32 {
  let corners = pages[page].facets[triangle].corners;
  return (corners >> (vertex * 8u)) & 255u;
}
fn soilNode(page: u32, triangle: u32, vertex: u32) -> SoilNode {
  return pages[page].nodes[nodeIndex(page, triangle, vertex)];
}

fn facingFacet(page: u32, triangle: u32) -> u32 {
  if (triangle < FACETS) { return triangle; }
  let tile = pages[page].tile;
  let last = (1u << tile.y) - 1u;
  let edges = array<bool, 4>(tile.z == 0u, tile.z == last, tile.w == 0u, tile.w == last);
  let side = u32(SOIL_SIDE);
  var edge = (triangle - FACETS) / (side * 2u);
  let k = ((triangle - FACETS) / 2u) % side;
  for (var i = 0u; i < 4u; i++) {
    if (!edges[i]) { continue; }
    if (edge == 0u) {
      let border = (i % 2u) * (side - 1u);
      return 2u * select(k + side * border, k * side + border, i < 2u) + i % 2u;
    }
    edge--;
  }
  return 0u;
}

fn diffuseReturn(page: u32, triangle: u32, body: u32, shaft: Shaft) -> vec3f {
  let neighbour = pages[page].facets[triangle];
  let weights = soilWeights(soilNode(page, triangle, 0u));
  var sent = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let row = soilRow(body, k);
    if (row != NO_ROW && weights[k] > 0.0) {
      sent += weights[k] * matter_skin(matter_of(unpack_material(row), neighbour.normal)).sent;
    }
  }
  return sent * (shaft.sky + shaft.visible * shaft.flux * clamp(dot(neighbour.normal, shaft.sun), 0.0, 1.0));
}
struct TerrainLight { visible: f32, open: f32, bounce: vec3f, reflected: vec3f }

// source: projected solid angle integral of a Lambertian hemisphere, eight azimuth sectors
fn terrainLight(page: u32, triangle: u32, shaft: Shaft, mirrorRay: vec3f) -> TerrainLight {
  let face = pages[page].facets[triangle];
  let square = i32(triangle / 2u);
  let centre = vec2i(square % SOIL_SIDE, square / SOIL_SIDE) + vec2i(BORDER);
  let slope = dot(face.normal, shaft.sun);
  let sun = shaft.sun - face.normal * slope;
  let directions = array<vec2i, 8>(vec2i(1,0), vec2i(1,1), vec2i(0,1), vec2i(-1,1), vec2i(-1,0), vec2i(-1,-1), vec2i(0,-1), vec2i(1,-1));
  var result = TerrainLight(shaft.visible, 1.0, vec3f(0.0), vec3f(0.0));
  var best = -2.0;
  var reflected = -2.0;
  for (var i = 0u; i < 8u; i++) {
    var horizon = -1.0;
    var toward = vec3f(0.0);
    var hit = NO_ROW;
    for (var step = 1; step <= BORDER; step++) {
      let cell = centre + directions[i] * step;
      let slot = pages[page].halo[cell.x + cell.y * ACROSS];
      if (slot == NO_ROW) { continue; }
      let other = pages[slot / (FACETS / 2u)].facets[2u * (slot % (FACETS / 2u)) + triangle % 2u];
      let offset = vec3f(other.cell - face.cell) * GROUND_CELL + (other.restM - face.restM);
      let ray = normalize(offset);
      let height = dot(ray, face.normal);
      if (height > horizon) { horizon = height; toward = ray; hit = slot; }
    }
    if (hit == NO_ROW) { continue; }
    let azimuth = normalize(toward - face.normal * horizon);
    let alignment = dot(sun, azimuth);
    if (alignment > best) {
      best = alignment;
      result.visible = min(shaft.visible, discAbove(slope - max(0.0, horizon), sin(shaft.radiusRad)));
    }
    let mirror = dot(azimuth, mirrorRay);
    let fraction = clamp(horizon, 0.0, 1.0) * clamp(horizon, 0.0, 1.0) / 8.0;
    if (fraction > 0.0 || mirror > reflected) {
      let back = diffuseReturn(hit / (FACETS / 2u), 2u * (hit % (FACETS / 2u)) + triangle % 2u, pages[page].body, shaft);
      result.open -= fraction;
      result.bounce += fraction * back;
      if (mirror > reflected) { reflected = mirror; result.reflected = back / 3.14159265; }
    }
  }
  return result;
}
