struct SheetPlace { middle: vec2f, texelM: f32, finestM: f32, steep: f32, first: u32, count: u32, unused: u32, nodes: array<vec4f, 25> }
struct SheetTexel { heightM: f32, lost: f32, wet: f32, paint: u32 }
@group(0) @binding(0) var<uniform> place: SheetPlace;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> texels: array<SheetTexel>;

var<private> sheetAt: vec2f;
var<private> sheetOwn: f32;
fn sheetLevel(widthM: f32) -> f32 { return max(0.0, floor(log2(widthM / place.finestM) + 0.5)); }
fn sheetWidth(level: f32) -> f32 { return place.finestM * exp2(level); }

// source: patterns/place.ts Broad.read
fn sheetRead(cM: f32, at: vec2f) -> f32 {
  let u = at / cM;
  let i = floor(u);
  let s = u - i;
  let near = i * cM;
  let far = (i + 1.0) * cM;
  return mix(mix(lawBase(near.x, near.y, cM), lawBase(far.x, near.y, cM), s.x), mix(lawBase(near.x, far.y, cM), lawBase(far.x, far.y, cM), s.x), s.y);
}
// source: patterns/place.ts Broad.smooth
fn sheetSmooth(cM: f32, at: vec2f) -> vec3f {
  let u = at / cM;
  let i = floor(u + 0.5);
  let a = u - i;
  let low = 0.5 * (0.5 - a) * (0.5 - a);
  let high = 0.5 * (0.5 + a) * (0.5 + a);
  let weight = array<vec2f, 3>(low, 0.75 - a * a, high);
  let turn = array<vec2f, 3>(a - 0.5, -2.0 * a, a + 0.5);
  var out = vec3f(0.0);
  for (var q = 0; q < 3; q++) {
    for (var p = 0; p < 3; p++) {
      let node = (i + vec2f(f32(p - 1), f32(q - 1))) * cM;
      out += lawBase(node.x, node.y, cM) * vec3f(weight[p].x * weight[q].y, turn[p].x * weight[q].y / cM, weight[p].x * turn[q].y / cM);
    }
  }
  return out;
}
// source: patterns/place.ts Place.hollow and Place.rise
fn sheetBroad(reachM: f32) -> f32 { return sheetWidth(max(sheetOwn, floor(log2(reachM / place.finestM)) - 1.0)); }
fn lawHollow(reachM: f32) -> f32 {
  let c = sheetBroad(reachM);
  let r = reachM;
  let d = 0.7 * r;
  let p = sheetAt;
  let round_ = sheetRead(c, p + vec2f(r, 0.0)) + sheetRead(c, p - vec2f(r, 0.0)) + sheetRead(c, p + vec2f(0.0, r)) + sheetRead(c, p - vec2f(0.0, r))
    + sheetRead(c, p + vec2f(d, d)) + sheetRead(c, p + vec2f(-d, d)) + sheetRead(c, p + vec2f(d, -d)) + sheetRead(c, p - vec2f(d, d));
  return (round_ / 8.0 - sheetRead(c, p)) / r;
}
fn lawRise(reachM: f32) -> f32 {
  let c = sheetBroad(reachM);
  let here = sheetRead(c, sheetAt);
  var most = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = 0.7854 * f32(i);
    most = max(most, (sheetRead(c, sheetAt + reachM * vec2f(cos(a), sin(a))) - here) / reachM);
  }
  return most;
}

// source: Lagrange, five even nodes along each side of a page hold where it lies to a part of a texel
fn sheetSpot(cell: vec2f) -> vec2f {
  let t = (cell + 2.0) / 17.0;
  var along = array<vec2f, 5>();
  for (var k = 0; k < 5; k++) {
    var part = vec2f(1.0);
    for (var m = 0; m < 5; m++) { if (m != k) { part *= (t - f32(m)) / f32(k - m); } }
    along[k] = part;
  }
  var out = vec2f(0.0);
  for (var k = 0; k < 25; k++) { out += along[k % 5].x * along[k / 5].y * place.nodes[k].xy; }
  return out;
}
// source: engine/render/ground/relief.ts packPaint
fn sheetByte(x: f32) -> u32 { return u32(floor(255.0 * clamp(x, 0.0, 1.0) + 0.5)); }

@compute @workgroup_size(64) fn sheet(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= place.count) { return; }
  let n = place.first + id.x;
  let point = points[n];
  let at = place.middle + sheetSpot(point.xy);
  let widthM = point.z * place.texelM;
  sheetAt = at;
  sheetOwn = sheetLevel(place.texelM);
  let body = sheetSmooth(sheetWidth(sheetOwn), at);
  let made = lawMatter(vec3f(at, body.x), body.yz, widthM);
  let k = sqrt(1.0 + dot(body.yz, body.yz));
  let steep = k / place.steep;
  let root = sqrt(max(made.sent, vec3f(0.0)));
  texels[n] = SheetTexel(lawBase(at.x, at.y, widthM) + made.heightM * min(k, 1.8) / (1.0 + steep * steep), max(made.lost, 0.0), made.wet,
    sheetByte(root.x) | (sheetByte(root.y) << 8u) | (sheetByte(root.z) << 16u) | (max(sheetByte(made.rough), 1u) << 24u));
}
