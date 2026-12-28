use super::{
    budget::*,
    globe::*,
    hollow::*,
    homes::*,
    math::*,
    mats::*,
    mesh::*,
    parts::*,
    record::*,
    scenes::{cam, g, sun, O},
    trace::*,
    wheel,
};
pub struct Ring {
    pub big: f64,
    pub tube: f64,
    pub spokes: usize,
    pub floor: Floor,
    pub half: f64,
    pub left: f64,
    pub done: f64,
}
impl Ring {
    pub fn of(r: &Rec, left: f64) -> Ring {
        let tube = r.raw.n("shape.tube", 9.0);
        let big = r.radius;
        let deep = tube * 0.42;
        let half = (tube * tube - deep * deep).sqrt() * 0.96;
        Ring {
            big,
            tube,
            spokes: r.raw.n("shape.spokes", 4.0) as usize,
            floor: Floor { shape: Shape::Wheel { big: big + deep, w: half }, high: std::sync::Arc::new(|_, _| 0.0) },
            half,
            left,
            done: r.raw.n("state.done", 1.0),
        }
    }
    pub fn skin(&self, a: f64, b: f64, rad: f64) -> T {
        let (s, c) = a.sin_cos();
        let e = v(s, 0., -c);
        let n = e * b.cos() + v(0., 1., 0.) * b.sin();
        let along = v(c, 0., s);
        T::new(M(along, n.cross(along), n), e * self.big + n * rad)
    }
    fn whole(&self, life: f64) -> f64 {
        (-self.left / life).exp()
    }
    fn at(&self, a: f64, k: f64, id: u64) -> bool {
        self.done >= 1.0 || a / TAU < self.done * (1.0 - 0.22 * k) + 0.05 * (unit(id) - 0.5)
    }
}
const PANES: usize = 48;
include!("cycler_shell.rs");
include!("cycler_rooms.rs");
fn ship(s: &mut Scene, w: &Ring, r: &Rec, to: V) {
    let h = Hand::of(r);
    let b = budget(r);
    let mut m = Mesh::new();
    let mut q = R::new(r.seed, 66);
    let ct = |y: f64| T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), v(0., y, 0.));
    let y0 = -150.0;
    m.truss(v(0., -12.0, 0.), v(0., y0, 0.), 7.0, 26, 0.16, v(0., 0., 1.), K::ALU);
    m.turned(
        &ct(0.0),
        &[(3.6, 9.0), (3.6, 16.0), (6.5, 18.0), (6.5, 38.0), (5.0, 41.0), (2.4, 42.0)],
        48,
        0.0,
        TAU,
        0.4,
        K::WHITE,
    );
    m.turned(&ct(0.0), &[(6.6, 22.0), (6.6, 34.0)], 48, 0.0, TAU, 0.4, K::CLOTH);
    port(&mut m, &T::new(ct(0.).m, v(0., 42.5, 0.)), 2.2, &h, false);
    for i in 0..6 {
        let a = TAU * i as f64 / 6.0;
        let d = v(a.cos(), 0., a.sin());
        window(&mut m, &T::new(M::look(d, v(0., 1., 0.)), d * 6.6 + v(0., 20.4, 0.)), 0.7, 1.8);
        if i % 2 == 0 {
            let p = d * 12.5 + v(0., 29.0, 0.);
            m.tube(d * 6.0 + v(0., 29.0, 0.), p, 1.9, 24, K::WHITE);
            port(&mut m, &T::new(M::look(d, v(0., 1., 0.)), p), 1.9, &h, false);
            if w.left < 20.0 && i != 2 {
                craft(&mut m, &T::new(M::look(-d, v(0., 1., 0.)), p + d * (2.6 * 2.12 + 0.3)), 2.6, &h, true, i as u64)
            }
        }
    }
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0;
        for k in 0..3 {
            if unit(hash2(r.seed + 50, (i * 3 + k) as u64)) > w.whole(1400.0) {
                continue;
            }
            let d = v(a.cos(), 0., a.sin());
            tank(
                &mut m,
                &T::new(M::look(v(0., -1., 0.), d), d * 9.5 + v(0., -26.0 - 24.0 * k as f64, 0.)),
                5.2,
                21.0,
                [K::WHITE, K::FOIL, K::COPPER][(i + k) % 3],
            )
        }
    }
    let flat = (to - v(0., to.1, 0.)).norm();
    let side = flat.cross(v(0., 1., 0.));
    let cells = b.collect / 4.0;
    for sg in [-1.0, 1.0] {
        for k in 0..2 {
            if unit(hash2(r.seed + 40, k as u64 * 2 + (sg > 0.0) as u64)) > w.whole(300.0) {
                continue;
            }
            let t = T::new(M(v(0., 1., 0.), flat * -sg, side * sg), v(0., -104.0 - 27.0 * k as f64, 0.) + side * (sg * 5.0));
            wing(&mut m, &t, cells, 22.0, &mut q);
        }
    }
    for sg in [-1.0, 1.0] {
        radiator(
            &mut m,
            &T::new(M(v(0., 1., 0.), side * -sg, flat * sg), v(0., -88.0, 0.) + flat * (sg * 6.0)),
            b.radiate / 2.0,
            12.0,
            false,
        );
    }
    dish(&mut m, &T::new(M::look(v(0.3, -1.0, 0.4), v(1., 0., 0.)), v(0., y0 - 10.0, 0.)), 6.0);
    m.turned(&ct(0.0), &[(0.0, y0 + 2.0), (4.2, y0 + 1.0), (4.2, y0 - 4.0), (0.0, y0 - 5.0)], 24, 0.0, TAU, 0.3, K::CLOTH);
    if w.left < 1.0 {
        suited(&mut m, &T::new(M::rot(v(1., 0.3, 0.), 1.0), v(4.2, 45.5, 5.0)), 5);
        suited(&mut m, &T::new(M::rot(v(1., -0.6, 0.), 0.4), v(-3.0, 47.0, 6.4)), 6);
        m.cable(v(2.0, 42.5, 1.0), v(4.2, 46.3, 5.0), v(0.4, 0.5, 0.), 0.012, K::YELLOW)
    }
    s.place(m, T::ONE)
}
pub fn whole(s: &mut Scene, left: f64, to: V) {
    let r = Rec::load("long-way");
    let w = Ring::of(&r, left);
    let h = Hand::of(&r);
    shell(s, &w, &T::ONE, &h, r.seed);
    ship(s, &w, &r, to)
}
fn sky(o: &O, s: &mut Scene) {
    let mut p =
        Globe::new(v(g(o, "wx", 0.2), g(o, "wy", -0.3), g(o, "wz", -1.0)).norm() * g(o, "far", 1.5e7), 6.36e6, Kind::Living, 4);
    p.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 2.2));
    p.cloud = g(o, "cloud", 0.5);
    p.towns = 0.02;
    s.far.push(Box::new(p));
}
include!("cycler_yard.rs");
pub fn tug(m: &mut Mesh, t: &T, h: &Hand, seed: u64) {
    let mut q = R::new(seed, 4);
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
    m.block(&T::new(t.m, p(0., 0., -0.6)), v(2.4, 2.0, 2.4), 0.15, K::YELLOW);
    m.turned(&T::new(t.m, p(0., 0.2, 0.6)), &[(1.0, 0.0), (0.85, 0.7), (0.4, 1.1), (0.0, 1.2)], 28, 0.0, TAU, 0.8, K::GLASS);
    suited(m, &T::new(M(t.m.0, t.m.2 * -1.0, t.m.1).scale(0.8), p(0., -0.9, 0.9)), seed);
    for sg in [-1.0, 1.0] {
        tank(m, &T::new(t.m, p(sg * 1.65, -0.3, -1.8)), 0.45, 2.6, if sg > 0.0 { K::FOIL } else { K::WHITE });
        for y in [-1.0, 1.0] {
            let c = p(sg * 1.2, y * 1.1, -1.9);
            m.cone(c, c - t.m.2 * 0.6, 0.12, 0.28, 16, false, K::DARK);
            m.rod(p(sg * 0.9, y * 0.8, 0.5), p(sg * 1.3, y * 0.9, 2.8), 0.08, 7, K::STEEL)
        }
    }
    bx(m, &T::new(t.m, p(0., 1.3, -0.8)), v(1.0, 0.8, 0.5), &mut q, h);
    m.block(&T::new(t.m, p(0., 1.7, 0.4)), v(0.4, 0.2, 0.2), 0.03, K::LAMP)
}
pub fn outside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("long-way");
    let mut w = Ring::of(&r, g(o, "left", 0.0));
    w.done = g(o, "done", w.done);
    let w = w;
    let mut s = Scene::new();
    let to = v(g(o, "sx", 1.0), g(o, "sy", 0.35), g(o, "sz", 0.45)).norm();
    s.suns.push(sun(to, 1.0));
    let h = Hand::of(&r);
    let turn = T::new(M::rot(v(0., 1., 0.), g(o, "t", 0.2) + g(o, "clock", 0.0) * budget(&r).spin), V::default());
    shell(&mut s, &w, &turn, &h, r.seed);
    if w.done >= 0.9 {
        rooms(&mut s, &w, &turn, &r, false, (1e6, 0.), r.seed)
    } else {
        vec![]
    };
    if w.done >= 0.5 {
        ship(&mut s, &w, &r, to)
    }
    sky(o, &mut s);
    if o.contains_key("go") {
        let u = g(o, "go", 0.0);
        let k = u - (TAU * u).sin() / TAU * 0.8;
        let d = 3200.0 * (3.4f64 / 3200.0).powf(k);
        let door = v(0., 42.6, 0.);
        let q = step(0.15, 0.9, k);
        let dir = (v(0.55, 0.62, 0.56).norm() * (1.0 - q) + v(0.03, 1.0, 0.05).norm() * q).norm();
        let look = v(0., 0., 0.).mix(door, step(0.3, 0.8, k));
        return (s, cam(door + dir * d, look, v(-0.5, 0.3, -0.75), 30.0));
    }
    (
        s,
        cam(
            v(g(o, "ex", 120.0), g(o, "ey", 150.0), g(o, "ez", 170.0)),
            v(g(o, "lx", 0.0), g(o, "ly", -25.0), g(o, "lz", 0.0)),
            v(0.25, 1., 0.),
            g(o, "lens", 26.0),
        ),
    )
}
pub fn inside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("long-way");
    let w = Ring::of(&r, g(o, "left", 0.0));
    let mut s = Scene::new();
    let night = g(o, "night", 0.0) > 0.0;
    let (eu, ev) = (g(o, "eu", 0.0), g(o, "ev", 1.2));
    let h = Hand::of(&r);
    shell(&mut s, &w, &T::ONE, &h, r.seed);
    let lamps = rooms(&mut s, &w, &T::ONE, &r, night, (eu, ev), r.seed);
    if w.left == 0.0 {
        for p in lamps {
            s.lamp(p, 0.07, if night { 1.1 } else { 2.2 }, if night { 2500.0 } else { 3600.0 })
        }
    }
    if g(o, "sun", 1.0) > 0.0 {
        let to = v(g(o, "sx", 0.6), g(o, "sy", 0.35), g(o, "sz", 1.0)).norm();
        s.suns.push(sun(to, 1.0));
    }
    let mut hz = wheel::haze(1.0, 300.0);
    hz.scat = v(1.0, 1.02, 1.08) * (if w.left > 0.0 { 1e-6 } else { 6e-4 } * g(o, "haze", 1.0));
    s.murk = Some(hz);
    sky(o, &mut s);
    let e = w.floor.at(eu, ev, g(o, "eh", 1.62));
    (s, cam(e.p, e.p + e.m.ap(v(g(o, "du", 1.0), g(o, "dv", -0.12), g(o, "dh", 0.10))), e.m.2, g(o, "lens", 20.0)))
}
