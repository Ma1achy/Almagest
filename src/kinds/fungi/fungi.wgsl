// Fungi and the wood floor they stand in, as src/makers/flora/fungi made them. A made part (door.rs `made`): how many materials; those, FUNGI_MAT words each; then its corners: place 3, normal,
// two pigments, then the third with water, sky and thickness. Lengths in it are mm. The laws of the surfaces are those of the old tracer (trace.rs); the light is the engine's.
fn fungi_float(o: u32) -> f32 { return bitcast<f32>(pool[o]); }
fn fungi_three(o: u32) -> vec3f { return vec3f(fungi_float(o), fungi_float(o + 1u), fungi_float(o + 2u)); }
fn fungi_smooth(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }

// g.rs `hash` and `noise`: gradient noise, about -1 to 1.
fn fungi_hash(q: vec3i) -> u32 {
  var h = (bitcast<u32>(q.x) * 0x8da6b343u) ^ (bitcast<u32>(q.y) * 0xd8163841u) ^ (bitcast<u32>(q.z) * 0xcb1ab31fu) ^ (7u * 0x9e3779b1u);
  h ^= h >> 15u;
  h *= 0x2c1b3c6du;
  h ^= h >> 12u;
  h *= 0x297a2d39u;
  return h ^ (h >> 15u);
}
fn fungi_slope(i: vec3i, f: vec3f, c: vec3i) -> f32 {
  let h = fungi_hash(i + c) & 15u;
  let d = f - vec3f(c);
  let s = select(d.y, d.x, h < 8u);
  let t = select(select(d.z, d.x, h == 12u || h == 14u), d.y, h < 4u);
  return select(-s, s, (h & 1u) == 0u) + select(-t, t, (h & 2u) == 0u);
}
fn fungi_noise(p: vec3f) -> f32 {
  let b = floor(p);
  let i = vec3i(b);
  let f = p - b;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let low = mix(mix(fungi_slope(i, f, vec3i(0, 0, 0)), fungi_slope(i, f, vec3i(1, 0, 0)), u.x), mix(fungi_slope(i, f, vec3i(0, 1, 0)), fungi_slope(i, f, vec3i(1, 1, 0)), u.x), u.y);
  let high = mix(mix(fungi_slope(i, f, vec3i(0, 0, 1)), fungi_slope(i, f, vec3i(1, 0, 1)), u.x), mix(fungi_slope(i, f, vec3i(0, 1, 1)), fungi_slope(i, f, vec3i(1, 1, 1)), u.x), u.y);
  return mix(low, high, u.z);
}

fn fungi_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let k = fungi_piece_read(piece);
  let row = fungi_read(it.row);
  var p: vec3f;
  var n: vec3f;
  var a = vec3f(0.0);
  var part = 0u;
  var open = 1.0;
  if (it.level == 0u) {
    let b = ball_corner(v, 1u);
    let half = max(row.half, vec3f(1e-3));
    p = row.mid + 0.8 * half * b;
    n = normalize(b / half);
    part = 0xffffu;
  } else {
    let o = it.made + 1u + pool[it.made] * FUNGI_MAT + v * 6u;
    p = fungi_three(o);
    n = unfolded(unpack2x16snorm(pool[o + 3u]));
    let two = unpack2x16unorm(pool[o + 4u]) * 8.0;
    let c = pool[o + 5u];
    let third = f32(c & 255u) / 255.0;
    a = vec3f(two, 4.0 * third * third) * k.tint;
    open = f32((c >> 15u) & 127u) / 127.0;
    // Material 3 bits, water on it 4, thickness of the flesh 7, whether its own light is lit 2.
    part = (c >> 29u) | (((c >> 11u) & 15u) << 3u) | (((c >> 22u) & 127u) << 7u) | (u32(clamp(k.lamp, 0.0, 1.0) * 3.0 + 0.5) << 14u);
  }
  let q = vec4f(p, 1.0);
  let x = vec3f(k.a.x, k.b.x, k.c.x);
  let y = vec3f(k.a.y, k.b.y, k.c.y);
  let z = vec3f(k.a.z, k.b.z, k.c.z);
  let turned_n = cross(y, z) * n.x + cross(z, x) * n.y + cross(x, y) * n.z;
  return Vertex(vec3f(dot(k.a, q), dot(k.b, q), dot(k.c, q)), normalize(turned_n), a.xy, part, min(0.125 * a.z, 1.0), open * k.open);
}

fn fungi_matter(it: Head, h: Hit, fp: f32) -> Matter {
  var n = normalize(h.n);
  if (h.part == 0xffffu || it.level == 0u) {
    let c = fungi_read(it.row).sent;
    let all_three = c.r + c.g + c.b;
    return Matter(OLD_COLOURS, vec4f(c, max(1.0 - all_three, 0.0)) / max(all_three, 1.0), n, 0.8, 0.0, max(all_three, 1.0), h.own, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
  }
  let m = it.made + 1u + min(h.part & 7u, pool[it.made] - 1u) * FUNGI_MAT;
  let sort = u32(fungi_float(m));
  let wet = f32((h.part >> 3u) & 15u) / 15.0;
  let thick = 0.05 * exp(f32((h.part >> 7u) & 127u) / 127.0 * 7.6009);
  // `skin`: what the pigments leave of light that passes once.
  let skin = exp(-(fungi_three(m + 17u) * h.uv.x + fungi_three(m + 20u) * h.uv.y + fungi_three(m + 23u) * (8.0 * h.edge)));
  // `rough_normal`: relief finer than the corners, as far as the pixel shows it.
  let bump = fungi_float(m + 3u);
  let size = fungi_float(m + 4u);
  let shown = bump * fungi_smooth(1.2, 0.4, 1000.0 * fp / size);
  if (shown > 0.01) {
    let q = h.p * (1000.0 / size);
    let e = vec3f(fungi_noise(q) + 0.5 * fungi_noise(q * 2.3), fungi_noise(q + vec3f(31.7, 5.1, 9.3)) + 0.5 * fungi_noise(q * 2.3 + vec3f(7.7, 3.1, 1.3)), fungi_noise(q + vec3f(11.3, 47.2, 3.9)) + 0.5 * fungi_noise(q * 2.3 + vec3f(1.7, 13.1, 5.3)));
    n = normalize(n + (e - n * dot(e, n)) * shown);
  }
  var refl = fungi_three(m + 5u) * skin * skin;
  var tran = fungi_three(m + 8u) * skin * skin;
  if (sort == 0u) {
    // Flesh: what the old tracer's first colour of it was, less what a thin piece lets out behind (Kubelka and Munk, by its own thickness).
    let turned = fungi_three(m + 11u);
    let taken = fungi_three(m + 14u);
    let whole = max(1.0 - sqrt(3.0 * taken / (taken + turned)) * 0.8, vec3f(0.02));
    let s = 0.75 * turned;
    let a = 1.0 + 2.0 * taken / s;
    let b = max(sqrt(a * a - 1.0), vec3f(0.01));
    let e = exp(-b * s * thick);
    let under = (a + b) - (a - b) * e * e;
    refl = whole * ((1.0 - e * e) / under) * (a + b) * skin * skin;
    tran = 2.0 * b * e / under * skin * skin;
  } else if (sort == 2u) {
    refl *= 1.0 - 0.45 * wet;
  } else if (sort == 3u) {
    // A drop: clear, seen by what it mirrors and by the light it lets through.
    refl = vec3f(0.06);
    tran = vec3f(0.5);
  }
  maker_through = old_bands(tran);
  let glow = fungi_three(m + 26u);
  maker_glow = select(vec3f(0.0), old_bands(glow * skin * skin) * (f32((h.part >> 14u) & 3u) / 3.0) * planck(8.6609) * (OLD_SUN_OMEGA * 0.959 / FUNGI_SUN), any(glow > vec3f(0.0)));
  // Light that goes from fold to fold comes out in the end: what a pale hollow keeps is less than its walls hide.
  let own = clamp((refl.r + refl.g + refl.b) / 3.0, 0.0, 0.9);
  let open = h.own / (1.0 - own * (1.0 - h.own));
  let rough = mix(fungi_float(m + 1u), 0.16, wet);
  let all_three = refl.r + refl.g + refl.b;
  let most = max(all_three, 1.0);
  return Matter(OLD_COLOURS, vec4f(refl, max(1.0 - all_three, 0.0)) / most, n, max(rough * rough, 0.02), 0.0, most, open, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}
