// #import ../crowds/cover.wgsl
// #import ../crowds/thin.wgsl
// #import ../crowds/passing.wgsl
// #import ../picture/grain/ray-start.wgsl
// #import ../matter/surface/sunlight.wgsl
// #import ./head.wgsl
// #import ./shade/sample.wgsl
// #import ./wind/bend.wgsl
struct EyeView {
  origin: vec3f, pixelX: f32,
  residual: vec3f, pixelY: f32,
  right: vec3f, focalPx: f32,
  down: vec3f, metres: f32,
  back: vec3f, shift: f32,
  nowS: f32, growS: f32, inGalaxy: f32, spare: f32,
}
struct PlacedCell {
  posHi: vec3f, radiusM: f32,
  posLo: vec3f, frameIndex: u32,
  parentIndex: u32, cellFlags: u32, firstInstance: u32, instanceCount: u32,
  bornS: f32, growS: f32, gives: u32, minPixelSize: f32,
}
struct PlacedItem {
  posHi: vec3f, radiusM: f32,
  posLo: vec3f, scaleM: f32,
  quat: vec4f,
  parentOffset: vec3f, bornS: f32,
  archetypeIndex: u32, cellIndex: u32, emitterId: u32, instFlags: u32,
  row: u32, piece: u32, joints: u32, pieces: u32,
  centre: vec3f, lot: f32,
  whole: vec3f, wholeRadiusM: f32,
}
struct ShownItem { instanceIndex: u32, bucketIndex: u32, depthKey: u32, growBits: u32 }
struct Bucket {
  index: u32, firstsOffset: u32, indirectFirst: u32, level: u32,
  made: u32, mesh: u32, square: u32, materials: u32,
  nearM: f32, leastPx: f32, spare0: f32, spare1: f32,
}
@group(0) @binding(0) var<uniform> bucket: Bucket;
@group(0) @binding(1) var<storage, read> eyes: array<EyeView>;
@group(0) @binding(2) var<storage, read> placedCells: array<PlacedCell>;
@group(0) @binding(3) var<storage, read> placedItems: array<PlacedItem>;
@group(0) @binding(4) var<storage, read> shownItems: array<ShownItem>;
@group(0) @binding(5) var<storage, read> crowdCounters: array<u32>;
@group(0) @binding(6) var<storage, read> pool: array<u32>;
@group(0) @binding(8) var<uniform> shadeView: ShadeView;
@group(0) @binding(10) var shadeDepth: texture_depth_2d_array;
@group(0) @binding(11) var shadeNear: sampler_comparison;
@group(0) @binding(13) var<uniform> lookNow: vec4u;
@group(1) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(2) @binding(0) var foremost: texture_depth_2d;

fn material_row(own: u32) -> u32 { return pool[bucket.materials + own]; }

struct Standing { head: Head, offsetM: vec3f, centreM: vec3f, swell: f32 }
fn inFrame(v: EyeView, m: vec3f) -> vec3f { return vec3f(dot(v.right, m), dot(v.down, m), dot(v.back, m)); }

fn placedTurn(item: PlacedItem, v: vec3f) -> vec3f {
  let local = vec3f(v.x, select(v.y, -v.y, (item.instFlags & 32u) != 0u), v.z);
  return turned(local, item.quat);
}
// source: host.gpu.ts lay, where the names of the soil stand for a ground
fn bodyCentre(index: u32) -> vec3f { return bitcast<vec4f>(sunlight[7u * index + 2u]).xyz; }
fn lampPosition(body: Atmosphere) -> vec3f { return bitcast<vec4f>(sunlight[body.first + 2u * body.spheres]).xyz; }

fn standing(item: PlacedItem) -> Standing {
  let v = eyes[placedCells[item.cellIndex].frameIndex];
  let rel = apart(item.posHi, item.posLo, v.origin, v.residual, v.spare) - v.shift * v.back;
  let fromMiddleM = item.posHi * v.metres - bodyCentre(item.instFlags >> 8u);
  let up = normalize(fromMiddleM);
  let ax = placedTurn(item, vec3f(1.0, 0.0, 0.0));
  let ay = placedTurn(item, vec3f(0.0, 1.0, 0.0));
  let az = placedTurn(item, vec3f(0.0, 0.0, 1.0));
  let body = atmosphere(item.instFlags >> 8u);
  let sunM = lampPosition(body) - fromMiddleM;
  let sun = normalize(sunM);
  var it: Head;
  it.at = inFrame(v, rel) * v.metres;
  it.x = inFrame(v, ax);
  it.y = inFrame(v, ay);
  it.z = inFrame(v, az);
  it.row = item.row;
  it.made = bucket.made;
  it.level = bucket.level;
  it.mesh = bucket.mesh;
  it.item = item.emitterId;
  it.up = vec3f(dot(ax, up), dot(ay, up), dot(az, up));
  it.sun = vec3f(dot(ax, sun), dot(ay, sun), dot(az, sun));
  it.rise_km = (length(fromMiddleM) - body.radiusM - figureRiseM(body, up)) * 1e-3;
  it.gives = unpack2x16unorm(placedCells[item.cellIndex].gives);
  it.shown = 1.0;
  it.joints = item.joints;
  it.pieces = item.pieces;
  it.pixel = 1.0 / v.focalPx;
  let middle = rel * v.metres + item.centre * v.metres;
  let depthM = max(bucket.nearM, -dot(v.back, middle) - item.radiusM);
  var swell = 1.0;
  if ((item.instFlags & 8u) != 0u) { swell = thinned(2.0 * item.radiusM / depthM * v.focalPx, bucket.leastPx, item.lot); }
  return Standing(it, rel * v.metres, item.centre * v.metres, swell);
}

struct ThingCorner {
  @builtin(position) @invariant pos: vec4f,
  @location(0) @interpolate(flat) item: vec4u,
  @location(1) @interpolate(perspective, centroid) p: vec3f,
  @location(2) @interpolate(perspective, centroid) n: vec3f,
  @location(3) @interpolate(perspective, centroid) wear: vec4f,
  @location(4) @interpolate(perspective, centroid) fromEyeM: vec3f,
  @location(5) @interpolate(perspective, centroid) sky: f32,
  @location(6) @interpolate(perspective, centroid) share: f32,
  @location(7) @interpolate(perspective, centroid) blade: vec2f,
  @location(8) @interpolate(perspective, centroid) backM: vec3f,
}

struct Put { corner: Vertex, offsetM: vec3f, backM: vec3f, item: u32, grow: u32, shares: u32 }
fn putCorner(v: u32, shown: u32) -> Put {
  let first = select(crowdCounters[bucket.firstsOffset + bucket.index], 0u, bucket.indirectFirst != 0u);
  let seen = shownItems[first + shown];
  let item = placedItems[seen.instanceIndex];
  let own = standing(item);
  corner_sky = 1.0;
  corner_share = 1.0;
  corner_cover = vec2f(1.0, 0.0);
  corner_blade = vec2f(0.0);
  swayed_back = vec3f(0.0);
  wind_axes = mat3x3f(placedTurn(item, vec3f(1.0, 0.0, 0.0)), placedTurn(item, vec3f(0.0, 1.0, 0.0)), placedTurn(item, vec3f(0.0, 0.0, 1.0)));
  wind_from = own.offsetM;
  let corner = KIND_pose(own.head, item.piece, v);
  let fromM = placedTurn(item, corner.p);
  return Put(corner, own.offsetM + own.centreM + own.swell * (fromM - own.centreM), own.swell * placedTurn(item, swayed_back), seen.instanceIndex, seen.growBits, (seen.bucketIndex & 0xffff0000u) | cover_word(corner_cover.x, corner_cover.y));
}

@vertex fn thingVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) shown: u32) -> ThingCorner {
  let put = putCorner(v, shown);
  let item = placedItems[put.item];
  let eye = eyes[placedCells[item.cellIndex].frameIndex];
  let c = put.corner;
  var sent: ThingCorner;
  sent.pos = vec4f(dot(eye.right, put.offsetM) * eye.pixelX * eye.focalPx, dot(eye.down, put.offsetM) * eye.pixelY * eye.focalPx, bucket.nearM, -dot(eye.back, put.offsetM));
  sent.item = vec4u(put.item, put.grow, c.part, put.shares);
  sent.p = c.p;
  sent.n = c.n;
  sent.wear = vec4f(c.uv, c.edge, c.own);
  sent.fromEyeM = put.offsetM;
  sent.backM = put.backM;
  sent.sky = corner_sky;
  sent.share = corner_share;
  sent.blade = corner_blade;
  if (film_posed()) { sent.item.w |= 1u; }
  return sent;
}

@vertex fn shadeVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) shown: u32) -> @builtin(position) vec4f {
  let put = putCorner(v, shown);
  if (film_posed()) { return vec4f(0.0, 0.0, -1.0, 1.0); }
  return shadeClip(put.offsetM, bucket.square);
}

fn shownNow(passing: u32, pos: vec4f) -> bool { return passing_shows(passing, grain_ray_start(u32(pos.x), u32(pos.y), lookNow.x)); }

fn coverStart(shares: u32, blade: vec2f) -> f32 { return cover_start(shares, blade, max(length(dpdx(blade)), length(dpdy(blade))), lookNow.x); }

@fragment fn thingPassing(c: ThingCorner) {
  let start = coverStart(c.item.w, c.blade);
  if (!shownNow(c.item.w, c.pos) || !cover_shows(c.item.w, start)) { discard; }
}

struct ShadeCorner { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) shares: u32, @location(1) blade: vec2f }
@vertex fn shadePassingVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) shown: u32) -> ShadeCorner {
  let put = putCorner(v, shown);
  if (film_posed()) { return ShadeCorner(vec4f(0.0, 0.0, -1.0, 1.0), 0u, vec2f(0.0)); }
  return ShadeCorner(shadeClip(put.offsetM, bucket.square), put.shares, corner_blade);
}
@fragment fn shadePassing(c: ShadeCorner) {
  let start = coverStart(c.shares, c.blade);
  if (!shownNow(c.shares, c.pos) || !cover_shows(c.shares, start)) { discard; }
}

// source: mean reflectance of land without snow, Cess and Vulis (1989)
const GROUND_SENT = 0.18;

struct ThingLight { leaving: vec3f, normal: vec3f, exposure: f32, through: vec3f, between: vec3f }
fn thingLight(c: ThingCorner, path: bool) -> ThingLight {
  let item = placedItems[c.item.x];
  let own = standing(item);
  let it = own.head;
  let metres = eyes[placedCells[item.cellIndex].frameIndex].metres;
  let eye = -normalize(c.fromEyeM);
  let ax = placedTurn(item, vec3f(1.0, 0.0, 0.0));
  let ay = placedTurn(item, vec3f(0.0, 1.0, 0.0));
  let az = placedTurn(item, vec3f(0.0, 0.0, 1.0));
  let eyeOwn = vec3f(dot(ax, eye), dot(ay, eye), dot(az, eye));
  var n = normalize(c.n);
  if (dot(n, eyeOwn) < 0.0) { n = -n; }
  let fp = max(length(pixelAcrossM), length(pixelDownM));
  corner_blade = c.blade;
  corner_sky = c.sky;
  let m = KIND_matter(it, Hit(c.p, n, c.wear.xy, c.item.z, c.wear.z, c.wear.w), fp);
  let skin = matter_skin(m);
  let body = atmosphere(item.instFlags >> 8u);
  let fromMiddleM = item.posHi * metres - bodyCentre(item.instFlags >> 8u);
  let pointM = fromMiddleM + placedTurn(item, c.p);
  let up = levelUp(body, pointM);
  let altitudeM = max(0.0, length(fromMiddleM) - body.radiusM - figureRiseM(body, normalize(fromMiddleM)) + dot(up, placedTurn(item, c.p)));
  let upOwn = vec3f(dot(ax, up), dot(ay, up), dot(az, up));
  var light = matter_warm(skin, m.kelvin) + matter_lamp(m) + maker_glow;
  var through = vec3f(1.0);
  var between = vec3f(0.0);
  for (var i = 0u; i < body.stars; i++) {
    let shaft = shaftAt(body, i, pointM, up, altitudeM, altitudeM);
    let sun = vec3f(dot(ax, shaft.sun), dot(ay, shaft.sun), dot(az, shaft.sun));
    var clear = shaft.visible;
    if (clear > 0.0) { clear *= shadeShare(placedCells[item.cellIndex].frameIndex, c.fromEyeM, placedTurn(item, n), i, false); }
    light += shaft.flux * clear * matter_sun(skin, sun, shaft.radiusRad, eyeOwn);
    let open = clamp(c.sky, 0.0, 1.0);
    let level = shaft.sky + shaft.flux * shaft.visible * max(dot(up, shaft.sun), 0.0);
    let ground = GROUND_SENT / 3.14159265 * level;
    let sent = select(hollowSent(open), leavesSent(open, shadeView.leaf), under_leaves);
    let around = aroundThing(skin.n, upOwn, open, sent, shaft.sky, level, ground);
    let view = mirrorView(skin, n, eyeOwn);
    light += matterSurroundings(skin, eyeOwn, around.front, mix(open * ground + around.walls / 3.14159265, shaft.sky / 3.14159265, openShare(view, upOwn, open * skin.open)), around.behind / 3.14159265);
    if (path && body.angles > 0u) {
      through = pow(shaft.vertical, vec3f(columnsTo(body, altitudeM, up, -c.fromEyeM)));
      between += airLight(shaft, -eye, through);
    }
  }
  return ThingLight(light, placedTurn(item, skin.n), body.exposure, through, between);
}

fn thingSeen(c: ThingCorner) -> vec4f {
  pixelAcrossM = dpdx(c.p);
  pixelDownM = dpdy(c.p);
  corner_span = max(length(dpdx(c.blade)), length(dpdy(c.blade)));
  let s = thingLight(c, true);
  return vec4f(clamp((s.through * s.leaving + s.between) * s.exposure, vec3f(0.0), vec3f(1.0)), 1.0) * clamp(c.share, 0.0, 1.0);
}
@fragment fn thingPixel(c: ThingCorner) -> @location(0) vec4f { return thingSeen(c); }
struct SharedPixel { @location(0) light: vec4f, @builtin(sample_mask) mask: u32 }
@fragment fn thingPassingPixel(c: ThingCorner) -> SharedPixel {
  let light = thingSeen(c);
  let covers = cover_mask(c.item.w, coverStart(c.item.w, c.blade), SEEN_SAMPLES);
  return SharedPixel(light, select(0u, covers, shownNow(c.item.w, c.pos)));
}

// source: merge.wgsl nearerThing reads it back
fn thing_shape(n: vec3f, share: f32, motionPx: vec2f, distanceM: f32) -> vec4u {
  return vec4u(pack2x16snorm(n.xy), (pack2x16snorm(vec2f(n.z, 0.0)) & 0xffffu) | (pack2x16unorm(vec2f(0.0, share)) & 0xffff0000u), pack2x16float(motionPx), bitcast<u32>(distanceM));
}

struct ThingHit { @location(0) geometry: vec4u, @location(1) radiance: vec4u }
@fragment fn thingHit(c: ThingCorner) -> ThingHit {
  pixelAcrossM = dpdx(c.p);
  pixelDownM = dpdy(c.p);
  corner_span = max(length(dpdx(c.blade)), length(dpdy(c.blade)));
  // source: OURS, a processor shades what the depth test will refuse; one part in a hundred thousand is far over the rounding of a depth
  if (c.pos.z < textureLoad(foremost, vec2i(c.pos.xy), 0) * 0.99999) { discard; return ThingHit(); }
  let s = thingLight(c, false);
  let item = placedItems[c.item.x];
  let eye = eyes[placedCells[item.cellIndex].frameIndex];
  let now = inFrame(eye, c.fromEyeM);
  let past = inFrame(eye, c.fromEyeM + c.backM);
  let motionPx = eye.focalPx * (past.xy / min(past.z, -1e-6) - now.xy / min(now.z, -1e-6));
  return ThingHit(thing_shape(normalize(inFrame(eye, s.normal)), clamp(c.share, 1.0 / 255.0, 1.0), motionPx, length(c.fromEyeM)), vec4u(bitcast<vec3u>(s.leaving), item.emitterId));
}
