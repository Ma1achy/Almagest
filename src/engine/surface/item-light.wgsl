// The light of a place on a thing, for its mesh (light.wgsl) and for the point it is from afar (points.wgsl) alike.
// Follows on body/light, body/air, light/view-struct, light/view, kind.wgsl, the head and matter.

struct View { size: vec2f, focal: f32, omega: f32, balls: u32, sources: u32, near: f32, pad: f32, sea: vec4f }   // sea: what a metre of water takes, rgb
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(6) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(13) var<uniform> sun_view: SunView;
@group(0) @binding(14) var sun_depth: texture_depth_2d_array;
@group(0) @binding(16) var sun_near: sampler_comparison;

// Mean of a sun's height (its sine, 0 where it is down) over the ground that is seen from up there, each piece by its share of what comes up to a level face.
// mu: the sine at the place straight below; dip: radius over distance from the middle, 1 on the ground. Fitted to the sum over the cap (world-light.test.ts):
// from high up some of the ground lies in the sun when the place below does not, and the other way about.
fn seen_rise(mu: f32, dip: f32) -> f32 {
  let s2 = max(1.0 - dip * dip, 0.0);
  let middle = mu * (1.0 - (1.0 - dip) * (0.3333 - 0.1667 * dip - 0.0557 * dip * dip));
  let wide = s2 * (0.84 - 0.3 * dip * sqrt(s2)) * sqrt(max(1.0 - mu * mu, 0.0));
  if (middle >= wide) { return max(middle, 0.0); }
  if (middle <= -wide) { return 0.0; }
  return (middle + wide) * (middle + wide) / (4.0 * wide);
}

// Light just under the surface of the sea over a place, as the trace has it (living/water.wgsl), but for the clouds, which things do not know of.
fn item_deep(body: u32, up: vec3f) -> DeepLight {
  var o: DeepLight;
  let b = balls[body];
  let here = BodyPoint(body, up, 0.0, 0.0);
  for (var k = 0u; k < min(view.sources, 4u); k++) {
    let l = light_at(here, k);
    let c = dot(up, l.dir);
    let into = refract(-l.dir, up, 1.0 / WATER_N);
    let down = max(-dot(into, up), W_STEEP);
    var beam = l.light;
    if (has_air(body)) { beam *= air_beam(0.0, c, b.radius); o.sky += l.soft * air_sky(0.0, c) / 3.14159265; }
    o.ways[k] = -into;
    o.high[k] = down;
    o.suns[k] = beam * max(c, 0.0) * (1.0 - deep_mirror(c, WATER_N)) / down;
  }
  return o;
}
// How much of the ground that a face looks down on lies in the strongest sun, by eight looks into the sun view about where that ground is: a wall in its own shade gets nothing from the
// ground at its foot. p: km from the eye; n: the face's normal, view axes. The ground is taken as level, as high as the thing's own origin. Each look stands for an eighth of the light that level
// ground gives the face: along the way it faces by the inverse of what comes from under each angle, across it near and far in turn.
const GROUND_LOOKS = 8u;
fn item_ground_lit(it: Head, p: vec3f, up: vec3f, n: vec3f, src: u32) -> f32 {
  if (src != sun_view.src) { return 1.0; }
  let high = max(dot(p * 1000.0 - it.at, up), 0.0);
  let foot = p * 1000.0 - up * high;
  let z = clamp(high, 0.05, 100.0);
  let down = clamp(-dot(n, up), -0.98, 1.0);
  let level = n + up * down;
  let ahead = normalize(select(cross(up, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(up.z) < 0.9)), level, dot(level, level) > 1e-6));
  let side = cross(up, ahead);
  var sum = 0.0;
  for (var i = 0u; i < GROUND_LOOKS; i++) {
    let angle = min(acos(down) + asin(clamp((f32(i) + 0.5) / f32(GROUND_LOOKS) * (1.0 + down) - 1.0, -1.0, 1.0)), 1.5);
    let far = select(0.2, 0.44, (i & 3u) == 1u || (i & 3u) == 2u) * select(1.0, -1.0, (i & 1u) == 1u);
    sum += view_open(foot + z * (ahead * tan(angle) + side * (far / cos(angle))));
  }
  return sum / f32(GROUND_LOOKS);
}
fn item_wet(body: u32, h: f32) -> bool { return air.water[0].w > 0.5 && has_air(body) && h < 0.0; }
// Of the light that item_light gave last, what the strongest sun sent straight on the seen side.
var<private> item_sun: vec3f;
// And of its even sky, what a smooth surface mirrors: the share in each band, that light, and the normal it is mirrored by, view axes. light.wgsl notes it for kinds that ask (`gloss`), and the mirror puts what
// is there in its place (mirror.wgsl). A dull face mirrors too wide a part of everything for one way to stand for it.
var<private> gloss_share: vec3f;
var<private> gloss_even: vec3f;
var<private> gloss_n: vec3f;
fn item_gloss(s: Skin, even: vec3f, out: vec3f) {
  let v = dot(s.n, out);
  gloss_share = vec3f(0.0);
  if (v <= 0.0 || s.rough >= 0.25 || any(tissue.strand != vec3f(0.0))) { return; }
  gloss_share = clamp((1.0 - smoothstep(0.08, 0.25, s.rough)) * s.open * (mirror_metal(s, v) + mirror_glass(s, v)), vec3f(0.0), vec3f(1.0));
  gloss_even = gloss_share * even / 3.14159265;
  gloss_n = s.n;
}
// Light of the lamps with a view that walls and things about send on, on a face: from the places where it lands (light/lamp-lands.wgsl), and what goes about after that by the same share. What stands between such a
// place and this one is known only where the lamp sees it: two looks on the way, so that a room beside a lit one gets little. The light has the colour of the matter where it lands;
// what goes about after that is taken as grey, ITEM_GIVES of it.
// COUNTS a lamp near by: 32 places, and 2 reads of those that face this one.
const ITEM_GIVES = 0.45;       // as in the hollows of surface/more.ts
fn item_back(p: vec3f, n: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < min(u32(sun_view.most.w), 4u); i++) {
    let v = sun_view.lamps[i];
    var got = vec3f(0.0);
    // The number is read, not written here: a compiler that knows it may lay the loop out as so many copies.
    let end = i * LAMP_BACKS + min(u32(sun_view.backs[i * LAMP_BACKS].many), LAMP_BACKS);
    for (var k = i * LAMP_BACKS; k < end; k++) {
      let b = sun_view.backs[k];
      let to = b.at - p;
      let far2 = max(dot(to, to), 1e-6);
      let faced = max(dot(n, to), 0.0) * max(-dot(b.n, to), 0.0) * b.gives;
      if (faced <= 0.0) { continue; }
      var open = 0.0;
      for (var j = 0u; j < 2u; j++) {
        let s = lamp_place(v, lamp_axes(v, p + to * select(0.2, 0.5, j == 0u) - v.at));
        if (s.layer < 0) { open += 0.5; continue; }
        // What stands before it takes it away by and by, not at once, and less toward the picture's edge, past which nothing is known.
        let d = textureLoad(sun_depth, vec2i(clamp(s.uv, s.lo, s.hi) * SUN_TEXELS), s.layer, 0);
        let rim = select(1.0, 1.0 - smoothstep(0.8, 1.0, 2.0 * max(abs(s.uv.x - 0.5), abs(s.uv.y - 0.5))), v.tan_half > 0.0);
        open += 0.5 * (1.0 - rim * smoothstep(1.0, 1.14, d / s.depth));
      }
      got += open * faced / (far2 * (far2 + b.wide2)) * b.tint;
    }
    sum += got * air.lamps[2u * i + 1u].rgb;
  }
  return sum / (1.0 - ITEM_GIVES * (1.0 - corner_sky));
}
// The only light a kind's surface gets. p: km from the eye on the view's axes; h: km over the sphere.
fn item_light(it: Head, m: Matter, p: vec3f, h: f32, d: vec3f) -> vec3f {
  item_sun = vec3f(0.0);
  gloss_share = vec3f(0.0);
  let b = balls[it.body];
  let up = normalize(p - b.dir * b.dist);
  var skin = matter_skin(m);
  skin.n = normalize(it.x * m.n.x + it.y * m.n.y + it.z * m.n.z);
  let out = -d;
  // A thin leaf is seen from both sides; a smooth normal that has turned a little past the edge is bent back.
  let turned = dot(skin.n, out);
  if (turned < -0.3) { skin.n = -skin.n; } else if (turned < 0.0) { skin.n = normalize(skin.n - 1.01 * turned * out); }
  if (tissue.front > 0.0) { skin.front = tissue.front; }
  if (any(tissue.soft > vec3f(0.0))) { let q = normalize(it.x * tissue.plain.x + it.y * tissue.plain.y + it.z * tissue.plain.z); tissue.plain = select(q, -q, dot(q, out) < 0.0); }
  if (any(tissue.strand != vec3f(0.0))) { tissue.strand = normalize(it.x * tissue.strand.x + it.y * tissue.strand.y + it.z * tissue.strand.z); }
  if (item_wet(it.body, h)) {
    // Under water: the light that is left at its depth, from all sides, and each sun bent down.
    let l = item_deep(it.body, up);
    let z = -1000.0 * h;
    let layer = deep_layer(z);
    let keeps = deep_keeps();
    var o = vec3f(0.0);
    for (var k = 0u; k < min(view.sources, 4u); k++) {
      let beam = l.suns[k] * exp(-keeps * z / l.high[k]);
      let lit = matter_sun(skin, l.ways[k], 0.0047, out);
      if (any(lit * beam > vec3f(0.0))) { o += beam * lit * view_share(p * 1000.0, select(skin.n, -skin.n, dot(skin.n, l.ways[k]) < 0.0), k); }
    }
    let past = deep_past(z);
    let from_up = past * deep_on_level(l, layer, true);
    let from_down = past * deep_on_level(l, layer, false);
    let face = 0.5 + 0.5 * dot(skin.n, up);
    // Where other rock hides the open water, a fifth of what falls on level ground comes from that rock.
    o += matter_sky(skin, corner_sky * (from_up * face + from_down * (1.0 - face)) + 0.2 * (1.0 - corner_sky) * from_up, out);
    if (any(skin.through > vec3f(0.0))) { o += matter_sky_behind(skin, from_up * (1.0 - face) + from_down * face, out); }
    for (var i = 0u; i < lamp_count(); i++) { let l = deep_lamp_at(i, p * 1000.0); let lit = l.light * matter_sun(skin, l.way, 0.0, out); if (any(lit > vec3f(0.0))) { o += lit * lamp_share(i, p * 1000.0, skin.n, air.lamps[2u * i].w); } }
    return o + matter_warm(skin, select(it.kelvin, m.kelvin, m.kelvin > 0.0)) + matter_lamp(m);
  }
  let dip = b.radius / (b.radius + max(h, 0.0));
  let here = BodyPoint(it.body, up, -sqrt(max(1.0 - dip * dip, 0.0)), max(h, 0.0));
  let airy = has_air(it.body);
  var sum = vec3f(0.0);
  var sky = vec3f(0.0);     // on level ground
  var ground = vec3f(0.0);  // on the ground round it, from suns and sky
  // Up to 100 m the ground round it is the place below. Over that it is all that is seen from there, and lies at the foot of the air.
  // Of what stands on ground that is known, that ground is the one below, however high it lies.
  let known = it.soil.w > 0.5;
  let above = max(h - 0.1 - select(0.0, max(it.rise_km, 0.0), known), 0.0);
  let tilt = 0.5 + 0.5 * dot(skin.n, up);
  let foot = select(h * clamp(1.0 - above, 0.0, 1.0), h - above, known);
  let wide_dip = b.radius / (b.radius + above);
  for (var k = 0u; k < min(view.sources, 8u); k++) {
    let l = light_at(here, k);
    var direct = l.light;
    let rise = dot(up, l.dir);
    if (airy) {
      direct *= air_beam(h, rise, b.radius);
      sky += l.soft * air_sky(h, rise);
    }
    var lit_there = 1.0;
    if (above < 0.1 && rise > 0.0) { lit_there = mix(item_ground_lit(it, p, up, skin.n, k), 1.0, 10.0 * above); }
    if (above > 0.0) {
      let mean = seen_rise(rise, wide_dip);
      var below = l.light * mean * lit_there;
      if (airy) { below = below * air_beam(foot, mean, b.radius) + l.soft * air_sky(foot, rise); }
      ground += below;
    } else {
      ground += direct * max(rise, 0.0) * lit_there;
    }
    let lit = matter_sun(skin, l.dir, l.width, out);
    // Light that comes through a thin thing is shaded by what stands behind it.
    if (any(lit * direct > vec3f(0.0))) {
      let one = direct * lit * view_share(p * 1000.0, select(skin.n, -skin.n, dot(skin.n, l.dir) < 0.0), k);
      sum += one;
      if (k == sun_view.src && dot(skin.n, l.dir) > 0.0) { item_sun = one; }
    }
  }
  // On the world with air, or, where none has any, everywhere.
  if (airy || air.top <= 0.0) { for (var i = 0u; i < lamp_count(); i++) { let l = lamp_at(i, p * 1000.0); let lit = l.light * matter_sun(skin, l.way, 0.0, out); if (any(lit > vec3f(0.0))) { sum += lit * lamp_share(i, p * 1000.0, skin.n, air.lamps[2u * i].w); } } }
  let thrown = select(select(b.albedo, it.soil.rgb * it.soil.rgb, known), vec3f(0.0), b.star > 0.5) * select(ground + sky, ground, above > 0.0);
  let even = sky * tilt + thrown * (1.0 - tilt) * dip * dip;
  // A mirror is told of the sky alone: what else it shows is put in from the picture.
  var back = vec3f(0.0);
  if (airy || air.top <= 0.0) { back = item_back(p * 1000.0, skin.n); }
  sum += matter_sky(skin, even + back, out);
  item_gloss(skin, even, out);
  if (any(skin.through > vec3f(0.0))) { sum += matter_sky_behind(skin, sky * (1.0 - tilt) + thrown * tilt * dip * dip, out); }
  return sum + matter_warm(skin, select(it.kelvin, m.kelvin, m.kelvin > 0.0)) + matter_lamp(m) + maker_glow;
}
