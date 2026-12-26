// Matter and light: what the things of one kind send to the eye, added to the light of the strip, which join.wgsl takes over. One pipeline a kind; pixels of others are left at once.
// Follows on packed-light, body/light, body/air, light/view-struct, light/view, a kind's text and item-light. K_matter is put in by host.ts.

const FILM = 32768u;
const FILM_LETS = 0.95;   // the mean over all thicknesses of what one film of soap water leaves
struct Part { at: vec2u, top: u32, sort: u32, size: vec2u, all: u32, pad: u32 }   // pixels looked at, the strip's first row, the kind; pixels of a strip
@group(0) @binding(5) var<storage, read> pool: array<u32>;
@group(0) @binding(7) var<storage, read_write> strip_light: array<u32>;   // two words a pixel of the strip: packed light, and what a sound meets there: how near, the last three bits the skin; then one a pixel, f32: how much of the light the strongest sun sent straight there, second band
@group(0) @binding(8) var body_through: texture_2d<f32>;
@group(0) @binding(9) var body_dist: texture_2d<f32>;
@group(0) @binding(10) var seen_what: texture_multisampled_2d<u32>;
@group(0) @binding(11) var seen_form: texture_multisampled_2d<u32>;
@group(0) @binding(12) var seen_depth: texture_depth_multisampled_2d;
@group(0) @binding(17) var water_mirror: texture_2d<u32>;
@group(1) @binding(0) var<uniform> part: Part;
@group(1) @binding(1) var<uniform> levels: array<vec4u, LEVEL_ROWS>;   // two draws' levels a row: level and mesh, first word of what its job made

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
  // Films (see-film.wgsl): how near each is, 0 for what is none; the samples that none has stand for the whole pixel.
  var film = vec4f(0.0);
  var solid = 4.0;
  for (var s = 0; s < 4; s++) {
    what[s] = textureLoad(seen_what, here, s);
    if (what[s].x == 0u) { continue; }
    if ((what[s].z & FILM) != 0u) { what[s].z &= FILM - 1u; film[s] = textureLoad(seen_depth, here, s); solid -= 1.0; }
    if (head_read((what[s].x - 1u) * HEAD_WORDS).sort != part.sort) { what[s].x = 0u; continue; }
    form[s] = textureLoad(seen_form, here, s);
    normal[s] = unfolded(unpack2x16snorm(form[s].x | (form[s].y << 16u)));
    any_here = true;
  }
  if (!any_here) { return; }
  let passes = textureLoad(body_through, q, 0).rgb;
  let far = textureLoad(body_dist, q, 0).x;
  var sum = vec3f(0.0);
  var heard = 0u;
  var straight = 0.0;
  for (var s = 0; s < 4; s++) {
    if (what[s].x == 0u) { continue; }
    // Samples of one surface are lit once.
    let near = textureLoad(seen_depth, here, s);
    let clear = film[s] > 0.0;
    var weight = select(1.0 / max(solid, 1.0), 1.0, clear);
    let one = weight;
    for (var r = s + 1; r < 4; r++) {
      if (!clear && film[r] == 0.0 && all(what[r].xy == what[s].xy) && dot(normal[r], normal[s]) > 0.95) { weight += one; what[r].x = 0u; }
    }
    weight *= pow(FILM_LETS, dot(vec4f(1.0), step(vec4f(near * 1.000001), film)));
    var it = head_read((what[s].x - 1u) * HEAD_WORDS);
    let pair = levels[what[s].z >> 1u];
    let drawn = select(pair.xy, pair.zw, (what[s].z & 1u) == 1u);
    it.level = drawn.x & 255u;
    it.mesh = drawn.x >> 8u;
    it.made = drawn.y;
    let along = view.near / max(near, 1e-37);
    let p = ray * along;
    let off = p - it.at;
    let own = vec3f(dot(off, it.x), dot(off, it.y), dot(off, it.z));
    let hit = Hit(own, normal[s], unpack2x16float(form[s].z | (form[s].w << 16u)), what[s].y, f32(what[s].w & 255u) / 255.0, f32(what[s].w >> 8u) / 255.0);
    // Seen aslant a pixel covers more of it; the mean of both ways.
    let slant = max(abs(dot(it.x * normal[s].x + it.y * normal[s].y + it.z * normal[s].z, d)), 0.05);
    heard_as = 0u;
    let m = K_matter(it, hit, along * len / (view.focal * sqrt(slant)));
    let t = along * len / 1000.0;
    heard = max(heard, (~bitcast<u32>(t) & 0xfffffff8u) | heard_as);
    var light = item_light(it, m, p / 1000.0, it.rise_km + dot(own, it.up) / 1000.0, d);
    // Behind the spheres: what they let by, and what the water it stands in does.
    if (far > 0.0 && t >= far) { let u = under_at(vec2i(q)); light *= passes + u.lets * under_leaves(view.sea.rgb, (t - far) * 1000.0, u); }
    else if (item_wet(it.body, -0.001 * deep_eye_m(balls[it.body]))) {
      let b = balls[it.body];
      let up = normalize(-b.dir);
      let water = deep_way(item_deep(it.body, up), d, deep_eye_m(b), dot(d, up), along * len, fract(52.9829189 * fract(0.06711056 * f32(q.x) + 0.00583715 * f32(q.y))), 10u);
      light = light * water.left + water.light;
    } else if (air.top > 0.0) {
      let b = balls[air.body];
      let haze = air_on(b, -b.dir * b.dist, d, 0.0, t);
      light = light * haze.soft + haze.light;
    }
    straight += weight * it.shown * min(item_sun.y, light.y);
    sum += weight * it.shown * light;
  }
  let word = 2u * (u32(here.y) * u32(view.size.x) + q.x);
  let before = strip_light[word];
  sum *= view.omega / (len * len * len);
  // Cleared words are 0, which is no packed light.
  if (before != 0u) { sum += unpack_light(before); }
  strip_light[word] = pack_light(sum);
  strip_light[word + 1u] = max(strip_light[word + 1u], heard);
  let sunny = 2u * part.all + word / 2u;
  strip_light[sunny] = bitcast<u32>(bitcast<f32>(strip_light[sunny]) + straight * view.omega / (len * len * len));
}
