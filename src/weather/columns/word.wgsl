// What the land says to the clouds: `Word` of core/src/word.rs, step by step, for the passes that make the pages. Lengths km. The heights come from the core as they count.
struct Word { c: vec4f, e: vec4f, n: vec4f, winds: vec4f, line: vec4f, band: vec4f }   // the place and its axes; w: cells across the heights, km a cell, how much hills count; breeze, shear; the squall's place, sine and cosine of its bearing; half its length, half its width, its rain, 0: none
@group(0) @binding(8) var<uniform> word: Word;
@group(0) @binding(9) var<storage, read> hills: array<f32>;
fn word_xy(d: vec3f) -> vec2f { let q = d - word.c.xyz; let v = vec2f(dot(q, word.e.xyz), dot(q, word.n.xyz)); let l = length(v); let up = 1.0 + dot(q, word.c.xyz); return v * P.r * select(atan2(l, up) / max(l, 1e-9), 1.0, l < 1e-6); }
fn word_sm(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn word_bs(t: f32) -> vec4f { let u = 1.0 - t; return vec4f(u * u * u, 4.0 - 6.0 * t * t + 3.0 * t * t * t, 4.0 - 6.0 * u * u + 3.0 * u * u * u, t * t * t) / 6.0; }
fn word_at(p: vec2f) -> f32 {
  let n = word.c.w; let t = word.e.w; if (n < 4.0) { return 0.0; } let edge = 1.0 - word_sm(0.80, 0.98, max(abs(p.x), abs(p.y)) / (0.5 * n * t)); if (edge <= 0.0) { return 0.0; }
  let u = clamp(p / t + 0.5 * n - 0.5, vec2f(1.0), vec2f(n - 3.0)); let i = floor(u); let a = word_bs(u.x - i.x); let c = word_bs(u.y - i.y); var o = 0.0;
  for (var q = 0u; q < 4u; q++) { for (var k = 0u; k < 4u; k++) { o += a[k] * c[q] * hills[(u32(i.y) + q - 1u) * u32(n) + u32(i.x) + k - 1u]; } } return o * edge;
}
