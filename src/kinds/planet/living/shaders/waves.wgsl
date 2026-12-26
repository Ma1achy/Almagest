// The sea's surface where a ray meets it: the drawn waves of kinds/planet/shaders/sea-fft.wgsl, read as sea-read.wgsl reads them, and the slopes too fine for the
// pixel as a spread (Cox and Munk 1954, and the spectrum's own). Before the tiles are there, all slopes are that spread.
var<private> waves_left: f32;   // spread of the slopes that are not drawn, both ways together
const WAVE_STEPS = 9u;
var<private> waves_ways: vec3f; // the same by its ways: along the wave plane's east, its north, and between them
var<private> waves_high: f32;   // m, of the surface over the mean sea
var<private> waves_rest: vec2f; // where the water that is met lies at rest, m on their plane
var<private> waves_over: f32;   // m a pixel covers there, its long way taken in; 0: no waves are drawn there
fn waves_at(b: Ball, at: vec3f, d: vec3f, far: f32, pixel: f32, blow: f32, deep: f32) -> vec4f {
  waves_high = 0.0; waves_over = 0.0;
  let shoal = smoothstep(0.0, 4.0, deep);
  let fp = max(1e3 * far * pixel, 0.002);
  // Surf is some 40 m wide: a wider pixel has its share.
  let break_ = smoothstep(2.6, 0.4, deep) * step(0.02, deep) * min(40.0 / fp, 1.0);
  if (living.waves != 1u || fp > 60.0) {
    waves_left = 0.003 + 0.00512 * blow; waves_ways = vec3f(0.5 * waves_left, 0.5 * waves_left, 0.0);
    return vec4f(at, 0.18 * break_);
  }
  let low = dot(at, d);
  let e_view = living.east.xyz;
  let n_view = living.north.xyz;
  var x = vec2f(dot(d, e_view), dot(d, n_view)) * far * 1e3 + vec2f(living.east.w, living.north.w);
  let flat_ = vec2f(dot(d, e_view), dot(d, n_view));
  let run = normalize(select(flat_, vec2f(1.0, 0.0), dot(flat_, flat_) < 1e-10));
  // Near the eye the surface stands up: the ray is walked from the height of the crests down to that of the troughs, and meets the first wave it goes under.
  if (far < 1.5) {
    let tall = clamp(0.012 * blow * blow, 0.05, 6.0) * mix(0.3, 1.0, shoal);
    let fall = max(-low, 0.004);
    let side = length(flat_) / fall;           // metres along for a metre down
    let most = min(tall, 1e3 * far * fall * 0.98);   // the eye may stand among the crests
    var z0 = most;
    var gap0 = most - moved(x - run * side * most, fp).x * shoal;
    var at_z = select(most, -tall, gap0 > 0.0);
    if (gap0 > 0.0) {
      for (var i = 1u; i <= WAVE_STEPS; i++) {
        let z1 = mix(most, -tall, f32(i) / f32(WAVE_STEPS));
        let gap1 = z1 - moved(x - run * side * z1, fp).x * shoal;
        if (gap1 <= 0.0) { at_z = mix(z0, z1, gap0 / max(gap0 - gap1, 1e-6)); break; }
        z0 = z1; gap0 = gap1;
      }
    }
    waves_high = at_z;
    x -= run * side * at_z;
  }
  let long = min(fp / max(-low, 0.06), 14.0 * fp);
  waves_rest = x; waves_over = max(select(long, min(1.5 * sqrt(fp * long), long), long > 2.0 * fp), fp);
  let o = slopes(x, fp, long, run, false);
  waves_left = clamp(o.v.x + o.v.y, 1e-5, 0.3) * mix(0.5, 1.0, shoal); waves_ways = o.v * waves_left / max(o.v.x + o.v.y, 1e-9);
  let s = o.s * mix(0.35, 1.0, shoal);
  let n = normalize(at - e_view * s.x - n_view * s.y);
  // Foam where the surface folds, as much as there is of it at this wind; and the surf.
  let fold = -(o.st.x + o.st.y);
  let crest = smoothstep(0.30, 0.62, fold) * smoothstep(5.0, 13.0, blow) * smoothstep(3.0, 0.6, fp);
  // Lines of breakers that run up the shore; a pixel wider than they are has their mean.
  let part = smoothstep(5.0, 1.0, fp);
  let line = 0.5 + 0.5 * part * sin(deep * 7.0 - 0.9 * living.seconds.y + 2.0 * noise2(x / 23.0, 91u));
  let surf = 0.08 + 0.6 * line * line;
  return vec4f(n, clamp(crest + break_ * surf * (0.7 + 0.4 * smoothstep(1.7, 0.4, fp) * noise2(x / 1.7, 92u)), 0.0, 0.95));
}
