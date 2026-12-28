fn crowd(s: &mut Scene, eye: V, look: V, o: &O, t: f64) {
    let n = g(o, "crowd", 9.0) as usize;
    if n == 0 {
        return;
    }
    let f = v(look.0 - eye.0, look.1 - eye.1, 0.).norm();
    let r = v(f.1, -f.0, 0.);
    let names = ["up", "both", "stand", "wave", "sit", "up", "both", "wave", "stand", "up", "both", "sit", "wave", "up"];
    let mut q = R::new(g(o, "folk", 5.0) as u64, 8);
    for i in 0..n {
        let side = if i % 2 == 0 { -1.0 } else { 1.0 };
        let d = q.r(3.0, 8.5);
        let w = side * (0.13 + 0.45 * q.u()) * d;
        let p = eye + f * d + r * w;
        let name = names[i % names.len()];
        let z = shore(p.0, p.1);
        let mi = FOLK.with(|f| f.borrow()[name]);
        let lively = name == "both" || name == "wave" || name == "up";
        let (hw, hp) = if lively { (q.r(8.0, 11.0), q.r(0., 6.)) } else { (0.0, 0.0) };
        let hop = if lively && t > 0.4 { (0.11 * (hw * t + hp).sin()).max(0.0) } else { 0.0 };
        let z = z + hop;
        let to = v(-p.0, -p.1, 0.).norm();
        let back = (eye.1 - p.1).atan2(eye.0 - p.0);
        let a = if i % 4 == 1 || i % 7 == 3 { back + 0.45 * q.n() } else { to.1.atan2(to.0) + 0.25 * q.n() };
        let k = q.r(0.86, 1.08);
        s.put(mi, T::new(M::rot(v(0., 0., 1.), a).scale(k), v(p.0, p.1, z - if name == "sit" { 0.0 } else { 0.01 })), i as u64)
    }
    if g(o, "pole", 1.0) == 0.0 {
        return;
    }
    let c = eye + f * 6.0 + r * -3.3;
    let mut m = Mesh::new();
    let fl = flag(1.9, 0.0, 9);
    m.add(&fl, &T::new(M::rot(v(0., 0., 1.), (-f.0).atan2(f.1) + 0.35), v(c.0, c.1, shore(c.0, c.1))));
    s.place(m, T::ONE)
}
trait PutMesh {
    fn put_mesh(&mut self, m: Mesh, t: T, seed: u64);
}
impl PutMesh for Scene {
    fn put_mesh(&mut self, m: Mesh, t: T, seed: u64) {
        let i = self.mesh(m);
        self.put(i, t, seed)
    }
}

pub fn yard(o: &O, kind: BandKind) -> (Scene, Cam) {
    let b = Band::new(kind);
    let mut s = Scene::new();
    ready_paint(&mut s);
    let el = g(o, "sunup", 6.0).to_radians();
    let az = g(o, "sunaz", 149.0).to_radians();
    s.suns.push(sun(v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin()), 1.0));
    s.far.push(Box::new(sky_orb("here", &b, o, 6.24e6, 25.0)));
    s.stars = 0.0;
    let h = |x: f64, y: f64| {
        0.35 * noise(v(x / 9.0, y / 9.0, 0.), 3)
            + 1.6 * noise(v(x / 60.0, y / 60.0, 0.), 4)
            + 8.0 * step(-200.0, -900.0, x)
            + 60.0 * step(-1500.0, -6000.0, x) * (1.0 + fbm(v(x / 2500., y / 2500., 0.), 5, 0.5, 0.01, 6))
    };
    let lane = |y: f64| (y / 17.0 - (y / 17.0).round()).abs() * 17.0;
    let paint = |x: f64, y: f64, _z: f64, _n: f64| {
        let n = noise(v(x / 5.0, y / 5.0, 0.), 7);
        if x < -420.0 + 30.0 * n {
            K::GRASS as u16
        } else if lane(y) < 2.6 {
            K::ROAD as u16
        } else {
            id(P::SOIL)
        }
    };
    let eye = v(g(o, "ex", 0.0), g(o, "ey", 0.3), h(0.0, 0.3) + g(o, "eh", 2.1));
    let look = v(-100.0, g(o, "ly", 6.0), g(o, "lz", -2.0));
    s.place(rings(&h, &paint, eye, look, 0.2, 14000.0, 800), T::ONE);
    let mut kinds: Vec<(usize, f64, f64)> = vec![];
    for i in 0..64u64 {
        let mut q = R::new(500 + i, 1);
        let r = [0.5, 0.8, 1.1, 1.5, 2.1][q.i(5)] * q.r(0.85, 1.2);
        let mut m = Mesh::new();
        let tone = [P::CREAM, P::BRICK, P::RUST, P::TIN, P::RUST, P::RUST, P::TEAL][q.i(7)];
        let mut size = r;
        match i % 8 {
            0 | 1 | 2 => {
                let l = r * q.r(1.6, 5.0);
                tank(&mut m, r, l, tone, &mut q);
                if q.u() < 0.6 {
                    with(&mut m, P::TIN, |m| {
                        m.turned(&T::at(v(0., 0., l)), &[(r, 0.0), (r * 0.8, r * 0.35), (0.001, r * 0.5)], 40, 0.0, TAU, 1.0, W)
                    })
                }
                with(&mut m, P::SOOT, |m| {
                    m.turned(&T::ONE, &[(r * 0.97, 0.02), (r * 0.5, r * 0.15), (0.001, r * 0.2)], 40, 0.0, TAU, 1.0, W)
                });
                size = l * 0.5
            }
            3 => bell(&mut m, v(0., 0., r), r * 0.8, r * 1.2),
            4 => {
                let g0 = q.r(1.8, 4.6);
                with(&mut m, tone, |m| m.turned(&T::ONE, &[(r, -r), (r * 1.01, r)], 30, 0.0, g0, 0.8, W));
                with(&mut m, P::TIN, |m| {
                    for j in 0..6 {
                        let a = g0 * j as f64 / 5.0;
                        m.rod(
                            v(a.cos() * r * 0.98, a.sin() * r * 0.98, -r),
                            v(a.cos() * r * 0.98, a.sin() * r * 0.98, r),
                            0.04 * r,
                            6,
                            W,
                        )
                    }
                })
            }
            5 => {
                for p in 0..5 {
                    let y = p as f64 * r * 0.42;
                    with(&mut m, if p % 2 == 0 { P::WOOD } else { P::BRICK }, |m| {
                        m.plate(
                            &T::ONE,
                            &[(y, 0.0), (y + r * 0.4, -0.1 * r), (y + r * 0.4, r * 2.4 - y * 0.8), (y, r * 2.6 - y * 0.8)],
                            0.09 * r,
                            W,
                        )
                    })
                }
                size = 0.1 * r
            }
            6 => {
                let (c, _) = {
                    let k = Rocket {
                        goal: "x".into(),
                        stages: vec![Stage { r, len: r, engines: 1, ..Default::default() }],
                        seed: 500 + i,
                        struts: 1,
                        fins: 4,
                        ..Default::default()
                    };
                    rocket(&k, 1, false, true)
                };
                m.add(&c, &T::ONE);
                size = r
            }
            _ => {
                let mut z = 0.0;
                for _ in 0..40 {
                    let a = q.r(-0.25, 0.25);
                    let y = q.r(-0.5, 0.5);
                    let l = q.r(1.2, 3.8);
                    z += 0.012;
                    let p = [P::TIN, P::BRICK, P::WOOD, P::RUST][q.i(4)];
                    with(&mut m, p, |m| {
                        m.rod(
                            v(-l * 0.5 * a.cos(), y - l * 0.5 * a.sin(), z),
                            v(l * 0.5 * a.cos(), y + l * 0.5 * a.sin(), z + 0.02),
                            0.035,
                            6,
                            W,
                        )
                    })
                }
                size = 0.0
            }
        }
        let mi = s.mesh(m);
        kinds.push((mi, r, size))
    }
    let mut q = R::new(8, 8);
    let mut n = 0;
    for row in -16..=16i32 {
        let y0 = row as f64 * 17.0 + 8.5;
        let mut x = 6.0f64;
        while x > -430.0 {
            let kd = q.i(64);
            let (mi, r, size) = kinds[kd];
            let typ = kd % 8;
            x -= r * 1.4 + 1.2 + q.r(0.0, 1.5);
            let y = y0 + q.r(-1.6, 1.6);
            let z = h(x, y);
            if (x - eye.0).hypot(y - eye.1) < 4.5 + r {
                continue;
            }
            let spin = M::rot(v(0., 0., 1.), q.r(0., TAU));
            let k = q.u();
            let t = match typ {
                0 | 1 | 2 if k < 0.62 => {
                    let l = M::rot(v(0., 1., 0.), PI * 0.5);
                    T::new(spin.mul(&l), v(x, y, z + r * 0.93))
                }
                0 | 1 | 2 => T::new(spin.mul(&M::rot(v(1., 0., 0.), 0.12 * q.n())), v(x, y, z - 0.3)),
                3 => {
                    if k < 0.5 {
                        T::new(spin.mul(&M::rot(v(1., 0., 0.), PI)), v(x, y, z + r * 1.2))
                    } else {
                        T::new(spin.mul(&M::rot(v(1., 0., 0.), 1.45)), v(x, y, z + r * 0.75))
                    }
                }
                4 => T::new(spin.mul(&M::rot(v(1., 0., 0.), 1.5 + 0.2 * q.n())), v(x, y, z + r * 0.6)),
                5 => T::new(spin.mul(&M::rot(v(1., 0., 0.), 0.22 + 0.1 * q.u())), v(x, y, z - 0.2)),
                6 => T::new(
                    spin.mul(&M::rot(v(1., 0., 0.), if k < 0.6 { 0.2 * q.n() } else { 2.0 })),
                    v(x, y, z + if k < 0.6 { 0.0 } else { r }),
                ),
                _ => T::new(spin, v(x, y, z)),
            };
            s.put(mi, t, n);
            n += 1;
            x -= size * 0.8;
            if typ < 3 && k < 0.62 && q.u() < 0.22 {
                let (m2, r2, _) = kinds[q.i(8) * 8];
                s.put(m2, T::new(spin.mul(&M::rot(v(0., 1., 0.), PI * 0.5)), v(x + r, y, z + r * 1.86 + r2 * 0.93)), n)
            }
        }
    }
    for i in 0..9 {
        let (x, y) = (-14.0 - 26.0 * i as f64, if i % 2 == 0 { 3.0 } else { -2.6 });
        let z = h(x, y);
        let mut m = Mesh::new();
        let l = v(x + 0.5, y, z + 3.4);
        with(&mut m, P::WOOD, |m| {
            m.rod(v(x, y, z - 0.3), v(x + 0.1, y, z + 3.6), 0.06, 8, W);
            m.rod(v(x + 0.1, y, z + 3.55), l + v(0., 0., 0.15), 0.03, 6, W)
        });
        m.ball(&T::at(l), 0.09, 14, K::LAMP);
        s.place(m, T::ONE);
        s.lamp(l, 0.09, 1.6, 2700.0)
    }
    for (name, x, y, a, d) in [
        ("stand", -6.5, -2.05, 0.35, Dress::Smock),
        ("sit", -7.4, -0.35, 0.0, Dress::Smock),
        ("wave", -21.0, 1.1, 0.1, Dress::Smock),
        ("up", -34.0, -1.0, 1.2, Dress::Smock),
    ] {
        let z = h(x, y);
        s.place(person(name, d, 1.6), T::new(M::rot(v(0., 0., 1.), a), v(x, y, z)))
    }
    {
        let mut m = Mesh::new();
        let (x, y) = (-6.12, -2.12);
        let z = h(x, y);
        with(&mut m, P::WOOD, |m| m.rod(v(x, y, z + 0.06), v(x - 0.12, y + 0.10, z + 1.02), 0.014, 8, W));
        with(&mut m, P::STRAW, |m| {
            for i in 0..60 {
                let mut q = R::new(i, 2);
                m.rod(v(x, y, z + 0.16), v(x + q.r(-0.11, 0.11), y + q.r(-0.07, 0.07), z + 0.01), 0.003, 4, W)
            }
        });
        let (c, z2) = (v(-7.55, -0.35, 0.), h(-7.5, -0.35));
        with(&mut m, P::BRICK, |m| m.block(&T::at(v(c.0, c.1, z2 + 0.11)), v(0.5, 0.6, 0.24), 0.02, W));
        s.place(m, T::ONE)
    }
    meadow(&mut s, eye, look, &h, 40.0, 2500, 0.6);
    (s, Cam { eye, look, up: v(0., 0., 1.), lens: g(o, "lens", 28.0), open: 0.0, sharp: 10.0 })
}
