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
};
pub fn uses(r: &Rec) -> (Vec<Use>, Vec<f64>) {
    let mut u = vec![];
    let mut a = vec![];
    for i in 0..64 {
        match r.raw.get(&format!("uses.{i}")) {
            Some(J::S(x)) => u.push(match x.as_str() {
                "town" => Use::Town,
                "farm" => Use::Farm,
                _ => Use::Park,
            }),
            _ => break,
        }
        a.push(r.raw.n(&format!("ages.{i}"), 0.5))
    }
    if u.is_empty() {
        (vec![Use::Park], vec![0.5])
    } else {
        (u, a)
    }
}
pub struct Wheel {
    pub big: f64,
    pub tube: f64,
    pub deep: f64,
    pub valley: Valley,
    pub spin: f64,
}
impl Wheel {
    pub fn of(r: &Rec) -> Wheel {
        let tube = r.raw.n("shape.tube", 65.0);
        let deep = tube * 0.50;
        let half = (tube * tube - deep * deep).sqrt() * 0.985;
        let ground = r.radius + deep;
        let (us, ag) = uses(r);
        let steps = r.raw.n("shape.steps", 3.0) as usize;
        let valley = Valley::new(Shape::Wheel { big: ground, w: half }, half, TAU * ground, steps, us, ag, r.seed);
        Wheel { big: r.radius, tube, deep, valley, spin: budget(r).spin }
    }
    pub fn skin(&self, a: f64, b: f64, rad: f64) -> T {
        let (s, c) = a.sin_cos();
        let e = v(s, 0., -c);
        let n = e * b.cos() + v(0., 1., 0.) * b.sin();
        let along = v(c, 0., s);
        T::new(M(along, n.cross(along), n), e * self.big + n * rad)
    }
}
include!("wheel_frame.rs");
pub fn plates(n: u64, a: f64, c: f64, h: &Hand) -> Mesh {
    let mut m = Mesh::new();
    let mut q = R::new(n, 19);
    let (nx, ny) = (4, 3);
    for i in 0..nx {
        for j in 0..ny {
            if q.u() < 0.03 {
                continue;
            }
            let z = q.r(0.02, 0.18);
            let k = match q.i(12) {
                0 => K::CLOTH,
                1 => K::SPUNROCK,
                2 => K::ALU,
                _ => K::WHITE,
            };
            m.block(
                &T::at(v((i as f64 + 0.5) / nx as f64 * a - a * 0.5, (j as f64 + 0.5) / ny as f64 * c - c * 0.5, z)),
                v(a / nx as f64 - 0.12, c / ny as f64 - 0.12, 0.3),
                0.04,
                k,
            )
        }
    }
    for i in 0..5 {
        let x = -a * 0.4 + a * 0.2 * i as f64;
        rail(&mut m, &T::at(v(x, c * 0.1, 0.35)), V::default(), v(1.2, 0., 0.), v(0., 0., 1.), h)
    }
    if n % 2 == 0 {
        for k in 0..3 {
            m.tube(
                v(-a * 0.5, -c * 0.3 + 0.5 * k as f64, 0.75),
                v(a * 0.5, -c * 0.3 + 0.5 * k as f64, 0.75),
                0.16,
                8,
                [K::FOIL, K::WHITE, K::COPPER][k],
            )
        }
    }
    if n >= 5 {
        for _ in 0..4 {
            let s = v(q.r(1.2, 4.0), q.r(1.2, 3.0), q.r(0.7, 2.2));
            bx(&mut m, &T::at(v(q.r(-a * 0.35, a * 0.35), q.r(-c * 0.15, c * 0.4), 0.3 + s.2 * 0.5)), s, &mut q, h)
        }
        m.turned(
            &T::at(v(a * 0.25, -c * 0.02, 0.2)),
            &[(1.5, 0.0), (1.5, 0.8), (1.1, 1.0), (0.0, 1.0)],
            20,
            0.0,
            TAU,
            0.4,
            K::ALU,
        )
    }
    if n == 3 {
        for i in 0..5 {
            let x = -a * 0.36 + a * 0.18 * i as f64;
            m.block(&T::at(v(x, c * 0.32, 0.42)), v(2.2, 1.5, 0.3), 0.08, K::ALU);
            m.slab(&T::at(v(x, c * 0.32, 0.58)), v(1.8, 1.1, 0.03), K::ROOM);
            m.slab(&T::at(v(x, c * 0.32, 0.64)), v(1.8, 1.1, 0.02), K::GLASS)
        }
    }
    m
}
pub fn day(lean: f64, share: f64, eve: f64) -> Sun {
    Sun {
        at: v(0., 0., 0.),
        rad: 1.0,
        temp: 5772.0 - 1500.0 * eve,
        share,
        via: Some(Via {
            c: V::default(),
            axis: v(0., 1., 0.),
            lean,
            reach: 515.0,
            soft: 0.022,
            sectors: 0,
            phase: 0.0,
            beam: false,
            wide: 0.0,
        }),
    }
}
pub fn haze(k: f64, reach: f64) -> Murk {
    Murk {
        scat: v(1.05e-4, 1.25e-4, 1.6e-4) * k,
        take: V::all(3e-6),
        g: 0.62,
        day: V::default(),
        fade: V::default(),
        up: v(0., 0., 1.),
        top: 1e9,
        reach,
        sea: false,
    }
}
pub fn valley(o: &O) -> (Scene, Cam) {
    let r = Rec::load(o.get("rec").map_or("wheel-valley", |s| s.as_str()));
    let mut w = Wheel::of(&r);
    let mut s = Scene::new();
    let night = g(o, "night", 0.0) > 0.0;
    let (eu, ev) = (g(o, "eu", 40.0), g(o, "ev", 33.0));
    w.valley.eye = (eu, ev);
    w.valley.night = if night { 0.55 } else { 0.0 };
    let mut lamps = build(&mut s, &r, &w, &T::ONE, true, night);
    if g(o, "corner", 0.0) > 0.0 {
        let e = w.valley.floor.at(eu, ev, g(o, "eh", 1.7));
        let mut m = Mesh::new();
        lamps.extend(corner(
            &mut m,
            &T::new(e.m.mul(&M::rot(v(0., 0., 1.), g(o, "dv", -0.35).atan2(g(o, "du", 1.0)))), e.p),
            r.height,
            night,
            11,
            0,
        ));
        s.place(m, T::ONE)
    }
    if night {
        for p in lamps {
            s.lamp(p, 0.12, 2.6, 2500.0)
        }
    } else {
        s.suns.push(day(g(o, "lean", 0.35), g(o, "share", 0.55), g(o, "eve", 0.0)))
    }
    s.murk = Some(haze(g(o, "haze", 1.0), 1500.0));
    s.stars = if night { 1.0 } else { 0.0 };
    let e = w.valley.floor.at(eu, ev, g(o, "eh", 1.7));
    let d = e.m.ap(v(g(o, "du", 1.0), g(o, "dv", -0.35), g(o, "dh", 0.12)));
    (s, cam(e.p, e.p + d, e.m.2, 24.0))
}
include!("wheel_light.rs");
pub fn outside(o: &O) -> (Scene, Cam) {
    let r = Rec::load(o.get("rec").map_or("wheel-valley", |s| s.as_str()));
    let mut w = Wheel::of(&r);
    let mut s = Scene::new();
    w.valley.eye = (1e6, 0.0);
    let to = v(1.0, g(o, "suny", 0.22), g(o, "sunz", 0.0)).norm();
    s.suns.push(sun(to, 1.0));
    s.suns.push(day(0.15, 0.7, 0.0));
    let turn = g(o, "t", 0.0) * w.spin;
    build(&mut s, &r, &w, &T::new(M::rot(v(0., 1., 0.), turn), V::default()), true, false);
    still(&mut s, &r, &w, to);
    let rp = 6.36e6;
    let up = v(g(o, "wx", -0.25), g(o, "wy", -1.0), g(o, "wz", 0.35)).norm();
    let mut p = Globe::new(up * (rp + g(o, "alt", 2.4e6)), rp, Kind::Living, g(o, "world", 4.0) as u32);
    p.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 2.2));
    p.cloud = g(o, "cloud", 0.55);
    p.towns = 0.02;
    s.far.push(Box::new(p));
    (
        s,
        cam(
            v(g(o, "ex", -700.0), g(o, "ey", 1050.0), g(o, "ez", -1900.0)),
            v(g(o, "lx", 0.0), g(o, "ly", 60.0), g(o, "lz", 0.0)),
            v(g(o, "roll", 0.0), 1., 0.),
            28.0,
        ),
    )
}

pub fn ride(o: &O) -> (Scene, Box<dyn Fn(&mut Scene, f64) -> Cam>) {
    let mut o2 = o.clone();
    for (k, d) in [("eu", "30"), ("ev", "13"), ("share", ".8")] {
        o2.entry(k.into()).or_insert(d.into());
    }
    let (eu, ev) = (g(&o2, "eu", 30.0), g(&o2, "ev", 13.0));
    let r = Rec::load("wheel-valley");
    let mut w = Wheel::of(&r);
    w.valley.eye = (eu, ev);
    w.valley.run = 260.0;
    let mut s = Scene::new();
    build(&mut s, &r, &w, &T::ONE, true, false);
    s.suns.push(day(0.5, g(&o2, "share", 0.8), 0.0));
    s.murk = Some(haze(1.0, 1500.0));
    s.stars = 0.0;
    let dist = 10.0 * g(&o2, "secs", 10.0);
    let v0 = w.valley.clone();
    (
        s,
        Box::new(move |s: &mut Scene, t: f64| {
            let u = eu + dist * t;
            let at = |u: f64| v0.way(u, 1.0);
            s.suns
                .last_mut()
                .expect("the wheel just added its sun")
                .via
                .as_mut()
                .expect("the wheel sun has a light guide")
                .lean = 0.5 - 0.5 * t;
            let e = v0.floor.at(u, at(u), 1.75 + 0.02 * (u * 1.1).sin());
            let a = v0.floor.at(u + 26.0, at(u + 26.0) * 0.6 + at(u) * 0.4, 5.2);
            cam(e.p, a.p, e.m.2, 20.0)
        }),
    )
}
pub fn bench(o: &O) -> (Scene, Cam) {
    let r = Rec::load("wheel-valley");
    let mut s = Scene::new();
    s.suns.push(sun(v(0.6, -0.5, 0.55), 1.0));
    s.stars = 0.0;
    let mut m = Mesh::new();
    m.quad(v(-80., -80., 0.), v(80., -80., 0.), v(80., 80., 0.), v(-80., 80., 0.), K::LAWN);
    m.quad(v(-60., -80., -5.), v(-60., 80., -5.), v(-60., 80., 60.), v(-60., -80., 60.), K::LIME);
    for i in 0..5 {
        person(
            &mut m,
            &T::new(M::rot(v(0., 0., 1.), 0.5 - 0.35 * i as f64), v(9.0, -5.0 + 1.6 * i as f64, 0.)),
            1.7,
            i % 3,
            i as u64,
        )
    }
    let mut q = R::new(3, 3);
    super::homes::table(&mut m, &T::at(v(9.5, 5.0, 0.)), 4, &mut q);
    s.place(m, T::ONE);
    for i in 0..4 {
        let st = Style {
            floors: (1, 3),
            plot: (6.0, 9.0),
            age: [0.0, 0.5, 1.0, 0.5][i],
            night: 0.0,
            roof: if i == 2 { 0.35 } else { 0.0 },
            pull: 9.0,
        };
        s.place(dwelling(&r, &st, g(o, "n", 1.0) as u64 * 10 + i as u64), T::at(v(-4.0, -18.0 + 12.0 * i as f64, 0.)))
    }
    for (i, k) in [ORCHARD, ROUND, POPLAR, BIRCH, BUSH].iter().enumerate() {
        s.place(tree(k, 4 + i as u64), T::at(v(-14.0 + if i == 4 { 20.0 } else { 0.0 }, -20.0 + 11.0 * i as f64, 0.)))
    }
    if g(o, "near", 0.0) > 0.0 {
        return (s, cam(v(15.5, -1.8, 1.7), v(9.0, -1.8, 1.0), v(0., 0., 1.), 26.0));
    }
    (s, cam(v(26.0, -3.0, 4.5), v(0., 0.0, 3.5), v(0., 0., 1.), 24.0))
}
