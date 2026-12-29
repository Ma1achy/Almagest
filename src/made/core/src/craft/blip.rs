//! Rocky's ship, the Blip-A of "Project Hail Mary", the novel by Andy Weir and its film: an Eridian ship of xenonite. Hardly a hull: rods and threads by the thousand, all one way, in two sheaves over and under a dark empty
//! middle, through a many-sided head of ribbed frames; by rule and seed, so another seed is another ship of its kind. Its sizes were read off beside the Hail Mary's 47 m: some 520 m long from tip to tip, 100 m high. All of it is ours.
//! x along the rods, z up. The Hail Mary lies toward -y.
use super::{kit::{round, tt}, math::*, mats::*, mesh::*, record::J, scenes::*, trace::*};
fn at(x: f64, y: f64, z: f64) -> V { v(x, y, z) }
/// Half a frame's outline, y and z: flat top, two slanting corners, straight flank. `k`: how far in from the rim.
fn rim(high: f64, wide: f64, low: f64, k: f64) -> Vec<(f64, f64)> { let (h, w) = (high - k, wide - k); vec![(-w, low), (-w, h * 0.60), (-w * 0.80, h * 0.86), (-w * 0.46, h), (w * 0.40, h), (w * 0.76, h * 0.88), (w, h * 0.56), (w, low)] }
struct Plan { high: f64, wide: f64, low: f64, long: f64, seed: u64 }
impl Plan {
    /// Is that place inside the outline of the head, `k` metres in?
    fn holds(&self, y: f64, z: f64, k: f64) -> bool { let z = z.abs(); if z < self.low + k { return false } let p = rim(self.high, self.wide, self.low, k); for w in p.windows(2) { let ((a, b), (c, d)) = (w[0], w[1]); if (c - a) * (z - b) - (d - b) * (y - a) > 0.0 { return false } } true }
    /// How far from the middle the rods go at that height: longest by the empty middle, short at the outside, so that the whole is a lens.
    fn reach(&self, y: f64, z: f64) -> f64 { let u = ((z.abs() - self.low) / (self.high - self.low)).clamp(0.0, 1.0); let e = (y / self.wide).powi(2).min(1.0); 30.0 + (self.long * 0.5 - 30.0) * (1.0 - 0.52 * u.powf(1.6)) * (1.0 - 0.18 * e) }
}
/// A rod. Thin ones are round, so that they glint in a line; thick ones are flat bars with their edges off.
fn rod(m: &mut Mesh, a: V, b: V, w: f64, q: &mut R, k: K) { if w < 0.16 { m.tube(a, b, w * 0.5, if w < 0.05 { 5 } else { 8 }, k) } else { let d = (b - a).norm(); let e = q.r(0.0, TAU); let (x, y) = frame(d); bar(m, &T::new(M::look(d, x * e.cos() + y * e.sin()), a), w, w * q.r(0.25, 0.6), (b - a).len(), k) } }
/// A drawn bar along z: broad faces a little domed across, so that light runs along it in a line; edges rounded, ends cut.
fn bar(m: &mut Mesh, t: &T, w: f64, h: f64, l: f64, k: K) {
    let n = 14; let f = |x: f64, e: f64| x.signum() * x.abs().powf(e); let p = |i: usize| { let a = TAU * (i % n) as f64 / n as f64; (f(a.cos(), 0.35) * w * 0.5, f(a.sin(), 0.6) * h * 0.5) }; let way = |i: usize| { let ((a, b), (c, d)) = (p(i + n - 1), p(i + 1)); t.m.ap(v(d - b, a - c, 0.0)).norm() };
    for i in 0..n { let ((a, b), (c, d)) = (p(i), p(i + 1)); m.quadn([t.ap(v(a, b, 0.)), t.ap(v(c, d, 0.)), t.ap(v(c, d, l)), t.ap(v(a, b, l))], [way(i), way(i + 1), way(i + 1), way(i)], [(0., 0.), (0.1, 0.), (0.1, l), (0., l)], k); for z in [0.0, l] { m.tri(t.ap(v(0., 0., z)), t.ap(v(a, b, z)), t.ap(v(c, d, z)), None, K::XENOD) } }
}
/// Which of the three a part is of: few worn bright, some drawn, most rough and nearly black.
fn worn(q: &mut R, bright: f64, some: f64) -> K { let u = q.u(); if u < bright { K::XENOG } else if u < bright + some { K::XENO } else { K::XENOD } }
/// A clump of short sticks and plates grown across each other.
fn knot(m: &mut Mesh, c: V, size: f64, n: usize, q: &mut R) { for _ in 0..n { let d = q.ball(); let p = c + q.ball() * (size * q.u()); if q.u() < 0.35 { m.block(&T::new(M::look(d, q.ball()), p), v(size * q.r(0.1, 0.45), size * q.r(0.1, 0.4), size * q.r(0.02, 0.1)), 0.03 * size, K::XENOD) } else { m.tube(p - d * (size * 0.4), p + d * (size * q.r(0.2, 0.7)), size * q.r(0.008, 0.035), 5, if q.u() < 0.5 { K::XENO } else { K::XENOD }) } } }
/// A chain of plated links along an arc, with claws at its end: what works among the rods.
fn chain(m: &mut Mesh, c: V, x: V, up: V, big: f64, turn: f64, n: usize, q: &mut R) {
    let link = big * turn / n as f64; let p = |i: usize| { let a = turn * i as f64 / n as f64; c + x * (big * a.sin()) + up * (big * (1.0 - a.cos())) };
    for i in 0..n { let d = (p(i + 1) - p(i)).norm(); let s = d.cross(up).norm(); let w = link * q.r(0.9, 1.35); let t = T::new(M::look(d, s), (p(i) + p(i + 1)) * 0.5); m.block(&t, v(w * 1.4, w, link * 0.82), 0.12 * link, K::XENOD); for k in [-1.0, 1.0] { m.block(&T::new(t.m.mul(&M::rot(v(1., 0., 0.), 0.35 * k)), t.ap(v(0.0, w * 0.55 * k, 0.0))), v(w * 1.1, w * 0.22, link * 0.7), 0.05 * link, K::XENOD); m.tube(t.ap(v(w * 0.7 * k, 0., -link * 0.4)), t.ap(v(w * 0.7 * k, 0., link * 0.5)), link * 0.07, 6, K::XENO) } }
    for end in [0, n] { let d = if end == 0 { (p(0) - p(1)).norm() } else { (p(n) - p(n - 1)).norm() }; let (a, b) = frame(d); for k in 0..3 { let o = a * (TAU * k as f64 / 3.0).cos() + b * (TAU * k as f64 / 3.0).sin(); let e = p(end); let g = e + d * link * 1.1 + o * link * 0.8; m.beam(e, g, link * 0.34, link * 0.24, o, K::XENOD); m.beam(g, g + d * link * 1.2 - o * link * 0.5, link * 0.24, link * 0.16, o, K::XENOD) } }
}
/// One ribbed frame at x: over and under the middle a many-sided plate with an opening, both faces and the rim in fine ridges.
fn comb(m: &mut Mesh, p: &Plan, x: f64, n: usize, room: f64, q: &mut R) {
    // a slab whose top slants: it rises to its fore edge and drops there, so that the row of them stands like the teeth of a saw
    let thick = q.r(2.8, 4.2).min(room * 0.72); let grow = q.r(1.12, 1.22); let (mid, slant) = (x, q.r(0.07, 0.10));
    for s in [-1.0, 1.0] {
        let g = |x: f64, a: (f64, f64)| { let grow = grow * (1.0 - slant * (0.5 - (x - mid) / thick).clamp(0.0, 1.0)); at(x, a.0 * grow, s * a.1 * if s < 0.0 { 0.92 } else { 1.0 } * grow) }; let deep = q.r(7.0, 11.0); let (o, i) = (rim(p.high, p.wide, p.low, 0.0), rim(p.high, p.wide, p.low, deep));
        for k in 0..o.len() - 1 {
            let (a, b, c, d) = (o[k], o[k + 1], i[k + 1], i[k]); let l = ((b.0 - a.0).powi(2) + (b.1 - a.1).powi(2)).sqrt();
            // the plate in courses that do not quite lie on each other
            for (j, (u0, u1)) in [(0.0, 0.30), (0.33, 0.62), (0.66, 0.98)].into_iter().enumerate() { let f = |u: f64, a: (f64, f64), d: (f64, f64)| (mix(a.0, d.0, u), mix(a.1, d.1, u)); let e = thick * (0.5 - 0.09 * j as f64) * q.r(0.8, 1.1); let (a1, b1, c1, d1) = (f(u0, a, d), f(u0, b, c), f(u1, b, c), f(u1, a, d)); for w in [-1.0, 1.0] { m.quad(g(x + e * w, a1), g(x + e * w, b1), g(x + e * w, c1), g(x + e * w, d1), K::XENOD) } m.quad(g(x - e, a1), g(x + e, a1), g(x + e, b1), g(x - e, b1), K::XENOD); m.quad(g(x - e, d1), g(x + e, d1), g(x + e, c1), g(x - e, c1), K::XENOD) }
            // the outer band: short slabs beside each other, none quite like the next, so that some always catch the sun
            let bits = (l / 0.8).ceil() as usize; for r in 0..bits { let c = |u: f64| (mix(a.0, b.0, u), mix(a.1, b.1, u)); let (h, w) = (c(r as f64 / bits as f64), c((r as f64 + 0.94) / bits as f64)); let (h, w) = (g(x, h), g(x, w)); let up = at(0., -(w.2 - h.2), w.1 - h.1); let up = up * if up.dot(at(0., h.1, h.2)) < 0.0 { -1.0 } else { 1.0 }; let up = (up.norm() + at(q.r(-0.16, 0.16), 0., 0.)).norm(); let lift = up * q.r(0.1, 0.42); m.beam(h + lift, w + lift, thick * q.r(0.8, 1.05), 0.5, up, if q.u() < 0.8 { K::XENOF } else { K::XENOG }); for _ in 0..(thick * 1.6) as usize { let e = q.r(-0.48, 0.48) * thick; let f = (r as f64 + q.u()) / bits as f64; let c = g(x + e, (mix(a.0, b.0, f), mix(a.1, b.1, f))) + up * q.r(0.35, 0.75); let z = v(q.r(0.15, 0.8), q.r(0.12, 0.5), q.r(0.15, 0.7)); let k = worn(q, 0.30, 0.35); m.block(&T::new(M::look(up, at(1.0, q.r(-0.8, 0.8), 0.0)), c), z, 0.0, k) } }
            // ridges from the rim inward, on both faces and over the rim
            let c0 = (l / 0.55).round().max(1.0) as usize; for f in [-1.0, 1.0] { let e = thick * 0.5 + 0.06; m.beam(g(x + e * f, a), g(x + e * f, b), 0.30, 0.24, v(1., 0., 0.), K::XENOG) } for r in 0..c0 { let u = (r as f64 + 0.5) / c0 as f64; let (h, w) = ((mix(a.0, b.0, u), mix(a.1, b.1, u)), (mix(d.0, c.0, u), mix(d.1, c.1, u))); let len = q.r(0.55, 1.0); let h2 = (mix(h.0, w.0, len), mix(h.1, w.1, len)); let e = thick * 0.5 + 0.10; let size = q.r(0.10, 0.20); if q.u() < 0.33 { let deep = q.r(0.04, 0.22); let f = if q.u() < 0.5 { 0.8 } else { -0.8 }; m.beam(g(x + e * f, h), g(x + e * f, (mix(h.0, w.0, deep), mix(h.1, w.1, deep))), q.r(0.12, 0.42), q.r(0.15, 0.6), v(1., 0., 0.), K::XENO) } for f in [-1.0, 1.0] { m.beam(g(x + e * f, h), g(x + e * f, h2), size, size * 1.2, v(1., 0., 0.), if q.u() < 0.35 { K::XENO } else { K::XENOD }) } m.beam(g(x - e * q.r(0.9, 1.5), h), g(x + e * q.r(0.9, 1.5), h), size * 1.1, size * 1.6, v(0., 0., 1.), if q.u() < 0.55 { K::XENOG } else { K::XENO }) }
        }
        // what stands in the opening: posts and slanting braces
        for _ in 0..14 { let y = q.r(-0.8, 0.8) * (p.wide - deep); let z = p.high - deep; let a = (y, p.low + q.r(0.0, 4.0)); let b = (y + q.r(-9.0, 9.0) * (q.u() < 0.4) as u8 as f64, z * q.r(0.7, 1.0)); m.beam(g(x + q.r(-0.5, 0.5), a), g(x + q.r(-0.5, 0.5), b), q.r(0.2, 0.6), q.r(0.15, 0.4), v(1., 0., 0.), if n % 2 == 0 { K::XENOD } else { K::XENO }) }
    }
}
pub fn grow(m: &mut Mesh, p: &Plan, rods: usize) -> Vec<V> {
    let mut q = R::new(p.seed, 1); let mut xs = vec![]; let mut x = -25.0; for i in 0..6 { xs.push(x); x += [11.5, 10.0, 5.0, 12.5, 16.0, 0.0][i] * q.r(0.92, 1.08) } for (i, x) in xs.iter().enumerate() { let room = [xs.get(i + 1).map(|n| n - x), i.checked_sub(1).map(|j| x - xs[j])].into_iter().flatten().fold(20.0, f64::min); comb(m, p, *x, i, room, &mut q) } let (x0, x1) = (xs[0], xs[5]);
    let sd = p.seed as u32; let thick_at = |y: f64, z: f64| noise(v(y / 7.5, z / 4.2, 3.0), sd) + 0.6 * noise(v(y / 2.6, z / 1.5, 9.0), sd); let some = |q: &mut R, k: f64| loop { let (y, z) = (q.r(-1.0, 1.0) * p.wide, q.r(p.low, p.high) * if q.u() < 0.56 { 1.0 } else { -0.92 }); if p.holds(y, z, k) { return (y, z) } };
    // from each frame's top a roof of rough plates falls back to the frame behind it, pitted and broken: seen from the side the teeth of a saw
    for (i, x) in xs.iter().enumerate() { let from = if i == 0 { x - 9.0 } else { xs[i - 1] + 0.8 }; for s in [-0.92, 1.0] { let o = rim(p.high, p.wide, p.low, 0.0); for k in 1..o.len() - 2 {
        let l = (o[k + 1].0 - o[k].0).hypot(o[k + 1].1 - o[k].1); let (nx, nl) = (((x - from) / 0.9).ceil() as usize, (l / 0.9).ceil() as usize); let skin = |u: f64, w: f64| { let g = 1.19 * mix(0.875, 1.0, w); at(mix(from, *x, w), mix(o[k].0, o[k + 1].0, u) * g, s * mix(o[k].1, o[k + 1].1, u) * g) }; let up = (skin(0.5, 0.5) - at(mix(from, *x, 0.5), 0., 0.)).norm();
        for a in 0..nx { for c in 0..nl { if q.u() < 0.10 { continue } for f in 0..3 { let e = skin((c as f64 + q.u()) / nl as f64, (a as f64 + q.u()) / nx as f64); let size = if f == 0 { v(q.r(0.7, 1.3), q.r(0.7, 1.3), q.r(0.2, 0.5)) } else { v(q.r(0.12, 0.5), q.r(0.12, 0.7), q.r(0.2, 0.9)) }; let lean = at(q.r(-0.45, 0.25), q.r(-0.3, 0.3), 0.0); let kind = if q.u() < 0.5 { K::XENOF } else { worn(&mut q, 0.3, 0.4) }; m.block(&T::new(M::look((up + lean).norm(), at(1.0, q.r(-0.4, 0.4), 0.1)), e + up * q.r(-0.4, 0.3)), size, 0.0, kind) } } }
    } } }
    // the skin of the head: ridges from frame to frame along its outline, broken here and there
    for s in [-1.0, 0.92] { let o = rim(p.high, p.wide, p.low, 0.4); for k in 1..o.len() - 2 { let l = ((o[k + 1].0 - o[k].0).powi(2) + (o[k + 1].1 - o[k].1).powi(2)).sqrt(); let n = (l / 0.42) as usize; for i in 0..n { let u = i as f64 / n as f64; let (y, z) = (mix(o[k].0, o[k + 1].0, u), -s * mix(o[k].1, o[k + 1].1, u)); for w in xs.windows(2) { if q.u() < 0.30 { continue } let d = q.r(0.0, 1.2); let g = 1.0 - d / p.high; let k = worn(&mut q, 0.10, 0.30); rod(m, at(w[0] - q.r(0.0, 1.5), y * g, z * g), at(w[1] + q.r(0.0, 1.5), y * g, z * g), 0.05 + 0.22 * q.u().powi(3), &mut q, k) } } } }
    // under those ridges the block's own faces, in facets with courses of fine ridges both ways; the flanks stay open in part, where the rods run in
    for s in [-1.0, 0.92] {
        let o = rim(p.high, p.wide, p.low, 1.1);
        for k in 0..o.len() - 1 { let flank = k == 0 || k == o.len() - 2; let l = ((o[k + 1].0 - o[k].0).powi(2) + (o[k + 1].1 - o[k].1).powi(2)).sqrt(); let n = (l / 4.5).ceil() as usize; for i in 0..n { for w in xs.windows(2) {
            if q.u() < if flank { 0.72 } else { 0.10 } { continue } let c = |u: f64| (mix(o[k].0, o[k + 1].0, u), -s * mix(o[k].1, o[k + 1].1, u)); let (a, b) = (c(i as f64 / n as f64), c((i + 1) as f64 / n as f64)); let sink = q.r(0.0, 0.9); let g = |x: f64, a: (f64, f64)| at(x, a.0 * (1.0 - sink / p.wide), a.1 * (1.0 - sink / p.high)); m.quad(g(w[0], a), g(w[1], a), g(w[1], b), g(w[0], b), K::XENOD);
            let up = at(0., a.0, a.1).norm(); let along = q.u() < 0.6; let rows = (if along { l / n as f64 } else { w[1] - w[0] } / 0.42) as usize;
            for r in 0..rows { let u = (r as f64 + 0.5) / rows as f64; let (f, h) = if along { let c = (mix(a.0, b.0, u), mix(a.1, b.1, u)); (g(w[0] + q.r(0.0, 0.8), c), g(w[1] - q.r(0.0, 0.8), c)) } else { (g(mix(w[0], w[1], u), a), g(mix(w[0], w[1], u), b)) }; let z = q.r(0.07, 0.17); let kind = worn(&mut q, 0.22, 0.33); m.beam(f + up * 0.05, h + up * 0.05, z, z * 1.5, if along { up } else { v(1., 0., 0.) }, kind) }
        } } }
    }
    // the rods: from a hair to a beam, the thin ones many; most run through the head, some lie loose further out
    let mut lines: Vec<(V, V)> = vec![];
    for i in 0..rods {
        let (y, z) = loop { let c = some(&mut q, 0.6); if thick_at(c.0, c.1) + 0.42 > q.u() * 0.9 { break c } };
        // some stand out into the dark middle, fewer and shorter the further
        let out = i % 16 == 3; let z = if out { z.signum() * (p.low + 1.0 - 7.5 * q.u().powf(2.6) - 0.8 * q.u()) } else { z }; let far = if out { 40.0 + (p.reach(y, z) - 40.0) * q.u().powf(1.4) } else { p.reach(y, z) }; let u = q.u(); let w = (0.020 / (1.0 - 0.991 * u.powf(1.25))).min(1.5); let end = |q: &mut R| far * if q.u() < 0.05 { q.r(0.95, 1.12) } else { 1.0 - 0.62 * q.u().powf(2.2) }; let (a, b) = match i % 10 { 0..=3 => (-end(&mut q), end(&mut q)), 4 | 5 => (-end(&mut q), x1 * q.r(0.0, 1.0)), 6 | 7 => (x0 * q.r(0.0, 1.0), end(&mut q)), _ => { let s = if q.u() < 0.5 { -1.0 } else { 1.0 }; let e = far * q.r(0.2, 0.95); let l = q.r(4.0, 40.0); (s * e - l * 0.5, s * e + l * 0.5) } };
        let loose = if i % 3 == 0 { 0.016 * far } else { 0.25 }; let bend = |q: &mut R| at(0.0, loose * q.n(), loose * 0.7 * q.n()); let (a, b) = (at(a, y, z) + bend(&mut q), at(b, y, z) + bend(&mut q)); let k = worn(&mut q, 0.10, 0.34); rod(m, a, b, w, &mut q, k); if w < 0.3 { lines.push((a, b)) }
    }
    // among them: ladders, dashed rows, slanting braces, zigzags
    // most of what crosses is within a hundred metres or so of the head
    let near = |q: &mut R| loop { let l = lines[q.i(lines.len())]; let u = q.u(); let c = l.0.mix(l.1, u); if c.0.abs() < 130.0 || q.u() < 0.12 { return (l, c) } };
    for _ in 0..rods / 45 { let (_, c) = near(&mut q); let d = if q.u() < 0.7 { at(0., 0., 1.) } else { at(0., 1., 0.) }; let (w, n, step) = (q.r(0.5, 2.4), 6 + q.i(26), q.r(0.45, 1.3)); for k in 0..n { let e = c + at(k as f64 * step, 0., 0.); m.tube(e, e + d * w, 0.025, 5, K::XENO) } let l = at(n as f64 * step, 0., 0.); for e in [V::default(), d * w] { m.tube(c + e, c + e + l, 0.04, 6, K::XENO) } }
    for _ in 0..rods / 30 { let (l, c) = near(&mut q); let n = 12 + q.i(50); let step = q.r(0.35, 0.9); let s = v(q.r(0.10, 0.30), q.r(0.06, 0.16), q.r(0.06, 0.16)); for k in 0..n { let x = c.0 + k as f64 * step; if x > l.1 .0 { break } m.block(&tt(at(x, c.1, c.2)), s, 0.0, K::XENO) } }
    for i in 0..rods / 9 { let (_, c) = near(&mut q); let d = at(q.r(-1.0, 1.0), q.r(-0.8, 0.8), q.r(-1.0, 1.0)).norm(); let l = q.r(1.5, 13.0); let e = c + d * l; if e.2.abs() < p.low { continue } m.tube(c, e, 0.045 + 0.10 * q.u().powi(2), 5, if i % 3 == 0 { K::XENOG } else { K::XENO }) }
    for _ in 0..rods / 90 { let (_, c) = near(&mut q); let (w, step) = (q.r(0.8, 2.6), q.r(0.8, 2.0)); let mut a = c; for k in 0..(5 + q.i(9)) { let b = c + at((k + 1) as f64 * step, 0., if k % 2 == 0 { w } else { 0.0 }); m.tube(a, b, 0.035, 5, K::XENO); a = b } }
    // groups that run a few degrees off the main line
    for _ in 0..rods / 100 {
        let (_, c) = near(&mut q); let d = at(1.0, q.r(-0.20, 0.20), q.r(-0.17, 0.17)).norm(); let (n, l, wide) = (5 + q.i(16), q.r(12.0, 60.0), q.r(0.4, 2.2));
        for _ in 0..n { let e = c + at(q.r(-6.0, 6.0), wide * q.n(), wide * q.n()); let l = l * q.r(0.4, 1.0); let (a, b) = (e - d * (l * 0.5), e + d * (l * 0.5)); if a.2.abs().max(b.2.abs()) > p.high * 1.05 || a.2.abs().min(b.2.abs()) < p.low * 0.6 { continue } let w = 0.025 + 0.22 * q.u().powi(4); let k = worn(&mut q, 0.10, 0.30); rod(m, a, b, w, &mut q, k) }
    }
    // thickets: places where broken lengths, braces, nets and small ladders crowd across the rods
    for _ in 0..rods / 26 {
        let (_, c) = near(&mut q); let size = q.r(2.5, 11.0); let lean = q.r(-1.2, 1.2); let mut last = c;
        for i in 0..30 + q.i(70) { let e = c + at(1.6 * q.n(), 0.7 * q.n(), 0.7 * q.n()) * (size * 0.5); if e.2.abs() > p.high { continue } let d = match i % 5 { 0 | 1 => at(q.r(-0.5, 0.5), lean.sin(), lean.cos()), 2 => q.ball(), 3 => at(1.0, q.r(-0.7, 0.7), q.r(-0.7, 0.7)), _ => (last - e) + at(0.01, 0., 0.) }.norm(); let l = if i % 5 == 4 { (last - e).len().min(size) } else { size * (0.10 + 0.55 * q.u().powi(2)) }; let k = worn(&mut q, 0.34, 0.40); m.tube(e, e + d * l, 0.022 + 0.085 * q.u().powi(2), 5, k); last = e }
        if q.u() < 0.45 { let (x, y) = (at(1.0, q.r(-0.3, 0.3), q.r(-0.3, 0.3)).norm(), at(q.r(-0.5, 0.5), q.r(-0.6, 0.6), 1.0).norm()); let (a, b, step) = (3 + q.i(9), 2 + q.i(6), q.r(0.5, 1.5)); for i in 0..=a { if q.u() < 0.85 { let e = c + x * (i as f64 * step); m.tube(e, e + y * (b as f64 * step * q.r(0.5, 1.1)), 0.035, 5, K::XENOG) } } for j in 0..=b { let e = c + y * (j as f64 * step); m.tube(e, e + x * (a as f64 * step * q.r(0.6, 1.1)), 0.040, 5, if j % 2 == 0 { K::XENOG } else { K::XENOD }) } }
    }
    // machines: dark, craggy, plated, with arms that hold on to the rods
    for _ in 0..46 {
        let side = if q.u() < 0.5 { -1.0 } else { 1.0 }; let (y, z) = some(&mut q, 4.0); let z = z.signum() * mix(p.low, z.abs(), q.u()); let mut c = at(side * (24.0 + 95.0 * q.u().powf(1.5)), y, z); let mut d = at(1.0, q.r(-0.5, 0.5), q.r(-0.5, 0.5)).norm(); let mut big = q.r(1.2, 3.4);
        for _ in 0..4 + q.i(6) {
            let (x, y) = frame(d); for i in 0..9 { let a = TAU * i as f64 / 9.0 + q.r(-0.2, 0.2); let o = x * a.cos() + y * a.sin(); let t = T::new(M::look((o + d * q.r(-0.4, 0.4)).norm(), d), c + o * (big * q.r(0.30, 0.52))); m.block(&t, v(big * q.r(0.5, 1.1), big * q.r(0.25, 0.5), big * q.r(0.08, 0.2)), big * 0.03, K::XENOD); if i % 3 == 0 { m.tube(t.ap(v(-big * 0.4, 0., big * 0.08)), t.ap(v(big * 0.4, 0., big * 0.10)), big * 0.03, 5, K::XENO) } }
            if q.u() < 0.6 { let o = q.ball(); let e = c + o * (big * q.r(0.9, 1.6)); let g = e + q.ball() * big; m.beam(c, e, big * 0.18, big * 0.12, d, K::XENOD); m.beam(e, g, big * 0.12, big * 0.08, d, K::XENOD); for k in [-0.3, 0.3] { m.beam(g, g + (g - e).norm() * (big * 0.4) + d * (big * k), big * 0.07, big * 0.05, o, K::XENOD) } }
            c += d * (big * 0.85); d = (d + q.ball() * 0.45).norm(); big *= q.r(0.75, 1.12)
        }
    }
    // clumps, thickest by the head and along the inner edges; chains and claws that keep the rods
    for _ in 0..rods / 60 { let side = if q.u() < 0.5 { -1.0 } else { 1.0 }; let x = side * (18.0 + 70.0 * q.u().powi(2)); let (y, _) = some(&mut q, 2.0); let z = (p.low + 16.0 * q.u().powi(2)) * if q.u() < 0.5 { -1.0 } else { 1.0 }; knot(m, at(x, y, z), q.r(0.7, 2.6), 14, &mut q) }
    for _ in 0..16 { let side = if q.u() < 0.5 { -1.0 } else { 1.0 }; let (y, z) = some(&mut q, 6.0); let up = at(0., q.r(-0.6, 0.6), if z > 0.0 { -1.0 } else { 1.0 }).norm(); let big = q.r(3.5, 9.0); let turn = q.r(1.0, 2.4); chain(m, at(side * q.r(35.0, 80.0), y, z * 0.8), v(side, 0., 0.), up, big, turn, 9 + q.i(8), &mut q) }
    // the heart: dark blocks and beams where the two halves are held together
    for _ in 0..150 { let c = at(q.r(x0 * 0.35, x1 * 0.85), q.r(-0.55, 0.55) * p.wide, q.r(-1.0, 1.0) * (p.low + 4.0)); let s = q.r(1.2, 5.0); m.block(&T::new(M::look(at(q.r(-0.4, 0.4), q.r(-0.3, 0.3), 1.0), at(1., q.r(-0.4, 0.4), 0.)), c), v(s, s * q.r(0.5, 1.2), s * q.r(0.4, 1.4)), s * 0.12, K::XENOD) }
    for _ in 0..90 { let a = at(q.r(x0 * 0.5, x1), q.r(-0.7, 0.7) * p.wide, -p.low - q.r(0.0, 6.0)); let b = a + at(q.r(-8.0, 8.0), q.r(-8.0, 8.0), 2.0 * p.low + q.r(4.0, 12.0)); m.beam(a, b, q.r(0.25, 1.1), q.r(0.2, 0.8), v(1., 0., 0.), if q.u() < 0.3 { K::XENO } else { K::XENOD }) } for _ in 0..40 { knot(m, at(q.r(x0 * 0.5, x1), q.r(-0.7, 0.7) * p.wide, q.r(-1.0, 1.0) * p.low), q.r(1.0, 3.2), 16, &mut q) }
    // the body in the gap: a dark many-sided spine through all the frames, and at its fore end the blunt bronze head with its slot
    {
        let off = |x: f64| -6.0 - 25.0 * step(8.0, 42.0, x); let prof = [(-34.0, 1.6), (-26.0, 4.2), (-8.0, 6.8), (6.0, 8.6), (18.0, 8.0), (30.0, 5.6), (40.0, 4.6)];
        for w in prof.windows(2) { let ((a, ra), (b, rb)) = (w[0], w[1]); for i in 0..9 {
            let (u, o) = (TAU * i as f64 / 9.0 + 0.2, TAU * (i + 1) as f64 / 9.0 + 0.2); let c = |x: f64, r: f64, u: f64| at(x, off(x) + r * 1.25 * u.cos(), r * 0.86 * u.sin()); m.quad(c(a, ra, u), c(a, ra, o), c(b, rb, o), c(b, rb, u), K::XENOD); let out = at(0., u.cos(), u.sin()); let (wide, k) = (q.r(0.25, 0.7), worn(&mut q, 0.15, 0.4)); m.beam(c(a, ra, u) + out * 0.1, c(b, rb, u) + out * 0.1, wide, 0.3, out, k);
            for _ in 0..7 { let f = q.u(); let e = mix(u, o, q.u()); let p = c(mix(a, b, f), mix(ra, rb, f), e); let z = v(q.r(0.8, 4.0), q.r(0.4, 1.8), q.r(0.2, 1.1)); let k = worn(&mut q, 0.05, 0.2); m.block(&T::new(M::look(at(0., e.cos(), e.sin()), at(1., 0., 0.)), p), z, 0.05, k) }
        } }
        let (xh, face) = ([40.0, 45.5, 51.0], [(4.6, 3.6), (5.2, 4.0), (4.7, 3.5)]); let c = |k: usize, i: usize| { let (y, z) = [(1.0, 0.55), (0.6, 1.0), (-0.6, 1.0), (-1.0, 0.55), (-1.0, -0.55), (-0.6, -1.0), (0.6, -1.0), (1.0, -0.55)][i % 8]; at(xh[k], off(xh[k]) + y * face[k].0, z * face[k].1) };
        for k in 0..2 { for i in 0..8 { m.quad(c(k, i), c(k, i + 1), c(k + 1, i + 1), c(k + 1, i), K::XENOF); m.beam(c(k, i), c(k + 1, i), 0.28, 0.28, at(0., 0., 1.), K::XENOG) } } for i in 0..8 { m.tri(at(xh[2], off(xh[2]), 0.), c(2, i), c(2, i + 1), None, K::XENO); m.beam(c(2, i), c(2, i + 1), 0.35, 0.3, at(1., 0., 0.), K::XENOG) }
        for s in [-1.0, 1.0] { m.block(&tt(at(47.0, off(47.0) + 4.8 * s, 0.2)), v(6.5, 0.9, 1.1), 0.05, K::VOID); for z in [-0.6, 1.0] { m.beam(at(43.4, off(43.4) + 5.35 * s, z), at(50.6, off(50.6) + 5.2 * s, z), 0.24, 0.2, at(0., s, 0.), K::XENOG) } } m.block(&tt(at(51.0, off(51.0), 0.2)), v(0.3, 6.0, 1.1), 0.0, K::VOID)
    }
    // the arm toward the visitor: a six-sided tunnel in short lengths
    let (a, d) = (at(6.0, -p.wide * 0.55, 1.5), at(-0.10, -1.0, 0.05).norm()); let n = 34; for i in 0..n { let t = T::new(M::look(d, at(0., 0., 1.)), a + d * (i as f64 * 1.5)); let r = 1.05 + 0.10 * q.u(); m.turned(&t, &[(r * 0.94, 0.02), (r, 0.12), (r, 1.36), (r * 0.94, 1.46)], 6, 0.0, TAU, 0.2, if i % 4 == 0 { K::XENO } else { K::XENOD }); for k in 0..6 { let e = round(TAU * k as f64 / 6.0) * (r * 1.02); m.tube(t.ap(e), t.ap(e + at(0., 0., 1.5)), 0.05, 5, K::XENO) } }
    // small warm lights in the dark
    (0..3).map(|_| { let c = at(q.r(x0 * 0.2, x1 * 0.7), -0.60 * p.wide + q.r(-3.0, 3.0), q.r(-0.7, 0.7) * p.low); m.block(&tt(c), v(0.8, 0.12, 0.5), 0.05, K::AMBER); c + at(0., -0.4, 0.) }).collect()
}
pub fn blip(o: &O) -> (Scene, Cam) {
    let j = J::read(&text("craft/blip-a.json")).unwrap(); let p = Plan { high: j.n("ours.high_m", 100.0) * 0.5, wide: j.n("ours.wide_m", 68.0) * 0.5, low: j.n("ours.gap_m", 24.0) * 0.5, long: j.n("ours.long_m", 900.0), seed: g(o, "seed", j.n("seed", 1.0)) as u64 };
    let (mut s, mut c) = if g(o, "with", 0.0) > 0.0 { let mut q = o.clone(); q.insert("yaw".into(), "90".into()); q.insert("pitch".into(), "90".into()); if !q.contains_key("wings") { q.insert("wings".into(), "76".into()); } super::mary::mary(&q) } else { (Scene::new(), cam(v(0., -1., 0.), V::default(), v(0., 0., 1.), 50.0)) }; s.stars = g(o, "stars", 0.0);
    // the Hail Mary stands at the middle when it is there; this ship lies behind it
    let b = v(g(o, "bx", 0.0), g(o, "by", if g(o, "with", 0.0) > 0.0 { 105.0 } else { 0.0 }), g(o, "bz", 0.0)); let mut m = Mesh::new(); let lamps = grow(&mut m, &p, g(o, "rods", j.n("ours.rods", 13000.0)) as usize); let i = s.mesh(m); s.put(i, T::at(b), 9); for l in lamps { s.lamp(b + l, 0.2, 1.2, 2300.0) }
    let (se, sa) = (g(o, "sunup", 25.0).to_radians(), g(o, "sunaz", 210.0).to_radians()); s.suns = vec![sun(v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin()), g(o, "au", 1.0))];
    let look = v(g(o, "lx", 0.0), g(o, "ly", 0.0), g(o, "lz", 0.0)); let (az, el) = (g(o, "az", 180.0).to_radians(), g(o, "el", 0.0).to_radians()); let lens = g(o, "lens", 50.0); let eye = if o.contains_key("ex") { v(g(o, "ex", 0.0), g(o, "ey", 0.0), g(o, "ez", 0.0)) } else { look + v(el.cos() * az.sin(), el.cos() * az.cos(), el.sin()) * (g(o, "wide", 400.0) * lens / 36.0) }; c.eye = eye; c.look = look; c.up = v(0., 0., 1.); c.lens = lens; (s, c)
}
