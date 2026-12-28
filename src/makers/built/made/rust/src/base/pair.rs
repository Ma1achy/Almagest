use super::{
    budget::*,
    country::*,
    globe::*,
    hollow::*,
    math::*,
    mats::*,
    mesh::*,
    parts::*,
    record::*,
    scenes::{cam, g, sun, O},
    trace::*,
    wheel,
};
pub struct Drum {
    pub big: f64,
    pub len: f64,
    pub n: usize,
    pub open: f64,
    pub land: Vec<Country>,
}
impl Drum {
    pub fn of(r: &Rec, open: f64) -> Drum {
        let n = r.raw.n("shape.windows", 3.0) as usize;
        let big = r.radius;
        let half = big * PI / (2 * n) as f64;
        let len = r.length;
        let land = (0..n)
            .map(|k| {
                let mut c = Country::new(
                    Shape::Strip { big, mid: TAU * k as f64 / n as f64 },
                    (-len * 0.5, len * 0.5),
                    half,
                    r.raw.n("shape.hill", 70.0),
                    false,
                    r.seed + k as u64 * 5,
                );
                c.eye = (1e7, 0.0);
                c
            })
            .collect();
        Drum { big, len, n, open, land }
    }
    pub fn e(a: f64) -> V {
        v(a.sin(), 0., -a.cos())
    }
    pub fn win(&self, k: usize) -> f64 {
        TAU * (k as f64 + 0.5) / self.n as f64
    }
    pub fn day(&self, share: f64) -> Sun {
        let lean = PI * 0.5 - 2.0 * self.open;
        Sun {
            at: V::default(),
            rad: 1.0,
            temp: 5772.0,
            share,
            via: Some(Via {
                c: V::default(),
                axis: v(0., 1., 0.),
                lean,
                reach: self.big * 1.02,
                soft: 0.0055,
                sectors: self.n,
                phase: PI * 0.5 - self.win(0),
                beam: false,
                wide: 0.0,
            }),
        }
    }
}
pub fn build(s: &mut Scene, r: &Rec, w: &Drum, base: &T, inner: bool, near: f64) -> Vec<(V, f64)> {
    let h = Hand::of(r);
    let (big, l) = (w.big, w.len);
    let hw = PI / (2 * w.n) as f64;
    let mut lamps = vec![];
    let mut q = R::new(r.seed, 44);
    if inner {
        for c in &w.land {
            let nn = if c.eye.0.abs() < l { near } else { 0.0 };
            lamps.extend(c.furnish(s, base, r, nn))
        }
    }
    let ct = T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), V::default());
    let ax = v(0., 1., 0.);
    let mut m = Mesh::new();
    for k in 0..w.n {
        let mid = TAU * k as f64 / w.n as f64;
        let wm = w.win(k);
        let na = 18;
        let nl = 60;
        for i in 0..na {
            for j in 0..nl {
                let (a0, a1) = (mid - hw + 2.0 * hw * i as f64 / na as f64, mid - hw + 2.0 * hw * (i + 1) as f64 / na as f64);
                let (y0, y1) = (l * (j as f64 / nl as f64 - 0.5), l * ((j + 1) as f64 / nl as f64 - 0.5));
                let rr = big + 24.0;
                let e = [
                    Drum::e(a0) * rr + ax * y0,
                    Drum::e(a1) * rr + ax * y0,
                    Drum::e(a1) * rr + ax * y1,
                    Drum::e(a0) * rr + ax * y1,
                ];
                let z = noise(v(i as f64 * 0.3, j as f64 * 0.16, k as f64 * 5.0), 8);
                m.quadn(
                    [e[1], e[0], e[3], e[2]],
                    [Drum::e(a1), Drum::e(a0), Drum::e(a0), Drum::e(a1)],
                    [(a1 * big, y0), (a0 * big, y0), (a0 * big, y1), (a1 * big, y1)],
                    if z > 0.42 {
                        K::WHITE
                    } else if z < -0.55 {
                        K::SPUNROCK
                    } else {
                        K::HULL
                    },
                )
            }
        }
        for j in 0..=60 {
            let y = l * (j as f64 / 60.0 - 0.5);
            for i in 0..14 {
                let (a0, a1) = (mid - hw + 2.0 * hw * i as f64 / 14.0, mid - hw + 2.0 * hw * (i + 1) as f64 / 14.0);
                m.beam(
                    Drum::e(a0) * (big + 29.0) + ax * y,
                    Drum::e(a1) * (big + 29.0) + ax * y,
                    5.0,
                    12.0,
                    Drum::e(a0),
                    if j % 10 == 0 { K::WHITE } else { K::STEEL },
                )
            }
        }
        for i in 0..5 {
            let a = mid + hw * (i as f64 - 2.0) * 0.38;
            m.tube(
                Drum::e(a) * (big + 40.0) - ax * (l * 0.5),
                Drum::e(a) * (big + 40.0) + ax * (l * 0.5),
                5.0 - i as f64 % 2.0 * 2.0,
                8,
                [K::WHITE, K::FOIL, K::WHITE][i % 3],
            )
        }
        let (ni, nj) = (16, (l / 105.0) as usize);
        let p = |i: usize, j: usize, rr: f64| {
            Drum::e(wm - hw + 2.0 * hw * i as f64 / ni as f64) * rr + ax * (l * (j as f64 / nj as f64 - 0.5))
        };
        for i in 0..ni {
            for j in 0..nj {
                let e = [p(i, j, big), p(i + 1, j, big), p(i + 1, j + 1, big), p(i, j + 1, big)];
                m.quad(
                    e[0],
                    e[1],
                    e[2],
                    e[3],
                    if hash2(i as u64, j as u64 + 300 * k as u64) % 701 == 0 { K::PANE } else { K::GLASS },
                );
                m.beam(e[0], e[3], 1.4, 5.0, Drum::e(wm), K::WHITE);
                m.beam(e[0], e[1], if j % 6 == 0 { 5.0 } else { 1.8 }, if j % 6 == 0 { 14.0 } else { 6.0 }, Drum::e(wm), K::WHITE)
            }
        }
        for sg in [-1.0, 1.0] {
            let a = wm + sg * hw;
            let e = Drum::e(a);
            for j in 0..nl {
                let (y0, y1) = (l * (j as f64 / nl as f64 - 0.5), l * ((j + 1) as f64 / nl as f64 - 0.5));
                let t = T::new(M::look(-e, ax), e * (big - 4.0) + ax * ((y0 + y1) * 0.5));
                m.block(&t, v(y1 - y0, 10.0, 34.0), 1.0, K::PAVE)
            }
        }
        let e = Drum::e(wm);
        let al = w.open;
        let t = (ax * al.cos() + e * al.sin()).norm();
        let ml = l * 1.02;
        let mw = 2.0 * big * hw.sin() * 1.03;
        let side = ax.cross(e);
        let o = e * (big + 45.0) - ax * (l * 0.5);
        let n = (e * -al.cos() + ax * al.sin()).norm();
        let (a, b) = (12, 64);
        let pane = {
            let mut m = Mesh::new();
            let (pw, pl) = (mw / a as f64, ml / b as f64);
            m.slab(&T::ONE, v(pw - 7.0, pl - 7.0, 1.0), K::MIRROR);
            m.slab(&T::at(v(0., 0., -3.0)), v(pw - 9.0, pl - 9.0, 1.5), K::HULL);
            s.mesh(m)
        };
        for i in 0..a {
            for j in 0..b {
                if q.u() < 0.008 {
                    continue;
                }
                let c = o + side * (((i as f64 + 0.5) / a as f64 - 0.5) * mw) + t * ((j as f64 + 0.5) / b as f64 * ml);
                let f = M(side, n.cross(side), n);
                s.put(pane, base.then(&T::new(f.mul(&M::rot(v(q.n(), q.n(), 0.), 0.0008)), c)), 0)
            }
        }
        for i in 0..=4 {
            let x = side * ((i as f64 / 4.0 - 0.5) * mw) - n * 18.0;
            m.truss(o + x, o + x + t * ml, 26.0, 130, 1.5, n, K::ALU)
        }
        for j in 0..=8 {
            let y = t * (ml * j as f64 / 8.0) - n * 18.0;
            m.truss(o + side * (mw * 0.5) + y, o - side * (mw * 0.5) + y, 22.0, 28, 1.4, n, K::ALU)
        }
        for sg in [-0.5, 0.5] {
            for (f, y) in [(0.45, -0.05), (0.9, 0.42)] {
                m.tube(
                    o + side * (sg * mw) + t * (ml * f),
                    Drum::e(wm + sg * 2.0 * hw) * (big + 26.0) + ax * (l * y),
                    2.6,
                    6,
                    K::STEEL,
                )
            }
        }
    }
    for sg in [-1.0, 1.0] {
        let mut pi: Vec<(f64, f64)> = vec![];
        let mut po = vec![];
        for i in 0..=26 {
            let a = PI * 0.5 * i as f64 / 26.0;
            let bump = 1.0 + 0.0 * a;
            pi.push(((big - 1.0) * a.cos() * bump, sg * (l * 0.5 + big * 0.62 * a.sin())));
            po.push(((big + 24.0) * a.cos(), sg * (l * 0.5 + big * 0.62 * a.sin() + 24.0)))
        }
        {
            let (ni, nj) = (150usize, 620usize);
            let hh = |i: f64, a: f64| {
                let u = PI * 0.5 * i / ni as f64;
                let p = v(a.cos() * u.cos(), a.sin() * u.cos(), u.sin() * 0.7) * 5.0;
                let rg: f64 = (0..6)
                    .map(|k| {
                        let f = 2.03f64.powi(k);
                        0.52f64.powi(k) * (0.5 - noise(p * f + V::all(k as f64 * 5.0), 77 + (sg > 0.0) as u32).abs())
                    })
                    .sum();
                (rg - 0.1).max(-0.05) * 210.0 * step(0.0, 0.18, u) * step(1.5, 1.1, u)
            };
            let p = |i: usize, j: usize| {
                let a = TAU * (j % nj) as f64 / nj as f64;
                let u = PI * 0.5 * i as f64 / ni as f64;
                let k = 1.0 - hh(i as f64, a) / big;
                v(
                    (big - 1.0) * u.cos() * k * a.sin(),
                    sg * (l * 0.5 + big * 0.62 * u.sin() * k),
                    -(big - 1.0) * u.cos() * k * a.cos(),
                )
            };
            let nn = |i: usize, j: usize| {
                let a = p((i + 1).min(ni), j) - p(i.max(1) - 1, j);
                let b = p(i, j + 1) - p(i, j + nj - 1);
                let n = a.cross(b).norm();
                let c = p(i, j);
                if n.dot(v(c.0, c.1 - sg * l * 0.3, c.2)) > 0.0 {
                    -n
                } else {
                    n
                }
            };
            for i in 0..ni {
                for j in 0..nj {
                    let e = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)];
                    let c = p(i, j);
                    let n = nn(i, j);
                    let up = -v(c.0, 0., c.2).norm();
                    let sl = n.dot(up);
                    let wd = fbm(c / 260.0, 4, 0.55, 0.0, 91);
                    let k = if i > ni - 24 {
                        [K::CITY, K::LIME, K::CITY, K::LEAF, K::PAVE, K::OCHRE][(hash2(i as u64 / 3, j as u64 / 9) % 6) as usize]
                    } else if sl < 0.32 + 0.25 * wd {
                        K::ROCK
                    } else if wd > 0.12 {
                        K::LEAF
                    } else if wd < -0.42 && i % 3 == 0 {
                        K::CITY
                    } else {
                        [K::GRASS, K::LAWN][(wd * 9.0).abs() as usize % 2]
                    };
                    m.quadn(
                        e.map(|x| p(x.0, x.1)),
                        e.map(|x| nn(x.0, x.1 % nj)),
                        e.map(|x| (x.1 as f64 * TAU * big / nj as f64, x.0 as f64 * 14.0)),
                        k,
                    )
                }
            }
        }
        for (n, c) in po.windows(2).enumerate() {
            for u in 0..96 {
                let (a0, a1) = (TAU * u as f64 / 96.0, TAU * (u + 1) as f64 / 96.0);
                let z = hash2(n as u64 * 40 + u as u64 / 2, 17 + (sg > 0.0) as u64) % 26;
                m.turned(
                    &ct,
                    c,
                    1,
                    a0,
                    a1,
                    0.9,
                    match z {
                        0 | 1 if n > 14 => K::CITY,
                        2 if n > 20 => K::COPPER,
                        3 => K::WHITE,
                        _ => K::HULL,
                    },
                );
                if u % 6 == 0 {
                    let d = v(a0.cos(), 0., -a0.sin());
                    m.beam(
                        d * (c[0].0 + 3.0) + ax * (c[0].1 + sg * 3.0),
                        d * (c[1].0 + 3.0) + ax * (c[1].1 + sg * 3.0),
                        3.0,
                        7.0,
                        d,
                        K::WHITE,
                    )
                }
            }
        }
        m.torus(&T::new(ct.m, ax * (sg * l * 0.5)), big + 30.0, 16.0, 160, 10, K::WHITE);
        m.turned(
            &ct,
            &[
                (130.0, sg * (l * 0.5 + big * 0.61)),
                (130.0, sg * (l * 0.5 + big * 0.62 + 260.0)),
                (90.0, sg * (l * 0.5 + big * 0.62 + 300.0)),
                (0.0, sg * (l * 0.5 + big * 0.62 + 300.0)),
            ],
            72,
            0.0,
            TAU,
            0.4,
            K::WHITE,
        );
        m.turned(
            &ct,
            &[(131.0, sg * (l * 0.5 + big * 0.62 + 60.0)), (131.0, sg * (l * 0.5 + big * 0.62 + 110.0))],
            72,
            0.0,
            TAU,
            0.4,
            K::CITY,
        )
    }
    s.place(m, *base);
    let _ = h;
    lamps
}
pub fn inside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("pair-valleys");
    let night = g(o, "night", 0.0) > 0.0;
    let mut w = Drum::of(&r, g(o, "open", r.raw.n("shape.open", 38.0)).to_radians());
    let (eu, ev) = (g(o, "eu", -2600.0), g(o, "ev", 250.0));
    for c in &mut w.land {
        c.night = if night { 0.5 } else { 0.0 }
    }
    w.land[0].eye = (eu, ev);
    if let Some(_) = o.get("tu") {
        w.land[0].towns.push((g(o, "tu", 0.), g(o, "tv", 0.), 130.0))
    }
    let mut s = Scene::new();
    let mut lamps = build(&mut s, &r, &w, &T::ONE, true, g(o, "near", 520.0));
    if g(o, "corner", 0.0) > 0.0 {
        let e = w.land[0].floor.at(eu, ev, g(o, "eh", 6.0));
        let mut m = Mesh::new();
        lamps.extend(
            super::homes::corner(
                &mut m,
                &T::new(e.m.mul(&M::rot(v(0., 0., 1.), g(o, "dv", -0.1).atan2(g(o, "du", 1.0)))), e.p),
                r.height,
                night,
                9,
                1,
            )
            .into_iter()
            .map(|p| (p, 0.0)),
        );
        s.place(m, T::ONE)
    }
    if night {
        s.stars = 1.0;
        for (p, k) in lamps {
            if k > 0.0 {
                s.points.push((p, v(1.0, 0.62, 0.30) * k))
            } else {
                s.lamp(p, 0.12, 2.6, 2500.0)
            }
        }
    } else {
        let d = w.day(g(o, "share", 0.8));
        s.suns.push(sun(v(0., 1., 0.), 1.0));
        s.suns.push(d);
        s.far.push(Box::new(Sky {
            big: w.big,
            half: w.len * 0.5 + 300.0,
            low: g(o, "low", 620.0),
            top: g(o, "top", 1150.0),
            much: g(o, "much", 0.42),
            thick: 0.012,
            suns: vec![d],
            win: PI / (2 * w.n) as f64,
            day: v(2.2, 2.6, 3.2),
            seed: 33,
        }))
    }
    s.murk = Some(wheel::haze(g(o, "haze", 0.5), 9000.0));
    let e = w.land[0].floor.at(eu, ev, g(o, "eh", 6.0));
    let d = e.m.ap(v(g(o, "du", 1.0), g(o, "dv", -0.1), g(o, "dh", 0.18)));
    (s, cam(e.p, e.p + d, e.m.2, 22.0))
}
pub fn outside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("pair-valleys");
    let w = Drum::of(&r, g(o, "open", 32.0).to_radians());
    let mut s = Scene::new();
    let to = v(0.0, 1.0, 0.0);
    s.suns.push(sun(to, 1.0));
    s.suns.push(w.day(0.7));
    let gap = 4.6 * r.radius;
    let turn = g(o, "t", 0.3);
    let mut m = Mesh::new();
    build(&mut s, &r, &w, &T::new(M::rot(v(0., 1., 0.), turn), V::default()), true, 0.0);
    build(&mut s, &r, &w, &T::new(M::rot(v(0., 1., 0.), -turn + 0.5), v(gap * 2.0, 0., 0.)), false, 0.0);
    let ye = w.len * 0.5 + w.big * 0.62 + 160.0;
    for sg in [-1.0, 1.0] {
        for z in [-60.0, 60.0] {
            m.truss(v(0., sg * ye, z), v(gap * 2.0, sg * ye, z), 40.0, 190, 2.2, v(0., 1., 0.), K::ALU)
        }
        for x in [0.0, gap * 2.0] {
            m.torus(&T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), v(x, sg * ye, 0.)), 150.0, 22.0, 80, 12, K::WHITE)
        }
    }
    {
        let h = Hand::of(&r);
        let y0 = w.len * 0.5 + w.big * 0.62 + 300.0;
        let ct = T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), V::default());
        m.turned(
            &ct,
            &[
                (60.0, y0 - 4.0),
                (60.0, y0 + 30.0),
                (96.0, y0 + 40.0),
                (96.0, y0 + 120.0),
                (70.0, y0 + 134.0),
                (30.0, y0 + 138.0),
                (30.0, y0 + 190.0),
                (0.0, y0 + 190.0),
            ],
            72,
            0.0,
            TAU,
            0.3,
            K::WHITE,
        );
        m.turned(&ct, &[(96.4, y0 + 92.0), (96.4, y0 + 112.0)], 90, 0.0, TAU, 0.3, K::CITY);
        for y in [46.0, 84.0, 118.0] {
            m.torus(&T::new(ct.m, v(0., y0 + y, 0.)), 97.0, 1.6, 90, 8, K::COPPER)
        }
        for (y, n, z) in [(62.0, 9, 9.0), (166.0, 5, 6.0)] {
            let j = J::read(&format!(
                "{{\"p\":\"docks\",\"y\":{},\"r\":{},\"n\":{n},\"size\":{z}}}",
                y0 + y,
                if y < 100.0 { 96.0 } else { 30.0 }
            ))
            .expect("the docks template inserts finite numbers into a fixed JSON object");
            super::kinds::part(&mut s, &mut m, &j, &h, 5)
        }
        for i in 0..26 {
            let a = TAU * i as f64 / 26.0;
            let d = v(a.cos(), 0., a.sin());
            let c = d * 88.0 + v(0., y0 + 126.6, 0.);
            rail(&mut m, &T::at(c), V::default(), v(-d.2, 0., d.0) * 6.0, v(0., 1., 0.), &h);
            if i % 3 == 0 {
                suited(&mut m, &T::new(M::look(v(0., 1., 0.), d), c + v(0., 0.3, 0.)), i as u64)
            }
        }
        let mut q = R::new(5, 5);
        for i in 0..14u64 {
            let mut c = Mesh::new();
            super::cycler::tug(&mut c, &T::ONE, &h, i);
            s.place(
                c,
                T::new(M::look(q.ball(), v(0.1, 1., 0.)).scale(1.6), v(q.n() * 160.0, y0 + 190.0 + 130.0 * q.u(), q.n() * 160.0)),
            )
        }
    }
    s.place(m, T::ONE);
    let rp = 6.36e6;
    let up = v(g(o, "wx", 0.2), g(o, "wy", 0.5), g(o, "wz", -1.0)).norm();
    let mut p = Globe::new(up * (rp + g(o, "alt", 6.0e6)), rp, Kind::Living, 4);
    p.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 2.2));
    p.cloud = 0.55;
    s.far.push(Box::new(p));
    (
        s,
        cam(
            v(g(o, "ex", -9000.0), g(o, "ey", 15000.0), g(o, "ez", 9000.0)),
            v(g(o, "lx", 4000.0), g(o, "ly", 1200.0), g(o, "lz", 0.0)),
            v(0., 0., 1.),
            28.0,
        ),
    )
}
