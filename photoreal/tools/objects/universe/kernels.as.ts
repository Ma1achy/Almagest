// The hot loops of the web: noise, transforms, interpolation. AssemblyScript, four numbers
// at a time. Build: tools/objects/universe/build-kernels.mjs writes src/universe/kernels.wasm.ts.
// WebAssembly fixes every rounding, so the web is the same on every machine.
// All memory is handed out by the caller (src/universe/kernels.ts); no allocation here.

// @ts-nocheck
@inline function ld(p: usize): v128 { return v128.load(p); }
@inline function st(p: usize, v: v128): void { v128.store(p, v); }
@inline function add(a: v128, b: v128): v128 { return f32x4.add(a, b); }
@inline function sub(a: v128, b: v128): v128 { return f32x4.sub(a, b); }
@inline function mul(a: v128, b: v128): v128 { return f32x4.mul(a, b); }

export function reserve(bytes: usize): void {
  const have = <usize>memory.size() << 16;
  if (bytes > have) memory.grow(<i32>((bytes - have + 65535) >> 16));
}

// --- noise -------------------------------------------------------------------------
const GOLD: u64 = 0x9E3779B97F4A7C15, M1: u64 = 0xBF58476D1CE4E5B9, M2: u64 = 0x94D049BB133111EB;
@inline function scramble(h: u64): u64 { h = (h ^ (h >> 30)) * M1; h = (h ^ (h >> 27)) * M2; return h ^ (h >> 31); }
function ln(x: f64): f64 {
  let b = reinterpret<u64>(x), k = <i32>(b >> 52) - 1023;
  let m = reinterpret<f64>((b & 0xFFFFFFFFFFFFF) | 0x3FF0000000000000);
  if (m > 1.4142135623730951) { m *= 0.5; k++; }
  const s = (m - 1) / (m + 1), z = s * s;
  let p: f64 = 0;
  for (let i = 21; i > 0; i -= 2) p = p * z + 1 / <f64>i;
  return <f64>k * 0.693147180369123816490 + (2 * s * p + <f64>k * 1.90821492927058770002e-10);
}
/** rho: 8192 rows of 3 f64; cosine: 1024 rows of 3 f64. */
export function noise(out: usize, x: i64, y: i64, z: i64, n: i32, band: u64, seed: u64, rho: usize, cosine: usize): void {
  let o = out;
  const h0 = seed * GOLD + band;
  for (let i = 0; i < n; i++) {
    const h1 = scramble((h0 ^ <u64>(x + i)) + GOLD);
    for (let j = 0; j < n; j++) {
      const h2 = scramble((h1 ^ <u64>(y + j)) + GOLD);
      for (let k = 0; k < n; k++) {
        const h = scramble((h2 ^ <u64>(z + k)) + GOLD), g = scramble(h);
        const u = <f64>(h >> 11), a = u * (8192.0 / 9007199254740992.0), ia = <i32>a;
        let r: f64;
        if (ia < 128 || ia === 8191) r = Math.sqrt(-2 * ln((u + 0.5) / 9007199254740992.0));
        else { const f = a - <f64>ia, q = rho + <usize>ia * 24; r = load<f64>(q) + f * (load<f64>(q, 8) + f * load<f64>(q, 16)); }
        const b = <f64>(g >> 11) * (1024.0 / 9007199254740992.0), ib = <i32>b, f2 = b - <f64>ib, q2 = cosine + <usize>ib * 24;
        store<f32>(o, <f32>(r * (load<f64>(q2) + f2 * (load<f64>(q2, 8) + f2 * load<f64>(q2, 16)))));
        o += 4;
      }
    }
  }
}

// --- transform of four lines at once: 32 bytes a point, real parts then imaginary ------------
let N: i32 = 0, W: usize = 0, A: usize = 0, B: usize = 0, R: usize = 0, RN: i32 = 0;
/** Length, turns (cos, -sin as f32 pairs), radices (i32), two work lines of 32 n bytes. */
export function plan(n: i32, turns: usize, radices: usize, count: i32, a: usize, b: usize): void { N = n; W = turns; R = radices; RN = count; A = a; B = b; }
@inline function wr(i: i32): v128 { return v128.load32_splat(W + (<usize>i << 3)); }
@inline function wi(i: i32): v128 { return v128.load32_splat(W + (<usize>i << 3), 4); }
@inline function out2(p: usize, u: v128, v: v128, c: v128, d: v128): void { st(p, sub(mul(u, c), mul(v, d))); v128.store(p, add(mul(u, d), mul(v, c)), 16); }

/** Transforms what lies at A; says where the answer is. */
function run(): usize {
  let x = A, y = B, l = N, s = 1;
  const S3 = f32x4.splat(0.8660254037844386), HALF = f32x4.splat(0.5);
  const C1 = f32x4.splat(0.30901699437494745), C2 = f32x4.splat(-0.8090169943749473), S1 = f32x4.splat(0.9510565162951535), S2 = f32x4.splat(0.5877852522924732);
  for (let t = 0; t < RN; t++) {
    const r = load<i32>(R + (<usize>t << 2)), q = l / r, sq = <usize>(s * q) << 5, so = <usize>s << 5;
    for (let p = 0; p < q; p++) {
      const w = p * s;
      let i0 = x + (<usize>w << 5), o = y + (<usize>(w * r) << 5);
      const ar = wr(w), ai = wi(w);
      if (r == 4) {
        const br = wr(2 * w), bi = wi(2 * w), cr = wr(3 * w), ci = wi(3 * w);
        for (let k = 0; k < s; k++, i0 += 32, o += 32) {
          const i1 = i0 + sq, i2 = i1 + sq, i3 = i2 + sq;
          const r0 = ld(i0), m0 = v128.load(i0, 16), r1 = ld(i1), m1 = v128.load(i1, 16), r2 = ld(i2), m2 = v128.load(i2, 16), r3 = ld(i3), m3 = v128.load(i3, 16);
          const a = add(r0, r2), b = add(m0, m2), c = sub(r0, r2), d = sub(m0, m2), e = add(r1, r3), f = add(m1, m3), g = sub(m1, m3), h = sub(r3, r1);
          st(o, add(a, e)); v128.store(o, add(b, f), 16);
          out2(o + so, add(c, g), add(d, h), ar, ai);
          out2(o + 2 * so, sub(a, e), sub(b, f), br, bi);
          out2(o + 3 * so, sub(c, g), sub(d, h), cr, ci);
        }
      } else if (r == 2) {
        for (let k = 0; k < s; k++, i0 += 32, o += 32) {
          const i1 = i0 + sq, r0 = ld(i0), m0 = v128.load(i0, 16), r1 = ld(i1), m1 = v128.load(i1, 16);
          st(o, add(r0, r1)); v128.store(o, add(m0, m1), 16);
          out2(o + so, sub(r0, r1), sub(m0, m1), ar, ai);
        }
      } else if (r == 3) {
        const br = wr(2 * w), bi = wi(2 * w);
        for (let k = 0; k < s; k++, i0 += 32, o += 32) {
          const i1 = i0 + sq, i2 = i1 + sq, r0 = ld(i0), m0 = v128.load(i0, 16), r1 = ld(i1), m1 = v128.load(i1, 16), r2 = ld(i2), m2 = v128.load(i2, 16);
          const a = add(r1, r2), b = add(m1, m2), c = mul(S3, sub(m1, m2)), d = mul(S3, sub(r2, r1)), e = sub(r0, mul(HALF, a)), f = sub(m0, mul(HALF, b));
          st(o, add(r0, a)); v128.store(o, add(m0, b), 16);
          out2(o + so, add(e, c), add(f, d), ar, ai);
          out2(o + 2 * so, sub(e, c), sub(f, d), br, bi);
        }
      } else {
        const br = wr(2 * w), bi = wi(2 * w), cr = wr(3 * w), ci = wi(3 * w), dr = wr(4 * w), di = wi(4 * w);
        for (let k = 0; k < s; k++, i0 += 32, o += 32) {
          const i1 = i0 + sq, i2 = i1 + sq, i3 = i2 + sq, i4 = i3 + sq, r0 = ld(i0), m0 = v128.load(i0, 16);
          const r1 = ld(i1), m1 = v128.load(i1, 16), r2 = ld(i2), m2 = v128.load(i2, 16), r3 = ld(i3), m3 = v128.load(i3, 16), r4 = ld(i4), m4 = v128.load(i4, 16);
          const a = add(r1, r4), b = add(m1, m4), c = add(r2, r3), d = add(m2, m3), e = sub(r1, r4), f = sub(m1, m4), g = sub(r2, r3), h = sub(m2, m3);
          const p1 = add(r0, add(mul(C1, a), mul(C2, c))), q1 = add(m0, add(mul(C1, b), mul(C2, d))), p2 = add(r0, add(mul(C2, a), mul(C1, c))), q2 = add(m0, add(mul(C2, b), mul(C1, d)));
          const j1 = add(mul(S1, f), mul(S2, h)), k1 = add(mul(S1, e), mul(S2, g)), j2 = sub(mul(S2, f), mul(S1, h)), k2 = sub(mul(S2, e), mul(S1, g));
          st(o, add(r0, add(a, c))); v128.store(o, add(m0, add(b, d)), 16);
          out2(o + so, add(p1, j1), sub(q1, k1), ar, ai);
          out2(o + 2 * so, add(p2, j2), sub(q2, k2), br, bi);
          out2(o + 3 * so, sub(p2, j2), add(q2, k2), cr, ci);
          out2(o + 4 * so, sub(p1, j1), add(q1, k1), dr, di);
        }
      }
    }
    const u = x; x = y; y = u;
    l = q; s *= r;
  }
  return x;
}
@inline function turned0(a: v128, b: v128, c: v128, d: v128): v128 { return v128.shuffle<i32>(v128.shuffle<i32>(a, b, 0, 4, 1, 5), v128.shuffle<i32>(c, d, 0, 4, 1, 5), 0, 1, 4, 5); }
@inline function turned1(a: v128, b: v128, c: v128, d: v128): v128 { return v128.shuffle<i32>(v128.shuffle<i32>(a, b, 0, 4, 1, 5), v128.shuffle<i32>(c, d, 0, 4, 1, 5), 2, 3, 6, 7); }
@inline function turned2(a: v128, b: v128, c: v128, d: v128): v128 { return v128.shuffle<i32>(v128.shuffle<i32>(a, b, 2, 6, 3, 7), v128.shuffle<i32>(c, d, 2, 6, 3, 7), 0, 1, 4, 5); }
@inline function turned3(a: v128, b: v128, c: v128, d: v128): v128 { return v128.shuffle<i32>(v128.shuffle<i32>(a, b, 2, 6, 3, 7), v128.shuffle<i32>(c, d, 2, 6, 3, 7), 2, 3, 6, 7); }
/** Four lines `gap` apart, n long (n a multiple of 4 or read past the end), into every other vector from `to`. */
@inline function gather(p: usize, gap: usize, n: i32, to: usize): void {
  for (let k = 0; k < n; k += 4, p += 16, to += 128) {
    const a = ld(p), b = ld(p + gap), c = ld(p + 2 * gap), d = ld(p + 3 * gap);
    st(to, turned0(a, b, c, d)); v128.store(to, turned1(a, b, c, d), 32); v128.store(to, turned2(a, b, c, d), 64); v128.store(to, turned3(a, b, c, d), 96);
  }
}

/** Waves of real noise w[n^3], |wave| <= m on each axis: re, im as [x: 2m+1][y: 2m+1][z: wide], wide = m+1 rounded up to 4.
 *  n divisible by 4. t1: 2 x n x n x wide, t2: 2 x n x (2m+1) x wide floats. */
export function waves(w: usize, n: i32, m: i32, wide: i32, re: usize, im: usize, t1: usize, t2: usize): void {
  const my = 2 * m + 1, line = <usize>n << 2, row = <usize>wide << 2, plane1 = <usize>(n * wide) << 2, all1 = plane1 * n, plane2 = <usize>(my * wide) << 2, all2 = plane2 * n;
  const H = f32x4.splat(0.5);
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y += 8) {
    // eight real lines as four complex; n may leave four over
    const p = w + (<usize>(x * n + y)) * line, two = y + 8 <= n;
    gather(p, line, n, A);
    if (two) gather(p + 4 * line, line, n, A + 16); else for (let k = 0; k < n; k++) st(A + 16 + (<usize>k << 5), f32x4.splat(0));
    const F = run(), q = t1 + <usize>x * plane1 + <usize>y * row;
    for (let k = 0; k < wide; k += 4) {
      // F1 = (f(k) + f*(-k)) / 2, F2 = (f(k) - f*(-k)) / 2i
      for (let e = 0; e < 4; e++) {
        const kk = k + e, c = F + (<usize>kk << 5), d = F + (<usize>(kk ? n - kk : 0) << 5), ar = ld(c), ai = v128.load(c, 16), br = ld(d), bi = v128.load(d, 16), z = B4 + (<usize>e << 6);
        st(z, mul(H, add(ar, br))); v128.store(z, mul(H, sub(ai, bi)), 16); v128.store(z, mul(H, add(ai, bi)), 32); v128.store(z, mul(H, sub(br, ar)), 48);
      }
      const o = q + (<usize>k << 2);
      for (let g = 0; g < 4; g++) {
        const z = B4 + (<usize>g << 4), a = ld(z), b = v128.load(z, 64), c = v128.load(z, 128), d = v128.load(z, 192);
        const to = o + ((g & 1) ? all1 : 0) + ((g & 2) ? 4 * row : 0);
        if ((g & 2) && !two) break;
        st(to, turned0(a, b, c, d)); st(to + row, turned1(a, b, c, d)); st(to + 2 * row, turned2(a, b, c, d)); st(to + 3 * row, turned3(a, b, c, d));
      }
    }
  }
  for (let x = 0; x < n; x++) for (let k = 0; k < wide; k += 4) {
    let p = t1 + <usize>x * plane1 + (<usize>k << 2), a = A;
    for (let y = 0; y < n; y++, p += row, a += 32) { st(a, ld(p)); v128.store(a, ld(p + all1), 16); }
    const F = run();
    let q = t2 + <usize>x * plane2 + (<usize>k << 2);
    for (let j = -m; j <= m; j++, q += row) { const c = F + (<usize>(j < 0 ? j + n : j) << 5); st(q, ld(c)); st(q + all2, v128.load(c, 16)); }
  }
  for (let j = 0; j < my; j++) for (let k = 0; k < wide; k += 4) {
    const at = (<usize>(j * wide + k)) << 2;
    let p = t2 + at, a = A;
    for (let x = 0; x < n; x++, p += plane2, a += 32) { st(a, ld(p)); v128.store(a, ld(p + all2), 16); }
    const F = run();
    let q = at;
    for (let i = -m; i <= m; i++, q += plane2) { const c = F + (<usize>(i < 0 ? i + n : i) << 5); st(re + q, ld(c)); st(im + q, v128.load(c, 16)); }
  }
}
/** Sixteen vectors of scratch. */
let B4: usize = 0;
export function scratch(p: usize): void { B4 = p; }

/** Back to space on [lo, lo+size)^3, added to out (rows of `size` rounded up to 4 are not needed: plain size^3).
 *  gain: f32 by whole |k|^2, `top` of them. axis -1: as it is; 0..2: times i k_axis. t1: 2 x size x (2m+1) x wide, t2: 2 x size x wide floats + 8 lines of n. */
export function field(re: usize, im: usize, n: i32, m: i32, wide: i32, gain: usize, top: i32, axis: i32, lo: i32, size: i32, out: usize, t1: usize, t2: usize, t3: usize): void {
  const my = 2 * m + 1, row = <usize>wide << 2, plane = <usize>(my * wide) << 2, all1 = plane * size, all2 = row * size, zero = f32x4.splat(0);
  for (let j = 0; j < my; j++) for (let k = 0; k < wide; k += 4) {
    const ky = j - m, r2 = ky * ky, at = (<usize>(j * wide + k)) << 2;
    memory.fill(A, 0, <usize>n << 5);
    let any = false;
    for (let i = 0, p = at; i < my; i++, p += plane) {
      const kx = i - m, k0 = r2 + kx * kx + k * k;
      if (k0 >= top) continue;
      const k1 = k0 + 2 * k + 1, k2 = k0 + 4 * k + 4, k3 = k0 + 6 * k + 9;
      let g = f32x4(load<f32>(gain + (<usize>k0 << 2)), k1 < top && k + 1 <= m ? load<f32>(gain + (<usize>k1 << 2)) : 0, k2 < top && k + 2 <= m ? load<f32>(gain + (<usize>k2 << 2)) : 0, k3 < top && k + 3 <= m ? load<f32>(gain + (<usize>k3 << 2)) : 0);
      any = true;
      const a = A + (<usize>(kx < 0 ? kx + n : kx) << 5);
      // the way back is the way there with re and im changed over
      if (axis < 0) { st(a, mul(g, ld(im + p))); v128.store(a, mul(g, ld(re + p)), 16); }
      else {
        g = mul(g, axis == 0 ? f32x4.splat(<f32>kx) : axis == 1 ? f32x4.splat(<f32>ky) : f32x4(<f32>k, <f32>(k + 1), <f32>(k + 2), <f32>(k + 3)));
        st(a, mul(g, ld(re + p))); v128.store(a, f32x4.neg(mul(g, ld(im + p))), 16);
      }
    }
    if (!any) { for (let x = 0, q = t1 + at; x < size; x++, q += plane) { st(q, zero); st(q + all1, zero); } continue; }
    const F = run();
    for (let x = 0, q = t1 + at, c = F + (<usize>lo << 5); x < size; x++, q += plane, c += 32) { st(q, v128.load(c, 16)); st(q + all1, ld(c)); }
  }
  const f = f32x4.splat(<f32>(1.0 / (<f64>n * <f64>n * <f64>n))), len = <usize>size << 2;
  for (let x = 0; x < size; x++) {
    for (let k = 0; k < wide; k += 4) {
      memory.fill(A, 0, <usize>n << 5);
      for (let j = 0, p = t1 + <usize>x * plane + (<usize>k << 2); j < my; j++, p += row) { const a = A + (<usize>(j < m ? j - m + n : j - m) << 5); st(a, ld(p + all1)); v128.store(a, ld(p), 16); }
      const F = run();
      for (let y = 0, q = t2 + (<usize>k << 2), c = F + (<usize>lo << 5); y < size; y++, q += row, c += 32) { st(q, v128.load(c, 16)); st(q + all2, ld(c)); }
    }
    for (let y = 0; y < size; y += 8) {
      const p = t2 + <usize>y * row;
      // re of 4 lines, im of 4, re of the other 4, im of those: by wave
      gather(p, row, wide, t3); gather(p + all2, row, wide, t3 + 16);
      const more = y + 4 < size;
      if (more) { gather(p + 4 * row, row, wide, t3 + (<usize>wide << 5)); gather(p + all2 + 4 * row, row, wide, t3 + (<usize>wide << 5) + 16); }
      memory.fill(A, 0, <usize>n << 5);
      for (let k = 0; k <= m; k++) {
        const c = t3 + (<usize>k << 5), d = c + (<usize>wide << 5), r1 = ld(c), i1 = v128.load(c, 16), r2 = more ? ld(d) : zero, i2 = more ? v128.load(d, 16) : zero, a = A + (<usize>k << 5);
        if (k) { v128.store(a, sub(r1, i2), 16); st(a, add(i1, r2)); const b = A + (<usize>(n - k) << 5); v128.store(b, add(r1, i2), 16); st(b, sub(r2, i1)); }
        else { v128.store(a, r1, 16); st(a, r2); }
      }
      const F = run() + (<usize>lo << 5), o = out + <usize>(x * size + y) * len;
      for (let l = 0; l < 8 && y + l < size; l++) {
        const c = F + (l < 4 ? 16 : 0) + (<usize>(l & 3) << 2);
        let q = o + <usize>l * len, i = c;
        const g: f32 = f32x4.extract_lane(f, 0);
        for (let z = 0; z < size; z++, q += 4, i += 32) store<f32>(q, load<f32>(q) + g * load<f32>(i));
      }
    }
  }
}

// --- interpolation and smoothing ------------------------------------------------------------
/** Six-point interpolation to a lattice twice as fine. from: pn^3 with corner (px, py, pz) in parent cells; to: n^3 with corner (x, y, z).
 *  t1: pn x pn x n, t2: pn x n x n floats. */
export function refine(from: usize, px: i32, py: i32, pz: i32, pn: i32, x0: i32, y0: i32, z0: i32, n: i32, out: usize, t1: usize, t2: usize): void {
  const m0: f32 = 3.0 / 256.0, m1: f32 = -25.0 / 256.0, m2: f32 = 150.0 / 256.0, M0 = f32x4.splat(m0), M1 = f32x4.splat(m1), M2 = f32x4.splat(m2);
  for (let i = 0; i < pn * pn; i++) {
    const p = from + (<usize>(i * pn) << 2), q = t1 + (<usize>(i * n) << 2);
    for (let z = 0; z < n; z++) {
      const v = z0 + z, a = p + (<usize>((v >> 1) - pz) << 2);
      store<f32>(q + (<usize>z << 2), v & 1 ? m0 * (load<f32>(a - 8) + load<f32>(a + 12)) + m1 * (load<f32>(a - 4) + load<f32>(a + 8)) + m2 * (load<f32>(a) + load<f32>(a + 4)) : load<f32>(a));
    }
  }
  spread(t1, py, pn, y0, n, n, t2, pn, M0, M1, M2);
  spread(t2, px, pn, x0, n, n * n, out, 1, M0, M1, M2);
}
/** Interpolates along an axis whose neighbours lie `step` floats apart, for `times` blocks. */
@inline function spread(from: usize, p0: i32, pn: i32, x0: i32, n: i32, step: i32, to: usize, times: i32, M0: v128, M1: v128, M2: v128): void {
  const s = <usize>step << 2;
  for (let b = 0; b < times; b++) {
    const base = from + <usize>b * <usize>pn * s;
    for (let x = 0; x < n; x++) {
      const v = x0 + x, a = base + <usize>((v >> 1) - p0) * s, o = to + (<usize>b * <usize>n + <usize>x) * s;
      if (!(v & 1)) { memory.copy(o, a, s); continue; }
      let i: usize = 0;
      for (; i + 16 <= s; i += 16) st(o + i, add(mul(M0, add(ld(a - 2 * s + i), ld(a + 3 * s + i))), add(mul(M1, add(ld(a - s + i), ld(a + 2 * s + i))), mul(M2, add(ld(a + i), ld(a + s + i))))));
      for (; i < s; i += 4) store<f32>(o + i, f32x4.extract_lane(M0, 0) * (load<f32>(a - 2 * s + i) + load<f32>(a + 3 * s + i)) + f32x4.extract_lane(M1, 0) * (load<f32>(a - s + i) + load<f32>(a + 2 * s + i)) + f32x4.extract_lane(M2, 0) * (load<f32>(a + i) + load<f32>(a + s + i)));
    }
  }
}
/** The round 27-point Laplacian; the outermost layer is left at zero. */
export function laplacian(f: usize, n: i32, out: usize): void {
  const X = <usize>(n * n) << 2, Y = <usize>n << 2, F = f32x4.splat(14.0 / 30.0), E = f32x4.splat(3.0 / 30.0), C = f32x4.splat(1.0 / 30.0), Z = f32x4.splat(-128.0 / 30.0);
  memory.fill(out, 0, X * n);
  for (let x = 1; x < n - 1; x++) for (let y = 1; y < n - 1; y++) for (let z = 1; z < n - 1; z += 4) {
    const k = z > n - 5 ? n - 5 : z, i = f + (<usize>((x * n + y) * n + k) << 2), a = i - X, b = i + X, c = i - Y, d = i + Y, ac = a - Y, ad = a + Y, bc = b - Y, bd = b + Y;
    const faces = add(add(add(ld(i - 4), ld(i + 4)), add(ld(a), ld(b))), add(ld(c), ld(d)));
    const edges = add(add(add(add(ld(a - 4), ld(a + 4)), add(ld(b - 4), ld(b + 4))), add(add(ld(c - 4), ld(c + 4)), add(ld(d - 4), ld(d + 4)))), add(add(ld(ac), ld(ad)), add(ld(bc), ld(bd))));
    const corners = add(add(add(ld(ac - 4), ld(ac + 4)), add(ld(ad - 4), ld(ad + 4))), add(add(ld(bc - 4), ld(bc + 4)), add(ld(bd - 4), ld(bd + 4))));
    st(out + (i - f), add(add(mul(F, faces), mul(E, edges)), add(mul(C, corners), mul(Z, ld(i)))));
  }
}
/** out = f + a l1 + b l2 + c l3, count floats (rounded up to 4). */
export function blend(f: usize, l1: usize, l2: usize, l3: usize, a: f32, b: f32, c: f32, count: i32, out: usize): void {
  const A1 = f32x4.splat(a), B1 = f32x4.splat(b), C1 = f32x4.splat(c);
  for (let i: usize = 0, e = <usize>count << 2; i < e; i += 16) st(out + i, add(add(ld(f + i), mul(A1, ld(l1 + i))), add(mul(B1, ld(l2 + i)), mul(C1, ld(l3 + i)))));
}
/** First cell in z order from `from` (index) to `to` that is over `least` and over its six face neighbours; -1 if none. */
export function peak(f: usize, n: i32, from: i32, to: i32, least: f32): i32 {
  const X = <usize>(n * n) << 2, Y = <usize>n << 2, L = f32x4.splat(least);
  let i = from;
  for (; i < to; i += 4) {
    const p = f + (<usize>i << 2), v = ld(p);
    let ok = f32x4.ge(v, L);
    if (!v128.any_true(ok)) continue;
    ok = v128.and(ok, v128.and(v128.and(f32x4.gt(v, ld(p - 4)), f32x4.gt(v, ld(p + 4))), v128.and(v128.and(f32x4.gt(v, ld(p - Y)), f32x4.gt(v, ld(p + Y))), v128.and(f32x4.gt(v, ld(p - X)), f32x4.gt(v, ld(p + X))))));
    const bits = i32x4.bitmask(ok);
    if (bits) { const q = i + ctz(bits); return q < to ? q : -1; }
  }
  return -1;
}
/** Sixteen-bit whole numbers from floats: a block n^3 out of size^3 at offset (dx, dy, dz). Returns the largest size. */
export function largest(f: usize, size: i32, dx: i32, dy: i32, dz: i32, n: i32): f32 {
  let top: f32 = 0;
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) { let p = f + (<usize>(((x + dx) * size + y + dy) * size + dz) << 2); for (let z = 0; z < n; z++, p += 4) top = max(top, abs(load<f32>(p))); }
  return top;
}
export function pack(f: usize, size: i32, dx: i32, dy: i32, dz: i32, n: i32, s: f32, out: usize): void {
  let o = out;
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) { let p = f + (<usize>(((x + dx) * size + y + dy) * size + dz) << 2); for (let z = 0; z < n; z++, p += 4, o += 2) store<i16>(o, <i16>nearest(load<f32>(p) * s)); }
}
export function unpack(d: usize, count: i32, s: f32, out: usize): void { for (let i = 0; i < count; i++) store<f32>(out + (<usize>i << 2), <f32>load<i16>(d + (<usize>i << 1)) * s); }
/** Tidal source of the second-order pull from three pulls on n^3, on the inner (n-4)^3, into a cube of side N (rest zero). */
export function tides(X: usize, Y: usize, Z: usize, n: i32, h: f32, out: usize, big: i32): void {
  const sx = <usize>(n * n) << 2, sy = <usize>n << 2, f: f32 = <f32>(1.0 / (12.0 * <f64>h)), m = n - 4;
  memory.fill(out, 0, (<usize>(big * big * big)) << 2);
  for (let x = 0; x < m; x++) for (let y = 0; y < m; y++) for (let z = 0; z < m; z++) {
    const i = <usize>(((x + 2) * n + y + 2) * n + z + 2) << 2;
    const xx = d(X + i, sx) * f, yy = d(Y + i, sy) * f, zz = d(Z + i, 4) * f, xy = d(X + i, sy) * f, xz = d(X + i, 4) * f, yz = d(Y + i, 4) * f;
    store<f32>(out + (<usize>((x * big + y) * big + z) << 2), xx * yy + xx * zz + yy * zz - xy * xy - xz * xz - yz * yz);
  }
}
@inline function d(p: usize, s: usize): f32 { return 8 * (load<f32>(p + s) - load<f32>(p - s)) - (load<f32>(p + 2 * s) - load<f32>(p - 2 * s)); }
