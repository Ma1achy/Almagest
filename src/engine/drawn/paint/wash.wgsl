// #import wet.wgsl
// Watercolour: the recipe of wash() in src/engine/drawn/marks/paint.ts. Transparent layers over bare paper, light to dark; the edge of a layer is a line of equal
// darkness of the picture, shaken by noise that lies on the galaxy's plane, or on the sky where a ray misses it. d.touch.y: pixels a unit.
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(4) var soft: texture_2d<f32>;
@group(0) @binding(5) var wide: texture_2d<f32>;
@group(0) @binding(6) var<storage, read_write> dark_out: array<vec2f>;
@group(0) @binding(7) var<storage, read> dark_in: array<vec2f>;  // darkness shaken, and as it is

fn dark(c: vec3f) -> vec3f { return max(vec3f(0.0), -log(max(vec3f(0.018, 0.025, 0.03), c) / PAPER)); }

@compute @workgroup_size(8, 8)
fn darkness(@builtin(global_invocation_id) id: vec3u) {
  let w = u32(d.page.x); if (any(vec2f(id.xy) >= d.page.xy)) { return; } let p = vec2f(id.xy) + 0.5; let q = place(p);
  let plain = weigh(dark(textureSampleLevel(soft, smooth_read, p / d.page.xy, 0.0).rgb)); dark_out[id.y * w + id.x] = vec2f(plain * (1.0 + 0.2 * on(73u, q, 2.1) + 0.035 * on(74u, q, 5.0)), plain);
}
fn at(p: vec2i) -> vec2f { let q = clamp(p, vec2i(0), vec2i(d.page.xy) - 1); return dark_in[u32(q.y) * u32(d.page.x) + u32(q.x)]; }

@vertex fn vs_wash(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs_wash(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy); let here = at(p); let e = vec2f(at(p + vec2i(1, 0)).x - at(p - vec2i(1, 0)).x, at(p + vec2i(0, 1)).x - at(p - vec2i(0, 1)).x); let g = length(e) * 0.5 * d.touch.y;
  let far = i32(max(2.0, 2.0 * d.touch.y)); let g0 = length(vec2f(at(p + vec2i(far, 0)).y - at(p - vec2i(far, 0)).y, at(p + vec2i(0, far)).y - at(p - vec2i(0, far)).y)) * d.touch.y / (2.0 * f32(far)); let flat_ = 1.0 - clamp((g0 - 0.0008) / 0.0035, 0.0, 1.0);
  let steps = array<f32, 8>(0.1, 0.25, 0.45, 0.72, 1.1, 1.6, 2.2, 3.1); let count = 7;
  let q = place(pos.xy); let grit = tooth_at(p); let rim_on = 0.45; let wetness = 0.66; var deep = 0.0;
  for (var k = 0; k < count; k++) {
    let t = steps[k]; if (here.x < t * 0.55) { break; } var amount = (steps[1] + t) * 0.5; if (k > 0) { amount = (steps[k + 1] - t) * 0.62 + (t - steps[k - 1]) * 0.38; }
    let n = on4(q, 1.6, f32(k)); let m = on4(q, 3.1, f32(k) + 9.0); let wet = clamp((n.x + 2.0 * wetness - 0.8) * 3.0, 0.0, 1.0);
    let px = (here.x - t) / max(g, (0.0035 + 0.3 * flat_) * t + 0.0008); let dry = (1.0 - flat_) * select((grit - 0.5) * 1.2, (grit - 0.5) * 5.0, m.x > 0.5 + flat_); let past = here.x / t - 1.0; let a = max(clamp((px + dry) / (1.4 + 22.0 * wet) + 0.5, 0.0, 1.0), smoothstep(0.02, 0.3, past)); /* well inside a layer nothing of its edge is left */ if (a <= 0.0) { continue; }
    let rim = rim_on * (1.0 - wet) * (1.0 - flat_) * exp(-max(0.0, px) / 3.2) * (1.0 - smoothstep(0.08, 0.35, past)); deep += amount * a * (1.0 + rim + 0.3 * m.y + 0.14 * on4(q, 9.0, f32(k) + 4.0).z);
  }
  let uv = pos.xy / d.page.xy; let near = dark(textureSampleLevel(soft, smooth_read, uv, 0.0).rgb); let run = dark(textureSampleLevel(wide, smooth_read, uv, 0.0).rgb); let v = 0.55 * run + 0.45 * near; let s = weigh(v); var hue = vec3f(1.0); if (s > 0.02) { hue = max(vec3f(0.0), 1.0 + (v / s - 1.0) * 1.35); }
  // Pigments part as they dry: the darks drift slowly between indigo and violet.
  let drift = clamp(on(81u, q, 0.55) + 0.5 * on(82u, q, 1.7), -1.0, 1.0) * clamp((deep - 1.2) / 1.2, 0.0, 1.0); hue *= vec3f(1.0 - 0.14 * drift, 1.0 + 0.07 * drift, 1.0 - 0.1 * drift);
  // Tape keeps the rim of the paper clean. Points come in three steps: a tinted speck, a pale one, and for the brightest the paper itself.
  let rim_at = min(min(pos.x, pos.y), min(d.page.x - pos.x, d.page.y - pos.y)); let margin = 0.035 * d.page.y; let mask = clamp((rim_at - margin * (1.0 + 0.012 * noise3(70u, vec3f(pos.xy / (9.0 * d.touch.y), 0.0)))) / 2.4 + 0.5 + 0.3 * (grit - 0.5), 0.0, 1.0);
  let own = textureLoad(source, p, 0); let extra = weigh(own.rgb) * (own.a - 1.0); let tint = smoothstep(0.05, 0.1, extra); let pale = smoothstep(0.24, 0.31, extra); let bare = smoothstep(0.55, 0.64, extra); let lifted = 0.34 * tint + 0.34 * pale + 0.32 * bare; let star = mix(vec3f(1.0), own.rgb / max(max(own.r, own.g), max(own.b, 1e-4)), 0.55 * tint * (1.0 - bare));
  let fine = tooth_at(2 * p); let load = min(3.1, deep) * mask * (1.0 + 0.13 * (1.0 - 2.0 * fine) * clamp((deep - 0.45) * 0.9, 0.0, 1.0)); let c = PAPER * (1.0 - 0.018 * fine) * exp(-load * hue * (1.0 - lifted)) * mix(vec3f(1.0), star, mask);
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
