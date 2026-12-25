// One answer to what a ray meets among the things (rays.ts). The rows lie in `pool`, read by `ray_read`; whoever takes this in says `ray_count`. Lengths in metres on the view's axes.
// t: way to the one that stops most of the ray, m, below 0: none; row: which; share: of the ray that is stopped by all of them; n: outward there.
struct ThingHit { t: f32, row: u32, share: f32, n: vec3f }

// up: straight up there, a unit vector; body: the world the ray is on, whose things alone are asked: on another one they stand another way.
// A ray that begins inside a body has already left it: what stands in the water does not mirror itself.
fn things_hit(origin: vec3f, dir: vec3f, up: vec3f, body: u32, far: f32) -> ThingHit {
  var o = ThingHit(-1.0, 0u, 0.0, up);
  var open = 1.0;
  var most = 0.02;
  for (var i = 0u; i < ray_count(); i++) {
    let one = ray_read(i * RAY_WORDS);
    if (one.body != body) { continue; }
    // Drawn along `up` until it is a ball of radius `across`.
    let k = one.across / max(one.along, 1e-6) - 1.0;
    let from0 = origin - one.at;
    let p = from0 + up * (dot(from0, up) * k);
    let v = dir + up * (dot(dir, up) * k);
    let a = dot(v, v);
    let half_ = dot(p, v);
    let c = dot(p, p) - one.across * one.across;
    if (c <= 0.0 || half_ >= 0.0) { continue; }
    // The nearest way past its middle, over its radius: near the outline a crown thins out.
    let near2 = max(dot(p, p) - half_ * half_ / a, 0.0) / (one.across * one.across);
    if (near2 >= 1.0) { continue; }
    let t = (-half_ - sqrt(max(half_ * half_ - a * c, 0.0))) / a;
    if (t >= far) { continue; }
    let share = one.filled * smoothstep(1.0, 0.7, near2);
    open *= 1.0 - share;
    // The larger share wins, and of two alike the nearer.
    if (share > most * 1.001 || (share > most * 0.999 && t < o.t)) {
      most = share;
      let s = (p + v * t) / one.across;
      o.t = t; o.row = i; o.n = normalize(s + up * (dot(s, up) * k));
    }
  }
  o.share = 1.0 - open;
  return o;
}
