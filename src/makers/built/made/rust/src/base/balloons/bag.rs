use super::{
    budget::*,
    country::*,
    globe::*,
    hollow::*,
    homes::*,
    land::stone,
    math::*,
    mats::*,
    mesh::*,
    parts::*,
    record::*,
    scenes::{cam, g, sun, O},
    trace::*,
    wheel,
};

pub fn flier(m: &mut Mesh, t: &T, high: f64, beat: f64, seed: u64) {
    let mut q = R::new(seed, 12);
    let s = high;
    let k = [K::OCHRE, K::TIMBER, K::AWNB, K::ROSE, K::LINEN][q.i(5)];
    let fold = beat > 1.0;
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z) * s);
    let bx = if fold { M::look(v(0.25, 0., 1.0), v(1., 0., 0.)) } else { M::look(v(1.0, 0., 0.12), v(0., 0., 1.)) };
    let b = t.then(&T::new(bx, if fold { v(0., 0., 0.32) * s } else { v(-0.3, 0., 0.) * s }));
    let pr: Vec<(f64, f64)> =
        [(0.0, -0.10), (0.05, -0.06), (0.095, 0.08), (0.13, 0.28), (0.115, 0.42), (0.06, 0.52), (0.045, 0.60)]
            .iter()
            .map(|a| (a.0 * s, a.1 * s))
            .collect();
    m.turned(&b, &pr, 16, 0.0, TAU, 1.4, k);
    let hd = b.ap(v(0., 0., 0.64) * s);
    let hx = if fold { t.m.0 } else { t.m.0 };
    m.turned(
        &T::new(M::look(hx, t.m.2), hd - hx * (0.05 * s)),
        &[
            (0.0, -0.05 * s),
            (0.055 * s, -0.02 * s),
            (0.062 * s, 0.03 * s),
            (0.035 * s, 0.09 * s),
            (0.012 * s, 0.17 * s),
            (0.0, 0.19 * s),
        ],
        14,
        0.0,
        TAU,
        1.3,
        K::SKIND,
    );
    let c = hd + t.m.2 * (0.05 * s);
    m.quad(
        c - hx * (0.10 * s),
        c + hx * (0.02 * s),
        c - hx * (0.05 * s) + t.m.2 * (0.10 * s),
        c - hx * (0.17 * s) + t.m.2 * (0.08 * s),
        K::AWNR,
    );
    for sg in [-1.0, 1.0] {
        let sh = b.ap(v(0., 0.10 * sg, 0.40) * s);
        let (el, wr, tip, f1, f2) = if fold {
            (
                p(-0.06, 0.19 * sg, 0.50),
                p(0.0, 0.17 * sg, 0.88),
                p(-0.16, 0.10 * sg, 0.06),
                p(-0.15, 0.15 * sg, 0.25),
                p(-0.12, 0.13 * sg, 0.40),
            )
        } else {
            let a = (TAU * beat).sin() * 0.55;
            let r = |o: f64, z: f64, x: f64| p(x, sg * o * (a * 0.8).cos(), o * a.sin() + z);
            (r(0.36, 0.05, 0.12), r(0.78, 0.02, 0.18), r(1.55, -0.04, -0.12), r(1.02, -0.02, -0.33), r(0.52, 0.0, -0.36))
        };
        for (x, y, a, c) in [
            (sh, el, 0.034, 0.026),
            (el, wr, 0.026, 0.018),
            (wr, tip, 0.018, 0.006),
            (wr, f1, 0.012, 0.005),
            (el, f2, 0.012, 0.005),
        ] {
            m.cone(x, y, a * s, c * s, 7, false, K::SKIND)
        }
        let tail = b.ap(v(0., 0.03 * sg, -0.02) * s);
        let w = [K::AWNY, K::LINEN, K::AWNR, K::AWNB][q.i(4)];
        for f in [[wr, tip, f1], [el, wr, f1], [el, f1, f2], [sh, el, f2], [sh, f2, tail]] {
            m.tri(f[0], f[1], f[2], None, w)
        }
        let (h, kn, ft) = if fold {
            (p(0., 0.07 * sg, 0.34), p(0.13, 0.09 * sg, 0.22), p(0.03, 0.09 * sg, 0.02))
        } else {
            (b.ap(v(0., 0.05 * sg, 0.02) * s), p(-0.5, 0.06 * sg, -0.03), p(-0.72, 0.05 * sg, -0.02))
        };
        m.cone(h, kn, 0.035 * s, 0.022 * s, 7, false, k);
        m.cone(kn, ft, 0.02 * s, 0.012 * s, 7, false, K::SKIND);
        for a in [-0.4f64, 0.0, 0.4] {
            m.cone(ft, ft + (t.m.0 * a.cos() + t.m.1 * a.sin()) * (0.10 * s), 0.011 * s, 0.004 * s, 5, false, K::SKIND)
        }
    }
}
include!("../settlements/roost.rs");
include!("bag_shell.rs");
include!("bag_light.rs");
pub fn pod(m: &mut Mesh, t: &T, r: f64, seed: u64) {
    let n = 5 + (seed % 3) as usize;
    m.turned(
        t,
        &[
            (0.30 * r, -1.35 * r),
            (0.42 * r, -1.2 * r),
            (0.62 * r, -0.7 * r),
            (0.70 * r, 0.0),
            (0.55 * r, 0.7 * r),
            (0.28 * r, 1.25 * r),
            (0.0, 1.45 * r),
        ],
        48,
        0.0,
        TAU,
        1.2,
        K::SHELL,
    );
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        let e = t.m.0 * a.cos() + t.m.1 * a.sin();
        let p = |z: f64, o: f64| t.p + t.m.2 * (z * r) + e * (o * r);
        m.quad(p(0.2, 0.66), p(-0.9, 0.55), p(-1.7, 1.25), p(-0.5, 1.35), K::KAPTON);
        m.tube(p(0.2, 0.66), p(-0.5, 1.35), 0.03 * r, 6, K::SHELL);
        m.tube(p(-0.5, 1.35), p(-1.7, 1.25), 0.02 * r, 6, K::SHELL);
        let c = T::new(M::look(e + t.m.2 * 0.4, t.m.2), t.p + t.m.2 * (0.55 * r) + e * (0.585 * r));
        m.turned(&c, &[(0.11 * r, -0.03 * r), (0.10 * r, 0.03 * r), (0.0, 0.05 * r)], 20, 0.0, TAU, 0.8, K::AMBER)
    }
}
pub fn light(share: f64) -> Sun {
    Sun {
        at: V::default(),
        rad: 1.0,
        temp: 5600.0,
        share,
        via: Some(Via {
            c: V::default(),
            axis: v(0., 1., 0.),
            lean: 0.0,
            reach: 890.0,
            soft: 0.02,
            sectors: 0,
            phase: 0.0,
            beam: false,
            wide: 0.0,
        }),
    }
}
pub fn inside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("bag-roost");
    let night = g(o, "night", 0.0) > 0.0;
    let mut w = Bag::of(&r);
    let (eu, ev) = (g(o, "eu", 200.0), g(o, "ev", 60.0));
    w.land.eye = (eu, ev);
    let mut s = Scene::new();
    s.stars = 0.0;
    let lamps = build(&mut s, &r, &w, &T::ONE, true, false, g(o, "near", 420.0), night);
    if night {
        for p in lamps {
            s.lamp(p, 0.24, 14.0, 2300.0)
        }
    } else {
        let mut l = light(g(o, "share", 0.35));
        l.via.as_mut().expect("light constructs a sun with a light guide").lean = g(o, "lean", 0.0);
        let l2 = l;
        s.suns.push(l);
        s.far.push(Box::new(Sky {
            big: w.big,
            half: w.half * 1.2,
            low: g(o, "low", 420.0),
            top: g(o, "top", 820.0),
            much: g(o, "much", -9.0),
            thick: 0.012,
            suns: vec![l2],
            win: 0.0,
            day: v(2.0, 2.2, 2.4),
            seed: 35,
        }))
    }
    let mut hz = wheel::haze(g(o, "haze", 1.6), 5000.0);
    if !night {
        hz.scat = v(1.25e-4, 1.25e-4, 1.35e-4) * g(o, "haze", 1.6)
    }
    s.murk = Some(hz);
    let e = w.land.floor.at(eu, ev, g(o, "eh", 30.0));
    if g(o, "sill", 1.0) > 0.0 {
        let mut m = Mesh::new();
        let (rm, _, l) = roost(&r, 1, if night { 1.0 } else { 0.0 }, 507);
        if night {
            let t = T::new(e.m, e.ap(v(g(o, "su", 1.2), g(o, "sv", 0.0), -r.height * 3.4 * 0.8 - g(o, "sh", 2.6))));
            for p in l {
                s.lamp(t.ap(p), 0.24, 6.0, 2300.0)
            }
        }
        let t = T::new(e.m, e.ap(v(g(o, "su", 1.2), g(o, "sv", 0.0), -r.height * 3.4 * 0.8 - g(o, "sh", 2.6))));
        m.add(&rm, &t);
        for (i, (x, y)) in
            [(g(o, "px", 6.2), 1.8), (g(o, "px", 6.2) + 0.2, 2.8), (g(o, "px", 6.2) - 0.1, -2.6)].into_iter().enumerate()
        {
            flier(
                &mut m,
                &T::new(M::rot(v(0., 0., 1.), 0.6 - 1.3 * i as f64), v(x, y, r.height * 3.4 * 0.8 + 0.1)),
                r.height,
                2.0,
                5 + i as u64,
            )
        }
        if night {
            for y in [-3.6, 3.9] {
                let p = e.ap(v(g(o, "px", 6.2) + g(o, "su", 1.2) - 0.6, y, 0.75));
                m.ball(&T::at(p), 0.16, 16, K::NIGHTL);
                m.cable(p + e.m.2 * 0.16, p + e.m.2 * 1.4, V::default(), 0.006, K::SILK);
                s.lamp(p, 0.2, 1.6, 2300.0)
            }
        }
        s.place(m, T::ONE)
    }
    let d = e.m.ap(v(g(o, "du", 1.0), g(o, "dv", -0.2), g(o, "dh", 0.15)));
    (s, cam(e.p, e.p + d, e.m.2, 22.0))
}
pub fn outside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("bag-roost");
    let w = Bag::of(&r);
    let mut s = Scene::new();
    let to = v(g(o, "sx", 0.9), g(o, "sy", 0.2), g(o, "sz", 0.55)).norm();
    let sn = sun(v(to.0, to.1, to.2), 1.38);
    s.suns.push(sn);
    build(&mut s, &r, &w, &T::new(M::rot(v(0., 1., 0.), g(o, "t", 0.0)), V::default()), false, true, 0.0, false);
    let mut m2 = Scene::new();
    let _ = &mut m2;
    still(&mut s, &r, &w, to);
    let mut p =
        Globe::new(v(g(o, "wx", 0.9), g(o, "wy", -0.6), g(o, "wz", -0.75)).norm() * g(o, "far", 2.2e7), 4.4e6, Kind::Living, 21);
    p.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 0.6));
    p.cloud = 0.45;
    p.sea = 0.1;
    s.far.push(Box::new(p));
    (
        s,
        cam(
            v(g(o, "ex", -2600.0), g(o, "ey", 1500.0), g(o, "ez", 2600.0)),
            v(g(o, "lx", 0.0), g(o, "ly", 150.0), g(o, "lz", 0.0)),
            v(0.2, 1., 0.),
            26.0,
        ),
    )
}
