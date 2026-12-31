struct Facet {
  restM: vec3f, altitudeM: f32,
  cell: vec3i, corners: u32,
  normal: vec3f, spanM: f32,
}
struct SoilPage {
  first: u32, count: u32, body: u32, frame: u32,
  tile: vec4u,
  halo: array<u32, HALO_SIZE>,
  // source: OURS, the nine squares about a page, row by row, each with the page as wide as this one or the narrowest that is wider; then the lowest and the highest ground of the page over the ball, as floats
  ring: array<u32, 12>,
  facets: array<Facet, FACETS>,
  nodes: array<SoilNode, NODES>,
  relief: u32, detailShare: f32, edges: u32, soils: u32,
  shell: vec4f,
  rock: array<f32, 32>,
  sizesM: vec3f, reposeTan: f32,
  wear: f32, roughM: f32, cover: f32, reachM: f32,
  deposits: array<Deposits, NODES>,
}
@group(0) @binding(8) var<storage, read> pages: array<SoilPage>;
fn soilRow(body: u32, index: u32) -> u32 {
  return sunlight[5u * body + 2u + index / 4u][index % 4u];
}
fn facetNodes(page: u32, triangle: u32) -> vec3u {
  return (vec3u(pages[page].facets[triangle].corners) >> vec3u(0u, 8u, 16u)) & vec3u(255u);
}
fn nodeIndex(page: u32, triangle: u32, vertex: u32) -> u32 {
  let corners = pages[page].facets[triangle].corners;
  return (corners >> (vertex * 8u)) & 255u;
}
fn soilNode(page: u32, triangle: u32, vertex: u32) -> SoilNode {
  return pages[page].nodes[nodeIndex(page, triangle, vertex)];
}
