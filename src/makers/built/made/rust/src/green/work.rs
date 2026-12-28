use super::{
    face::*,
    figure::*,
    globe,
    math::*,
    mats::*,
    mesh::*,
    paint::{self, with, P},
    places::*,
    stuff,
    trace::*,
};
use crate::body::vector::V as V32;
fn person(seed: u64) -> Person {
    Person::of(seed)
}
fn fine(o: &O) -> f32 {
    g(o, "fine", 1.0) as f32
}
fn ground(s: &mut Scene, half: f64, n: usize, p: P, h: &dyn Fn(f64, f64) -> f64) {
    let mut m = Mesh::new();
    let at = |i: usize, j: usize| {
        let f = |k: usize| {
            let u = 2.0 * k as f64 / n as f64 - 1.0;
            half * u.signum() * u.abs().powf(2.6)
        };
        let (x, y) = (f(i), f(j));
        v(x, y, h(x, y))
    };
    let nn = |p: V| {
        let e = 0.01 + 0.004 * p.len();
        v(h(p.0 - e, p.1) - h(p.0 + e, p.1), h(p.0, p.1 - e) - h(p.0, p.1 + e), 2.0 * e).norm()
    };
    with(&mut m, p, |m| {
        for i in 0..n {
            for j in 0..n {
                let q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
                m.quadn(q, q.map(nn), q.map(|p| (p.0, p.1)), W)
            }
        }
    });
    s.place(m, T::ONE)
}
fn grass(s: &mut Scene, n: usize, c: V, r: f64, h: &dyn Fn(f64, f64) -> f64) {
    let ids: Vec<usize> = (0..10)
        .map(|k| {
            let mut q = R::new(k, 6);
            let mut m = Mesh::new();
            for _ in 0..60 {
                let a = q.r(0., TAU);
                let d = q.u().sqrt() * 0.13;
                let b = v(a.cos() * d, a.sin() * d, -0.02);
                let t = q.r(0.04, 0.13);
                let l = q.r(0., TAU);
                let lean = v(l.cos(), l.sin(), 0.) * (t * q.r(0.1, 0.8));
                let sd = v(-l.sin(), l.cos(), 0.) * 0.0024;
                let p = if q.u() < 0.14 { P::STRAW } else { P::BLADE };
                let mid = b + lean * 0.35 + v(0., 0., t * 0.6);
                let top = b + lean + v(0., 0., t);
                with(&mut m, p, |m| {
                    m.quad(b - sd, b + sd, mid + sd * 0.8, mid - sd * 0.8, W);
                    m.tri(mid - sd * 0.8, mid + sd * 0.8, top, None, W)
                })
            }
            s.mesh(m)
        })
        .collect();
    let mut q = R::new(9, 1);
    for _ in 0..n {
        let a = q.r(0., TAU);
        let d = r * q.u().powf(0.75);
        let (x, y) = (c.0 + a.cos() * d, c.1 + a.sin() * d);
        let k = 0.8 + 0.9 * q.u() * (0.7 + 0.6 * noise(v(x * 0.7, y * 0.7, 0.), 4));
        s.put(ids[q.i(10)], T::new(M::rot(v(0., 0., 1.), q.r(0., TAU)).scale(k), v(x, y, h(x, y))), 3)
    }
}
fn board(m: &mut Mesh, t: &T) {
    with(m, P::WOOD, |m| m.block(t, v(0.15, 0.20, 0.006), 0.002, W));
    with(m, P::CHALK, |m| m.slab(&t.then(&T::at(v(0., -0.008, 0.0036))), v(0.13, 0.17, 0.001), W));
    with(m, P::TIN, |m| m.block(&t.then(&T::at(v(0., 0.09, 0.006))), v(0.05, 0.02, 0.010), 0.002, W));
    with(m, P::HDARK, |m| {
        for i in 0..7 {
            m.slab(
                &t.then(&T::at(v(-0.01 + 0.012 * (i % 3) as f64, 0.055 - 0.02 * i as f64, 0.0045))),
                v(0.08 - 0.012 * (i % 3) as f64, 0.004, 0.0008),
                W,
            )
        }
    })
}

pub fn lineup(o: &O) -> (Scene, Cam) {
    let mut s = studio(o);
    ground(&mut s, 900.0, 300, P::CONC, &|_, _| 0.0);
    let path = o.get("flight").cloned().unwrap_or("green/rocket.txt".into());
    let k = stuff::Rocket::read(&path);
    let (r, _) = stuff::rocket(&k, 0, true, true);
    let at = v(g(o, "rx", -7.0), g(o, "ry", -0.2), 1.15);
    s.place(r, T::new(turn(24.0), at));
    let mut m = Mesh::new();
    with(&mut m, P::ENAMEL, |m| {
        for i in 0..4 {
            let a = PI * (0.25 + 0.5 * i as f64);
            let c = v(a.cos(), a.sin(), 0.);
            m.beam(at + c * 2.6 + v(0., 0., -1.15), at + c * 1.0 + v(0., 0., 0.5), 0.14, 0.14, v(0., 0., 1.), W)
        }
    });
    with(&mut m, P::BRICKC, |m| m.torus(&T::at(v(at.0, at.1, 0.45)), 1.9, 0.07, 48, 10, W));
    with(&mut m, P::WOOD, |m| {
        let (a, b) = (v(at.0 + 2.9, at.1 + 1.55, 0.), v(at.0 + 1.0, at.1 + 1.0, 3.6));
        for y in [-0.18, 0.18] {
            m.beam(a + v(0., y, 0.), b + v(0., y, 0.), 0.05, 0.05, v(1., 0., 0.), W)
        }
        for i in 1..11 {
            let p = a.mix(b, i as f64 / 11.0);
            m.rod(p - v(0., 0.18, 0.), p + v(0., 0.18, 0.), 0.016, 8, W)
        }
    });
    with(&mut m, P::TIN, |m| {
        m.turned(
            &T::at(v(-1.5, 2.3, 0.)),
            &[(0.0, 0.01), (0.10, 0.0), (0.14, 0.27), (0.146, 0.28), (0.136, 0.27), (0.10, 0.02), (0.0, 0.03)],
            32,
            0.,
            TAU,
            0.6,
            W,
        )
    });
    s.place(m, T::ONE);
    let cast: [(u64, Face, String, Dress, Hat, bool, f64); 6] = [
        (40, PROUD, pose("proud").into(), Dress::Suit, Hat::None, true, -8.0),
        (43, astray(CALM, 8.0), STAND.into(), Dress::Overall, Hat::Hard, false, 6.0),
        (
            20,
            GRIN,
            "upper.l 8 118; lower.l 22; upper.r -4 -6; lower.r 24; head -4 0 5; thigh.l 0 4; thigh.r 0 4".into(),
            Dress::Suit,
            Hat::None,
            false,
            0.0,
        ),
        (24, CALM, STAND.into(), Dress::Overall, Hat::Colander, false, 4.0),
        (2, SQUINT, String::new(), Dress::Overall, Hat::None, false, -10.0),
        (
            35,
            WORRY,
            "upper.l -2 -6; lower.l 30; upper.r 40 -20; lower.r 112; head -10 -6 -34; chest 0 0 -8".into(),
            Dress::Suit,
            Hat::None,
            false,
            -4.0,
        ),
    ];
    for (i, (seed, f, p, d, h, pack, a)) in cast.into_iter().enumerate() {
        let who = person(seed);
        let t = T::new(turn(a), v(0.12 * ((i * 7) % 3) as f64, (i as f64 - 2.5) * 0.66, 0.));
        let clip = seed == 2;
        let p = if clip {
            let q = reach(&who, "head 14 0 0; upper.l 0; thigh.l 0 3; thigh.r 0 3", true, v(0.235, 0.085, 0.42));
            reach(&who, &q, false, v(0.25, -0.06, 0.45))
        } else {
            p
        };
        if clip {
            let mut m = Mesh::new();
            board(&mut m, &T::new(M::rot(v(0., 1., 0.), 0.55).mul(&M::rot(v(0., 0., 1.), -PI * 0.5)), v(0.275, 0.015, 0.465)));
            s.place(m, t)
        }
        put(&mut s, figure(&who, &Look { face: f, pose: p, dress: d, hat: h, pack, fine: fine(o), ..Look::default() }), t)
    }
    let c = cam(o, v(4.9, 0.75, 0.50), v(0., 0.0, 1.00), 40.0);
    (s, c)
}
include!("window.rs");
include!("flag.rs");
include!("tree.rs");
include!("table.rs");
pub fn outside(o: &O) -> (Scene, Cam) {
    let mut s = Scene::new();
    paint::ready(&mut s);
    s.stars = g(o, "stars", 0.6);
    let sd = v(0.90, -0.50, 0.42);
    s.suns.push(sun(sd, 1.0));
    let up = v(0.31, -0.81, 0.50).norm();
    s.far.push(Box::new(globe::Globe::new(up * -(6.36e6 + 5.2e5), 6.36e6, globe::Kind::Living, g(o, "world", 5.0) as u32)));
    let mut m = Mesh::new();
    let hr = 1.35;
    let t = T::new(M::look(v(0.12, 1.0, 0.10), v(1., 0., 0.)), v(-1.55, -2.6, -0.10));
    let mut q = R::new(3, 3);
    let len = 3.05;
    with(&mut m, P::ENAMEL, |m| m.turned(&t, &[(0.0, -1.2), (hr, -1.2), (hr, 1.2)], 96, 0., TAU, 0.5, W));
    with(&mut m, P::OCHRE, |m| m.turned(&t, &[(hr + 0.004, 1.2), (hr + 0.004, 1.46)], 96, 0., TAU, 0.5, W));
    with(&mut m, P::ENAMEL, |m| {
        m.turned(&t, &[(hr, 1.46), (hr, len - 0.25), (hr * 0.90, len), (0.9, len + 0.16), (0.0, len + 0.16)], 96, 0., TAU, 0.6, W)
    });
    with(&mut m, P::TIN, |m| {
        for z in [-0.4, 0.5, 1.2, 1.46, 2.2, len - 0.25] {
            m.torus(&t.then(&T::at(v(0., 0., z))), hr + 0.004, 0.013, 96, 8, W);
            for i in 0..70 {
                let a = TAU * i as f64 / 70.0;
                m.ball(&t.then(&T::at(v((hr + 0.002) * a.cos(), (hr + 0.002) * a.sin(), z + 0.05))), 0.0085, 6, W)
            }
        }
    });
    let on = |a: f64, z: f64, out: f64| {
        t.then(&T::new(M::look(v(a.cos(), a.sin(), 0.), v(0., 0., 1.)), v((hr + out) * a.cos(), (hr + out) * a.sin(), z)))
    };
    for (a, z) in [(0.35, 0.05), (-0.35, 1.85), (0.75, 1.85)] {
        with(&mut m, P::TIN, |m| m.torus(&on(a, z, 0.0), 0.19, 0.026, 56, 12, W));
        with(&mut m, P::GLOWP, |m| m.turned(&on(a, z, 0.0), &[(0.18, 0.006), (0.0, 0.006)], 48, 0., TAU, 0.4, W))
    }
    for _ in 0..7 {
        let (a, z) = (q.r(-1.0, 1.3), q.r(-0.5, 2.6));
        let p = [P::TAPE, P::TAPE, P::BRICKC, P::TEALC][q.i(4)];
        let tt = on(a, z, 0.003);
        let r2 = q.r(-0.6, 0.6);
        with(&mut m, p, |m| m.block(&t_of(&tt, r2), v(0.05, q.r(0.14, 0.26), 0.004), 0.001, W))
    }
    let ra = g(o, "ra", 0.05);
    let (r0, r1) = (on(ra, 2.02, 0.17).p, on(ra, 2.62, 0.17).p);
    with(&mut m, P::LEMON, |m| {
        m.rod(r0, r1, 0.015, 14, W);
        for (z, p) in [(2.02, r0), (2.62, r1)] {
            m.rod(on(ra, z, -0.01).p, p, 0.013, 12, W);
            m.ball(&T::at(p), 0.0155, 12, W)
        }
    });
    let who = person(g(o, "a", 14.0) as u64);
    let ps = "upper.l 24 116; lower.l 12; upper.r 30 112; lower.r 34; thigh.l 34 26; shin.l -58; thigh.r -14 18; shin.r -76; head 8 0 -14; chest -6 8 0; root 0 0 0";
    let f = figure(
        &who,
        &Look { face: SCREAM, pose: ps.into(), dress: Dress::Suit, hat: Hat::Bowl, pack: true, fine: fine(o), ..Look::default() },
    );
    let tw =
        turn(g(o, "turn", -6.0)).mul(&M::rot(v(1., 0., 0.), g(o, "roll2", 1.05))).mul(&M::rot(v(0., 1., 0.), g(o, "tip", -0.10)));
    let hold = r0.mix(r1, 0.72);
    let which = if g(o, "side", 1.0) > 0.5 { 1 } else { 0 };
    let ft = T::new(tw, hold - tw.ap(f.grip[which]));
    let hipw = ft.ap(f.hips);
    put(&mut s, f, ft);
    with(&mut m, P::STRAP, |m| {
        let e = hipw + v(-0.02, 0.1, 0.0);
        let p: Vec<V> = (0..=40)
            .map(|i| {
                let k = i as f64 / 40.0;
                e + v(0.10 * (k * 7.0).sin() * k, 0.9 * k + 0.10 * (k * 9.0).sin(), -0.55 * k + 0.12 * (k * 6.0).cos() * k)
            })
            .collect();
        m.sweep(&p, 0.0075, 10, W);
        m.torus(&T::new(M::look(v(1., 0.2, 0.), v(0., 0., 1.)), p[40]), 0.03, 0.006, 24, 8, W)
    });
    let sp = v(0.55, 0.15, -0.42);
    with(&mut m, P::TIN, |m| {
        m.beam(sp, sp + v(0.05, 0.16, 0.10), 0.024, 0.010, v(1., 0., 0.), W);
        m.torus(&T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), sp), 0.022, 0.009, 24, 8, W)
    });
    s.place(m, T::ONE);
    let c = cam(o, v(3.7, 0.75, 0.25), v(-0.35, 0.30, 0.02), 40.0);
    (s, c)
}
fn t_of(t: &T, a: f64) -> T {
    t.then(&T::new(M::rot(v(0., 0., 1.), a), V::default()))
}
