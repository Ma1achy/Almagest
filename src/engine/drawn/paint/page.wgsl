// #import common.wgsl
@group(0) @binding(0) var<uniform> d: Drawn;
@group(0) @binding(1) var ink_page: texture_2d<f32>;
@group(0) @binding(2) var paper: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
fn wrap(p: vec2i, n: vec2i) -> vec2i { return ((p % n) + n) % n; }
fn sheet(p: vec2f) -> vec3f { let n = vec2i(textureDimensions(paper)); let t = p * d.look.z; let i = vec2i(floor(t)); let f = t - floor(t);
  return mix(mix(textureLoad(paper, wrap(i, n), 0).rgb, textureLoad(paper, wrap(i + vec2i(1, 0), n), 0).rgb, f.x), mix(textureLoad(paper, wrap(i + vec2i(0, 1), n), 0).rgb, textureLoad(paper, wrap(i + vec2i(1, 1), n), 0).rgb, f.x), f.y); }
fn soft(b: f32, s: f32) -> f32 { if (s <= 0.5) { return b - (1.0 - 2.0 * s) * b * (1.0 - b); } let q = select(sqrt(b), ((16.0 * b - 12.0) * b + 4.0) * b, b <= 0.25); return b + (2.0 * s - 1.0) * (q - b); }
// Cover of the ink between pixels, for a plate out of register.
fn cover(p: vec2f) -> f32 { let last = vec2i(d.page.xy) - 1; let i = vec2i(floor(p)); let f = p - floor(p); let q = vec2i(0, 1);
  return mix(mix(textureLoad(ink_page, clamp(i, vec2i(0), last), 0).a, textureLoad(ink_page, clamp(i + q.yx, vec2i(0), last), 0).a, f.x), mix(textureLoad(ink_page, clamp(i + q.xy, vec2i(0), last), 0).a, textureLoad(ink_page, clamp(i + q.yy, vec2i(0), last), 0).a, f.x), f.y); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = floor(pos.xy); let t = 1.0 + (sheet(p) - 1.0) * d.look.x; var b = d.field.rgb * t; if (d.field.w > 0.5) { b = vec3f(soft(d.field.r, t.r), soft(d.field.g, t.g), soft(d.field.b, t.b)); }
  let e = min(p, d.page.xy - 1.0 - p); let v = d.look.y * 0.7 * (1.0 - (1.0 - exp(-pow(e.x / 60.0, 1.4))) * (1.0 - exp(-pow(e.y / 60.0, 1.4)))); b *= 1.0 - v;
  var i = textureLoad(ink_page, vec2i(p), 0);
  // Dry media: what lies on the page is pressure. The peaks of the paper take it first, and loose dust from near by fills the hollows. The paper's light stands for its height in its alpha.
  if (d.ink.w > 0.0) {
    let n = vec2i(textureDimensions(paper)); let h = textureLoad(paper, wrap(vec2i(p), n), 0).a; let last = vec2i(d.page.xy) - 1; let reach = d.dry.z; var near = vec4f(0.0);
    for (var k = 0; k < 12; k++) { let r = reach * select(0.45, 1.0, k > 4); let t = f32(k) * 2.4; near += textureLoad(ink_page, clamp(vec2i(p + r * vec2f(cos(t), sin(t))), vec2i(0), last), 0) / 12.0; }
    let press = i.a; let stick = clamp((h - 1.0 + press * 1.1) / d.dry.w + 0.5 * min(1.0, press / 0.3), 0.0, 1.0); let a = press * (1.0 - d.ink.w) + d.ink.w * stick * min(1.0, 0.5 + 0.62 * press);
    let dust = near.a * d.dry.y * (0.55 + 0.45 * (1.0 - h)); let all = min(d.dry.x, 1.0 - (1.0 - a) * (1.0 - dust)); var c = vec3f(0.0); if (press > 0.002) { c += i.rgb / press * a; } if (near.a > 0.002) { c += near.rgb / near.a * dust; } i = vec4f(c / max(a + dust, 1e-5) * all, all);
  }
  // Three process inks slipped under the key ink (engine/drawn/lines/galaxy/plates.ts); a unit is one of a page of 800.
  if ((d.grid.w & 8u) != 0u) { let k = 0.7 * d.touch.y; b = mix(b, vec3f(0.0, 0.55, 0.69), 0.32 * cover(p - k * vec2f(-3.6, -1.2))); b = mix(b, vec3f(0.81, 0.06, 0.4), 0.3 * cover(p - k * vec2f(3.4, 1.0))); b = mix(b, vec3f(0.89, 0.77, 0.0), 0.42 * cover(p - k * vec2f(0.6, 3.8))); }
  return vec4f(clamp(b * (1.0 - i.a) + i.rgb, vec3f(0.0), vec3f(1.0)), 1.0);
}
