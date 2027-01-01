// #import ./corner.wgsl
// #import ./found.wgsl
alias PictureView = View;
struct Find { width: u32, rowStart: u32, rowCount: u32, frame: u32, corners: u32, tables: u32, waves: u32, lace: u32, places: u32, triangles: u32, view: u32, rise: f32 }
@group(0) @binding(4) var<uniform> find: Find;
@group(0) @binding(5) var<storage, read> hits: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> volume_store: array<vec4f>;

struct WaterMark { there: bool, spot: WaterSpot, up: vec3f, frameRay: vec3f, surfaceM: f32 }
fn water_marked(pixel: vec2u) -> WaterMark {
  var mark: WaterMark;
  let hit = 5u * (pixel.y * find.width + pixel.x);
  let tag = -hits[hit + 4u].w;
  if (tag < 1.0 || tag > f32(find.triangles)) { return mark; }
  if (bitcast<u32>(volume_store[find.corners + (u32(tag) - 1u) * 3u * WATER_ROWS + WATER_LOW].w) != find.frame) { return mark; }
  mark.spot = waterMet(find.corners, tag, vec2f(hits[hit + 2u].w, hits[hit + 3u].w), views[find.view]);
  mark.surfaceM = length(mark.spot.relative);
  mark.frameRay = mark.spot.relative / mark.surfaceM;
  mark.up = normalize(waterCornerRow(mark.spot.first, mark.spot.weights, WATER_HIGH).xyz);
  // source: OURS, over the sand the sheet that marks the water is raised, and the ray goes on to the mean sea under it
  let raisedM = waterCornerRow(mark.spot.first, mark.spot.weights, WATER_SUN).w;
  if (raisedM > 0.0) {
    let rise = dot(mark.frameRay, mark.up);
    if (rise > -0.002) { return mark; }
    mark.surfaceM += raisedM / -rise;
    mark.spot.relative = mark.frameRay * mark.surfaceM;
  }
  mark.there = true;
  return mark;
}

fn water_tell(pixel: vec2u, rows: array<vec4f, 2>) {
  let at = u32(volume_store[find.places].x) + WATER_FOUND_ROWS * (pixel.y * find.width + pixel.x);
  volume_store[at] = rows[0];
  volume_store[at + 1u] = rows[1];
}
