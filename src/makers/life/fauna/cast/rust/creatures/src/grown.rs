impl Grown {
    pub fn new(k: &Green, world: &World, fine: f64) -> Grown {
        let l = Lot(k.seed ^ 0x9E37);
        let mut g = Grown {
            k: k.clone(),
            tree: Tree { rods: vec![], modes: vec![], of: vec![], hz: 1.0, leafy: 1.0 },
            runs: vec![],
            leaves: vec![],
            fine,
        };
        let mut rods = vec![];
        let sun = if world.locked { V(0.75, -0.55, 0.30).unit() } else { V(0.1, 0.05, 1.0).unit() };
        let r0 = k.axes[0].r * k.tall;
        for s in 0..k.stems {
            let a = TAU * (s as f64 + 0.35 * l.u(90 + s as u64)) / k.stems as f64;
            let out = V(a.cos(), a.sin(), 0.0);
            let (p, d) = match k.habit {
                Habit::Stilts => (out * (0.20 * k.tall), (Z * 0.55 - out * 0.20).unit()),
                Habit::Cage => (out * (0.16 * k.tall), (Z + out * 0.42).unit()),
                Habit::Whips => (out * (r0 * 2.0), (Z + out * (0.25 + 0.35 * l.u(70 + s as u64))).unit()),
                _ => (
                    out * if k.stems > 1 { r0 * 3.0 + 0.05 * k.tall } else { 0.0 },
                    (Z + out * if k.stems > 1 { 0.35 * l.u(70 + s as u64) } else { 0.08 }).unit(),
                ),
            };
            let f = if k.stems > 1 && k.habit != Habit::Stilts && k.habit != Habit::Cage {
                l.r(50 + s as u64, 0.6, 1.0)
            } else {
                1.0
            };
            g.stem(&mut rods, p, d, 0, k.tall * f * k.axes[0].l, r0, usize::MAX, l.sub(s as u64), sun, a);
        }
        let leafy = (k.organ.l / 0.3).clamp(0.6, 1.8);
        g.tree = Tree::new(rods, leafy);
        g
    }
    #[allow(clippy::too_many_arguments)]
    fn stem(&mut self, rods: &mut Vec<Rod>, p0: V, d0: V, order: usize, len: f64, r0: f64, up: usize, l: Lot, sun: V, home: f64) {
        let k = self.k.clone();
        let a = k.axes[order];
        let n = [16, 8, 5][order.min(2)];
        let mut p = p0;
        let mut d = d0;
        let mut run = vec![];
        let mut rr = vec![];
        let mut last = up;
        let st = len / n as f64;
        let b0 = R::look(d0, sun);
        let (ph1, ph2) = (l.u(1) * TAU, l.u(2) * TAU);
        for i in 0..n {
            let t = (i as f64 + 1.0) / n as f64;
            let w = a.crook * 1.7 / n as f64;
            d = d + b0.1 * (w * (t * 5.0 + ph1).sin()) + b0.2 * (w * (t * 4.1 + ph2).sin());
            d += Z * (a.up * 1.6 / n as f64 * if order == 0 { 0.6 * if a.up < 0.0 { 2.6 * t } else { 1.0 } } else { 1.0 });
            if a.coil != 0.0 {
                let q = TAU * a.coil * t;
                d = (V(q.cos(), q.sin(), 0.0) * (0.95 - 0.5 * t) + Z * 0.62).unit();
            }
            if k.habit == Habit::Cage && order == 0 {
                let q = V(home.cos(), home.sin(), 0.0);
                d = (Z * (1.0 - 0.35 * t) + q * (0.55 * (1.0 - 2.05 * t))).unit();
            }
            if k.habit == Habit::Fan && order > 0 {
                let nrm = V(sun.0, sun.1, 0.0);
                let nrm = if nrm.len() < 0.2 { X } else { nrm.unit() };
                d = d - nrm * (d.dot(nrm) * 0.75);
            }
            d = d.unit();
            let e = p + d * st;
            let e = if e.2 < 0.01 * k.tall { V(e.0, e.1, 0.01 * k.tall) } else { e };
            let r = r0
                * (1.0 - (1.0 - a.taper) * t.powf(0.8))
                * (1.0 + a.swell * (-((t - 0.45) / 0.28).powi(2)).exp())
                * if order == 0 && up == usize::MAX { 1.0 + 0.8 * (-t * 9.0).exp() } else { 1.0 };
            rods.push(Rod { a: p, b: e, r: r.max(0.0008 * k.tall), up: last, order });
            last = rods.len() - 1;
            run.push(last);
            rr.push(r.max(0.0008 * k.tall));
            p = e;
        }
        if let Some(c) = k.axes.get(order + 1) {
            let mut w = l.u(3) * TAU;
            for j in 0..c.n {
                let t = mix(c.from, 0.985, (j as f64 + 0.3 * l.u(100 + j as u64)) / c.n as f64);
                let i = ((t * n as f64) as usize).min(n - 1);
                let q = rods[run[i]];
                let f = R::look(q.b - q.a, sun);
                w += if k.habit == Habit::Tiers { TAU / 6.0 + if j % 6 == 0 { 0.4 } else { 0.0 } } else { c.phi };
                let t = if k.habit == Habit::Tiers {
                    c.from + (0.985 - c.from) * ((j / 6) as f64 + 0.5) / (c.n as f64 / 6.0).ceil()
                } else {
                    t
                };
                let i = if k.habit == Habit::Tiers { ((t * n as f64) as usize).min(n - 1) } else { i };
                let q = if k.habit == Habit::Tiers { rods[run[i]] } else { q };
                let an = if k.habit == Habit::Globe {
                    (1.0 - 2.0 * (j as f64 + 0.5) / c.n as f64 * 0.86).acos()
                } else {
                    c.angle * (1.1 - 0.3 * t)
                };
                let side = f.1 * w.cos() + f.2 * w.sin();
                let z = (f.0 * an.cos() + side * an.sin()).unit();
                let size = match k.habit {
                    Habit::Tiers => 1.35 - 0.95 * (t - c.from) / (1.0 - c.from),
                    Habit::Spiral => 1.2 - 0.6 * t,
                    _ => 1.0,
                } * l.r(200 + j as u64, 0.82, 1.18);
                let from = if order == 0 { len / k.axes[0].l } else { len };
                let base = rods[run[i]].b;
                let _ = q;
                self.stem(
                    rods,
                    base,
                    z,
                    order + 1,
                    from * c.l * size,
                    rods[run[i]].r * c.r,
                    run[i],
                    l.sub(300 + j as u64),
                    sun,
                    home,
                );
            }
        }
        let ring = k.organ.wrap > 0.9;
        let tip = k.axes.len() == order + 1;
        if tip {
            let f = R::look(d, sun);
            for j in 0..k.organ.count {
                let w = j as f64 * 2.39996 + l.u(4) * 6.0;
                let lean = if ring { 0.1 * l.u(5) } else { 0.55 + 0.5 * l.u(400 + j as u64) };
                let z = (f.0 * lean.cos() + (f.1 * w.cos() + f.2 * w.sin()) * lean.sin() - Z * (0.4 * k.organ.droop)).unit();
                self.leaves.push(Leaf {
                    rod: last,
                    x: sun,
                    z,
                    l: k.organ.l * l.r(500 + j as u64, 0.75, 1.2),
                    seed: hash(l.0, j as u64),
                });
            }
            for j in 0..k.along {
                let t = 0.25 + 0.72 * (j as f64 + 0.3 * l.u(600 + j as u64)) / k.along as f64;
                let i = ((t * n as f64) as usize).min(n - 1);
                let q = rods[run[i]];
                let f = R::look(q.b - q.a, sun);
                let w = j as f64 * if k.habit == Habit::Whips { PI } else { 2.39996 };
                let z = (f.0 * 0.55 + (f.1 * w.cos() + f.2 * w.sin()) - Z * (0.4 * k.organ.droop)).unit();
                self.leaves.push(Leaf {
                    rod: run[i],
                    x: sun,
                    z,
                    l: k.organ.l * 0.8 * (1.15 - 0.5 * t),
                    seed: hash(l.0, 700 + j as u64),
                });
            }
        }
        self.runs.push((run, rr));
    }
    pub fn sheets(&self, w: &Wind, place: V, t: f64) -> Vec<Sheet> {
        let q = self.tree.pose(w, place, t);
        let dn = crate::rig::dn;
        let mut o = Sheet { gloss: 0.12, ..Default::default() };
        let k = &self.k;
        for (run, rr) in &self.runs {
            let first = q[run[0]].0;
            let pts: Vec<V> = std::iter::once(first).chain(run.iter().map(|&i| q[i].1)).collect();
            let big = rr[0] / k.tall;
            let m = ((if big > 0.02 {
                18.0
            } else if big > 0.006 {
                9.0
            } else {
                5.0
            }) * self.fine)
                .max(4.0) as usize;
            let base = o.p.len() as u32;
            let mut x = R::look(pts[1] - pts[0], X).1;
            let mut s = 0.0;
            for (i, p) in pts.iter().enumerate() {
                let d = (pts[(i + 1).min(pts.len() - 1)] - pts[i.max(1) - 1]).unit();
                x = x.off(d).unit();
                let y = d.cross(x);
                let r = if i == 0 { rr[0] * 1.05 } else { rr[i - 1] };
                if i > 0 {
                    s += (*p - pts[i - 1]).len();
                }
                for j in 0..m {
                    let a = TAU * j as f64 / m as f64;
                    let rib = 1.0 + 0.07 * (a * 5.0 + s / k.tall * 9.0).sin();
                    let n = x * a.cos() + y * a.sin();
                    o.p.push(dn(*p + place + n * (r * rib)));
                    o.n.push(dn(n));
                    let q = n * (2.2 / r.max(1e-4) * r) + Z * (s / r.max(0.004));
                    let tone = 0.62
                        + 0.42
                            * ::body::vector::noise(F((q.0 * 1.6) as f32, (q.1 * 1.6) as f32, (s / rr[0].max(0.01) * 1.3) as f32))
                                as f64
                        + 0.34
                            * ::body::vector::noise(F((n.0 * 7.0) as f32, (n.1 * 7.0) as f32, (s / rr[0].max(0.01) * 0.9) as f32))
                                as f64;
                    o.c.push(mixf(k.bark, k.leaf, 0.35 * (1.0 - big / 0.02).clamp(0.0, 1.0)) * tone as f32);
                }
            }
            for i in 0..pts.len() as u32 - 1 {
                for j in 0..m as u32 {
                    let (a, b) = (base + i * m as u32 + j, base + i * m as u32 + (j + 1) % m as u32);
                    o.t.push([a, b, a + m as u32]);
                    o.t.push([b, b + m as u32, a + m as u32]);
                }
            }
            let c = o.p.len() as u32;
            let e = pts[pts.len() - 1];
            let d = (e - pts[pts.len() - 2]).unit();
            o.p.push(dn(e + place + d * (rr[rr.len() - 1] * 0.8)));
            o.n.push(dn(d));
            o.c.push(k.bark);
            let b = c - m as u32;
            for j in 0..m as u32 {
                o.t.push([b + j, b + (j + 1) % m as u32, c]);
            }
        }
        let mut f = Sheet { gloss: 0.30, thin: 0.55, ..Default::default() };
        for l in &self.leaves {
            let (_, e, r) = q[l.rod];
            let (a, b) = leaf(w, place + e, t, l.seed);
            let z = r.of(l.z);
            let fr = R::look(z, l.x);
            let calm = (0.35 / (0.35 + l.l)).sqrt();
            let fr = R::about(z, a * calm).then(R::about(fr.1, b * calm)).then(fr);
            self.sheet(&mut f, e + place, fr, l);
        }
        vec![o, f]
    }
    fn sheet(&self, o: &mut Sheet, at: V, fr: R, l: &Leaf) {
        let g = &self.k.organ;
        let ring = g.wrap > 0.05;
        let many = self.leaves.len() > 700;
        let nu = ((if ring {
            40.0 * g.wrap.max(0.4)
        } else if many {
            6.0
        } else {
            9.0
        }) * self.fine)
            .max(2.0) as usize
            * if ring && many { 1 } else { 1 };
        let nv = ((if many { 7.0 } else { 11.0 }) * self.fine).max(3.0) as usize;
        let base = o.p.len() as u32;
        let sd = chance(l.seed, 5) * 9.0;
        let ln = l.l;
        let prof: Vec<(f64, f64)> = {
            let mut v = vec![(0.0, 0.0)];
            let (mut x, mut z) = (0.0, 0.0);
            for i in 0..nv {
                let t = (i as f64 + 0.5) / nv as f64;
                let a = g.lift + g.turn * t * t * 1.3;
                x += a.sin() / nv as f64;
                z += a.cos() / nv as f64;
                v.push((x * ln, z * ln));
            }
            v
        };
        for (j, &(r, z)) in prof.iter().enumerate() {
            let v = j as f64 / nv as f64;
            for i in 0..=nu {
                let u = i as f64 / nu as f64;
                let edge = (u - 0.5).abs() * 2.0;
                let ruf = g.ruffle * ln * 0.30 * v.powi(3) * (TAU * u * (3.0 + g.lobes) + sd).sin();
                let lob = 1.0
                    - 0.30 * sat(g.lobes / 8.0) * v * v * (0.5 - 0.5 * (TAU * u * g.lobes).cos())
                    - g.split
                        * 0.55
                        * smooth(0.99 - 0.8 * g.split, 1.0, v)
                        * smooth(0.55, 0.95, (frac(u * g.lobes.max(1.0)) - 0.5).abs() * 2.0);
                let p = if ring {
                    let a = (u - 0.5) * TAU * g.wrap;
                    let rr = (r * lob + 0.02 * ln).max(0.0);
                    fr.0 * (z + ruf) + fr.2 * (rr * a.cos()) + fr.1 * (rr * a.sin())
                } else {
                    let (pp, q) = (0.7 + 1.4 * g.belly, 0.7 + 1.6 * (1.0 - g.belly));
                    let c = pp / (pp + q);
                    let vv = sat(v * 0.97 + 0.015);
                    let wd = vv.powf(pp) * (1.0 - vv).powf(q) / (c.powf(pp) * (1.0 - c).powf(q));
                    let hw = ln * g.wide * 0.5 * wd * lob;
                    let y = (u - 0.5) * 2.0;
                    fr.0 * z + fr.2 * (-0.9 * r * v + 0.28 * hw * y * y + ruf * edge) + fr.1 * (y * hw)
                };
                o.p.push(dn2(at + p));
                o.n.push(F(0.0, 0.0, 0.0));
                let vein = 1.0 + 0.10 * (v * 24.0 + edge * 6.0).sin();
                let c = mixf(self.k.leaf, self.k.rim, smooth(0.55, 1.0, v)) * (vein * (0.85 + 0.3 * chance(l.seed, 8))) as f32;
                o.c.push(c);
            }
        }
        let w = nu as u32 + 1;
        let t0 = o.t.len();
        for j in 0..nv as u32 {
            for i in 0..nu as u32 {
                let a = base + j * w + i;
                o.t.push([a, a + 1, a + w + 1]);
                o.t.push([a, a + w + 1, a + w]);
            }
        }
        for k in t0..o.t.len() {
            let t = o.t[k].map(|x| x as usize);
            let n = (o.p[t[1]] - o.p[t[0]]).cross(o.p[t[2]] - o.p[t[0]]);
            for i in t {
                o.n[i] += n;
            }
        }
        for n in &mut o.n[base as usize..] {
            *n = n.unit();
        }
    }
}
fn dn2(p: V) -> F {
    crate::rig::dn(p)
}
