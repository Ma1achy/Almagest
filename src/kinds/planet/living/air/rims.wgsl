// What an island that floats does to the sea about it (makers/alien-seas/core/planet-ocean/src/isle/views.rs, `lay`): quiet water behind it, a smooth trail of film, waves worn out over its bench, foam where they break
// on the bench's lip, and the wash at its shore. Each island has two rows of `living.rims`: middle and which way its lee lies (cosine, sine); half its length and width, width of the bench, depth at
// the lip. How far a place lies from the shore line is told by the depth of the water, as the bench's own profile has it. Lengths in m on the place's axes.
const RIMS = 6u;
fn rim_smooth(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn rim_noise(x: f32, y: f32, s: u32) -> f32 { return 0.36 * noise2(vec2f(x, y), s); }
fn rim_fine(p: vec2f, l: f32, s: u32, fp: f32) -> f32 { if (fp >= 0.6 * l) { return 0.0; } return rim_noise(p.x / l, p.y / l, s); }
// x: what is left of the waves' slopes, y: of those of the film's trail, z: share of foam. deep: m of water; fp: width of the pixel there, m.
fn rims_at(p: vec2f, deep: f32, fp: f32, blow: f32) -> vec3f {
  var c = 1.0;
  var film = 1.0;
  var foam = 0.0;
  let t = living.seconds.y;
  let swell = clamp(0.021 * blow * blow / 1.6, 0.25, 3.0);   // height of the wind's own waves over 1.6 m
  let lace = 0.55 * rim_fine(p, 6.5, 70u, fp) + 0.65 * rim_fine(p, 2.4, 71u, fp) + 0.75 * rim_fine(p, 0.9, 61u, fp) + 0.55 * rim_fine(p, 0.33, 62u, fp) + 0.35 * rim_fine(p, 0.12, 63u, fp);
  for (var i = 0u; i < RIMS; i++) {
    let lies = living.rims[2u * i];
    let size = living.rims[2u * i + 1u];
    if (size.x <= 0.0) { break; }
    let v = p - lies.xy;
    let q = vec2f(v.x * lies.z + v.y * lies.w, -v.x * lies.w + v.y * lies.z);
    let wide = 1.05 * size.y;
    let dx = q.x;
    let on = max(dx, 0.0);
    if (dx > -wide) {
      let e = 0.95 * wide - 0.10 * on - abs(q.y) + 9.0 * rim_noise(p.x / 60.0, p.y / 34.0, 51u);
      c *= 1.0 - 0.80 * rim_smooth(-14.0, 26.0, e) * rim_smooth(-0.3 * wide, 0.9 * wide, dx) * exp(-on / (11.0 * wide));
      let mean = 0.32 * wide * sin(dx / 170.0 + lies.x) * rim_smooth(60.0, 400.0, dx);
      let off = abs(q.y - mean) / (0.34 * wide + 0.035 * on);
      let streak = rim_smooth(1.0, 0.45, off + 0.9 * rim_noise(dx / 75.0, q.y / 7.0, 52u) + 0.5 * rim_noise(dx / 28.0, q.y / 2.6, 53u));
      film *= 1.0 - 0.80 * streak * rim_smooth(0.3 * wide, 1.3 * wide, dx) * exp(-on / (16.0 * wide));
    }
    let room = vec2f(1.62 * size.x, 1.36 * size.y) + size.z + 10.0;
    if (any(abs(q) > room)) { continue; }
    let e = select(-size.z * pow(max(deep, 0.0) / size.w, 0.69), -size.z - (deep - size.w) / 1.5, deep > size.w);
    let w0 = rim_smooth(-0.35, 0.65, -q.x / size.x + 0.55 * rim_noise(q.x / (0.6 * size.y), q.y / (0.6 * size.y), 16u));
    c *= 1.0 - rim_smooth(-size.z - 8.0, -2.0, e) * mix(0.80, 0.50, w0);
    c *= 1.0 - 0.8 * rim_smooth(-3.5, 0.5, e);
    if (e < -size.z - 10.0) { continue; }
    let w = 0.16 + 0.84 * w0;
    let beat = 0.5 + 0.5 * sin(e / 3.4 + 0.75 * t + 2.2 * rim_noise(p.x / 15.0, p.y / 15.0, 67u));
    let wash = rim_smooth(-1.0 - 6.5 * w * swell, -0.4, e) * (0.35 + 0.65 * beat) * sqrt(w);
    let lip = (e + 0.82 * size.z) / (2.2 + 1.4 * swell);
    let bar = exp(-lip * lip) * rim_smooth(0.25, 0.8, w0) * rim_smooth(-0.35, 0.35, rim_noise(p.x / 21.0 + 0.05 * t, p.y / 21.0, 68u)) * min(swell, 1.6);
    let a = max(wash, 0.9 * bar);
    foam = max(foam, rim_smooth(0.50, 1.15, a + 0.50 * lace + 0.18 * rim_noise(p.x / 3.0 + 0.21 * t, p.y / 3.0 - 0.17 * t, 69u)) * (0.35 + 0.5 * w));
  }
  return vec3f(c, film, min(foam, 0.97));
}
