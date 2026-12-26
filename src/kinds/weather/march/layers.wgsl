// Whole-weather's layers of cloud at a point: `Sheet::at` of core/src/shapes.rs with its pages, step by step. Follows field.wgsl, whose noise it uses. Lengths in km; q: east, north and height from the place the sky is of.
// The patterns have drifted tens of thousands of km. Where the eye stands in each is worked out beforehand (kinds/weather/layers.ts): `*_at` are places in cells there, whole repeats left out, w: cells a km.
// Not here: layers of threads and plates over hills, which have no page, and pouches, which none of these has.
const LAYERS = 5u;
const RING = 1152;
struct Layer {
  body: vec4f,                 // foot, top, extinction, share of crystals
  kind: vec4f,                 // width of a cell, how lumpy, how frayed, 1: it is there
  fall: vec4f,                 // how deep its ice falls, how far the wind takes it, east and north; how much is eaten by holes
  span: vec4f,                 // it may stand between these heights; heights that its page counts from and over
  roll: vec4f,                 // breaking waves: length, height; the way across them
  roll_at: vec4f,              // x: the eye's place in them, waves; y: hours of the pattern
  hole_at: vec4f,              // the eye's place in the lattice of holes, within its square
  hole_in: vec4i,              // that square; seed
  fine_at: array<vec4f, 6>,    // of the grain, each finer than the one before
  wave_at: vec4f, ice_at: vec4f, thin_at: vec4f, bite_at: vec4f, haul_at: vec4f, hair_at: vec4f,
}
struct Whole { layers: array<Layer, LAYERS> }
@group(0) @binding(14) var<uniform> whole: Whole;
// Three rings a layer, 1152 a side (core/src/door.rs whole_page): foot and top with four bits of how far inside; its other eight and the cell's height.
@group(0) @binding(15) var t_plan: texture_2d_array<u32>;
@group(0) @binding(16) var t_plan_rest: texture_2d_array<u32>;
struct Seen { drops: f32, ice: f32, way: f32 }   // extinctions, 1/km; how far it is surely clear, or nothing changes
fn seen_at(l: f32, foot: f32) -> f32 { return sm(1.6, 3.6, l / max(foot, 1e-5)); }
fn blown(at: vec4f, p: vec3f) -> vec4f { return billow(at.xyz + p * at.w); }
fn plan_texel(n: u32, ring: i32, i: vec2i) -> vec4f {
  let a = textureLoad(t_plan, i, i32(n) * 3 + ring, 0).xy; let b = textureLoad(t_plan_rest, i, i32(n) * 3 + ring, 0).x;
  let z = whole.layers[n].span.z + vec2f(a & vec2u(16383u)) / 16383.0 * whole.layers[n].span.w;
  return vec4f(z, f32((a.x >> 14u) | ((a.y >> 14u) << 2u) | ((b & 255u) << 4u)) / 4095.0 * 4.0 - 1.5, f32(b >> 8u) / 255.0);
}
// Foot, top, how far inside, the cell's height there. Past the widest ring: open sky.
fn plan_at(n: u32, x: vec2f, foot: f32) -> vec4f {
  let m = max(abs(x.x), abs(x.y));
  for (var ring = select(select(0, 1, foot > 0.05), 2, foot > 0.2); ring < 3; ring++) {
    let h = select(select(11.0, 46.0, ring == 1), 175.0, ring == 2); let c = 2.0 * h / f32(RING); if (m >= h - c) { continue; }
    let u = (x + h) / c - 0.5; let i = vec2i(floor(u)); let t = u - floor(u);
    return mix(mix(plan_texel(n, ring, i), plan_texel(n, ring, i + vec2i(1, 0)), t.x), mix(plan_texel(n, ring, i + vec2i(0, 1)), plan_texel(n, ring, i + vec2i(1, 1)), t.x), t.y);
  }
  return vec4f(whole.layers[n].body.xy, -1.5, 0.0);
}
// The top wound round rolls that lie across the shear: a new top, and how much of it counts.
fn plan_curl(n: u32, q: vec3f, top: f32, foot: f32) -> vec2f {
  let L = whole.layers[n]; let w = blown(L.wave_at, vec3f(q.xy, 0.0)); let on = sm(-0.35, 0.35, w.y + 0.25); if (on <= 0.0 || seen_at(L.roll.x, foot) <= 0.0) { return vec2f(top, 0.0); }
  let u = L.roll_at.x + dot(q.xy, L.roll.zw) / L.roll.x + 0.35 * w.z; let p = vec2f((u - floor(u) - 0.5) * 2.5, (q.z - top - 0.15 * L.roll.y) / max(L.roll.y, 0.02));
  let turn = 4.6 * exp(-1.35 * dot(p, p)); let k = p.y * cos(turn) - p.x * sin(turn);
  return vec2f(q.z - (k + 0.12) * L.roll.y * 0.8 + 0.42 * cos(6.2831853 * u) * L.roll.y * 0.35, on);
}
struct Eaten { left: f32, ice: f32 }
// A hole that a freezing spot has eaten: the drops give their water to a few crystals, which fall out of the middle.
fn plan_hole(n: u32, q: vec3f, top: f32, foot: f32) -> Eaten {
  let L = whole.layers[n]; let u = L.hole_at.xy + q.xy / 34.0; let i = vec2i(floor(u)) + L.hole_in.xy; let turn = L.roll_at.y / 1.6 + 0.37 * f32(i.x + 3 * i.y); let slot = i32(floor(turn)) * 8; let seed = 83u + u32(L.hole_in.z);
  var h: array<f32, 6>; for (var k = 0; k < 6; k++) { h[k] = f32(hash(i.x, i.y, slot + k, seed) & 0xffffu) / 65536.0; }
  if (h[0] >= 0.85 * L.fall.w) { return Eaten(1.0, 0.0); }
  let age = turn - floor(turn); let r = 0.3 + 3.6 * sqrt(age) * (0.6 + 0.5 * h[1]); let e = (u - floor(u) - 0.3 - 0.4 * vec2f(h[2], h[3])) * 34.0; let way = vec2f(cos(6.2831853 * h[4]), sin(6.2831853 * h[4])); let long = 1.0 + 1.6 * h[5] * h[5];
  let far = length(vec2f(dot(e, way) / long, e.y * way.x - e.x * way.y)) / r + 0.10 * blown(L.bite_at, vec3f(q.xy, 0.0)).y; let fade = sm(1.0, 0.85, age);
  var o = Eaten(1.0 - fade * sm(1.0, 0.86, far), 0.0); let fell = max(top - q.z, 0.0); let k = fell / (0.5 + 1.3 * age); if (o.left >= 1.0 || q.z >= top + 0.05 || k >= 1.0) { return o; }
  let p = e - L.fall.yz * k * 0.35; let mid = length(vec2f(dot(p, way) / long, p.y * way.x - p.x * way.y)) / (0.62 * r); let th = blown(L.haul_at, vec3f(p.x, p.y * 0.4, fell * 0.3)); let thin = blown(L.hair_at, vec3f(p.x, p.y * 0.4, fell * 0.3));
  o.ice = fade * 1.6 * sm(1.0, 0.1, mid + 0.5 * th.y) * max(0.5 + 0.9 * th.z + 0.6 * thin.y * seen_at(0.3, foot), 0.0) * sm(1.0, 0.3, k) * sm(0.0, 0.1, fell + 0.05); return o;
}
fn layer_at(n: u32, q: vec3f, foot: f32) -> Seen {
  let L = whole.layers[n]; if (L.kind.w < 0.5) { return Seen(0.0, 0.0, 1e3); } if (q.z < L.span.x) { return Seen(0.0, 0.0, L.span.x - q.z); } if (q.z > L.span.y) { return Seen(0.0, 0.0, q.z - L.span.y); }
  let deep = max(L.body.y - L.body.x, 0.03); let cell = L.kind.x; let lumpy = L.kind.y; let fray = L.kind.z; let ice = L.body.w; let a = plan_at(n, q.xy, foot); var top = a.y; var o = Seen(0.0, 0.0, 0.0);
  var left = 1.0; if (L.fall.w > 0.05) { let e = plan_hole(n, q, top, foot); left = e.left; o.ice += e.ice; if (left <= 0.0) { return o; } }
  var sheer = 0.0; if (L.roll.y > 0.0 && a.z > -0.3) { let r = plan_curl(n, q, mix(top, L.body.x + 0.7 * deep, 0.85), foot); top = mix(top, r.x, r.y); sheer = r.y; }
  let small = min(0.40 * cell, 0.85 * deep + 0.03); let amp = small * (1.0 - 0.30 * sheer) * mix(0.21, 0.36, fray) * mix(0.45, 1.0, max(lumpy, fray));
  let into = min(min(q.z - a.x, top - q.z), a.z * 0.55 * min(cell, 1.4 * deep + 0.1)); let clear = (-into - 1.3 * amp) * 0.55; if (clear > 0.0 && L.fall.x <= 0.0) { o.way = clear; return o; }
  if (clear < 0.0) {
    var l = small; var grain = 0.0; var w = 1.0; var lost = 0.0;
    for (var k = 0; k < 6 && l > 0.006; k++) {
      let v = seen_at(l, foot);
      if (v > 0.0) { let p = select(vec2f(0.8 * q.x + 0.6 * q.y, 0.8 * q.y - 0.6 * q.x), q.xy, (k & 1) == 0); let b = blown(L.fine_at[k], vec3f(p, q.z * 1.15)); grain += w * v * mix(2.4 * (b.x - 0.20), 0.9 * b[1 + k % 3], fray); } else { lost += w * w; }
      w *= 0.56; l *= 0.47;
    }
    let soft = 0.006 + 0.4 * foot + 0.30 * amp * fray + 0.35 * amp * sqrt(lost); let e = sm(-0.6 * soft, soft, into + amp * grain);
    if (e > 0.0) {
      let hz = clamp((q.z - a.x) / max(top - a.x, 0.02), 0.0, 1.0); let wet = mix(mix(0.38, 1.35, hz), 1.0, max(ice, 1.0 - lumpy)); let thin = mix(1.0, 0.45 + 0.55 * sm(0.0, 0.9, a.z), 0.4 + 0.6 * fray);
      let v = L.body.z * e * wet * thin * mix(1.0, 0.7 + 0.6 * a.w, 0.5 * lumpy) * left; o.drops += v * (1.0 - ice); o.ice += v * ice;
    }
  }
  // What falls out of it, bent back by the wind as it sinks slower and slower.
  if (L.fall.x > 0.05 && q.z < a.x + 0.1 * deep) {
    let t = max(L.body.x + 0.2 * deep - q.z, 0.0) / L.fall.x;
    if (t < 1.1) {
      let p = q.xy - L.fall.yz * t * (0.4 + 0.6 * t); let b = plan_at(n, p, max(foot, 0.05)); let g = blown(L.ice_at, vec3f(p, 0.0)).y * 0.5 + blown(L.thin_at, vec3f(p, 0.0)).z * 0.35 * seen_at(0.21, foot);
      o.ice += min(sm(0.15, 1.1, b.z + 0.5 * g) * sm(1.08, 0.35, t) * max(0.6 + 0.9 * g, 0.06) * (1.3 + 0.06 * L.body.z), 3.2);
    }
  }
  if (clear > 0.0) { o.way = min(clear, 0.08); } else if (into > 1.6 * amp + 0.05) { o.way = min(0.4 * into, 0.12); }
  return o;
}
