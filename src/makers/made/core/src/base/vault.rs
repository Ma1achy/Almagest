use super::{
    globe::*,
    hollow::*,
    homes::*,
    land::*,
    math::*,
    mats::*,
    mesh::*,
    parts::*,
    record::*,
    scenes::{cam, g, sun, O},
    trace::*,
    wheel,
};
pub struct Vault {
    pub wide: f64,
    pub high: f64,
    pub roof: f64,
    pub pit: f64,
    pub long: f64,
    pub px: f64,
    pub valley: Valley,
}
impl Vault {
    pub fn of(r: &Rec) -> Vault {
        let wide = r.raw.n("shape.wide", 215.0);
        let (us, ag) = wheel::uses(r);
        let mut valley =
            Valley::new(Shape::Deck { w: wide }, wide * 0.90, r.length, r.raw.n("shape.steps", 3.0) as usize, us, ag, r.seed);
        valley.floors = (2, 4);
        Vault {
            wide,
            high: r.raw.n("shape.high", 185.0),
            roof: r.raw.n("shape.roof", 48.0),
            pit: r.raw.n("shape.pit", 62.0),
            long: r.length,
            px: r.length * 0.42,
            valley,
        }
    }
    pub fn top(&self) -> f64 {
        self.high + self.roof
    }
}
fn ground(w: &Vault, x: f64, y: f64) -> f64 {
    let d = ((x - w.px).powi(2) + y * y).sqrt();
    let base = w.top()
        + 5.0 * fbm(v(x / 700.0, y / 700.0, 0.), 5, 0.5, 0.0, 3)
        + craters(x + 900.0, y + 300.0, 900.0, 6.0, 5, 0.30) * step(w.pit * 1.5, w.pit * 6.0, d)
        + 0.25 * fbm(v(x / 6.0, y / 6.0, 0.), 4, 0.6, 0.0, 5);
    base - 9.0 * step(w.pit * 2.6, w.pit * 0.9, d)
}
include!("cave.rs");
fn furnish(s: &mut Scene, r: &Rec, w: &Vault, night: bool) -> Vec<V> {
    let lamps = w.valley.furnish(s, &T::ONE, r, 1.0);
    let mut m = Mesh::new();
    let mut q = R::new(r.seed, 8);
    let h = Hand::of(r);
    for i in 0..9 {
        let x = w.px + (i as f64 - 4.0) * 74.0 + q.n() * 12.0;
        let y = if i % 2 == 0 { 1.0 } else { -1.0 } * q.r(70.0, 100.0);
        if ((x - w.valley.eye.0).powi(2) + (y - w.valley.eye.1).powi(2)).sqrt() < 26.0 {
            continue;
        }
        let z0 = (w.valley.floor.high)(x, y);
        let hh = q.r(38.0, 88.0);
        let rr = q.r(4.2, 6.5);
        let c = v(x, y, z0 - 2.0);
        let k = [K::LIME, K::OCHRE, K::ROSE][i % 3];
        let t = T::at(c);
        let nf = (hh / 3.6) as usize;
        for f in 0..nf {
            let z = 3.6 * f as f64;
            let bulge = rr * (1.0 + 0.035 * (f as f64 * 0.5 + i as f64).sin()) * (1.0 - 0.18 * f as f64 / nf as f64);
            m.turned(&t, &[(bulge, z), (bulge, z + 3.3)], 28, 0.0, TAU, 0.3, k);
            m.turned(
                &t,
                &[(bulge, z + 3.3), (bulge + 0.9, z + 3.35), (bulge + 0.9, z + 3.55), (bulge, z + 3.6)],
                28,
                0.0,
                TAU,
                0.3,
                K::TIMBER,
            );
            for u in 0..9 {
                if q.u() < 0.35 {
                    continue;
                }
                let a = TAU * (u as f64 + 0.3 * f as f64) / 9.0;
                let d = v(a.cos(), a.sin(), 0.);
                let t = T::new(M(v(-d.1, d.0, 0.), v(0., 0., 1.), d), c + d * (bulge + 0.02) + v(0., 0., z + 1.7));
                m.slab(&t, v(1.3, 1.7, 0.12), K::TIMBER);
                m.slab(
                    &T::new(t.m, t.ap(v(0., 0., 0.05))),
                    v(1.1, 1.5, 0.06),
                    if night && q.u() < 0.5 { K::HEARTH } else { K::DARK },
                )
            }
            if q.u() < 0.5 {
                let bush = tuft(f as u64, 40, 0.5, 0.8, K::LEAF);
                for u in 0..7 {
                    let a = u as f64 * 0.9 + f as f64;
                    m.add(&bush, &T::at(c + v(a.cos(), a.sin(), 0.) * (bulge + 0.6) + v(0., 0., z + 3.55)))
                }
            }
        }
        m.turned(
            &t,
            &[(rr * 1.25, nf as f64 * 3.6), (rr * 0.7, nf as f64 * 3.6 + 3.0), (0.0, nf as f64 * 3.6 + 4.2)],
            28,
            0.0,
            TAU,
            0.4,
            [K::COPPER, K::ROOF, K::PANE][i % 3],
        )
    }
    let lx = w.px + w.pit * 0.78;
    m.truss(v(lx, 0., 0.0), v(lx, 0., w.high + w.roof * 0.5), 7.0, 32, 0.34, v(0., 1., 0.), K::WHITE);
    m.block(&T::at(v(lx - 4.0, 0., w.high * 0.42)), v(4.0, 5.0, 3.4), 0.3, K::COPPER);
    m.slab(&T::at(v(lx - 6.05, 0., w.high * 0.42 + 0.3)), v(0.05, 4.2, 1.8), K::GLASS);
    let _ = h;
    s.place(m, T::ONE);
    lamps
}
include!("vault_roof.rs");
pub fn lander(m: &mut Mesh, t: &T, h: &Hand) {
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
    m.turned(&T::new(t.m, p(0., 0., 3.0)), &[(1.0, 0.0), (3.8, 0.5), (3.8, 4.4), (3.0, 5.0)], 8, 0.0, TAU, 0.1, K::GOLD);
    m.turned(
        &T::new(t.m, p(0., 0., 8.0)),
        &[(3.2, 0.0), (3.4, 0.6), (3.4, 5.4), (2.0, 7.4), (1.0, 7.8)],
        40,
        0.0,
        TAU,
        0.4,
        K::WHITE,
    );
    port(m, &T::new(t.m, p(0., 0., 15.9)), 0.95, h, false);
    m.turned(&T::new(t.m, p(0., 0., 0.9)), &[(1.5, 0.0), (1.1, 1.2), (0.5, 2.4)], 32, 0.0, TAU, 0.8, K::DARK);
    for i in 0..4 {
        let a = PI * 0.25 + PI * 0.5 * i as f64;
        let (c, s) = (a.cos(), a.sin());
        let f = p(7.6 * c, 7.6 * s, 0.25);
        m.rod(p(3.6 * c, 3.6 * s, 6.6), f, 0.20, 10, K::ALU);
        for w in [-0.35, 0.35] {
            m.rod(p(3.7 * (a + w).cos(), 3.7 * (a + w).sin(), 3.6), f + t.m.2 * 1.6, 0.12, 8, K::ALU)
        }
        m.turned(&T::new(t.m, f), &[(1.2, 0.25), (1.0, -0.15), (0.0, -0.2)], 24, 0.0, TAU, 0.5, K::ALU);
        m.turned(
            &T::new(t.m, p(2.4 * c, 2.4 * s, 7.6)),
            &[(0.0, 0.0), (0.95, 0.5), (0.95, 2.6), (0.0, 3.1)],
            20,
            0.0,
            TAU,
            0.8,
            K::FOIL,
        )
    }
    for a in [-0.5, 0.0, 0.5f64] {
        let d = v(a.cos(), a.sin(), 0.);
        let b = t.then(&T::new(M::look(d, v(0., 0., 1.)), d * 3.42 + v(0., 0., 11.8)));
        window(m, &b, 0.42, 2.2)
    }
    for i in 0..26 {
        m.rod(p(3.9, 1.7, 0.3 + 0.32 * i as f64), p(3.9, 2.3, 0.3 + 0.32 * i as f64), 0.02, 5, K::STEEL)
    }
    for y in [1.7, 2.3] {
        m.rod(p(3.9, y, 0.0), p(3.9, y, 8.8), 0.035, 6, h.rail)
    }
}
pub fn rover(m: &mut Mesh, t: &T, h: &Hand) {
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
    module(
        m,
        &T::new(t.m.mul(&M(v(0., 0., 1.), v(0., 1., 0.), v(-1., 0., 0.))), p(2.6, 0., 2.0)),
        &Mod { r: 1.15, len: 5.2, windows: 2, boxes: 3, ends: [false, true], sides: vec![] },
        h,
        5,
    );
    for x in [-2.0, 0.0, 2.0] {
        for sg in [-1.0, 1.0] {
            let c = p(x, 1.55 * sg, 0.62);
            m.rod(c - t.m.1 * 0.24, c + t.m.1 * 0.24, 0.62, 24, K::STEEL);
            m.rod(c - t.m.1 * 0.26, c + t.m.1 * 0.26, 0.25, 12, K::COPPER);
            m.rod(c, p(x, 0.6 * sg, 1.2), 0.08, 6, K::ALU)
        }
    }
    m.turned(
        &T::new(t.m.mul(&M(v(0., 0., -1.), v(0., 1., 0.), v(1., 0., 0.))), p(2.65, 0., 2.1)),
        &[(0.8, 0.0), (0.5, 0.5), (0.0, 0.6)],
        24,
        0.0,
        TAU,
        0.8,
        K::GOLD,
    )
}
fn beam(d: V, c: V, share: f64, wide: f64) -> Sun {
    Sun {
        at: V::default(),
        rad: 1.0,
        temp: 5772.0,
        share,
        via: Some(Via { c, axis: d, lean: 0.0, reach: 700.0, soft: 0.035, sectors: 0, phase: 0.0, beam: true, wide: wide * 1.3 }),
    }
}
pub fn inside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("vault-town");
    let night = g(o, "night", 0.0) > 0.0;
    let mut w = Vault::of(&r);
    let (eu, ev) = (g(o, "eu", 250.0), g(o, "ev", 60.0));
    w.valley.eye = (eu, ev);
    w.valley.night = if night { 0.6 } else { 0.0 };
    let mut s = Scene::new();
    s.stars = if night { 1.0 } else { 0.0 };
    cave(&mut s, &w, night);
    let mut lamps = furnish(&mut s, &r, &w, night);
    if g(o, "corner", 0.0) > 0.0 {
        let e = w.valley.floor.at(eu, ev, g(o, "eh", 1.7));
        let mut m = Mesh::new();
        lamps.extend(corner(
            &mut m,
            &T::new(e.m.mul(&M::rot(v(0., 0., 1.), g(o, "dv", -0.1).atan2(g(o, "du", 1.0)))), e.p),
            r.height,
            night,
            6,
            2,
        ));
        s.place(m, T::ONE)
    }
    if night {
        for p in lamps {
            s.lamp(p, 0.12, 3.0, 2500.0)
        }
    } else {
        let d = v(g(o, "bx", 0.30), g(o, "by", 0.22), 1.0).norm();
        for (x, y, k) in [(g(o, "bx", 0.30), g(o, "by", 0.22), 1.0), (-1.3, -0.25, 0.55), (0.15, -0.9, 0.55), (1.45, 0.1, 0.55)] {
            s.suns.push(beam(v(x, y, 1.0).norm(), v(w.px, 0., w.high), g(o, "share", 1.3) * k, w.pit))
        }
    }
    let mut hz = wheel::haze(1.0, 2500.0);
    hz.scat = v(3.6e-4, 3.7e-4, 3.9e-4) * (g(o, "haze", 1.0) * if night { 0.25 } else { 1.0 });
    hz.g = 0.45;
    s.murk = Some(hz);
    let e = w.valley.floor.at(eu, ev, g(o, "eh", 1.7));
    (s, cam(e.p, e.p + v(g(o, "du", 1.0), g(o, "dv", -0.1), g(o, "dh", 0.2)), v(0., 0., 1.), 22.0))
}
pub fn outside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("vault-town");
    let w = Vault::of(&r);
    let mut s = Scene::new();
    s.dirt = 0.5;
    let (el, az) = (g(o, "sunup", 16.0).to_radians(), g(o, "sunaz", 65.0).to_radians());
    let to = v(el.cos() * az.cos(), el.cos() * az.sin(), el.sin());
    s.suns.push(sun(to, 1.0));
    let (ex, ey) = (w.px + g(o, "ex", -250.0), g(o, "ey", -140.0));
    let e = v(ex, ey, ground(&w, ex, ey) + g(o, "eh", 60.0));
    above(&mut s, &r, &w, to, e);
    cave(&mut s, &w, false);
    s.suns.push(beam(v(0.08, 0.05, 1.0).norm(), v(w.px, 0., w.high), 1.8, w.pit * 0.75));
    s.suns.last_mut().expect("the vault just added its sun").via.as_mut().expect("the vault sun has a light guide").reach = 40.0;
    let mut m = Mesh::new();
    m.quad(v(w.px - 200., -190., 3.), v(w.px + 200., -190., 3.), v(w.px + 200., 190., 3.), v(w.px - 200., 190., 3.), K::LAWN);
    s.place(m, T::ONE);
    let mut p =
        Globe::new(v(g(o, "wx", 1.0), g(o, "wy", 0.45), g(o, "wz", 0.32)).norm() * g(o, "far", 9.0e7), 6.36e6, Kind::Living, 4);
    p.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 2.2));
    p.towns = 0.02;
    s.far.push(Box::new(p));
    (s, cam(e, v(w.px + g(o, "lx", 0.0), g(o, "ly", 0.0), w.top() + g(o, "lz", 5.0)), v(0., 0., 1.), 26.0))
}
