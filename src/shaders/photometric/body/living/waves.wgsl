// The sea's surface where a ray meets it: the drawn waves of planet/sea-fft.wgsl, read as sea-read.wgsl reads them, and the slopes too fine for the
// pixel as a spread (Cox and Munk 1954, and the spectrum's own). Before the tiles are there, all slopes are that spread.
var<private> waves_left: f32;   // spread of the slopes that are not drawn, both ways together
var<private> waves_high: f32;   // m, of the surface over the mean sea
fn waves_at(b: Ball, at: vec3f, d: vec3f, far: f32, pixel: f32, blow: f32, deep: f32) -> vec4f {
  waves_high = 0.0;
  let shoal = smoothstep(0.0, 4.0, deep);
  let break_ = smoothstep(2.6, 0.4, deep) * step(0.02, deep);
  let fp = max(1e3 * far * pixel, 0.002);
  if (living.waves == 0u || fp > 60.0) {
    waves_left = 0.003 + 0.00512 * blow;
    return vec4f(at, 0.3 * break_);
  }
  let low = dot(at, d);
  let e_view = living.east.xyz;
  let n_view = living.north.xyz;
  var x = vec2f(dot(d, e_view), dot(d, n_view)) * far * 1e3 + vec2f(living.east.w, living.north.w);
  let flat_ = vec2f(dot(d, e_view), dot(d, n_view));
  let run = normalize(select(flat_, vec2f(1.0, 0.0), dot(flat_, flat_) < 1e-10));
  // Near the eye the surface stands up: the ray is moved to where it meets it, by steps that close in.
  if (far < 1.5) {
    let slant = min(length(flat_) / max(-low, 0.05), 12.0);
    var by = 0.0;
    for (var i = 0u; i < 4u; i++) { let h = moved(x - run * by, fp).x * shoal; by = mix(by, h * slant, 0.7); waves_high = h; }
    x -= run * clamp(by, -0.6 * far * 1e3, 0.6 * far * 1e3);
  }
  let long = min(fp / max(-low, 0.06), 14.0 * fp);
  let o = slopes(x, fp, long, run, false);
  waves_left = clamp(o.v.x + o.v.y, 1e-5, 0.3) * mix(0.5, 1.0, shoal);
  let s = o.s * mix(0.35, 1.0, shoal);
  let n = normalize(at - e_view * s.x - n_view * s.y);
  // Foam where the surface folds, as much as there is of it at this wind; and the surf.
  let fold = -(o.st.x + o.st.y);
  let crest = smoothstep(0.30, 0.62, fold) * smoothstep(5.0, 13.0, blow) * smoothstep(3.0, 0.6, fp);
  let line = 0.5 + 0.5 * sin(deep * 7.0 - 0.9 * living.seconds.y + 2.0 * noise2(x / 23.0, 91u));
  return vec4f(n, clamp(crest + break_ * (0.25 + 0.7 * line * line) * (0.7 + 0.4 * noise2(x / 1.7, 92u)), 0.0, 0.95));
}
