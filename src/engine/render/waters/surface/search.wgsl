// #import ./corner.wgsl
// #import ./found.wgsl
alias PictureView = View;
struct Find { width: u32, rowStart: u32, rowCount: u32, frame: u32, corners: u32, tables: u32, waves: u32, lace: u32, places: u32, triangles: u32, view: u32, rise: f32, left: u32, wide: u32, stretch: u32, claims: u32, calls: u32 }
@group(0) @binding(4) var<uniform> find: Find;
@group(0) @binding(5) var<storage, read> hits: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> volume_store: array<vec4f>;

// source: OURS, over the sand and over the breakers the sheet that marks the water is raised, and the ray goes on to the mean sea under it by `slidM`; one that climbs or runs level has met a crest before the sheet or none, and stays `baseM` over the sea
struct WaterMark { there: bool, below: bool, spot: WaterSpot, up: vec3f, frameRay: vec3f, surfaceM: f32, slidM: f32, baseM: f32 }
fn water_marked(pixel: vec2u) -> WaterMark {
  var mark: WaterMark;
  let hit = 5u * (pixel.y * find.width + pixel.x);
  let tag = -hits[hit + 4u].w;
  if (tag < 1.0 || tag > f32(find.triangles)) { return mark; }
  if (bitcast<u32>(volume_store[find.corners + (u32(tag) - 1u) * 3u * WATER_ROWS + WATER_LOW].w) != find.frame) { return mark; }
  mark.there = true;
  mark.spot = waterMet(find.corners, tag, vec2f(hits[hit + 2u].w, hits[hit + 3u].w), views[find.view]);
  mark.surfaceM = length(mark.spot.relative);
  mark.frameRay = mark.spot.relative / mark.surfaceM;
  mark.up = waterUp(mark.spot.first, mark.spot.weights);
  let raisedM = waterCornerRow(mark.spot.first, mark.spot.weights, WATER_SUN).w;
  let rise = dot(mark.frameRay, mark.up);
  mark.below = rise > max(0.0, 2.0 * f32(dot(mark.spot.relative, mark.up) <= raisedM && raisedM > 0.0));
  mark.baseM = raisedM;
  if (raisedM > 0.0 && rise < -0.002) {
    mark.slidM = raisedM / -rise;
    mark.surfaceM += mark.slidM;
    mark.spot.relative = mark.frameRay * mark.surfaceM;
    mark.baseM = 0.0;
  }
  return mark;
}

fn water_row(pixel: vec2u) -> u32 { return u32(volume_store[find.places].x) + WATER_FOUND_ROWS * (pixel.y * find.width + pixel.x); }
fn water_tell(pixel: vec2u, rows: array<vec4f, 2>) {
  let at = water_row(pixel);
  volume_store[at] = rows[0];
  volume_store[at + 1u] = rows[1];
}
