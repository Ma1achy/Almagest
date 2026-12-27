// A young disc in the body trace, read from the layer its march made (src/kinds/young-disc/layer.ts), and the points of light in it.
// Its rows lie in a layer of the shared tables (engine/worlds/tables.ts), for a uniform buffer is not left (tests/unit/engine/worlds/budget.test.ts):
// 0 light of 1, and the row of its star's ball; 1 corner of the layer, texel, km in an au; 2 texels used, 1 where it is ready, how many points; then two for each point:
// its place on the image plane, which of the shares let through is its own (-1: that of the layer there), share of the star itself shown; its light.
fn birth_row(i: u32) -> vec4f { return table_texel(view.birth, i); }
@group(0) @binding(31) var birth_seen: texture_2d<u32>;
struct BirthLook { light: vec3f, clear: vec3f, dist: f32 }
// How much of a point's light comes through, from the last row.
fn birth_clear(k: i32) -> vec3f { return bitcast<vec3f>(textureLoad(birth_seen, vec2i(k, i32(textureDimensions(birth_seen).y) - 1), 0).xyz); }
var<private> birth_open: bool = false;
var<private> birth_behind: vec3f;
var<private> birth_before: vec3f;
fn birth_look(pixel: vec2u) -> BirthLook {
  let place = birth_row(1u); let used = birth_row(2u);
  let x = (vec2f(pixel) + 0.5 - place.xy) / place.z - 0.5;
  if (any(x < vec2f(-0.5)) || any(x > used.xy - 0.5)) { return BirthLook(vec3f(0.0), vec3f(1.0), 0.0); }
  let o = vec2i(floor(x)); let f = x - floor(x); let most = vec2i(used.xy) - 1; var l = vec3f(0.0); var c = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let i = vec2i(k & 1, k >> 1u); let w = select(1.0 - f, f, i == vec2i(1)); let v = textureLoad(birth_seen, clamp(o + i, vec2i(0), most), 0);
    let a = unpack2x16float(v.x); let b = unpack2x16float(v.y); let root = vec3f(a, b.x); l += w.x * w.y * root * root; c += w.x * w.y * vec3f(b.y, unpack2x16float(v.z));
  }
  return BirthLook(l * birth_row(0u).rgb, c, bitcast<f32>(textureLoad(birth_seen, clamp(vec2i(round(x)), vec2i(0), most), 0).w) * place.w);
}
// Light of its points in this pixel, from the picture's place `p` on the image plane.
fn birth_points(p: vec2f) -> vec3f {
  var sum = vec3f(0.0);
  for (var k = 0; k < i32(birth_row(2u).w); k++) {
    let at = birth_row(3u + 2u * u32(k)); let o = (p - at.xy) * view.focal; if (any(abs(o) >= vec2f(2.0))) { continue; }
    let which = i32(at.z); var c: vec3f;
    if (which < 0) { c = birth_look(vec2u(clamp(at.xy * view.focal + 0.5 * view.size, vec2f(0.0), view.size - 1.0))).clear; } else { c = birth_clear(which); }
    sum += birth_row(4u + 2u * u32(k)).rgb / view.omega * spline(o.x) * spline(o.y) * c;
  }
  return sum;
}
