use super::{math::*, mats::K, mesh::Mesh, record::Rec};
#[derive(Clone)]
pub struct Hand {
    pub rail: K,
    pub grip: f64,
    pub gap: f64,
    pub hatch: f64,
    pub hull: K,
    pub skin: K,
    pub frame: K,
    pub looks: bool,
    pub join: String,
}
impl Hand {
    pub fn of(r: &Rec) -> Hand {
        Hand {
            rail: if r.sight > 0.5 { K::YELLOW } else { K::ALU },
            grip: 0.0175 * (r.height / 1.7).clamp(0.5, 1.4),
            gap: r.height * 0.42,
            hatch: (r.door.0.max(r.door.1 * 0.55) * 1.0).max(0.5),
            hull: match r.join.as_str() {
                "bolt" => K::WHITE,
                "weld" => K::HULL,
                "spun" => K::SILK,
                _ => K::SHELL,
            },
            skin: match r.join.as_str() {
                "bolt" => K::CLOTH,
                "weld" => K::WHITE,
                "spun" => K::SILK,
                _ => K::SHELL,
            },
            frame: match r.join.as_str() {
                "bolt" => K::ALU,
                "weld" => K::TITAN,
                "spun" => K::SILK,
                _ => K::SHELL,
            },
            looks: r.sight > 0.3,
            join: r.join.clone(),
        }
    }
}
pub fn rail(m: &mut Mesh, t: &T, a: V, b: V, out: V, h: &Hand) {
    let l = out.norm() * 0.07;
    let (p, q) = (t.ap(a + l), t.ap(b + l));
    let u = t.m.ap(out).norm();
    m.beam(p, q, h.grip * 2.0, h.grip * 1.1, u, h.rail);
    let d = (q - p).norm();
    for (e, s) in [(t.ap(a), 1.0), (t.ap(b), -1.0)] {
        let e = e + d * (0.03 * s);
        m.beam(e, e + u * 0.075, 0.035, 0.022, d, K::ALU);
        m.slab(&T::new(M::look(u, d), e + u * 0.006), v(0.10, 0.06, 0.012), K::ALU)
    }
}
pub fn port(m: &mut Mesh, t: &T, r: f64, h: &Hand, open: bool) {
    m.turned(
        t,
        &[(r * 1.12, -0.25), (r * 1.12, 0.0), (r * 1.06, 0.05), (r * 0.97, 0.05), (r * 0.95, -0.03), (r * 0.80, -0.06)],
        40,
        0.0,
        TAU,
        0.4,
        K::ALU,
    );
    m.torus(&T::new(t.m, t.ap(v(0., 0., 0.055))), r * 1.01, 0.012, 40, 6, K::RUBBER);
    for i in 0..16 {
        let a = TAU * (i as f64 + 0.5) / 16.0;
        let p = v(r * 1.09 * a.cos(), r * 1.09 * a.sin(), 0.02);
        m.rod(t.ap(p), t.ap(p + v(0., 0., 0.05)), 0.016, 6, K::STEEL)
    }
    if !open {
        m.turned(t, &[(r * 0.80, -0.06), (r * 0.72, -0.02), (r * 0.30, 0.02), (0.0, 0.03)], 32, 0.0, TAU, 0.5, h.hull);
        if h.looks {
            m.turned(&T::new(t.m, t.ap(v(r * 0.33, 0., 0.02))), &[(0.0, 0.012), (0.10, 0.012)], 20, 0.0, TAU, 0.5, K::DARK);
            m.torus(&T::new(t.m, t.ap(v(r * 0.33, 0., 0.02))), 0.115, 0.018, 20, 8, K::ALU)
        }
        m.torus(&T::new(t.m, t.ap(v(-r * 0.2, 0., 0.10))), r * 0.16, 0.014, 18, 6, K::STEEL);
        m.rod(t.ap(v(-r * 0.2, 0., 0.0)), t.ap(v(-r * 0.2, 0., 0.10)), 0.02, 8, K::STEEL);
        for k in 0..4 {
            let a = PI * 0.5 * k as f64 + 0.4;
            rail(
                m,
                t,
                v(r * 0.5 * a.cos(), r * 0.5 * a.sin(), 0.0),
                v(r * 0.5 * (a + 0.7).cos(), r * 0.5 * (a + 0.7).sin(), 0.0),
                v(0., 0., 1.),
                h,
            )
        }
    }
}
pub fn window(m: &mut Mesh, t: &T, r: f64, lid: f64) {
    m.turned(
        t,
        &[(r * 1.35, -0.12), (r * 1.35, 0.03), (r * 1.22, 0.06), (r * 1.02, 0.06), (r, 0.0), (r, -0.30)],
        32,
        0.0,
        TAU,
        0.35,
        K::ALU,
    );
    m.turned(&T::new(t.m, t.ap(v(0., 0., 0.01))), &[(r, 0.0), (0.0, 0.0)], 32, 0.0, TAU, 0.5, K::GLASS);
    m.turned(&T::new(t.m, t.ap(v(0., 0., -0.30))), &[(r * 1.0, 0.0), (0.0, 0.0)], 24, 0.0, TAU, 0.5, K::ROOM);
    m.slab(&T::new(t.m, t.ap(v(-r * 0.3, r * 0.2, -0.22))), v(r * 0.5, r * 0.3, 0.05), K::DARK);
    m.rod(t.ap(v(-r, -r * 0.45, -0.2)), t.ap(v(r, -r * 0.35, -0.2)), 0.02, 6, K::YELLOW);
    let hg = t.ap(v(0., r * 1.38, 0.05));
    let q = M::rot(t.m.0, lid);
    let lt = T::new(q.mul(&t.m), hg);
    m.turned(
        &T::new(lt.m, lt.ap(v(0., -r * 1.3, 0.03))),
        &[(0.0, 0.05), (r * 1.2, 0.05), (r * 1.28, 0.02), (r * 1.28, 0.0), (0.0, 0.0)],
        32,
        0.0,
        TAU,
        0.4,
        K::CLOTH,
    );
    m.rod(t.ap(v(-0.12, r * 1.38, 0.05)), t.ap(v(0.12, r * 1.38, 0.05)), 0.025, 8, K::STEEL)
}
pub fn bx(m: &mut Mesh, t: &T, s: V, r: &mut R, h: &Hand) {
    let k = match r.i(7) {
        0 | 1 => K::CLOTH,
        2 | 3 => K::WHITE,
        4 => K::ALU,
        5 => K::GOLD,
        _ => K::CLOTH,
    };
    m.block(t, s, 0.03 * s.0.min(1.0), k);
    let top = s.2 * 0.5;
    m.slab(&T::new(t.m, t.ap(v(0., 0., -top - 0.03))), v(s.0 * 1.08, s.1 * 1.08, 0.05), K::ALU);
    let g = v(s.0 * 0.2, s.1 * 0.36, top);
    rail(m, t, v(-g.0, g.1, g.2), g, v(0., 0., 1.), h);
    for i in 0..(1 + r.i(3)) {
        let x = -s.0 * 0.3 + i as f64 * 0.12;
        let a = t.ap(v(x, -s.1 * 0.5, -top * 0.4));
        let b = t.ap(v(x + 0.1, -s.1 * 0.5 - 0.14, -top - 0.05));
        m.sweep(&[a, a.mix(b, 0.4) + t.m.1 * -0.08, b], 0.016, 6, K::DARK)
    }
    if r.u() < 0.3 {
        m.turned(
            &T::new(t.m, t.ap(v(-s.0 * 0.2, -s.1 * 0.15, top))),
            &[(s.0 * 0.14, 0.0), (s.0 * 0.14, 0.10), (0.0, 0.13)],
            14,
            0.0,
            TAU,
            0.4,
            K::WHITE,
        )
    }
}
pub struct Mod {
    pub r: f64,
    pub len: f64,
    pub windows: usize,
    pub boxes: usize,
    pub ends: [bool; 2],
    pub sides: Vec<(f64, f64)>,
}
include!("modules.rs");
include!("attachments.rs");
include!("../ships/spacecraft.rs");
