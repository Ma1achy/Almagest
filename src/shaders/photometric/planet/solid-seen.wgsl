// Light and sky a texel of a page sees, once a page and again when the star has moved: a few pages a frame.
// #import ./common.wgsl
// #import ./solid-common.wgsl
@group(2) @binding(0) var o_seen: texture_storage_2d_array<rgba8unorm, write>;
struct Job { key: vec4u }   // slot, face, level, -; then page x, y
@group(2) @binding(1) var<storage, read> jobs: array<vec4u>;
@compute @workgroup_size(8, 8) fn seen(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) wg: vec3u) {
  let j = jobs[id.z * 2u]; let pg = jobs[id.z * 2u + 1u]; if (id.x >= 67u || id.y >= 67u) { return; } let slot = j.x; let i = j.y / 2u; let level = i32(j.z); let b = (i + 1u) % 3u; let c = (i + 2u) % 3u; let k = exp2(1.0 - f32(level));
  // place of the texel from N; the leading component comes from the other two without cancelling
  let x = (vec2f(id.xy) - 1.0) / SIDE; let Db = (f32(bitcast<i32>(pg.x) - S.whole[level][b]) + x.x - S.part[level][b]) * k; let Dc = (f32(bitcast<i32>(pg.y) - S.whole[level][c]) + x.y - S.part[level][c]) * k; let N = S.n.xyz; let sg = select(1.0, -1.0, (j.y & 1u) == 1u);
  var D = vec3f(0.0); D[b] = Db; D[c] = Dc; let u = N[b] + Db; let v = N[c] + Dc; let w = sg * sqrt(max(1.0 - u * u - v * v, 0.0)); if (w * N[i] > 0.0) { D[i] = -(Db * (2.0 * N[b] + Db) + Dc * (2.0 * N[c] + Dc)) / (w + N[i]); } else { D[i] = w - N[i]; }
  let sl = slots[slot]; let n = slot % (ROW * ROW); let at = vec2u(n % ROW, n / ROW) * u32(TILE) + id.xy; let h = sl.mid + textureLoad(t_high, at, slot / (ROW * ROW), 0).x * 0.001; let R = S.n.w; let d = N + D; let p = D * R + d * h; let fp = sl.texel; let star = S.star.xyz;
  var best = 1.0; if (dot(d, star) < -0.25) { best = 0.0; } else { let q0 = p + d * (0.2 * fp); var t = fp * 1.5; for (var s = 0; s < 48; s++) { let q = q0 + star * t; let z = high_b(q); if (z > S.shell.x) { break; } let cl = z - ground_at(turn(q, z), max(fp, t * 0.006)); best = min(best, cl / (t * S.star.w * 2.0) + 0.5); if (best <= 0.0) { break; } t += max(max(cl * 0.8, fp), t * 0.07); } }
  // sky: how high the ground stands in six directions, four reaches each
  let e = normalize(select(cross(d, vec3f(0.0, 0.0, 1.0)), cross(d, vec3f(1.0, 0.0, 0.0)), abs(d.z) > 0.9)); let f = cross(d, e); var open = 0.0;
  for (var a = 0; a < 6; a++) { let y = f32(a) * 1.0471976; let g = e * cos(y) + f * sin(y); var up = 0.0; for (var s = 0; s < 4; s++) { let t = 2.5 * fp * exp2(2.0 * f32(s)); let q = p + g * t; let z = high_b(q); let c2 = ground_at(turn(q, z), max(fp, t * 0.25)) - z; if (c2 > 0.0) { up = max(up, c2 / sqrt(c2 * c2 + t * t)); } } open += 1.0 - up * up; }
  textureStore(o_seen, at, slot / (ROW * ROW), vec4f(smoothstep(0.0, 1.0, best), open / 6.0, 0.0, 1.0));
}
