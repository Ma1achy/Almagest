//! What dresses the outside of a craft in layers: plates and their seams, blankets, foil, doors, ports, rails, ribs, runs of pipe, flags, and the marks that use leaves. Any ship may use it; every part goes by its measures and a seed.
use super::{kit::{loft, round, tt}, math::*, mats::*, mesh::*, parts::{self, Hand}};
const UP: V = v(0., 0., 1.);
fn high(z: f64) -> V { v(0., 0., z) }
/// A skin: for a place along the body and one across it, m, the frame there with x along, y across and z outward. Whoever has a hull gives its own; `round_on` is that of a round body.
pub type On<'a> = &'a dyn Fn(f64, f64) -> T;
/// The skin of a round body `r` thick about t's axis; across is counted from the angle `a`.
pub fn round_on(t: &T, a: f64, r: f64) -> impl Fn(f64, f64) -> T { let t = *t; move |z, s| { let e = round(a - s / r); t.then(&T::new(M::look(e, UP), e * r + high(z))) } }
/// A plate that follows the skin, `lift` over it, its edge sloping down to it.
pub fn leaf(m: &mut Mesh, on: On, z: (f64, f64), s: (f64, f64), lift: f64, slope: f64, k: K) {
    let cut = |a: (f64, f64), step: f64| (((a.1 - a.0) / step).ceil() as usize).clamp(2, 40); let (nz, ns) = (cut(z, 0.4), cut(s, 0.12)); let at = |i: usize, j: usize| -> V { let f = |i: usize, n: usize, a: (f64, f64)| if i == 0 { a.0 } else if i == n + 2 { a.1 } else { mix(a.0 + slope, a.1 - slope, (i - 1) as f64 / n as f64) }; let rim = i == 0 || j == 0 || i == nz + 2 || j == ns + 2; on(f(i, nz, z), f(j, ns, s)).ap(high(if rim { -0.004 } else { lift })) };
    for i in 0..nz + 2 { for j in 0..ns + 2 { m.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), k) } }
}
/// A door: a sunk seam all round it, the leaf a little proud and bowed like the body, hinges at one edge, latches at the other, a grip. `l` along the body, `w` across it.
pub fn door(m: &mut Mesh, on: On, z: f64, s: f64, l: f64, w: f64, k: K, seed: u64) {
    let mut q = R::new(seed, 51); let (z0, z1, s0, s1) = (z - l * 0.5, z + l * 0.5, s - w * 0.5, s + w * 0.5); leaf(m, on, (z0 - 0.035, z1 + 0.035), (s0 - 0.035, s1 + 0.035), 0.006, 0.006, K::DARK); leaf(m, on, (z0, z1), (s0, s1), 0.024, 0.02, k);
    let c = (l / 0.45).ceil().max(2.0); for i in 0..c as usize { let y = mix(z0, z1, (i as f64 + 0.5) / c); let p = on(y, s0); m.rod(p.ap(v(-0.05, 0., 0.03)), p.ap(v(0.05, 0., 0.03)), 0.016, 8, K::STEEL); let p = on(y, s1 - w * 0.03); m.block(&T::new(p.m, p.ap(high(0.028))), v(0.08, 0.05, 0.022), 0.005, if q.u() < 0.3 { K::BRASS } else { K::ALU }) }
    let p = on(z, s + w * 0.28); m.rod(p.ap(v(-0.08, 0., 0.07)), p.ap(v(0.08, 0., 0.07)), 0.011, 8, K::STEEL); for x in [-0.08, 0.08] { m.rod(p.ap(v(x, 0., 0.02)), p.ap(v(x, 0., 0.07)), 0.011, 6, K::STEEL) }
}
/// Rivets in a row from one place on the skin to another.
pub fn rivets(m: &mut Mesh, on: On, a: (f64, f64), b: (f64, f64), step: f64, size: f64, k: K) { let n = ((b.0 - a.0).hypot(b.1 - a.1) / step).max(1.0) as usize; for i in 0..n { let u = (i as f64 + 0.5) / n as f64; m.turned(&on(mix(a.0, b.0, u), mix(a.1, b.1, u)), &[(size, 0.0), (size * 0.7, size * 0.55), (0.0, size * 0.7)], 6, 0.0, TAU, 0.9, k) } }
/// Ribs along the body, `n` of them beside each other from s.0 to s.1.
pub fn ribs(m: &mut Mesh, on: On, z: (f64, f64), s: (f64, f64), n: usize, size: f64, k: K) { for i in 0..n { let s = mix(s.0, s.1, (i as f64 + 0.5) / n as f64); let (a, b) = (on(z.0, s), on(z.1, s)); m.beam(a.ap(high(size * 0.4)), b.ap(high(size * 0.4)), size, size * 0.8, a.m.2, k) } }
/// Pipes laid beside each other along the body, with clips; at a kink they step aside together.
pub fn runs(m: &mut Mesh, on: On, z: (f64, f64), s: f64, n: usize, seed: u64) {
    let mut q = R::new(seed, 53); let kink = mix(z.0, z.1, q.r(0.3, 0.7)); let side = if q.u() < 0.5 { 1.0 } else { -1.0 }; let step = q.r(0.12, 0.35) * side; let p = |z: f64, s: f64| on(z, s).ap(high(0.045));
    for i in 0..n { let f = q.r(0.012, 0.026); let o = s + 0.065 * i as f64; let zk = kink - 0.065 * i as f64 * side; let k = [K::FOIL, K::ALU, K::DARK, K::BRASS][q.i(4)]; let long = |a: f64, b: f64, s: f64, w: &mut Vec<V>| { let n = ((b - a).abs() / 0.6).ceil().max(1.0) as usize; for i in 0..=n { w.push(p(mix(a, b, i as f64 / n as f64), s)) } }; let mut way = vec![]; long(z.0, zk - 0.10, o, &mut way); for j in 1..=6 { let u = j as f64 / 7.0; way.push(p(zk - 0.10 + 0.20 * u, o + step * u)) } long(zk + 0.10, z.1, o + step, &mut way); m.sweep(&way, f, 7, k) }
    let c = ((z.1 - z.0) / 0.9).ceil() as usize; for i in 0..c { let y = mix(z.0, z.1, (i as f64 + 0.5) / c as f64); let b = s + if y > kink { step } else { 0.0 }; let t = on(y, b + 0.0325 * (n as f64 - 1.0)); m.block(&T::new(t.m, t.ap(high(0.045))), v(0.04, 0.065 * n as f64 + 0.05, 0.075), 0.008, K::ALU) }
}
/// What use leaves: narrow streaks that begin at a fitting and thin out along the body, forward or, with a `long` below nothing, aft. A coat of its own just over the skin.
pub fn streaks(m: &mut Mesh, on: On, z: f64, s: f64, long: f64, wide: f64, seed: u64, k: K) {
    let mut q = R::new(seed, 57); for _ in 0..(5.0 + wide * 26.0) as usize {
        let o = s + q.r(-0.5, 0.5) * wide; let l = long * (0.15 + 0.85 * q.u().powi(2)); let w = q.r(0.006, 0.022); let lean = q.r(-0.02, 0.02); let g = |u: f64, e: f64| on(z + l * u, o + e * w * (1.0 - u * u) + lean * l * u).ap(high(0.0025)); let n = 5;
        for i in 0..n { let (u0, u1) = (i as f64 / n as f64, (i + 1) as f64 / n as f64); let e = if long > 0.0 { 0.5 } else { -0.5 }; m.quad(g(u0, -e), g(u1, -e), g(u1, e), g(u0, e), k) }
    }
}
/// A length of round body dressed whole: doors, runs of pipe, rows of rivets, patches of ribs, grips in a line to climb by, streaks behind what vents. `much`: how thick it lies, 1 crowded.
pub fn dressed(m: &mut Mesh, t: &T, r: f64, z0: f64, z1: f64, much: f64, h: &Hand, seed: u64) { dressed_on(m, &round_on(t, 0.0, r), (z0, z1), (0.0, TAU * r), much, h, seed) }
/// The same on any skin, within these bounds along and across it.
pub fn dressed_on(m: &mut Mesh, on: On, z: (f64, f64), s: (f64, f64), much: f64, h: &Hand, seed: u64) {
    let mut q = R::new(seed, 59); let ((z0, z1), (l, wide)) = (z, (z.1 - z.0, s.1 - s.0)); if l < 0.4 { return } let some = |k: f64| (wide * l * k * much).round().max(1.0) as usize; let any = |q: &mut R, e: f64| { let e = e.min(l * 0.45); q.r(z0 + e, z1 - e) };
    for i in 0..some(0.045) { let (w, d) = (q.r(0.35, 0.85).min(wide * 0.13), q.r(0.35, 1.1).min(l * 0.8)); let (a, y) = (q.r(s.0, s.1), any(&mut q, d * 0.6)); let k = [K::PAINT, K::GREYP, K::CLOTH, K::PAINT, K::TITAN][q.i(5)]; door(m, on, y, a, d, w, k, seed * 97 + i as u64); if q.u() < 0.5 { let from = y - d * 0.5 - 0.04; streaks(m, on, from, a, -q.r(0.5, 1.6).min((from - z0).max(0.05)), w * 0.8, seed * 89 + i as u64, K::GREYP) } }
    for i in 0..some(0.012) { let (a, d) = (q.r(s.0, s.1), q.r(1.0, 5.0).min(l * 0.9)); let y = any(&mut q, d * 0.5); let n = 2 + q.i(4); runs(m, on, (y - d * 0.5, y + d * 0.5), a, n, seed * 83 + i as u64) }
    for _ in 0..some(0.014) { let (a, d, w) = (q.r(s.0, s.1), q.r(0.5, 1.6).min(l * 0.8), q.r(0.35, 1.0)); let y = any(&mut q, d * 0.5); let k = if q.u() < 0.6 { K::ALU } else { K::PAINT }; ribs(m, on, (y - d * 0.5, y + d * 0.5), (a, a + w), (w / 0.075) as usize, 0.028, k) }
    for _ in 0..some(0.006) { let a = q.r(s.0, s.1); let mut y = z0 + 0.2; while y < z1 - 0.2 { parts::rail(m, &on(y, a), v(0., -0.17, 0.), v(0., 0.17, 0.), UP, h); y += 0.42 } }
    for i in 0..some(0.02) { let (a, y) = (q.r(s.0, s.1), any(&mut q, 0.2)); m.turned(&on(y, a), &[(0.07, 0.0), (0.07, 0.05), (0.05, 0.065), (0.045, 0.02), (0.0, 0.02)], 14, 0.0, TAU, 0.4, K::DARK); let l = q.r(0.4, 1.8).min((y - z0 - 0.1).max(0.05)); let k = if q.u() < 0.5 { K::DARK } else { K::GREYP }; streaks(m, on, y - 0.06, a, -l, 0.16, seed * 79 + i as u64, k) }
    for y in [z0 + 0.06, z1 - 0.06] { rivets(m, on, (y, s.0), (y, s.1), 0.16, 0.011, K::ALU) }
}
/// A band standing a little off a round body.
pub fn band(m: &mut Mesh, t: &T, r: f64, a: f64, b: f64, up: f64, k: K) { let e = up.min((b - a) * 0.3); m.turned(t, &[(r, a), (r + up, a + e), (r + up, b - e), (r, b)], 72, 0.0, TAU, 0.3, k) }
/// A barrel of shield plates in rings: a seam between all, some of another batch, some taken off.
pub fn plates(m: &mut Mesh, t: &T, r: f64, a: f64, b: f64, long: f64, around: usize, k: K, seed: u64) {
    let mut q = R::new(seed, 31); m.turned(t, &[(r * 0.975, a), (r * 0.975, b)], 72, 0.0, TAU, 0.3, K::GREYP); let n = ((b - a) / long).round().max(1.0) as usize; let w = (b - a) / n as f64; let da = TAU / around as f64; let e = 0.007 / r;
    for i in 0..n { let z = a + w * i as f64; for j in 0..around { let u = q.u(); let rr = r + 0.006 * q.u(); m.turned(t, &[(r * 0.975, z + 0.010), (rr - 0.008, z + 0.010), (rr, z + 0.022), (rr, z + w - 0.022), (rr - 0.008, z + w - 0.010), (r * 0.975, z + w - 0.010)], 5, j as f64 * da + e, (j + 1) as f64 * da - e, 0.5, if u < 0.012 { K::DARK } else if u < 0.06 { K::CLOTH } else if u < 0.10 { K::WHITE } else { k }) } }
}
/// Crinkled foil tied round a body.
pub fn foil(m: &mut Mesh, t: &T, r: f64, a: f64, b: f64, seed: u64, k: K) {
    let (n, l) = (110, ((b - a) / 0.09).ceil() as usize + 1);
    let g: Vec<Vec<V>> = (0..=l).map(|i| { let u = i as f64 / l as f64; let end = (PI * u).sin().max(0.0).powf(0.4); (0..=n).map(|j| { let e = round(TAU * (j % n) as f64 / n as f64); let z = u * (b - a); let d = noise(v(e.0 * 9.0, e.1 * 9.0, z * 8.0), seed as u32) * 0.055 + noise(v(e.0 * 24.0, e.1 * 24.0, z * 20.0), seed as u32 + 1) * 0.022; e * (r + 0.03 + d * end) + high(mix(a, b, u)) }).collect() }).collect();
    loft(m, t, &g, false, 0.7, &|_, _| Some(k)); for z in [a, b] { m.torus(&T::new(t.m, t.ap(high(z))), r + 0.03, 0.022, 72, 6, K::STEEL) }
}
/// Little working things on a round body: boxes, grips, horns, valves, hoses.
pub fn small(m: &mut Mesh, t: &T, r: f64, a: f64, b: f64, n: usize, h: &Hand, seed: u64) {
    let mut q = R::new(seed, 41);
    for _ in 0..n {
        let e = round(q.r(0.0, TAU)); let s = t.then(&T::new(M::look(e, UP), e * r + high(q.r(a, b))));
        match q.i(6) {
            0 => { let d = v(q.r(0.15, 0.42), q.r(0.15, 0.34), q.r(0.08, 0.2)); m.block(&T::new(s.m, s.ap(high(d.2 * 0.5))), d, 0.02, if q.u() < 0.4 { K::CLOTH } else { K::ALU }); m.block(&T::new(s.m, s.ap(v(0.02, 0., d.2 + 0.02))), v(d.0 * 0.5, d.1 * 0.5, 0.05), 0.01, K::DARK) }
            1 | 2 => parts::rail(m, &s, v(0., -0.26, 0.0), v(0., 0.26, 0.0), UP, h),
            3 => { m.rod(s.p, s.ap(high(0.16)), 0.05, 10, K::STEEL); m.rod(s.ap(v(-0.09, 0., 0.16)), s.ap(v(0.09, 0., 0.16)), 0.035, 8, K::ALU) }
            4 => m.turned(&s, &[(0.10, 0.0), (0.10, 0.06), (0.06, 0.09), (0.0, 0.09)], 14, 0.0, TAU, 0.4, K::DARK),
            _ => { let e = s.ap(v(q.r(-0.3, 0.3), q.r(-0.4, 0.4), 0.02)); m.sweep(&[s.ap(high(0.03)), s.ap(v(0.1, 0.2, 0.05)), e], 0.018, 6, K::FOIL) }
        }
    }
}
/// A round hatch on the side with dark blue glass in rings.
pub fn eye(m: &mut Mesh, t: &T, r: f64, h: &Hand) {
    m.turned(t, &[(r * 1.30, -0.30), (r * 1.30, 0.10), (r * 1.22, 0.16), (r * 1.02, 0.17), (r * 0.98, 0.08), (r * 0.80, 0.07), (r * 0.78, -0.02)], 48, 0.0, TAU, 0.4, K::PAINT); for i in 0..18 { let q = round(TAU * i as f64 / 18.0) * (r * 1.13); m.rod(t.ap(q + high(0.14)), t.ap(q + high(0.21)), 0.022, 6, K::STEEL) }
    m.turned(t, &[(r * 0.78, 0.0), (r * 0.55, 0.05), (r * 0.52, 0.0), (r * 0.30, 0.03), (0.0, 0.05)], 40, 0.0, TAU, 0.3, K::CELL); for k in [0.54, 0.79] { m.torus(&T::new(t.m, t.ap(high(0.05))), r * k, 0.022, 40, 6, K::STEEL) } parts::rail(m, t, v(-r * 1.1, -0.28, 0.10), v(-r * 1.1, 0.28, 0.10), UP, h)
}
/// A quilted blanket round a body from `a` to `b`: it bulges between its stitch lines, a little otherwise in every field, and is worn thin and patched here and there.
pub fn quilt(m: &mut Mesh, t: &T, r: f64, a: f64, b: f64, field: f64, seed: u64) {
    let (nz, na) = (((b - a) / field).round().max(1.0) as usize, (TAU * r / field).round() as usize); let k = 8usize; let sd = seed as u32;
    let g: Vec<Vec<V>> = (0..=nz * k).map(|i| { let u = i as f64 / k as f64; let z = a + (b - a) * u / nz as f64; let end = step(0.0, 0.25, u) * step(0.0, 0.25, nz as f64 - u); (0..=na * k).map(|j| { let j = j % (na * k); let w = j as f64 / k as f64; let e = round(TAU * w / na as f64); let (x, y) = ((PI * u.fract()).sin(), (PI * w.fract()).sin()); let own = unit(hash2(seed, (u.floor() as u64) << 20 | w.floor() as u64)); let puff = (x * y).max(0.0).powf(0.38) * field * (0.045 + 0.055 * own); let crease = 0.085 * field * noise(v(e.0 * r / field * 2.6, e.1 * r / field * 2.6, z / field * 2.6), sd) * (x * y); e * (r + (puff + crease) * end) + high(z) }).collect() }).collect();
    loft(m, t, &g, false, 0.9, &|i, j| Some(if unit(hash2(seed + 5, ((i / k) as u64) << 20 | (j / k) as u64)) < 0.035 { K::GREYP } else { K::CLOTH }));
    for z in [a, b] { m.torus(&T::new(t.m, t.ap(high(z))), r + 0.01, 0.03, 60, 6, K::GREYP) }
}
/// A docking port that stands off a side: neck, ring with its latches, and in it dark blue-black rings one inside the other. `len`: how far it stands off.
pub fn dock(m: &mut Mesh, t: &T, r: f64, len: f64, open: bool, h: &Hand) {
    m.turned(t, &[(r * 0.86, -0.25), (r * 0.86, len * 0.55), (r * 1.02, len * 0.72), (r * 1.10, len * 0.76), (r * 1.10, len), (r * 1.02, len + 0.05), (r * 0.90, len + 0.05), (r * 0.88, len - 0.02)], 56, 0.0, TAU, 0.35, K::PAINT); m.turned(t, &[(r * 1.105, len * 0.80), (r * 1.13, len * 0.83), (r * 1.13, len * 0.93), (r * 1.105, len * 0.96)], 56, 0.0, TAU, 0.3, K::STEEL);
    m.turned(t, &[(r * 0.88, len - 0.02), (r * 0.80, len - 0.05), (r * 0.79, len - 0.14), (r * 0.70, len - 0.15), (r * 0.69, len - 0.24), (r * 0.56, len - 0.25), (r * 0.55, len - 0.34), (0.0, len - 0.35)], 56, 0.0, TAU, 0.3, K::PORT); for (k, d) in [(0.795, 0.045), (0.695, 0.145), (0.555, 0.245)] { m.torus(&T::new(t.m, t.ap(high(len - d))), r * k, 0.016, 56, 6, if k > 0.75 { K::STEEL } else { K::PORT }) }
    for i in 0..16 { let q = round(TAU * i as f64 / 16.0); let b = T::new(t.m.mul(&M::look(q, UP)), t.ap(q * (r * 1.12) + high(len * 0.88))); m.block(&b, v(0.10, 0.07, 0.06), 0.01, if i % 4 == 0 { K::DARK } else { K::ALU }); m.rod(t.ap(q * (r * 0.97) + high(len + 0.03)), t.ap(q * (r * 0.97) + high(len + 0.075)), 0.016, 6, K::STEEL) }
    if !open { m.turned(t, &[(r * 0.50, len - 0.34), (r * 0.50, len - 0.24), (r * 0.42, len - 0.20), (0.0, len - 0.18)], 40, 0.0, TAU, 0.4, K::PAINT); m.turned(&T::new(t.m, t.ap(high(len - 0.185))), &[(0.09, 0.0), (0.09, 0.02), (0.0, 0.03)], 16, 0.0, TAU, 0.4, K::DARK) } for k in 0..3 { let a = TAU * k as f64 / 3.0 + 0.5; let q = round(a); let s = v(-q.1, q.0, 0.0); parts::rail(m, t, q * (r * 0.9) - s * 0.16 + high(len * 0.35), q * (r * 0.9) + s * 0.16 + high(len * 0.35), q, h) }
}
/// A small flag sewn on a round side: `t` with z outward and x along it.
pub fn flag(m: &mut Mesh, t: &T, w: f64, which: usize) {
    let hh = w * 0.62; let mut f = |x0: f64, x1: f64, y0: f64, y1: f64, z: f64, k: K| { let g = |x: f64, y: f64| t.ap(v((x - 0.5) * w, (y - 0.5) * hh, 0.012 + 0.003 * z)); m.quad(g(x0, y0), g(x1, y0), g(x1, y1), g(x0, y1), k) };
    match which % 7 {
        0 => { f(0., 1., 0., 1., 0., K::FLAGR); f(0.10, 0.24, 0.58, 0.82, 1., K::GOLD); for i in 0..4 { let y = 0.46 + 0.13 * i as f64; f(0.30, 0.335, y, y + 0.06, 1., K::GOLD) } }
        1 => { f(0., 1. / 3., 0., 1., 0., K::FLAGB); f(1. / 3., 2. / 3., 0., 1., 0., K::WHITE); f(2. / 3., 1., 0., 1., 0., K::FLAGR) }
        2 => { f(0., 1., 0., 1., 0., K::FLAGB); f(0., 1., 0.38, 0.62, 1., K::WHITE); f(0.42, 0.58, 0., 1., 1., K::WHITE); f(0., 1., 0.43, 0.57, 2., K::FLAGR); f(0.455, 0.545, 0., 1., 2., K::FLAGR) }
        3 => { f(0., 1., 2. / 3., 1., 0., K::DARK); f(0., 1., 1. / 3., 2. / 3., 0., K::FLAGR); f(0., 1., 0., 1. / 3., 0., K::GOLD) }
        4 => { f(0., 1., 0., 1., 0., K::WHITE); m.turned(&T::new(t.m, t.ap(high(0.016))), &[(hh * 0.3, 0.0), (0.0, 0.001)], 28, 0.0, TAU, 0.3, K::FLAGR) }
        5 => { f(0., 1., 2. / 3., 1., 0., K::WHITE); f(0., 1., 1. / 3., 2. / 3., 0., K::FLAGB); f(0., 1., 0., 1. / 3., 0., K::FLAGR) }
        _ => { for i in 0..9 { f(0., 1., i as f64 / 9., (i + 1) as f64 / 9., 0., if i % 2 == 0 { K::FLAGR } else { K::WHITE }) } f(0., 0.42, 4. / 9., 1., 1., K::FLAGB) }
    }
}
/// A module that stands off the line at a right angle: struts, plated drum, the port at its end.
pub fn beside(m: &mut Mesh, z: f64, a: f64, r0: f64, r: f64, len: f64, h: &Hand, seed: u64) {
    let e = round(a); let b = T::new(M::look(e, UP), e * r0 + high(z)); m.turned(&b, &[(r * 0.55, -0.1), (r * 0.55, 0.45)], 36, 0.0, TAU, 0.3, K::DARK); m.turned(&b, &[(r * 0.55, 0.36), (r, 0.44), (r, 0.5)], 48, 0.0, TAU, 0.35, K::GREYP); plates(m, &b, r, 0.48, 0.48 + len, 0.52, 11, K::CLOTH, seed);
    for i in 0..6 { let q = round(TAU * i as f64 / 6.0); let s = round(TAU * (i as f64 + 0.5) / 6.0); m.rod(b.ap(q * (r * 0.94) + high(0.5)), b.ap(s * (r * 0.98) + high(-0.22)), 0.035, 8, K::PAINT); m.rod(b.ap(q * (r * 0.94) + high(0.5)), b.ap(round(TAU * (i as f64 - 0.5) / 6.0) * (r * 0.98) + high(-0.22)), 0.035, 8, K::PAINT) }
    dock(m, &b.then(&tt(high(0.45 + len))), r * 0.92, 0.28, true, h); small(m, &b, r + 0.012, 0.7, 0.3 + len, 9, h, seed + 1); let q = round(1.1); flag(m, &b.then(&T::new(M::look(q, UP).mul(&M::rot(UP, PI * 0.5)), q * (r + 0.004) + high(0.5 + len * 0.55))), 0.62, seed as usize);
}
