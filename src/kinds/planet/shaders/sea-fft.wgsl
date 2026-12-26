// Waves of one moment: amplitudes turned by their own frequency, then summed by a Fourier transform, rows and then columns.
// Four transforms a tile carry height, two displacements, two slopes and three stretches.
// #import ./sea-common.wgsl
override N: u32 = 256u; override BITS: u32 = 8u;
@group(1) @binding(0) var<storage, read> amp: array<vec2f>;
@group(1) @binding(1) var<storage, read_write> half_: array<vec4f>;       // two vec4 a texel
@group(1) @binding(2) var o_move: texture_storage_2d_array<rgba16float, write>;   // height, displacement x, y, -
@group(1) @binding(3) var o_slope: texture_storage_2d_array<rgba16float, write>;  // slope x, y, stretch xx, yy
@group(1) @binding(4) var o_spread: texture_storage_2d_array<rgba16float, write>; // slope squares xx, xy, yy, stretch xy
var<workgroup> a: array<vec4f, 256>; var<workgroup> b: array<vec4f, 256>;
fn cmul2(x: vec4f, w: vec2f) -> vec4f { return vec4f(x.x * w.x - x.y * w.y, x.x * w.y + x.y * w.x, x.z * w.x - x.w * w.y, x.z * w.y + x.w * w.x); }
fn rev(i: u32) -> u32 { return reverseBits(i) >> (32u - BITS); }
fn stage(s: u32, li: u32) { // two of the 128 butterflies an invocation
  let h = 1u << s; for (var q = li; q < N / 2u; q += 64u) { let k = q & (h - 1u); let i = ((q >> s) << (s + 1u)) + k; let j = i + h; let t = PI * f32(k) / f32(h); let w = vec2f(cos(t), sin(t)); let x = cmul2(a[j], w); let y = cmul2(b[j], w); a[j] = a[i] - x; b[j] = b[i] - y; a[i] += x; b[i] += y; }
}
fn pair(X: vec2f, Y: vec2f) -> vec2f { return vec2f(X.x - Y.y, X.y + Y.x); }
@compute @workgroup_size(64) fn rows(@builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  let j = wg.x; let bd = W.band[wg.y]; let base = wg.y * N * N; let dk = 2.0 * PI / bd.L; let hn = N / 2u; let fj = select(f32(j) - f32(N), f32(j), j < hn);
  for (var i = li; i < N; i += 64u) { let A = amp[base + j * N + i]; let C = amp[base + ((N - j) % N) * N + (N - i) % N] * vec2f(1.0, -1.0); var x = vec4f(0.0); var y = vec4f(0.0);
    if (any(A != vec2f(0.0)) || any(C != vec2f(0.0))) { let k2 = dk * vec2f(select(f32(i) - f32(N), f32(i), i < hn), fj); let k = length(k2); let th = tanh(min(k * W.bubble.w, 20.0)); let w = sqrt((W.more.y * k + W.more.z * k * k * k) * th); let p = w * W.eye.w; let q = p - 2.0 * PI * floor(p / (2.0 * PI)); let c = cos(q); let d = sin(q);
      let H = 0.5 * vec2f(A.x * c + A.y * d + C.x * c - C.y * d, A.y * c - A.x * d + C.y * c + C.x * d); let e = W.more.w * (1.0 - 0.55 * smoothstep(1.5, 14.0, k)) / (k * th);   // short waves ride on long ones and lose part of their own sharpening; without this crests turn to wire
      let I = vec2f(-H.y, H.x);
      x = vec4f(pair(H, I * k2.x * e), pair(I * k2.y * e, I * k2.x)); y = vec4f(pair(I * k2.y, -H * k2.x * k2.x * e), pair(-H * k2.y * k2.y * e, -H * k2.x * k2.y * e)); }
    a[rev(i)] = x; b[rev(i)] = y; }
  for (var s = 0u; s < BITS; s++) { workgroupBarrier(); stage(s, li); } workgroupBarrier();
  for (var i = li; i < N; i += 64u) { let o = 2u * (base + j * N + i); half_[o] = a[i]; half_[o + 1u] = b[i]; }
}
@compute @workgroup_size(64) fn columns(@builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  let i = wg.x; let base = wg.y * N * N; for (var j = li; j < N; j += 64u) { let o = 2u * (base + j * N + i); a[rev(j)] = half_[o]; b[rev(j)] = half_[o + 1u]; }
  for (var s = 0u; s < BITS; s++) { workgroupBarrier(); stage(s, li); } workgroupBarrier();
  for (var j = li; j < N; j += 64u) { let p = a[j]; let q = b[j]; let at = vec2u(i, j); let sl = vec2f(p.w, q.x); textureStore(o_move, at, wg.y, vec4f(p.x, p.y, p.z, 0.0)); textureStore(o_slope, at, wg.y, vec4f(sl, q.y, q.z)); textureStore(o_spread, at, wg.y, vec4f(sl.x * sl.x, sl.x * sl.y, sl.y * sl.y, q.w)); }
}
