use super::{ground::Pose, kit::*, math::*, mats::K, mesh::Mesh, need::*};
#[derive(Clone, Copy)]
pub struct Stuff {
    pub main: K,
    pub trim: K,
    pub line: K,
    pub shine: K,
}
pub fn stuff(r: &Rec) -> Stuff {
    match (r.people.as_str(), r.step.as_str()) {
        ("cold-spinner", "stone") => Stuff { main: K::ICE, trim: K::SILK, line: K::SILK, shine: K::SILVERED },
        ("cold-spinner", _) => Stuff { main: K::SILK, trim: K::DARK, line: K::SILK, shine: K::GILDED },
        ("toll", _) => Stuff { main: K::SPUNROCK, trim: K::MARBLE, line: K::BRONZE, shine: K::SPECULUM },
        ("weft", _) | ("glim", _) => Stuff { main: K::SHELL, trim: K::SILK, line: K::BRONZE, shine: K::BRASS },
        ("fogward", _) => Stuff { main: K::LIME, trim: K::OAK, line: K::DEAL, shine: K::BRASS },
        ("loam", _) => Stuff { main: K::SINTER, trim: K::HIDE, line: K::DEAL, shine: K::BRONZE },
        ("thrum", _) => Stuff { main: K::SILK, trim: K::TITAN, line: K::STEEL, shine: K::GILDED },
        ("umbrel", _) => Stuff { main: K::LIME, trim: K::BRONZE, line: K::DEAL, shine: K::SPECULUM },
        _ => Stuff { main: K::CONC, trim: K::ALU, line: K::STEEL, shine: K::BARE },
    }
}
fn rest(m: &mut Mesh, g: &G, r: &Rec, c: V, s: &Stuff) {
    let h = r.body.height;
    let sg = 40;
    if r.body.radial {
        m.turned(
            &T::at(c),
            &[(h * 1.1, 0.0), (h * 1.1, h * 0.16), (h * 0.9, h * 0.22), (h * 0.6, h * 0.08), (0.0, h * 0.05)],
            sg,
            0.0,
            TAU,
            0.8,
            s.main,
        );
        for i in 0..8 {
            let a = TAU * i as f64 / 8.0;
            let p = c + polar(h * 1.05, a, 0.1 * h);
            m.rod(p, p + polar(h * 0.12, a, h * 0.45), h * 0.045, 10, s.trim);
            m.ball(&T::at(p + polar(h * 0.12, a, h * 0.45)), h * 0.07, 12, s.trim)
        }
    } else {
        m.block(&T::at(c + Z * (h * 0.14)), v(h * 1.2, h * 0.6, h * 0.28), h * 0.05, s.main)
    }
    let _ = g;
}
pub fn pit(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, q: &Pose) {
    let s = stuff(r);
    let rr = p.d * 0.5;
    let sg = g.seg(rr).max(48);
    let wall = rr * 0.10 + 0.15;
    let mut w = R::new(r.seed, 21);
    let hi = rr * w.r(0.36, 0.80);
    let slope = w.r(0.45, 0.85);
    let wide = w.r(2.4, 4.6);
    let scal = if w.u() < 0.4 { 0.0 } else { w.r(0.03, 0.10) };
    let lobes = (5 + w.i(9)) as f64;
    let heat = r.sig == Sig::Heat;
    let f = p.f.min(p.d * 0.62).max(p.d * 0.42);
    let sag = rr * rr / (4.0 * f);
    let bowl: Vec<(f64, f64)> = (0..=18)
        .map(|i| {
            let x = rr * (1.0 - i as f64 / 18.0);
            (x, x * x / (4.0 * f) + 0.3)
        })
        .collect();
    m.turned(&T::ONE, &bowl, sg, 0.0, TAU, 1.0, if heat { s.shine } else { s.trim });
    let n = 3 + w.i(4);
    for i in 0..n {
        let u = i as f64 / (n - 1) as f64;
        let a = rr + wall * (0.4 + wide * u);
        let z = sag + 0.3 + hi * (1.0 - slope * u);
        let from = m.t.len();
        m.turned(
            &T::ONE,
            &[
                (a + wall * 1.1, -0.4),
                (a + wall * 0.8, z * 0.92),
                (a + wall * 0.4, z),
                (a, z * 0.96),
                (a - wall * 0.15, if i == 0 { sag + 0.25 } else { z * 0.5 }),
            ],
            sg,
            0.0,
            TAU,
            0.7,
            s.main,
        );
        if scal > 0.0 {
            for t in m.t[from..].iter_mut() {
                for c in 0..3 {
                    let q = &mut t.p[c];
                    let a = (q[1] as f64).atan2(q[0] as f64);
                    let ph = a * lobes + i as f64 * PI * (n % 2) as f64;
                    let w = scal * rr * step(0.2 * z, z, q[2] as f64);
                    let r0 = (q[0] as f64).hypot(q[1] as f64);
                    q[2] += (w * ph.cos()) as f32;
                    let m = &mut t.n[c];
                    let e = v(m[0] as f64, m[1] as f64, m[2] as f64);
                    let g = e - v(-a.sin(), a.cos(), 0.) * (-w * lobes * ph.sin() / r0 * e.2);
                    let g = g.norm();
                    *m = [g.0 as f32, g.1 as f32, g.2 as f32]
                }
            }
        }
    }
    let c = Z * (f + 0.3);
    let feet = if r.body.radial { 3 + w.i(3) } else { 2 };
    let rim = rr + wall * 1.2;
    for i in 0..feet {
        let a = q.az + TAU * i as f64 / feet as f64;
        let foot = polar(rim + wall * 3.0, a, 0.0);
        let top = c + polar(p.d * 0.05, a, 0.);
        let mid = foot.mix(top, 0.45) + Z * (f * 0.42);
        let k = 14;
        let pt = |j: usize| {
            let u = j as f64 / k as f64;
            (foot * ((1.0 - u) * (1.0 - u))) + mid * (2.0 * u * (1.0 - u)) + top * (u * u)
        };
        for j in 0..k {
            let w = mix(0.055, 0.020, j as f64 / k as f64) * p.d.max(1.5);
            m.cone(pt(j), pt(j + 1), w, w * 0.96, 16, false, s.trim);
            if j % 3 == 2 {
                m.ball(&T::at(pt(j + 1)), w * 1.25, 14, s.trim)
            }
        }
    }
    m.turned(
        &T::at(c - Z * (p.d * 0.05)),
        &[(0.0, 0.0), (p.d * 0.06, 0.012 * p.d), (p.d * 0.085, p.d * 0.05), (p.d * 0.06, p.d * 0.09), (0.0, p.d * 0.10)],
        28,
        0.0,
        TAU,
        0.9,
        if heat { K::DARK } else { s.shine },
    );
    let h = r.body.height;
    let seat = polar(rim + wall * 3.4 + h * 1.4, q.az + PI, 0.);
    rest(m, g, r, seat, &s);
    if g.sees(0.02) {
        m.sweep(
            &[c + polar(p.d * 0.06, q.az + PI, 0.), c + polar(p.d * 0.3, q.az + PI, p.d * 0.06), seat + Z * (h * 0.9)],
            0.02 * p.d.max(1.0),
            10,
            s.line,
        )
    }
}
pub fn wall(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, q: &Pose) {
    let s = stuff(r);
    let rad = p.d * 0.62;
    let hi = p.d * 0.21;
    let span = 1.62;
    let (na, nz) = (g.seg(rad).max(60), 16);
    let back = q.az;
    let thick = |u: f64| 0.35 + 0.9 * (1.0 - u) + p.d * 0.004;
    let f = |i: usize, j: usize, o: bool| {
        let a = PI * 0.5 - back + PI + span * (i as f64 / na as f64 - 0.5);
        let u = j as f64 / nz as f64;
        let end = 1.0 - 0.45 * step(0.55, 1.0, (2.0 * i as f64 / na as f64 - 1.0).abs());
        let z = hi * u * end;
        let lean = (rad * rad - (z - hi * 0.32).powi(2)).sqrt();
        polar(if o { lean + thick(u) } else { lean }, a, z)
    };
    for i in 0..na {
        for j in 0..nz {
            m.quad(f(i + 1, j, false), f(i, j, false), f(i, j + 1, false), f(i + 1, j + 1, false), s.trim);
            m.quad(f(i, j, true), f(i + 1, j, true), f(i + 1, j + 1, true), f(i, j + 1, true), s.main)
        }
        m.quad(f(i, nz, false), f(i, nz, true), f(i + 1, nz, true), f(i + 1, nz, false), s.main)
    }
    for i in [0, na] {
        for j in 0..nz {
            let e = [f(i, j, false), f(i, j + 1, false), f(i, j + 1, true), f(i, j, true)];
            if i == 0 {
                m.quad(e[0], e[3], e[2], e[1], s.main)
            } else {
                m.quad(e[0], e[1], e[2], e[3], s.main)
            }
        }
    }
    let nb = 9;
    for i in 0..nb {
        let a = PI * 0.5 - back + PI + span * ((i as f64 + 0.5) / nb as f64 - 0.5) * 0.98;
        let o = polar(rad + thick(0.0) * 1.0, a, 0.);
        let d = polar(1.0, a, 0.);
        let k = p.d * 0.05;
        let t = T::new(M(d, v(-d.1, d.0, 0.), Z), o);
        prism(
            m,
            &t,
            &[(-0.2, -0.45), (k, -0.3), (k, 0.3), (-0.2, 0.45)],
            -0.3,
            &|x, _| hi * 0.86 * (1.0 - (x / k).max(0.0) * 0.8),
            s.main,
        )
    }
    let h = r.body.height;
    let posts = 7;
    for i in 0..posts {
        let a = PI * 0.5 - back + PI + span * 0.62 * ((i as f64 + 0.5) / posts as f64 - 0.5);
        let c = polar(rad * 0.5, a, 0.);
        m.turned(
            &T::at(c),
            &[
                (h * 0.75, -0.2),
                (h * 0.7, h * 0.15),
                (h * 0.18, h * 0.3),
                (h * 0.12, hi * 0.32 - h * 0.35),
                (h * 0.40, hi * 0.32),
                (h * 0.36, hi * 0.32 + 0.02),
                (0.0, hi * 0.32 - h * 0.12),
            ],
            24,
            0.0,
            TAU,
            0.7,
            if i == posts / 2 { s.shine } else { s.main },
        );
        if i % 2 == 0 {
            rest(m, g, r, polar(rad * 0.5 - h * 2.4, a, 0.), &s)
        }
    }
    let n = 60;
    for i in 0..n {
        let e = |i: usize| polar(rad * 0.5 - h * 4.3, PI * 0.5 - back + PI + span * 0.72 * (i as f64 / n as f64 - 0.5), 0.12);
        m.beam(e(i), e(i + 1), h * 0.3, 0.3, Z, s.main)
    }
}
include!("dishes/horn_array.rs");
include!("dishes/trough.rs");
include!("flight/kite.rs");
include!("dishes/electrodes.rs");
include!("dishes/basin.rs");
