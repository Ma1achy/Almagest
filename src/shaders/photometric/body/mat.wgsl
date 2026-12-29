// The dark growth in the body trace (src/photometric/body/mat.ts puts this in): what it leaves of the light of its star, the same share of every wave, and the heat of its shells. Two decks hang over the surface, so it has depth at the edge.
// Its rows are among the shared tables, in the layer that the Sun's rows name (sun.wgsl, row 8): row of its ball, cut, softness, share of the light held back; light of a shell's heat; places a side of the maps, 0 while there is none; then
// the slots of three keys that follow one another, and how far the moment is from the first to the second. The upper deck is one key older than the lower.
const MAT_THICK = 2.6;
fn mat_first() -> u32 { return u32(sun_row(8u).y); }
fn mat_here(b: Ball) -> bool { return sun_row(8u).y > 0.0 && table_texel(mat_first(), 0u).x == f32(b.id); }
// Twin of matDepth in star-life/mat.ts.
fn mat_depth(f: f32, cut: f32, soft: f32) -> f32 { let x = max((f - cut) / soft, 0.0); let v = max((f - cut) / soft + 0.9, 0.0); return MAT_THICK * (0.55 * x * x / (1.0 + 0.55 * x * x) + 0.055 * v * v / (1.0 + v * v)); }
var<private> mat_keys: vec4f;
var<private> mat_left: f32 = 1.0;                  // what the close view (mat-near.wgsl) leaves to this one
fn mat_place(i: u32) -> vec2f {
  let t = bitcast<vec4u>(table_texel(mat_first() + 1u, i / 3u)); var k: array<f32, 3>;
  for (var n = 0u; n < 3u; n++) { let v = 4u * (i % 3u) + u32(mat_keys[n]); let w = t[v / 3u]; k[n] = f32((((w & 0x1fffffffu) | ((w >> 31u) << 29u)) >> (10u * (v % 3u))) & 1023u); }
  return mix(vec2f(k[0], k[1]), vec2f(k[1], k[2]), mat_keys.w) * (5.0 / 1023.0) - 2.5;
}
fn mat_read(n: vec3f, side: u32) -> vec2f {
  let a = abs(n); var face = 0u; var p = vec2f(0.0);
  if (a.x >= a.y && a.x >= a.z) { face = u32(n.x < 0.0); p = n.yz / a.x; } else if (a.y >= a.z) { face = 2u + u32(n.y < 0.0); p = n.xz / a.y; } else { face = 4u + u32(n.z < 0.0); p = n.xy / a.z; }
  // Cubic between places: the finest fringes are as narrow as two of them, and an even mean would let too much light through.
  let q = clamp((atan(p) * 0.63661977 + 0.5) * f32(side - 1u), vec2f(0.0), vec2f(f32(side) - 1.001)); let i = vec2i(q); let f = q - floor(q); let most = vec2i(i32(side) - 1);
  let wa = f * (-0.5 + f * (1.0 - 0.5 * f)); let wb = 1.0 + f * f * (-2.5 + 1.5 * f); let wc = f * (0.5 + f * (2.0 - 1.5 * f)); let wd = f * f * (-0.5 + 0.5 * f); let w = array<vec2f, 4>(wa, wb, wc, wd); var o = vec2f(0.0);
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) { let c = vec2u(clamp(i + vec2i(x, y) - 1, vec2i(0), most)); o += w[x].x * w[y].y * mat_place((face * side + c.y) * side + c.x); } }
  return o;
}
// Share of the light let through. off: from the star's middle to the ray where it passes nearest, radii, on the view's axes; on: the ray meets the star.
fn mat_through(off: vec3f, d: vec3f, on: bool) -> f32 {
  let head = table_texel(mat_first(), 0u); let side = u32(table_texel(mat_first(), 1u).w); if (side == 0u) { return select(1.0, 1.0 - head.w * mat_left, on); } mat_keys = table_texel(mat_first(), 2u);
  let low = dot(off, off); var tau = 0.0;
  for (var k = 0; k < 2; k++) {
    let R = select(1.004, 1.010, k == 1); let h = R * R - low; if (h <= 0.0) { continue; } let half = sqrt(h); let cut = head.y + select(0.0, 0.22 * head.z, k == 1);
    for (var e = 0; e < select(2, 1, on); e++) { let n = (off + d * select(-half, half, e == 1)) / R; let f = mat_read(normalize(sun_own(n)), side)[k]; tau += mat_depth(f, cut, head.z) * select(0.6, 0.4, k == 1) / max(half / R, 0.16); }
  } return exp(-tau * mat_left);
}
