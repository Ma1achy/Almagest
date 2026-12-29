// The march of a moving picture from few rays (volume/march-history.ts). Some texels were marched for this picture; the others, and most of the
// marched ones' light, come from the picture before. Dust is looked up where its own depth was, light where the light's was: one place for both
// would drag a nebula behind the dust in front of it. How long a texel keeps what it had follows from how far, in texels, the depths leave its
// place open; so does how close it is held to the rays round it. A texel that nothing was kept for takes the mean of the rays round it.
struct View { r0: vec4f, r1: vec4f, r2: vec4f }  // camera to world rows; w: middle x, middle y, focal length, in pixels
struct History {
  now: View, was: View,
  shift: vec4f,   // eye's distance to its origin: now, before; light a pixel now over before; age of a picture made in another way (0: read it)
  moved: vec4f,   // the origin now less the origin before; most pictures of a texel that are kept
  cfg: vec4f,     // blocks across; blocks; -; share of the resting mean (entry rest)
}
@group(0) @binding(0) var t_a: texture_2d<f32>;
@group(0) @binding(1) var t_b: texture_2d<f32>;
@group(0) @binding(2) var t_t: texture_2d<f32>;
@group(0) @binding(3) var t_d: texture_2d<f32>;
@group(0) @binding(4) var was_abt: texture_2d_array<f32>;
@group(0) @binding(5) var was_meta: texture_2d<f32>;   // depth of the light, its spread, age, depth of the dust
@group(0) @binding(6) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(7) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(8) var out_t: texture_storage_2d<rgba32float, write>;
@group(0) @binding(9) var out_meta: texture_storage_2d<rgba32float, write>;
@group(0) @binding(10) var<uniform> u: History;
@group(0) @binding(11) var<storage, read_write> score: array<atomic<u32>>;

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.25, 0.5, 0.25)); }
fn to_world(v: View, xp: vec2f, t: f32, shift: f32) -> vec3f {
  let p = vec3f((xp - vec2f(v.r0.w, v.r1.w)) / v.r2.w * (shift + t), -t);
  return vec3f(dot(v.r0.xyz, p), dot(v.r1.xyz, p), dot(v.r2.xyz, p));
}
// Pixels and depth of a point; z < -1e29 behind the eye.
fn to_view(v: View, p: vec3f, shift: f32) -> vec3f {
  let q = v.r0.xyz * p.x + v.r1.xyz * p.y + v.r2.xyz * p.z;
  let away = shift - q.z;
  if (away <= 0.0) { return vec3f(-1e6, -1e6, -1e30); }
  return vec3f(q.xy / away * v.r2.w + vec2f(v.r0.w, v.r1.w), -q.z);
}
// The texel (its middle at whole numbers) of the picture before where the point at depth t of this pixel was, and its depth there.
fn before(xp: vec2f, t: f32) -> vec3f {
  let at = to_view(u.was, to_world(u.now, xp, t, u.shift.x) + u.moved.xyz, u.shift.y);
  return vec3f(at.xy * 0.5 - 0.5, at.z);
}
fn len_of(v: View, xp: vec2f) -> f32 { return length(vec3f((xp - vec2f(v.r0.w, v.r1.w)) / v.r2.w, 1.0)); }
fn cubic(f: f32) -> vec4f {
  let g = f * f;
  let h = g * f;
  return vec4f(-0.5 * f + g - 0.5 * h, 1.0 - 2.5 * g + 1.5 * h, 0.5 * f + 2.0 * g - 1.5 * h, 0.5 * (h - g));
}
// Sharp under repeated moving, and never outside the four texels round the place.
fn sharp(at: vec2f, dims: vec2i) -> vec4f {
  let j = vec2i(floor(at));
  let f = at - floor(at);
  if (all(min(f, 1.0 - f) < vec2f(0.004))) { return textureLoad(was_abt, clamp(vec2i(round(at)), vec2i(0), dims - 1), 2, 0); }
  let wx = cubic(f.x);
  let wy = cubic(f.y);
  var sum = vec4f(0.0);
  var lo = vec4f(1e30);
  var hi = vec4f(-1e30);
  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 4; x++) {
      let v = textureLoad(was_abt, clamp(j + vec2i(x - 1, y - 1), vec2i(0), dims - 1), 2, 0);
      sum += wx[x] * wy[y] * v;
      if (x > 0 && x < 3 && y > 0 && y < 3) { lo = min(lo, v); hi = max(hi, v); }
    }
  }
  return clamp(sum, lo, hi);
}
fn inside(at: vec2f, dims: vec2i) -> bool { return all(at > vec2f(-0.5)) && all(at < vec2f(dims) - 0.5); }
fn mask_at(q: vec2i) -> u32 { return atomicLoad(&score[u32(u.cfg.y) + u32(q.y / 8) * u32(u.cfg.x) + u32(q.x / 32)]); }
fn fresh(q: vec2i, mask: u32) -> bool { return ((mask >> u32((q.x & 1) + 2 * (q.y & 3))) & 1u) != 0u; }

@compute @workgroup_size(8, 8)
fn resolve(@builtin(global_invocation_id) id: vec3u) {
  let dims = vec2i(textureDimensions(t_t));
  let g = vec2i(id.xy);
  if (any(g >= dims)) { return; }
  let mine = mask_at(g);
  let whole = mine == 255u;
  let own = fresh(g, mine);
  // The rays of this picture round the texel.
  let r = select(2, 1, whole);
  var sum = vec4f(0.0);
  var ka = vec4f(0.0);
  var kb = vec4f(0.0);
  var lo = vec4f(1e30);
  var hi = vec4f(0.0);
  var ws = 0.0;
  var mass = 0.0;
  var lit = vec3f(0.0);     // depth and its square of the light, by its strength
  for (var y = -r; y <= r; y++) {
    for (var x = -r; x <= r; x++) {
      let q = g + vec2i(x, y);
      if (any(q < vec2i(0)) || any(q >= dims) || !fresh(q, mask_at(q))) { continue; }
      let w = exp(-0.7 * f32(x * x + y * y));
      let t = textureLoad(t_t, q, 0);
      sum += w * t;
      ws += w;
      lo = min(lo, t);
      hi = max(hi, t);
      if (t.x > 0.0) {
        ka += w * t.x * textureLoad(t_a, q, 0);
        kb += w * t.x * textureLoad(t_b, q, 0);
        mass += w * t.x;
      }
      let d = textureLoad(t_d, q, 0);
      let e = w * max(d.z, 0.0);
      lit += e * vec3f(1.0, d.x, d.y * d.y + d.x * d.x);
    }
  }
  let near = sum / max(ws, 1e-20);
  ka /= max(mass, 1e-30);
  kb /= max(mass, 1e-30);
  let xp = 2.0 * vec2f(g) + 1.0;
  let past = textureLoad(was_meta, g, 0);
  // Nothing here to place: as far as it was, or far.
  var t_dust = select(select(10.0, past.w, u.shift.w <= 0.0), 0.5 * (ka.w + kb.x), mass > 0.0);
  let far = select(t_dust, past.x, u.shift.w <= 0.0);
  let t_light = select(far, lit.y / max(lit.x, 1e-38), lit.x > 0.0);
  let spread = select(0.0, sqrt(max(lit.z / max(lit.x, 1e-38) - t_light * t_light, 0.0)), lit.x > 0.0);

  let at = before(xp, t_light);
  let at_dust = before(xp, t_dust);
  let j = clamp(vec2i(round(at.xy)), vec2i(0), dims - 1);
  let kept = textureLoad(was_meta, j, 0);
  var age = select(kept.z, u.shift.w, u.shift.w > 0.0);
  if (!inside(at.xy, dims) || !inside(at_dust.xy, dims) || at.z < -1e29) { age = 0.0; }
  // Texels by which the light's place in the picture before is open: over half its spread in depth, and where the depth kept there says another place.
  var open = 0.0;
  if (age > 0.0) {
    let least = 1e-6 - u.shift.x;
    open = 0.25 * distance(before(xp, max(t_light - spread, least)).xy, before(xp, t_light + spread).xy);
    if (u.shift.w <= 0.0) {
      let there = to_view(u.now, to_world(u.was, 2.0 * at.xy + 1.0, kept.x, u.shift.y) - u.moved.xyz, u.shift.x).z;
      open += distance(before(xp, max(there, least)).xy, at.xy);
    }
  }

  var old = vec4f(0.0);
  var oa = ka;
  var ob = kb;
  var clipped = 0.0;
  if (age > 0.0) {
    let light = sharp(at.xy, dims);
    var dust = light;
    if (distance(at.xy, at_dust.xy) > 0.05) { dust = sharp(at_dust.xy, dims); }
    let wide = len_of(u.was, 2.0 * at.xy + 1.0) / len_of(u.now, xp);
    old = max(vec4f(dust.x, light.yzw * u.shift.z * wide * wide * wide), vec4f(0.0));
    // Depths along the ray before become depths along this one: a straight line.
    let base = vec2i(floor(at_dust.xy));
    let f = at_dust.xy - floor(at_dust.xy);
    var m = 0.0;
    var sa = vec4f(0.0);
    var sb = vec4f(0.0);
    for (var c = 0; c < 4; c++) {
      let o = vec2i(c & 1, c >> 1u);
      let q = clamp(base + o, vec2i(0), dims - 1);
      let fo = select(1.0 - f, f, o == vec2i(1));
      let w = fo.x * fo.y * textureLoad(was_abt, q, 2, 0).x;
      if (w <= 0.0) { continue; }
      sa += w * textureLoad(was_abt, q, 0, 0);
      sb += w * textureLoad(was_abt, q, 1, 0);
      m += w;
    }
    if (m > 0.0) {
      let from_px = 2.0 * at_dust.xy + 1.0;
      let z0 = to_view(u.now, to_world(u.was, from_px, 0.0, u.shift.y) - u.moved.xyz, 1e30).z;
      let z1 = to_view(u.now, to_world(u.was, from_px, 1.0, u.shift.y) - u.moved.xyz, 1e30).z;
      oa = z0 + (z1 - z0) * sa / m;
      ob = z0 + (z1 - z0) * sb / m;
    }
    if (ws > 0.0) {
      let slack = mix(3.0, 0.25, smoothstep(0.1, 1.0, open)) * (hi - lo) + 0.02 * near;
      let held = clamp(old, lo - slack, hi + slack);
      clipped = lum(abs(old.yzw - held.yzw)) / max(lum(old.yzw) + lum(near.yzw), 1e-30);
      old = max(held, vec4f(0.0));
    }
  }

  let sums = 2u * u32(u.cfg.y);
  let bright = max(bitcast<f32>(atomicLoad(&score[sums])), 1e-30);
  let uneven = (lum(hi.yzw) - lum(near.yzw)) / (lum(near.yzw) + 0.02 * bright);
  let small = select(0.0, smoothstep(0.5, 1.5, uneven), ws > 0.0);
  // Small bright things have all their rays and hardly live on.
  var most = clamp(1.0 / max(open, 1e-3), 1.0, u.moved.w);
  if (whole) { most = min(most, mix(u.moved.w, 2.0, small)); }
  age = min(age * (1.0 - clipped), most);
  var c = near;
  var ca = ka;
  var cb = kb;
  var w = 0.3 * max(0.0, 1.0 - 0.5 * age);
  if (own) {
    let k = smoothstep(0.0, 3.0, age);
    let t = textureLoad(t_t, g, 0);
    if (t.x > 0.0) {
      let share = k * t.x / max(k * t.x + (1.0 - k) * near.x, 1e-30);
      ca = mix(ka, textureLoad(t_a, g, 0), share);
      cb = mix(kb, textureLoad(t_b, g, 0), share);
    }
    c = mix(near, t, k);
    w = 1.0;
  }
  if (ws <= 0.0) { w = 0.0; }
  let a = select(w / max(w + age, 1e-20), 1.0, age <= 0.0);
  let made = mix(old, c, a);
  let dust_now = a * c.x;
  let dust_all = dust_now + (1.0 - a) * old.x;
  let sa = select(0.0, dust_now / max(dust_all, 1e-30), dust_all > 0.0);
  textureStore(out_a, g, select(vec4f(0.0), mix(oa, ca, sa), dust_all > 0.0));
  textureStore(out_b, g, select(vec4f(0.0), mix(ob, cb, sa), dust_all > 0.0));
  textureStore(out_t, g, made);
  age = min(age + w, u.moved.w);
  textureStore(out_meta, g, vec4f(t_light, spread, age, t_dust));

  // What this texel wants of the next picture's rays, where it can be seen at all.
  let seen = lum(max(made.yzw, near.yzw)) / bright;
  if (all((id.xy & vec2u(3u)) == vec2u(0u))) { atomicAdd(&score[sums + 1u], u32(64.0 * clamp(lum(made.yzw) / bright, 0.0, 8.0))); }
  let want = max(max(1.0 - 0.5 * age, 0.9 * small), max(0.7 * smoothstep(0.02, 0.2, clipped), 0.6 * smoothstep(0.4, 2.0, open)));
  atomicMax(&score[u32(g.y / 8) * u32(u.cfg.x) + u32(g.x / 32)], u32(1023.0 * clamp(want * smoothstep(0.0, 0.02, seen + 0.004 * made.x), 0.0, 1.0)));
}

// A view that has come to rest: the mean of its own whole marches takes over from the picture it stopped at.
@compute @workgroup_size(8, 8)
fn rest(@builtin(global_invocation_id) id: vec3u) {
  let g = vec2i(id.xy);
  if (any(g >= vec2i(textureDimensions(t_t)))) { return; }
  let t = textureLoad(t_t, g, 0);
  let o = textureLoad(was_abt, g, 2, 0);
  let s = u.cfg.w;
  let all = s * t.x + (1.0 - s) * o.x;
  let k = s * t.x / max(all, 1e-30);
  textureStore(out_a, g, select(vec4f(0.0), mix(textureLoad(was_abt, g, 0, 0), textureLoad(t_a, g, 0), k), all > 0.0));
  textureStore(out_b, g, select(vec4f(0.0), mix(textureLoad(was_abt, g, 1, 0), textureLoad(t_b, g, 0), k), all > 0.0));
  textureStore(out_t, g, mix(o, t, s));
}
