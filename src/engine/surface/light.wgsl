// Matter and light: what the things of one kind send to the eye, added to the light of the strip, which join.wgsl takes over. One pipeline a kind; pixels of others are left at once.
// Follows on packed-light, body/light, body/air, light/view-struct, light/view and a kind's text. K_matter is put in by host.ts.

struct View { size: vec2f, focal: f32, omega: f32, balls: u32, sources: u32, near: f32, pad: f32 }
struct Part { at: vec2u, top: u32, sort: u32, size: vec2u, pad: vec2u }   // pixels looked at, the strip's first row, the kind
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(5) var<storage, read> pool: array<u32>;
@group(0) @binding(6) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(7) var<storage, read_write> strip_light: array<u32>;   // packed, a word a pixel of the strip
@group(0) @binding(8) var body_through: texture_2d<f32>;
@group(0) @binding(9) var body_dist: texture_2d<f32>;
@group(0) @binding(10) var seen_what: texture_multisampled_2d<u32>;
@group(0) @binding(11) var seen_form: texture_multisampled_2d<u32>;
@group(0) @binding(12) var seen_depth: texture_depth_multisampled_2d;
@group(0) @binding(13) var<uniform> sun_view: SunView;
@group(0) @binding(14) var sun_depth: texture_depth_2d_array;
@group(0) @binding(16) var sun_near: sampler_comparison;
@group(1) @binding(0) var<uniform> part: Part;

// The only light a kind's surface gets. p: km from the eye on the view's axes; h: km over the sphere.
fn item_light(it: Head, m: Matter, p: vec3f, h: f32, d: vec3f) -> vec3f {
  let b = balls[it.body];
  let up = normalize(p - b.dir * b.dist);
  var skin = matter_skin(m);
  skin.n = normalize(it.x * m.n.x + it.y * m.n.y + it.z * m.n.z);
  let out = -d;
  // A thin leaf is seen from both sides; a smooth normal that has turned a little past the edge is bent back.
  let turned = dot(skin.n, out);
  if (turned < -0.3) { skin.n = -skin.n; } else if (turned < 0.0) { skin.n = normalize(skin.n - 1.01 * turned * out); }
  let dip = b.radius / (b.radius + max(h, 0.0));
  let here = BodyPoint(it.body, up, -sqrt(max(1.0 - dip * dip, 0.0)), max(h, 0.0));
  let airy = has_air(it.body);
  var sum = vec3f(0.0);
  var sky = vec3f(0.0);     // on level ground
  var ground = vec3f(0.0);  // on the ground round it, from suns and sky
  for (var k = 0u; k < min(view.sources, 8u); k++) {
    let l = light_at(here, k);
    var direct = l.light;
    let rise = dot(up, l.dir);
    if (airy) {
      direct *= air_beam(h, rise, b.radius);
      sky += l.whole * air_sky(h, rise);
    }
    ground += direct * max(rise, 0.0);
    let lit = matter_sun(skin, l.dir, l.width, out);
    // Light that comes through a thin thing is shaded by what stands behind it.
    if (any(lit * direct > vec3f(0.0))) { sum += direct * lit * view_share(p * 1000.0, select(skin.n, -skin.n, dot(skin.n, l.dir) < 0.0), k); }
  }
  let tilt = 0.5 + 0.5 * dot(skin.n, up);
  let thrown = select(b.albedo, vec3f(0.0), b.star > 0.5) * (ground + sky);
  sum += matter_sky(skin, sky * tilt + thrown * (1.0 - tilt) * dip * dip, out);
  if (any(skin.through > vec3f(0.0))) { sum += matter_sky_behind(skin, sky * (1.0 - tilt) + thrown * tilt * dip * dip, out); }
  return sum + matter_warm(skin, select(it.kelvin, m.kelvin, m.kelvin > 0.0));
}

@compute @workgroup_size(8, 8) fn items_light(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= part.size)) { return; }
  let q = part.at + id.xy;
  let here = vec2i(q) - vec2i(0, i32(part.top));
  let p2 = (vec2f(q) + 0.5 - 0.5 * view.size) / view.focal;
  let ray = vec3f(p2, -1.0);
  let len = length(ray);
  let d = ray / len;
  var what: array<vec4u, 4>;
  var normal: array<vec3f, 4>;
  var form: array<vec4u, 4>;
  var any_here = false;
  for (var s = 0; s < 4; s++) {
    what[s] = textureLoad(seen_what, here, s);
    if (what[s].x == 0u) { continue; }
    if (head_read((what[s].x - 1u) * HEAD_WORDS).sort != part.sort) { what[s].x = 0u; continue; }
    form[s] = textureLoad(seen_form, here, s);
    normal[s] = unfolded(unpack2x16snorm(form[s].x | (form[s].y << 16u)));
    any_here = true;
  }
  if (!any_here) { return; }
  let passes = textureLoad(body_through, q, 0).rgb;
  let far = textureLoad(body_dist, q, 0).x;
  var sum = vec3f(0.0);
  for (var s = 0; s < 4; s++) {
    if (what[s].x == 0u) { continue; }
    // Samples of one surface are lit once.
    var weight = 0.25;
    for (var r = s + 1; r < 4; r++) {
      if (all(what[r].xy == what[s].xy) && dot(normal[r], normal[s]) > 0.95) { weight += 0.25; what[r].x = 0u; }
    }
    var it = head_read((what[s].x - 1u) * HEAD_WORDS);
    it.level = what[s].z & 255u;
    it.mesh = what[s].z >> 8u;
    let along = view.near / max(textureLoad(seen_depth, here, s), 1e-37);
    let p = ray * along;
    let off = p - it.at;
    let own = vec3f(dot(off, it.x), dot(off, it.y), dot(off, it.z));
    let hit = Hit(own, normal[s], unpack2x16float(form[s].z | (form[s].w << 16u)), what[s].y, f32(what[s].w & 255u) / 255.0, f32(what[s].w >> 8u) / 255.0);
    // Seen aslant a pixel covers more of it; the mean of both ways.
    let slant = max(abs(dot(it.x * normal[s].x + it.y * normal[s].y + it.z * normal[s].z, d)), 0.05);
    let m = K_matter(it, hit, along * len / (view.focal * sqrt(slant)));
    let t = along * len / 1000.0;
    var light = item_light(it, m, p / 1000.0, it.rise_km + dot(own, it.up) / 1000.0, d);
    if (far > 0.0 && t >= far) { light *= passes; }
    else if (air.top > 0.0) {
      let b = balls[air.body];
      let haze = air_on(b, -b.dir * b.dist, d, 0.0, t);
      light = light * haze.soft + haze.light;
    }
    sum += weight * light;
  }
  let word = u32(here.y) * u32(view.size.x) + q.x;
  let before = strip_light[word];
  sum *= view.omega / (len * len * len);
  // Cleared words are 0, which is no packed light.
  if (before != 0u) { sum += unpack_light(before); }
  strip_light[word] = pack_light(sum);
}
