// The light of a place on a thing, for its mesh (light.wgsl) and for the point it is from afar (points.wgsl) alike.
// Follows on body/light, body/air, light/view-struct, light/view, kind.wgsl, the head and matter.

struct View { size: vec2f, focal: f32, omega: f32, balls: u32, sources: u32, near: f32, pad: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(6) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(13) var<uniform> sun_view: SunView;
@group(0) @binding(14) var sun_depth: texture_depth_2d_array;
@group(0) @binding(16) var sun_near: sampler_comparison;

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
