var<private> air_own: f32 = 0.5;
fn air_grain(id: vec2u) -> f32 { return fract(52.9829189 * fract(0.06711056 * f32(id.x) + 0.00583715 * f32(id.y))); }
const LAND_LOOKS = 4u;
const LAND_LOOK_KM = 9.0;
fn land_clear(b: Ball, p: vec3f, l: vec3f) -> f32 {
  if (b.land < 0.5) { return 1.0; }
  let r = length(p);
  let up = dot(p, l) / r;
  let over = lands.bodies[ground].top - (r - b.radius);
  if (over <= 0.0 || up > 0.5) { return 1.0; }
  let reach = min(over / max(up, 0.02), LAND_LOOK_KM);
  var open = 1.0;
  for (var i = 0u; i < LAND_LOOKS; i++) {
    let x = (f32(i) + 0.4 + 0.6 * air_own) / f32(LAND_LOOKS);
    let s = reach * x * sqrt(x);
    let q = p + l * s;
    let far = length(q);
    let off = life_ground(q / far) - lands.bodies[ground].under;
    let wide = reach * 0.3 * sqrt(x);
    let stands = land_h(off, land_level(wide, face_spot(off).front)) - (far - b.radius);
    open = min(open, smoothstep(0.02 * s + 0.01, -0.02 * s - 0.01, stands));
    if (open <= 0.0) { return 0.0; }
  }
  return open;
}

fn life_air(b: Ball, eye: vec3f, d: vec3f, start: f32, end: f32, steps: u32) -> Haze {
  var o = Haze(vec3f(0.0), vec3f(1.0), vec3f(1.0));
  if (!has_air(b.id)) { return o; }
  let along = dot(eye, d);
  let side = eye - d * along;
  let top = b.radius + air.top;
  let half2 = top * top - dot(side, side);
  if (half2 <= 0.0) { return o; }
  let t0 = max(start, -along - sqrt(half2));
  let t1 = min(end, -along + sqrt(half2));
  if (t1 <= t0) { return o; }
  let inside = length(eye) < top;
  let low = steps == LIFE_STEPS && length(eye) - b.radius < 3.0;
  let near = select(t0, min(t0 + NEAR_KM, t1), low);
  var before = t0;
  for (var i = 0u; i < steps; i++) {
    let x = f32(i + 1u) / f32(steps);
    var t = mix(t0, t1, select(x, x * x, inside));
    let close = low && i < NEAR_STEPS;
    if (close) { t = mix(t0, near, f32(i + 1u) / f32(NEAR_STEPS)); }
    else if (low) { let y = f32(i + 1u - NEAR_STEPS) / f32(steps - NEAR_STEPS); t = mix(near, t1, y * y); }
    let dt = t - before;
    if (dt <= 0.0) { continue; }
    let p = side + d * (along + 0.5 * (t + before));
    let asked = side + d * (along + mix(before, t, air_own));
    let last = before;
    before = t;
    let r = length(p);
    let h = r - b.radius;
    let n = p / r;
    let g = exp(-h / air.scale) * air.gas.rgb;
    let m = air_dust(h);
    let dip = b.radius / max(r, b.radius);
    let edge = -sqrt(max(1.0 - dip * dip, 0.0));
    let own = tab_at(0, high_x(h));
    var source = own * exp(tab_at(1, high_x(h)));
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
      let up = dot(n, sun_way(BodyPoint(b.id, n, 0.0, h), k));
      if (up < -0.4) { continue; }
      let l = light_at(BodyPoint(b.id, n, edge, h), k);
      let mu = dot(d, l.dir);
      var lit = shade_pass(select(p, asked, close), l.dir, k);
      if (close && k == 0u && lit > 0.003) {
        lit *= land_clear(b, asked, l.dir);
        if (air.mist.x > 0.0 && lit > 0.003) { lit *= exp(-0.45 * mist_depth((asked + b.dir * b.dist) * 1000.0, l.dir, 2u)); }
      }
      // #place life_haze
      source += l.light * lit * air_beam(h, dot(n, l.dir), b.radius) * (g * 0.0596831 * (1.0 + mu * mu) + m * air.scatter.rgb * air_phase(mu));
      source += l.later * air_later(h, up) * (g + m * (air.scatter.rgb + air.taken.rgb - air.dust.rgb));
    }
    let soft = g + m * air.taken.rgb + own;
    let left = exp(-soft * dt);
    o.light += o.soft * source * select((1.0 - left) / max(soft, vec3f(1e-12)), vec3f(dt), soft * dt < vec3f(1e-4));
    o.soft *= left;
    o.sharp *= exp(-(g + m * air.dust.rgb + own) * dt);
    if (mist_hits > 0u) { o = mist_met(o, last, t); }
  }
  if (air.mist.z > 0.0 && steps == LIFE_STEPS && start <= 0.0 && inside) { o.light += lamps_air((eye + b.dir * b.dist) * 1000.0, d, length(eye) - b.radius, end); }
  return o;
}
fn life_mist(b: Ball, eye: vec3f, d: vec3f, end: f32) {
  mist_hits = 0u;
  if (air.mist.x < 1.0) { return; }
  let at = mist_mid(mist_body(0u)) / 1000.0 - b.dir * b.dist;
  let up = normalize(at);
  var dim = vec4f(1.0);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { dim[k] = shade_pass(at, sun_way(BodyPoint(b.id, up, 0.0, length(at) - b.radius), k), k); }
  mist_gather(b, eye, d, end, air_own, dim);
}
fn life_down(h: f32, mu: f32) -> vec3f {
  var sum = vec3f(0.0);
  let c = max(mu, 0.02);
  for (var i = 0u; i < 6u; i++) { let x = (f32(i) + 0.5) / 6.0; let z = h + (living.veil.w - h) * x * x; sum += tab_at(0, high_x(z)) * (living.veil.w - h) * 2.0 * x / 6.0; }
  return exp(-sum / c);
}

var<private> falls_lamps = true;
struct Fall { beams: array<vec3f, 4>, ways: array<vec3f, 4>, sky: vec3f, open: vec3f, lamps: vec3f }
fn falls(b: Ball, up: vec3f, h: f32, edge: vec4f, n: vec3f) -> Fall {
  var o: Fall;
  let p = up * (b.radius + h);
  if (living.clouds == 2u) { o = old_falls(b, up, h, edge); } else { o = new_falls(b, up, h, edge); }
  let there = 1e3 * (p + b.dir * b.dist);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    // #place life_sun
    if (air.mist.x > 0.0 && air.body == b.id && any(o.beams[k] > vec3f(0.0))) { o.beams[k] *= exp(-0.45 * mist_depth(there, o.ways[k], 3u)); }
  }
  o.open = o.sky;
  if (falls_lamps && air.mist.z > 0.0 && air.body == b.id) { o.lamps = lamps_on(there, n); o.sky += o.lamps; }
  return o;
}
fn new_falls(b: Ball, up: vec3f, h: f32, edge: vec4f) -> Fall {
  var o: Fall;
  let p = up * (b.radius + h);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    var l: Lit;
    var free = vec3f(0.0);
    for (var q = 0u; q < twice(); q++) {
      let one = light_at(BodyPoint(b.id, up, select(edge[k], -1.0, q == 1u), h), k);
      if (q == 0u) { l = one; } else { free = one.soft; }
    }
    let mu = dot(up, l.dir);
    let gone = life_down(h, mu);
    let c = cloud_over(p, l.dir, k);
    o.ways[k] = l.dir;
    if (has_air(b.id)) {
      let beam = air_beam(h, mu, b.radius);
      o.beams[k] = l.light * beam * gone * c.x;
      o.sky += free * gone * (air_sky(h, mu) * mix(1.0, c.y, 0.75) + beam * max(mu, 0.0) * max(c.y - c.x, 0.0));
    } else { o.beams[k] = l.light; }
  }
  let own = tab_at(0, high_x(h + 0.4)) * 2.0;
  o.sky += PI_L * (1.0 - exp(-own)) * exp(tab_at(1, high_x(h + 0.7)));
  return o;
}
