use super::{kit::*, math::*, mats::K, mesh::Mesh, need::*};
pub fn panels(m: &mut Mesh, g: &G, t: &T, area: f64, wide: f64) -> f64 {
    let len = area / wide;
    let n = (len / wide / 0.75).ceil().max(1.0) as usize;
    let l = len / n as f64;
    let y0 = wide * 0.55 + 0.3;
    m.rod(t.p, t.ap(Z * (y0 * 0.45)), 0.035 + wide * 0.012, 14, K::ALU);
    for s in [-1.0, 1.0] {
        bar(m, g, t.ap(Z * (y0 * 0.45)), t.ap(v(s * wide * 0.36, 0., y0)), 0.02 + wide * 0.006, K::ALU)
    }
    for i in 0..n {
        let c = t.ap(Z * (y0 + l * (i as f64 + 0.5) + 0.05 * i as f64));
        let q = T::new(t.m, c);
        m.slab(&q, v(wide, 0.022, l), K::KAPTON);
        m.slab(&T::new(t.m, c + t.m.1 * 0.013), v(wide * 0.985, 0.004, l * 0.985), K::CELL);
        if i > 0 {
            for s in [-0.3, 0.3] {
                m.block(
                    &T::new(t.m, t.ap(v(s * wide, 0., y0 + l * i as f64 + 0.05 * i as f64 - 0.025))),
                    v(0.10, 0.05, 0.10),
                    0.01,
                    K::ALU,
                )
            }
        }
        if g.sees(0.02) {
            for s in [-0.33, 0.0, 0.33] {
                m.slab(&T::new(t.m, c - t.m.1 * 0.014 + t.m.0 * (s * wide)), v(0.03, 0.008, l * 0.96), K::ALU)
            }
        }
    }
    y0 + len
}
pub fn wrapped(m: &mut Mesh, g: &G, t: &T, s: V, k: K, seed: u64) {
    let h = s * 0.5;
    let cell = 0.22 * s.max().min(3.0);
    let e = 0.012 * s.max().min(3.0);
    for ax in 0..3 {
        let (u, w) = ((ax + 1) % 3, (ax + 2) % 3);
        let (nu, nw) = if g.sees(e) {
            (((s.at(u) / cell).ceil() as usize).clamp(2, 14), ((s.at(w) / cell).ceil() as usize).clamp(2, 14))
        } else {
            (1, 1)
        };
        for sg in [-1.0, 1.0] {
            let p = |i: usize, j: usize| {
                let mut c = [0.0; 3];
                let edge = i == 0 || j == 0 || i == nu || j == nw;
                let q = hash2(seed * 6 + ax as u64 * 2 + (sg > 0.0) as u64, (i * 64 + j) as u64);
                let off = if edge { 0.0 } else { e * (0.3 + 1.6 * unit(q)) };
                c[ax] = sg * (h.at(ax) + off);
                c[u] = -h.at(u) + s.at(u) * i as f64 / nu as f64;
                c[w] = -h.at(w) + s.at(w) * j as f64 / nw as f64;
                t.ap(v(c[0], c[1], c[2]))
            };
            for i in 0..nu {
                for j in 0..nw {
                    let mut q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
                    if sg < 0.0 {
                        q.reverse()
                    }
                    m.tri(q[0], q[1], q[2], None, k);
                    m.tri(q[0], q[2], q[3], None, k)
                }
            }
        }
    }
}
fn jet(m: &mut Mesh, p: V, d: V, r: f64) {
    let t = turn(d, frame(d.norm()).0, p);
    m.turned(
        &t,
        &[
            (r * 0.3, -r),
            (r * 0.25, 0.0),
            (r * 0.6, r * 0.8),
            (r, r * 2.4),
            (r * 0.94, r * 2.4),
            (r * 0.5, r * 0.8),
            (0.0, r * 0.1),
        ],
        20,
        0.0,
        TAU,
        0.8,
        K::DARK,
    )
}
pub fn eye(m: &mut Mesh, t: &T, r: f64, l: f64, k: K) {
    let s = 32;
    m.turned(
        t,
        &[
            (r, 0.0),
            (r * 1.02, l * 0.1),
            (r * 1.02, l * 0.9),
            (r * 1.06, l * 0.9),
            (r * 1.06, l),
            (r * 0.96, l),
            (r * 0.94, l * 0.12),
        ],
        s,
        0.0,
        TAU,
        0.3,
        k,
    );
    m.turned(
        &T::new(t.m, t.ap(Z * (l * 0.12))),
        &[(r * 0.94, 0.0), (r * 0.6, 0.02 * r), (0.0, 0.03 * r)],
        s,
        0.0,
        TAU,
        0.4,
        K::VELVET,
    );
    m.turned(
        &T::new(t.m, t.ap(Z * (l * 0.3))),
        &[(r * 0.6, 0.0), (r * 0.3, 0.06 * r), (0.0, 0.08 * r)],
        s,
        0.0,
        TAU,
        1.0,
        K::GLASS,
    )
}

fn mast(m: &mut Mesh, g: &G, a: V, d: V, len: f64, sense: bool) {
    let d = d.norm();
    let e = a + d * len;
    m.rod(a, a + d * (len * 0.03 + 0.15), 0.16, 20, K::WHITE);
    let w = 0.16;
    let fr = frame(d);
    let n = (len / 0.32) as usize;
    let c = |i: usize, j: usize| {
        a + d * (len * j as f64 / n as f64)
            + (fr.0 * (TAU * i as f64 / 3.0).cos() + fr.1 * (TAU * i as f64 / 3.0).sin()) * w * 0.6
    };
    if g.sees(0.008) {
        for i in 0..3 {
            m.rod(c(i, 0), c(i, n), 0.007, 6, K::WHITE);
            for j in 0..=n {
                m.tube(c(i, j), c(i + 1, j), 0.005, 5, K::WHITE);
                if j < n {
                    m.tube(c(i, j), c(i + 1, j + 1), 0.002, 4, K::STEEL)
                }
            }
        }
    } else {
        m.rod(a, e, 0.05, 6, K::WHITE)
    }
    if sense {
        for u in [0.55, 1.0] {
            wrapped(m, g, &T::new(M::look(d, fr.0), a + d * (len * u)), v(0.18, 0.18, 0.22), K::FOIL, 3)
        }
    }
}
fn decay(m: &mut Mesh, a: V, d: V, n: usize) {
    let d = d.norm();
    let f = frame(d);
    m.rod(a, a + d * 1.1, 0.04, 10, K::ALU);
    for i in 0..n {
        let c = a + d * (1.1 + 0.68 * i as f64);
        m.rod(c, c + d * 0.60, 0.14, 22, K::DARK);
        for j in 0..6 {
            let q = TAU * j as f64 / 6.0;
            let o = f.0 * q.cos() + f.1 * q.sin();
            m.slab(&T::new(M::look(d, o), c + d * 0.30 + o * 0.23), v(0.20, 0.006, 0.56), K::HOTRAD)
        }
    }
}
pub fn veil(m: &mut Mesh, _g: &G, t: &T, l: f64, w: f64, n: usize, gap: f64, seed: u64) {
    let ring = |k: f64| -> Vec<(f64, f64)> {
        [(-0.5, 0.0), (-0.36, 0.42), (0.0, 0.5), (0.36, 0.42), (0.5, 0.0), (0.36, -0.42), (0.0, -0.5), (-0.36, -0.42)]
            .iter()
            .map(|p| (p.0 * l * k, p.1 * w * k))
            .collect()
    };
    for i in 0..n {
        let u = i as f64 / (n.max(2) - 1) as f64;
        let o = ring(1.0 - 0.07 * u);
        let rise = |q: f64| gap * i as f64 * (0.35 + 1.0 * q);
        let kk = if i == 0 { K::SHADE } else { K::FOIL };
        let e = o.len();
        let div = 12;
        let rad = 9;
        for j in 0..e {
            let (a, b) = (o[j], o[(j + 1) % e]);
            for s in 0..div {
                for rj in 0..rad {
                    let g2 = |s: usize, r: usize| {
                        let sf = s as f64 / div as f64;
                        let rf = r as f64 / rad as f64;
                        let edge = (mix(a.0, b.0, sf), mix(a.1, b.1, sf));
                        let bow = 1.0 - 0.10 * 4.0 * sf * (1.0 - sf) * rf;
                        let (x, y) = (edge.0 * rf * bow, edge.1 * rf * bow);
                        let wr = 0.010
                            * w
                            * 0.3
                            * rf
                            * (noise(v(x * 0.9 / w * 8.0, y * 5.0 / w * 8.0, i as f64 * 3.0 + seed as f64), 7))
                            * (4.0 * sf * (1.0 - sf));
                        t.ap(v(x, y, rise(rf) + wr))
                    };
                    let (p, q, r, z) = (g2(s, rj), g2(s, rj + 1), g2(s + 1, rj + 1), g2(s + 1, rj));
                    for (f, k) in [(false, if i == 0 { K::FOIL } else { K::KAPTON }), (true, kk)] {
                        let k = if i == n - 1 && !f { K::FOIL } else { k };
                        let o = if f { t.m.2 * -0.003 } else { V::default() };
                        if f {
                            m.quad(z + o, r + o, q + o, p + o, k)
                        } else {
                            m.quad(p, q, r, z, k)
                        }
                    }
                }
            }
        }
    }
    for (i, a) in [(0, 1.0), (4, 1.0)] {
        let o = ring(1.0)[i];
        m.rod(t.ap(v(0., 0., -0.25)), t.ap(v(o.0 * a, 0., 0.25)), 0.09, 12, K::ALU)
    }
    for i in [1usize, 3, 5, 7] {
        let o = ring(1.0)[i];
        m.rod(t.ap(v(o.0 * 0.2, 0., -0.2)), t.ap(v(o.0, o.1, 0.0)), 0.05, 10, K::ALU)
    }
}
pub fn petals(m: &mut Mesh, _g: &G, t: &T, r: f64, mid: f64, n: usize) {
    let r0 = r * mid;
    let half = |u: f64| (-(u / 0.52).powi(6)).exp() * (1.0 - u).max(0.0).powf(0.15);
    m.turned(t, &[(0.0, -0.05), (r0, -0.05), (r0, 0.05), (0.0, 0.05)], 96, 0.0, TAU, 0.2, K::DARK);
    for i in 0..n * 2 {
        let a = TAU * i as f64 / (2 * n) as f64;
        m.rod(t.ap(Z * -0.35), t.ap(polar(r0 * 0.97, a, -0.12)), 0.03, 8, K::ALU)
    }
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        let s = 26;
        let p = |j: usize, e: f64, z: f64| {
            let u = j as f64 / s as f64;
            let rr = mix(r0, r, u);
            let w = PI / n as f64 * half(u) * 0.985 + 0.0008;
            t.ap(polar(rr, a + w * e, z))
        };
        for j in 0..s {
            for (z, f) in [(0.012, false), (-0.012, true)] {
                let q = [p(j, -1.0, z), p(j + 1, -1.0, z), p(j + 1, 1.0, z), p(j, 1.0, z)];
                let k = if f { K::KAPTON } else { K::DARK };
                if f {
                    m.quad(q[3], q[2], q[1], q[0], k)
                } else {
                    m.quad(q[0], q[1], q[2], q[3], k)
                }
            }
            for e in [-1.0, 1.0] {
                m.beam(p(j, e, 0.), p(j + 1, e, 0.), 0.03, 0.03, t.m.2, K::DARK)
            }
        }
        for e in [-0.4, 0.4] {
            m.rod(p(0, e, -0.05), p(17, e, -0.05), 0.02, 6, K::ALU)
        }
        m.rod(p(0, 0.0, -0.05), p(s, 0.0, -0.03), 0.022, 6, K::ALU)
    }
}
include!("craft.rs");
include!("../optics/space_optics.rs");
