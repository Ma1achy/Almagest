impl Extra {
    fn antler(&self, b: &Body, rest: &[Fr], fine: f32) -> (Mesh, Vec<[f32; 2]>) {
        let l = &self.line;
        let (len, r, tines, spread) =
            (l.or("len", 0.9), l.or("r", 0.023), l.or("tines", 5.0).round() as usize, l.or("spread", 0.75));
        let f = rest[self.at.b];
        let s = if self.side < 0.0 { -1.0 } else { 1.0 };
        let c = self.at.at(&b.bones, rest);
        let mut rg = Rng::new(b.who.seed, 77 + (s > 0.0) as u64);
        let mut j = |a: f32| (rg.u() - 0.5) * 2.0 * a;
        let fw = V(f.a.0, f.a.1, 0.0).unit();
        let up = V(0.0, 0.0, 1.0);
        let out = up.cross(fw) * s;
        let g = |x: f32, y: f32, z: f32| fw * x + out * y + up * z;
        let k = len;
        let sp = spread * 0.5;
        let bm: Vec<V> = [
            (0.0, 0.0, 0.0),
            (-0.07, 0.07, 0.10),
            (-0.17, 0.62 * sp / k * 1.05, 0.27),
            (-0.24, sp / k, 0.50),
            (-0.20, sp / k * 1.02, 0.72),
            (-0.13, sp / k * 0.90, 0.90),
        ]
        .iter()
        .map(|q| c + g(q.0 + j(0.012), q.1 + j(0.012), q.2) * k)
        .collect();
        let mut tubes = vec![];
        let mut add = |p: &[V], rs: &[f32]| {
            let n = p.len();
            let mut sec = vec![];
            for i in 0..=(n - 1) * 8 {
                let q = (i / 8).min(n - 2);
                let u = (i - q * 8) as f32 / 8.0;
                let g = |k: i32| p[k.max(0).min(n as i32 - 1) as usize];
                let (a, b, c, d) = (g(q as i32 - 1), g(q as i32), g(q as i32 + 1), g(q as i32 + 2));
                let (m0, m1) = ((c - a) * 0.5, (d - b) * 0.5);
                let (u2, u3) = (u * u, u * u * u);
                let x = b * (2.0 * u3 - 3.0 * u2 + 1.0) + m0 * (u3 - 2.0 * u2 + u) + c * (3.0 * u2 - 2.0 * u3) + m1 * (u3 - u2);
                let t = (b * (6.0 * u2 - 6.0 * u)
                    + m0 * (3.0 * u2 - 4.0 * u + 1.0)
                    + c * (6.0 * u - 6.0 * u2)
                    + m1 * (3.0 * u2 - 2.0 * u))
                    .unit();
                let (e, h) = basis(t);
                let r = rs[q] + (rs[q + 1] - rs[q]) * u;
                sec.push(Sec { c: x, t, u: e, s: h, up: r, dn: r, w: r, eu: 2.0, ed: 2.0, bend: 0.0, b: (0, 0, 0.0) });
            }
            let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
            for s in &sec {
                lo = lo.min(s.c - V::all(s.w));
                hi = hi.max(s.c + V::all(s.w));
            }
            tubes.push(Tube { part: 0, kind: Kind::Bone, axis: crate::axis::Axis::new(&sec), sec, k: 0.014, lo, hi, ball: None });
        };
        add(&bm, &[r * 1.15, r, r * 0.86, r * 0.80, r * 0.78, r * 0.55]);
        add(&[c - g(0.0, 0.0, 0.03), c + g(-0.004, 0.004, 0.012)], &[r * 0.90, r * 1.26]);
        let tine = |add: &mut dyn FnMut(&[V], &[f32]), at: V, d: V, bend: V, tl: f32, tr: f32| {
            add(
                &[at, at + d * (tl * 0.35), at + d * (tl * 0.7) + bend * (tl * 0.10), at + d * tl + bend * (tl * 0.30)],
                &[tr, tr * 0.84, tr * 0.62, tr * 0.12],
            )
        };
        if tines >= 1 {
            tine(
                &mut add,
                mix(bm[0], bm[1], 0.35),
                g(0.93, 0.30, 0.10 + j(0.05)).unit(),
                up,
                0.34 * k * (1.0 + j(0.1)),
                r * 0.70,
            );
        }
        if tines >= 5 {
            tine(
                &mut add,
                mix(bm[1], bm[2], 0.15),
                g(0.80, 0.42, 0.36 + j(0.06)).unit(),
                up,
                0.26 * k * (1.0 + j(0.15)),
                r * 0.58,
            );
        }
        if tines >= 3 {
            tine(
                &mut add,
                mix(bm[2], bm[3], 0.75),
                g(0.86, 0.22, 0.34 + j(0.08)).unit(),
                up,
                0.24 * k * (1.0 + j(0.12)),
                r * 0.60,
            );
        }
        let top = bm[5];
        let n = tines
            .saturating_sub(if tines >= 5 {
                3
            } else if tines >= 3 {
                2
            } else {
                1
            })
            .max(1);
        for i in 0..n {
            let a = if n == 1 { 0.0 } else { i as f32 / (n - 1) as f32 - 0.5 };
            tine(
                &mut add,
                mix(bm[4], top, 0.75 + 0.25 * (i % 2) as f32),
                g(0.15 + 1.25 * a + j(0.08), -0.15 - 0.4 * a.abs() + 0.5 * a, 0.95).unit(),
                g(-0.2, -1.0, 0.2),
                (0.24 - 0.05 * a.abs()) * k * (1.0 + j(0.15)),
                r * 0.60,
            );
        }
        let fl = Field::new(tubes, vec![], vec![], 0.0, 1.0);
        let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
        for t in &fl.tubes {
            lo = lo.min(t.lo);
            hi = hi.max(t.hi);
        }
        let h = |p: V| {
            let d = fl.at(p);
            if d.abs() > 0.012 {
                return d;
            }
            let q = p - c;
            let low = smooth(0.55 * k, 0.05 * k, q.len());
            let fur = noise(V(q.0 * 170.0, q.1 * 170.0, q.2 * 26.0));
            d - 0.0009 * fur - low * 0.0026 * smooth(0.25, 0.75, noise(p * 210.0))
        };
        let mut m = net(&h, lo - V::all(0.02), hi + V::all(0.02), 0.0035 * fine.max(0.6));
        main_piece(&mut m);
        let uv =
            m.p.iter()
                .map(|p| {
                    let (_, _, _) = (0, 0, 0);
                    [((*p - c).len() / k).min(1.0), {
                        let mut b = 9.0f32;
                        for (ti, t) in fl.tubes.iter().enumerate() {
                            if ti == 1 {
                                continue;
                            }
                            let (d, a) = t.dist(*p);
                            if d < 0.01 {
                                b = b.min((t.sec.len() - 1) as f32 - a);
                            }
                        }
                        sat(1.0 - b / 10.0)
                    }]
                })
                .collect();
        (m, uv)
    }
}
