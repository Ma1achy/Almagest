// #import ../../../../core/random/lattice.wgsl
// #import ../foam/froth.wgsl
// #import ./waves.wgsl
// #import ./tiles/rows.wgsl
// #import ./search.wgsl
// #import ./shore/noise.wgsl
// #import ./shore/look.wgsl
// #import ./shore/net.wgsl
// #import ./shore/map.wgsl
// #import ./shore/known.wgsl
// #import ./shore/surf.wgsl
// #import ./shore/near.wgsl
fn shore_row(row: u32) -> vec4f { return volume_store[row]; }
fn sea_row(row: u32) -> vec4f { return volume_store[row]; }
fn wave_row(row: u32) -> vec4f { return volume_store[find.waves + row]; }

// source: OURS, the sea of find.wgsl before any of its waves has risen: the mean sea of the corners with its waves in its roughness, for as long as the search for them is being made
@compute @workgroup_size(8, 8) fn evenWater(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= find.wide || id.y >= find.rowCount) { return; }
  let pixel = vec2u(find.left + id.x, find.rowStart + id.y);
  let mark = water_marked(pixel);
  let groundM = hits[5u * (pixel.y * find.width + pixel.x)].x;
  let first = mark.spot.first;
  let weights = mark.spot.weights;
  // source: find.wgsl, no crest stands over an even sea that a ray along it could meet
  var dry = !mark.there || mark.baseM > 0.0;
  if (!dry && groundM > 0.0 && waterCornerRow(first, weights, WATER_SUN).w > 0.0) {
    shores_open(mark.spot.relative, mark.up, mark.frameRay, groundM);
    dry = shoreCount == 0u || mark.surfaceM > groundM - 0.002;
  }
  if (dry) {
    water_tell(pixel, array<vec4f, 2>(vec4f(0.0), vec4f(0.0)));
    return;
  }
  let view = views[find.view];
  let footM = mark.surfaceM / (view.focalPx * sqrt(max(abs(dot(mark.frameRay, mark.up)), 1.0 / view.focalPx)));
  let foam = waterCornerRow(first, weights, WATER_BEAM).w;
  let found = WaterFound(mark.surfaceM, mark.up, waterCornerRow(first, weights, WATER_SPECTRUM).x, 0.0, vec2f(0.0), foam, waterCornerRow(first, weights, WATER_SKY).w,
    waterCornerRow(first, weights, WATER_FOAM).w, vec2f(foam, 0.0), waterCornerRow(first, weights, WATER_BOUNDARY).w > 1.2 * footM, 0.0, false);
  water_tell(pixel, array<vec4f, 2>(water_found_first(found, mark.up), water_found_second(found)));
}
