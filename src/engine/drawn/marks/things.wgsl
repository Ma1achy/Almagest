// #import ../paint/common.wgsl
@group(0) @binding(0) var<uniform> d: Drawn;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(16) var<storage, read_write> things: array<Thing>;
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
// Small things far away: one mark each, of its own size, way and colour. The page is looked through in squares; of neighbours only the brightest counts.
fn extra_at(p: vec2i) -> f32 { let c = textureLoad(picture, clamp(p, vec2i(0), vec2i(d.page.xy) - 1), 0); return luma(c.rgb) * (c.a - 1.0); }
@compute @workgroup_size(8, 8)
fn find(@builtin(global_invocation_id) id: vec3u) {
  let side = 10.0 * d.touch.y; let across = vec2u(ceil(d.page.xy / side)); if (any(id.xy >= across)) { return; } let o = id.y * across.x + id.x; things[o] = Thing(vec2f(0.0), vec2f(1.0, 0.0), vec2f(0.0), vec2f(0.0), vec4f(0.0));
  let a = vec2i(vec2f(id.xy) * side); let b = min(vec2i(vec2f(id.xy + 1u) * side), vec2i(d.page.xy)); var top = 0.03; var at = vec2i(-1); for (var y = a.y; y < b.y; y++) { for (var x = a.x; x < b.x; x++) { let e = extra_at(vec2i(x, y)); if (e > top) { top = e; at = vec2i(x, y); } } } if (at.x < 0) { return; }
  let r = i32(side * 0.8); for (var y = -r; y <= r; y++) { for (var x = -r; x <= r; x++) { let e = extra_at(at + vec2i(x, y)); if (e > top || (e == top && (y < 0 || (y == 0 && x < 0)))) { return; } } }
  var m = 0.0; var mid = vec2f(0.0); var sq = vec3f(0.0); var c = vec3f(0.0); for (var y = -r; y <= r; y++) { for (var x = -r; x <= r; x++) { let e = extra_at(at + vec2i(x, y)); if (e < 0.25 * top) { continue; } let q = vec2f(f32(x), f32(y)); let own = textureLoad(picture, clamp(at + vec2i(x, y), vec2i(0), vec2i(d.page.xy) - 1), 0); m += e; mid += e * q; sq += e * vec3f(q.x * q.x, q.y * q.y, q.x * q.y); c += e * min(own.rgb * own.a, vec3f(1.0)); } }
  mid /= m; sq = sq / m - vec3f(mid.x * mid.x, mid.y * mid.y, mid.x * mid.y); let h = 0.5 * (sq.x + sq.y); let k = sqrt(max(0.0, 0.25 * (sq.x - sq.y) * (sq.x - sq.y) + sq.z * sq.z)); let t = 0.5 * atan2(2.0 * sq.z, sq.x - sq.y); let come = sqrt(smoothstep(0.03, 0.1, top)); let least = 1.3 * d.touch.y;
  things[o] = Thing(vec2f(at) + 0.5 + mid, vec2f(cos(t), sin(t)), max(vec2f(least), 2.1 * sqrt(vec2f(h + k, max(0.0, h - k)))) * come, vec2f(0.0), vec4f(c / m, top));
}

