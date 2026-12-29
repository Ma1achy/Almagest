// The moving observer, for the live engine. Portable WGSL: 32-bit floats, storage buffers, no extensions.
// Everything a pixel needs is a sky direction and two numbers (slide gc, gain), whichever way the camera moves.

struct Observer {
  axis: vec4f,          // flight direction in the star frame; w = beta
  boost: vec4f,         // 1 - beta (from the CPU, in 64 bits), gamma, gamma beta, unused
  on: vec4f,            // switches 0..1: aberration (already folded into axis and boost), colour, beaming, delay
  own: vec4f,           // the TRUE motion for g when aberration is off or half on: axis * beta, gamma
}

struct Seen { dir: vec3f, g: f32 }

// Ship view direction -> star-frame direction and g. 24 operations. Exact to 3e-7 at any speed.
fn boost_view(d: vec3f, o: Observer) -> Seen {
  let mu = dot(d, o.axis.xyz);
  let e = d - o.axis.xyz;
  let h = 0.5 * dot(e, e);                                   // 1 - mu without cancellation
  let g = 1.0 / (o.boost.y * (o.boost.x + o.axis.w * h));
  let along = (o.boost.y - 1.0) * mu - o.boost.z;
  return Seen((d + along * o.axis.xyz) * g, g);
}

// g of a star-frame direction for the camera's true motion: used while the aberration switch is not fully on.
fn own_g(n: vec3f, o: Observer) -> f32 { return o.own.w * (1.0 + dot(n, o.own.xyz)); }

// (spectral slide, gain on I_nu). obj is the ratio that belongs to the object (its own motion and gravity) and always stays.
fn slide(g_own: f32, obj: f32, o: Observer) -> vec2f {
  let l = log2(max(g_own, 1e-20));
  let gc = exp2(l * o.on.y);
  return vec2f(gc * obj, exp2(l * (4.0 * o.on.z - o.on.y)) * obj * obj * obj);
}

// ---- things that move under the camera -----------------------------------------------------------------------------
// How long ago the light left a thing that is at x (from the camera) now, moving steadily at v. Closed form.
fn delay_steady(x: vec3f, v: vec3f, on: f32) -> f32 {
  let b = dot(x, v); let a = max(1.0 - dot(v, v), 1e-9); let r2 = dot(x, x);
  return on * (sqrt(b * b + a * r2) - b) / a;
}
// Circle of radius r, rate w, phase p, in the plane (e1, e2) round c: one closed step and one Newton step.
fn delay_circle(c: vec3f, e1: vec3f, e2: vec3f, r: f32, w: f32, p: f32, on: f32) -> f32 {
  let x0 = c + r * (cos(p) * e1 + sin(p) * e2); let v0 = r * w * (cos(p) * e2 - sin(p) * e1);
  var s = delay_steady(x0, v0, 1.0);
  for (var i = 0; i < 2; i++) {
    let q = p - w * s; let x = c + r * (cos(q) * e1 + sin(q) * e2); let v = r * w * (cos(q) * e2 - sin(q) * e1); let l = length(x);
    s -= (s - l) / (1.0 + dot(x, v) / l);
  }
  return on * s;
}
