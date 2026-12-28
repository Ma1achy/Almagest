fn cloud_on_ray(b: Ball, eye: vec3f, d: vec3f, uv: vec2f, place: f32) -> f32 {
  let there = normalize(vec3f((uv - 0.5) * view.size / view.focal, -1.0));
  let r = length(eye + there * place);
  let e = (b.dist - r) * (b.dist + r);
  let c = dot(eye, d);
  let q = c * c - e;
  if (q <= 0.0) { return place; }
  let root = sqrt(q);
  let t = select(-e / (c + root), select(place, e / (-c + root), c < 0.0), e > 0.0);
  return select(place, t, t > 0.0 && abs(t - place) < 0.5 * place);
}

struct Puffs { cloud: vec4f, place: f32 }
var<private> puff_rays: array<vec4f, 4>;
var<private> puff_places: array<f32, 4>;
var<private> puff_shares: array<f32, 4>;
var<private> puff_ends: array<bool, 4>;
var<private> puff_tall: array<f32, 4>;
var<private> puff_across: f32;
fn puff_place(i: u32, far: f32, ground: f32) -> f32 { let t = puff_places[i]; if (t < far || ground > puff_tall[i]) { return t; } return far * (1.0 - 1e-5); }
fn puffs_read(b: Ball, eye: vec3f, d: vec3f, id: vec2u) {
  let across = vec2f(textureDimensions(t_cloud_place));
  // source: the tangential component of a unit ray at the surface is |eye cross d| / radius. Divide by one cloud texel's angle.
  puff_across = length(cross(eye, d)) / b.radius * (across.x * view.focal / view.size.x);
  let q = (vec2f(id) + 0.5) / view.size * across - 0.5;
  let low = floor(q);
  let f = q - low;
  for (var i = 0u; i < 4u; i++) {
    let o = vec2f(f32(i & 1u), f32(i >> 1u));
    let texel = clamp(low + o, vec2f(0.0), across - 1.0);
    let uv = (texel + 0.5) / across;
    let way = normalize(vec3f((uv - 0.5) * view.size / view.focal, -1.0));
    let to = dot(eye, way);
    puff_ends[i] = to < 0.0 && to * to > (b.dist - b.radius) * (b.dist + b.radius);
    puff_rays[i] = textureLoad(t_cloud, vec2u(texel), 0, 0);
    let place = cloud_place(textureLoad(t_cloud_place, vec2u(texel), 0).x);
    puff_places[i] = cloud_on_ray(b, eye, d, uv, place);
    puff_tall[i] = length(eye + way * place) - b.radius + min(0.1 * place * view.size.x / (across.x * view.focal), 10.0);
    puff_shares[i] = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
  }
}
fn puffs_before(far: f32, ground: f32) -> Puffs {
  let sky = far > 1e29;
  var sum = vec4f(0.0);
  var all = 0.0;
  var place = vec2f(0.0);
  for (var i = 0u; i < 4u; i++) {
    if (sky && puff_ends[i]) { continue; }
    let w = puff_shares[i];
    all += w;
    let t = select(puff_places[i], puff_place(i, far, ground), (puff_places[i] - far) * puff_across <= far);
    if (t >= far) { sum.a += w; continue; }
    let v = puff_rays[i];
    sum += w * v;
    place += w * max(1.0 - v.a, 0.0) * vec2f(t, 1.0);
  }
  if (all < 1e-3 || place.y < 1e-6) { return Puffs(vec4f(0.0, 0.0, 0.0, 1.0), 1e30); }
  return Puffs(sum / all, place.x / place.y);
}
