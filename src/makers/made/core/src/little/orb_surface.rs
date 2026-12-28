impl Orb {
    pub fn new(c: V, f: Face, b: &Band, iodine: &[f64; 8]) -> Orb {
        let um = b.um;
        let ray = |k: f64| v((0.55 / um[0]).powf(4.08), (0.55 / um[1]).powf(4.08), (0.55 / um[2]).powf(4.08)) * k;
        let dust = |a: f64, e: f64| v((0.55 / um[0]).powf(e), (0.55 / um[1]).powf(e), (0.55 / um[2]).powf(e)) * a;
        let here = 1.16e-5;
        let n = f.p / 101845.0 * 287.0 / f.t;
        let mut cloud = 0.0;
        let mut cloud_rho = V::all(0.8);
        let air = match f.id.as_str() {
            "regret" => {
                let q = b.rho(iodine);
                cloud = 0.62;
                cloud_rho = v(0.80, 0.70, 0.84);
                Some(Air {
                    h1: f.h,
                    h2: 9.0e3,
                    ray: ray(here * n * 2.2),
                    mie: dust(1.6e-5, 0.6),
                    soak: q * (0.55 / f.h),
                    g: 0.65,
                    top: 9.0 * f.h,
                    twice: 1.0,
                })
            }
            "further" => Some(Air {
                h1: f.h,
                h2: 9e3,
                ray: ray(here * n * 2.2),
                mie: v(1.5e-5, 1.3e-5, 0.85e-5),
                soak: v(0.2e-6, 1.2e-6, 3.6e-6),
                g: 0.7,
                top: 7.0 * f.h,
                twice: 0.0,
            }),
            "bath" => {
                cloud = 0.55;
                Some(Air {
                    h1: f.h,
                    h2: 1.6e3,
                    ray: ray(here * n),
                    mie: dust(1.1e-5, 0.8),
                    soak: v(1.2e-6, 1.0e-6, 0.1e-6),
                    g: 0.75,
                    top: 8.0 * f.h,
                    twice: 0.2,
                })
            }
            "here" => {
                cloud = 0.5;
                Some(Air {
                    h1: f.h,
                    h2: 1.3e3,
                    ray: ray(here),
                    mie: dust(5e-6, 1.2),
                    soak: v(3.4e-6, 2.6e-6, 0.2e-6),
                    g: 0.76,
                    top: 8.5 * f.h,
                    twice: 0.0,
                })
            }
            "goodness" => Some(Air {
                h1: f.h,
                h2: 0.6 * f.h,
                ray: ray(1.1e-6),
                mie: v(1.6e-6, 2.0e-6, 1.3e-6),
                soak: v(1.0e-6, 0.1e-6, 1.2e-6),
                g: 0.55,
                top: 9.0 * f.h,
                twice: 0.0,
            }),
            "ouch" => Some(Air {
                h1: f.h,
                h2: 2e3,
                ray: ray(here * n),
                mie: V::all(2e-8),
                soak: V::default(),
                g: 0.7,
                top: 6.0 * f.h,
                twice: 0.0,
            }),
            _ => None,
        };
        let seed = f.id.bytes().fold(7u32, |a, b| a.wrapping_mul(31).wrapping_add(b as u32)) & 0xffff;
        let mut o = Orb { c, f, turn: M::ONE, seed, air, cloud, cloud_rho, table: vec![], detail: 1.0, flood: false };
        if let Some(a) = o.air.clone() {
            let t = (0..NH * NM)
                .map(|i| {
                    let h = a.top * ((i / NM) as f64 / (NH - 1) as f64).powi(2);
                    let m = -0.35 + 1.35 * ((i % NM) as f64 / (NM - 1) as f64);
                    o.column(&a, h, m)
                })
                .collect();
            o.table = t
        }
        o
    }
    fn column(&self, a: &Air, h: f64, m: f64) -> [f64; 2] {
        let o = v(0., 0., self.f.r + h);
        let d = v((1.0 - m * m).max(0.0).sqrt(), 0., m);
        let Some((_, e)) = ball(o, d, V::default(), self.f.r + a.top) else { return [0.0; 2] };
        let mut s = [0.0; 2];
        let mut last = 0.0;
        for i in 0..70 {
            let t = e * ((i + 1) as f64 / 70.0).powf(1.5);
            let hh = (o + d * ((t + last) * 0.5)).len() - self.f.r;
            if hh < -a.h1 * 1.5 {
                return [1e12; 2];
            }
            let hh = hh.max(0.0);
            s[0] += (-hh / a.h1).exp() * (t - last);
            s[1] += (-hh / a.h2).exp() * (t - last);
            last = t
        }
        s
    }
    fn path(&self, a: &Air, h: f64, m: f64) -> [f64; 2] {
        if h >= a.top {
            return [0.0; 2];
        }
        let y = (h.max(0.0) / a.top).sqrt() * (NH - 1) as f64;
        let x = clamp((m + 0.35) / 1.35, 0.0, 1.0) * (NM - 1) as f64;
        let (i, j) = ((y as usize).min(NH - 2), (x as usize).min(NM - 2));
        let (p, q) = (y - i as f64, x - j as f64);
        let g = |i: usize, j: usize, k: usize| self.table[i * NM + j][k];
        std::array::from_fn(|k| mix(mix(g(i, j, k), g(i, j + 1, k), q), mix(g(i + 1, j, k), g(i + 1, j + 1, k), q), p))
    }
    fn dim(&self, a: &Air, k: [f64; 2]) -> V {
        ((a.ray + a.soak) * k[0] + a.mie * (k[1] * 1.1)).map(|x| (-x).exp())
    }
    fn craters(&self, n: V, foot: f64, from: f64, count: u32, keep: f64) -> (f64, f64) {
        let (mut h, mut ray) = (0.0, 0.0);
        let mut k = from;
        for i in 0..count {
            if foot * k > 0.35 {
                break;
            }
            let p = n * k;
            let (a, b, c) = (p.0.floor(), p.1.floor(), p.2.floor());
            let fade = 1.0 - step(0.15, 0.35, foot * k);
            for x in -1..=1 {
                for y in -1..=1 {
                    for z in -1..=1 {
                        let q = v(a + x as f64, b + y as f64, c + z as f64);
                        if ((q + V::all(0.5)).len() - k).abs() > 0.95 {
                            continue;
                        }
                        let id = hash2(
                            hash2(q.0 as i64 as u64, q.1 as i64 as u64),
                            hash2(q.2 as i64 as u64, self.seed as u64 * 131 + i as u64),
                        );
                        let u = |j: u32| ((id >> (j * 9)) & 511) as f64 / 511.0;
                        if u(0) > keep * 0.62 {
                            continue;
                        }
                        let at = (q + v(u(1), u(2), u(3))).norm();
                        let r = (0.10 + 0.34 * u(4) * u(4) * u(4)) / k;
                        let d = (n - at).len();
                        if d > r * 8.0 {
                            continue;
                        }
                        let w = 1.0 + 0.07 * noise(n * (4.0 / r).min(4000.0) + V::all(u(5) * 40.0), 5);
                        let e = d / r * w;
                        let old = 1.0 - 0.75 * u(5);
                        if e < 2.0 {
                            let deep = r * fade * old * 14.0 * (1.0 - 0.45 * step(0.02, 0.10, r));
                            h += deep
                                * if e < 1.0 {
                                    let bowl = e * e * 0.42 - 0.30;
                                    let flat = if r > 0.012 { -0.20 } else { -0.30 };
                                    bowl.max(flat) + if r > 0.02 { 0.08 * (-(e / 0.13).powi(2)).exp() } else { 0.0 }
                                } else {
                                    0.12 * (1.0 - (e - 1.0)).max(0.0).powi(3)
                                }
                        }
                        if u(5) < 0.10 && r * k > 0.13 {
                            let an = (n - at).norm();
                            ray += fade
                                * step(8.0, 1.0, e)
                                * step(0.6, 1.0, e)
                                * (0.25 + 1.3 * (noise(an * 5.0 + V::all(u(3) * 50.0), 8)).max(0.0) * (1.0 + noise(an * 17.0, 9)))
                        }
                    }
                }
            }
            k *= 1.9
        }
        (h, ray)
    }
    pub fn face(&self, b: &Band, n: V, foot: f64, only_height: bool) -> (V, f64, f64) {
        if self.flood {
            return (b.rho(&self.f.sea.unwrap_or(self.f.dark)), 0.0, if self.f.sea.is_some() { 1.0 } else { 0.0 });
        }
        let s = self.seed;
        let id = self.f.id.as_str();
        let ft = foot;
        let wob = v(noise(n * 1.9, s), noise(n * 1.9 + V::all(13.), s), noise(n * 1.9 + V::all(29.), s));
        let big = fbm(n * 1.6 + wob * 0.5, 9, 0.56, ft * 1.6, s + 1);
        let fine = fbm(n * 21.0, 9, 0.62, ft * 21.0, s + 2);
        let mut m = step(-0.25, 0.35, big + 0.25 * fine);
        let mut h = 0.0;
        let mut sea = 0.0;
        let mut cap = 0.0;
        let mut gain = 1.0 + 0.10 * fine;
        let lat = n.2.asin().to_degrees();
        for q in &self.f.sights {
            let ang = n.dot(q.at).clamp(-1.0, 1.0).acos();
            let rad = q.size * 0.5 / self.f.r;
            match q.shape.as_str() {
                "basin" => {
                    let x = ang / rad * (1.0 + 0.10 * noise(n * 7.0, s + 11) + 0.04 * noise(n * 23.0, s + 12));
                    if x < 2.2 {
                        let deep = 14.0 * rad;
                        h += deep
                            * (if x < 0.85 {
                                -0.30
                            } else if x < 1.0 {
                                mix(-0.30, 0.16, step(0.85, 1.0, x))
                            } else {
                                0.16 * (1.0 - (x - 1.0) / 1.2).max(0.0).powi(2)
                            } + 0.05 * (-((x - 0.62) / 0.04).powi(2)).exp());
                        if id == "nearly" {
                            m = mix(m, 0.0, step(0.95, 0.75, x))
                        } else {
                            gain *= 1.0 - 0.15 * step(1.0, 0.8, x)
                        }
                    }
                }
                "canyon" => {
                    let pole = q.at.cross(v(0.25, -0.1, 1.0).norm()).norm();
                    let along = pole.cross(q.at).norm();
                    let turn = M::rot(q.at, 1.25);
                    let (pole, along) = (turn.ap(pole), turn.ap(along));
                    let off =
                        n.dot(pole) + 0.10 * rad * noise(n * (3.0 / rad), s + 14) + 0.035 * rad * noise(n * (11.0 / rad), s + 15);
                    let run = n.dot(along) / rad;
                    let wide = (0.055 * rad * (1.0 - run * run).max(0.0).sqrt()).max(1e-9);
                    if n.dot(q.at) > 0.0 && run.abs() < 1.0 {
                        let x = off.abs() / wide;
                        let side = off.abs() / (wide * 0.6);
                        if x < 2.0 {
                            let cut = step(1.25, 0.65, x);
                            h -= 1.6 * cut * (rad * 14.0).min(1.0) * 1.2;
                            gain *= 1.0 - 0.45 * cut;
                            m *= 1.0 - 0.5 * cut
                        }
                        let _ = side;
                        let twig = (noise(n * (16.0 / rad), s + 16)).abs();
                        if x < 5.0 && twig < 0.05 {
                            gain *= 0.85
                        }
                    }
                }
                _ => {}
            }
        }
        match id {
            "goodness" => {
                let w = 0.045 * fbm(v(n.0 * 2.0, n.1 * 2.0, n.2 * 9.0), 5, 0.55, ft * 6.0, s + 3);
                let l = n.2 + w * 0.6;
                let band = 0.5
                    + 0.30 * noise(v(0.3, 0.7, l * 9.0), s + 4)
                    + 0.28 * noise(v(1.3, 0.2, l * 23.0), s + 5)
                    + 0.10 * noise(v(4.3, 0.2, l * 61.0), s + 5);
                let curl = v(n.0 * 9.0, n.1 * 9.0, l * 60.0);
                let warp = V::all(1.0) * 0.0
                    + v(noise(n * 9.0, s + 6), noise(n * 9.0 + V::all(5.0), s + 6), noise(n * 9.0 + V::all(9.0), s + 6)) * 1.5;
                let eddy = fbm(curl + warp, 8, 0.58, ft * 30.0, s + 7);
                m = clamp(band + 0.22 * eddy, 0.0, 1.0);
                gain = 1.0 + 0.10 * eddy;
                for q in &self.f.sights {
                    let e = q.at;
                    let (x, _) = (v(-e.1, e.0, 0.0).norm(), v(0., 0., 1.));
                    let (dx, dy) = ((n - e).dot(x) / (q.size * 0.5 / self.f.r), (n.2 - e.2) / (q.size * 0.27 / self.f.r));
                    if n.dot(e) > 0.0 {
                        let r = (dx * dx + dy * dy).sqrt();
                        if r < 1.6 {
                            let a = dy.atan2(dx);
                            let sw = noise(v(a.cos() * 2.0 + r * 5.0, a.sin() * 2.0 - r * 5.0, r * 3.0), s + 8);
                            let k = step(1.35, 0.8, r);
                            m = mix(m, clamp(0.95 - 1.1 * (-((r - 0.72) / 0.16).powi(2)).exp() + 0.25 * sw, 0.0, 1.0), k);
                            gain = mix(gain, 1.0 + 0.10 * sw, k)
                        }
                    }
                }
                let hood = step(0.80, 0.97, n.2.abs());
                m = mix(m, 0.30, hood * 0.7);
            }
            "second" => {
                let low = -0.06 - fbm(n * 2.6 + wob * 0.35, 6, 0.5, ft * 2.6, s + 9);
                let level = step(0.00, 0.02, low - 0.10 + if n.dot(self.f.sights[0].at) > 0.965 { 0.3 } else { 0.0 });
                let (c, r) = self.craters(n, ft, 6.0, 8, 0.75);
                h += (1.0 - level) * (c * 0.7 + 0.28 * self.ridge(n, ft, 9.0) + 0.12);
                m = mix(0.25, 1.0, level);
                gain = mix(0.80 + 0.12 * fine, 1.12 + 0.03 * fine, level) + 0.08 * r;
                sea = 0.0;
                if only_height {
                    return (V::default(), h, level);
                }
            }
            "enough" => {
                let mut cr = 0.0f64;
                for (k, a) in [(3.0, 1.0), (7.0, 0.8), (17.0, 0.55), (43.0, 0.4)] {
                    let q =
                        n * k + wob * 0.8 + v(noise(n * k * 2.0, s + 21), noise(n * k * 2.0 + V::all(3.0), s + 21), 0.0) * 0.25;
                    let (d1, d2, _) = cells(q, s + k as u32);
                    let w = 0.030;
                    let e = 1.0 - step(0.25, 0.8, ft * k / w * 0.12);
                    cr = cr.max(a * e.max(0.15) * step(w * 1.6, w * 0.3, d2 - d1))
                }
                let (c, _) = self.craters(n, ft, 9.0, 7, 0.25);
                h += 0.5 * c - 0.18 * cr;
                let blot = step(0.18, 0.5, big);
                m = clamp(1.0 - 0.95 * cr - 0.30 * blot, 0.0, 1.0);
                gain = 1.0 + 0.05 * fine
            }
            "slip" => {
                let q = n * 4.0 + wob;
                let l1 = (noise(q, s + 21)).abs();
                let l2 = (noise(q * 2.7 + V::all(7.0), s + 22)).abs();
                let cr = step(0.05, 0.0, l1).max(0.7 * step(0.06, 0.0, l2));
                let blue = step(-0.05, 0.4, fbm(n * 2.2 + wob, 6, 0.55, ft * 2.2, s + 5));
                let (c, r) = self.craters(n, ft, 7.0, 8, 0.45);
                h += 0.7 * c - 0.16 * cr + 0.10 * self.ridge(n, ft, 14.0);
                m = clamp(1.0 - 0.75 * blue - 0.45 * cr + 0.3 * r, 0.0, 1.0);
                gain = 0.92 + 0.10 * fine
            }
            "pip" => {
                let (c, _) = self.craters(n, ft, 4.0, 5, 0.5);
                h += c * 0.8 + 0.22 * fbm(n * 55.0, 5, 0.8, ft * 55.0, s + 8) + 0.25 * fbm(n * 2.2, 4, 0.5, ft, s + 9);
                gain = 1.0 + 0.22 * fine
            }
            "lump" | "crumb" => {
                let (c, r) = self.craters(n, ft, 2.6, 9, 1.5);
                h += 1.0 * c + 0.45 * fbm(n * 1.7, 4, 0.5, ft, s + 9) + 0.05 * self.ridge(n, ft, 9.0);
                gain = 1.0 + 0.15 * fine + 0.25 * r
            }
            "here" | "bath" | "regret" => {
                let level = if id == "bath" {
                    0.42
                } else if id == "here" {
                    0.05
                } else {
                    -0.10
                };
                let mut l = fbm(n * 1.5 + wob * 0.45, 14, 0.53, ft * 1.5, s + 1) - level;
                if id == "bath" {
                    let arc = step(0.10, 0.0, (noise(n * 2.3 + wob * 0.4, s + 31)).abs());
                    l = -0.2 + 0.10 * big + arc * (0.42 * fbm(n * 26.0, 8, 0.6, ft * 26.0, s + 32) + 0.075);
                }
                if id == "here" {
                    let site = n.dot(v(1.0, 0.0, 0.0));
                    l += 0.0 * site
                }
                sea = step(0.002, -0.002, l);
                h += (1.0 - sea) * (0.4 * self.ridge(n, ft, 24.0) + 0.6 * l.max(0.0));
                let wet = 0.5 * noise(n * 3.0, s + 5)
                    + 0.35 * fbm(n * 14.0, 6, 0.6, ft * 14.0, s + 6)
                    + 0.6 * (-(lat / 12.0).powi(2)).exp()
                    - 0.5 * (-((lat.abs() - 25.0) / 8.0).powi(2)).exp()
                    + 0.12;
                m = if id == "here" {
                    1.0 - step(-0.15, 0.30, wet)
                } else {
                    step(-0.3, 0.4, wet) * 0.8 + 0.2 * step(0.02, 0.2, l)
                };
                gain = 1.0 + 0.25 * fbm(n * 80.0, 6, 0.66, ft * 80.0, s + 7);
                let edge = if id == "here" {
                    71.0
                } else if id == "bath" {
                    62.0
                } else {
                    90.0
                };
                cap = step(
                    edge - 2.0,
                    edge + 2.0,
                    lat.abs() + 6.0 * noise(n * 8.0, s + 3) + 2.0 * noise(n * 31.0, s + 3) + if sea > 0.5 { -1.0 } else { 3.0 },
                ) * if self.f.cap.is_some() { 1.0 } else { 0.0 };
                if cap > 0.5 {
                    sea = 0.0
                }
            }
            _ => {
                let keep = if id == "further" {
                    0.5
                } else if id == "ouch" {
                    0.9
                } else {
                    1.35
                };
                let (c, r) = self.craters(n, ft, 5.0, 9, keep);
                let plain = if id == "nearly" { 1.0 - 0.85 * (1.0 - m) * step(0.0, -0.25, big) } else { 1.0 };
                h += c * if id == "further" { 0.6 } else { plain }
                    + self.ridge(n, ft, 16.0) * if id == "further" { 0.35 } else { 0.07 };
                gain = 1.0 + 0.13 * fine + 0.45 * r.min(1.2);
                if id == "further" {
                    let edge = if n.2 > 0.0 { 77.0 } else { 80.0 };
                    let sp = noise(v(n.0 * 9.0, n.1 * 9.0, 0.0), s + 3);
                    cap = step(edge - 1.0, edge + 1.0, lat.abs() + 4.0 * sp);
                    let swirl = (n.1.atan2(n.0) + lat.abs() * 0.22).sin();
                    if cap > 0.0 && swirl > 0.72 {
                        cap *= 0.45
                    }
                }
            }
        }
        if only_height {
            return (V::default(), h, sea);
        }
        let mut rho = b.rho(&self.f.dark).mix(b.rho(&self.f.bright), m) * gain.max(0.3);
        if id == "here" {
            let sand = b.rho(&[0.09, 0.17, 0.25, 0.33, 0.4, 0.45, 0.4, 0.06]);
            let dry = b.rho(&self.f.bright);
            rho = b.rho(&self.f.dark).mix(sand.mix(dry, step(-0.2, 0.4, big)), m) * gain.max(0.3)
        }
        if sea > 0.0 {
            if let Some(q) = &self.f.sea {
                rho = rho.mix(b.rho(q), sea)
            }
        }
        if cap > 0.0 {
            if let Some(q) = &self.f.cap {
                rho = rho.mix(b.rho(q), cap)
            }
        }
        (rho.map(|x| x.clamp(0.0, 0.95)), h, sea)
    }
    fn ridge(&self, n: V, foot: f64, k0: f64) -> f64 {
        let mut a = 1.0;
        let mut g = 0.0;
        let mut k = k0;
        for i in 0..9 {
            let e = 1.0 - step(0.25, 0.6, foot * k);
            if e <= 0.0 {
                break;
            }
            g += a * e * (0.5 - noise(n * k, self.seed + 60 + i).abs());
            a *= 0.55;
            k *= 2.07
        }
        g
    }
    pub fn clouds(&self, n: V, foot: f64) -> f64 {
        if self.cloud <= 0.0 {
            return 0.0;
        }
        let s = self.seed + 100;
        let w = v(noise(n * 2.1, s), noise(n * 2.1 + V::all(31.), s), noise(n * 2.1 + V::all(67.), s));
        let w2 = v(
            noise(n * 7.0 + w * 1.5, s + 1),
            noise(n * 7.0 + w * 1.5 + V::all(9.), s + 1),
            noise(n * 7.0 + w * 1.5 + V::all(47.), s + 1),
        );
        let thick = self.f.id == "regret";
        let q = v(n.0, n.1, n.2 * if thick { 1.9 } else { 1.25 }) + w * 0.20 + w2 * 0.035;
        let lat = n.2;
        let belts = 0.30 * (lat * 17.0).cos() * step(0.95, 0.6, lat.abs());
        let cov = 0.95 * fbm(q * 3.4, 5, 0.56, foot * 3.4, s + 2)
            + belts * if self.f.id == "here" { 1.0 } else { 0.5 }
            + (self.cloud - 0.5) * 1.6
            - 0.10;
        if cov < -0.75 {
            return 0.0;
        }
        let fine = fbm(q * 27.0, 10, 0.70, foot * 27.0, s + 4);
        clamp(cov + 0.62 * fine - 0.03, 0.0, 1.4)
    }
    fn ground(&self, b: &Band, suns: &[Sun], n0: V, d: V, foot: f64, rough: bool) -> V {
        let n = self.turn.tr(n0);
        let p = self.c + n0 * self.f.r;
        let foot = if rough { foot.max(0.01) } else { foot };
        let e = (foot * 1.2).max(1.5e-5);
        let (rho, h0, sea) = self.face(b, n, foot, false);
        if b.kind == BandKind::Thermal {
            let day = suns.iter().map(|s| s.see(p, b).0.dot(n0).max(0.0)).fold(0.0, f64::max);
            let cl = self.clouds(n, foot);
            let hid = 1.0 - (-55.0 * (cl - 0.08).max(0.0).powf(1.5) * 0.5).exp();
            let t = if self.f.id == "goodness" {
                self.f.t + 2.0 + 9.0 * (rho.lum() - 0.6) - 5.0 * n.2 * n.2
            } else if self.f.id == "regret" {
                292.0 - 14.0 * hid - 12.0 * n.2 * n.2
            } else if self.f.p > 3e4 {
                let g = self.f.t + 8.0 - 30.0 * n.2 * n.2 + if sea > 0.5 { 0.0 } else { 9.0 * day - 4.0 };
                mix(g, g - 22.0 - 40.0 * clamp(cl, 0.0, 1.0), hid)
            } else {
                (0.25 * self.f.t.powi(4) + 3.4 * self.f.t.powi(4) * day).powf(0.25)
            };
            return b.body(t) * (V::all(1.0) - rho * 0.3);
        }
        let bumpy = match self.f.id.as_str() {
            "goodness" => 0.0,
            "regret" | "here" | "bath" => 0.0016,
            "crumb" | "lump" | "pip" => 0.16,
            "further" => 0.022,
            "second" => 0.040,
            "enough" => 0.012,
            "slip" => 0.020,
            "ouch" => 0.030,
            _ => 0.045,
        } * self.detail;
        let mut nn = n0;
        let (a, c) = frame(n);
        if !rough && bumpy > 0.0 && sea < 0.5 {
            let f = |m: V| self.face(b, m, foot, true).1;
            let g = (a * (f((n + a * e).norm()) - h0) + c * (f((n + c * e).norm()) - h0)) * (bumpy / e);
            let l = g.len();
            let g = if l > 1.2 { g * (1.2 / l) } else { g };
            nn = self.turn.ap((n - g).norm())
        }
        let cl = self.clouds(n, foot);
        let tau = 55.0 * (cl - 0.08).max(0.0).powf(1.5);
        let veil = tau * 0.13 / (1.0 + tau * 0.13);
        let mut out = V::default();
        for s in suns {
            let (l, _, sun) = s.see(p, b);
            let up = n0.dot(l);
            if up < -0.15 {
                continue;
            }
            let (t, sky) = match &self.air {
                Some(a) => (self.dim(a, self.path(a, 10.0, up)), {
                    let k = a.ray * (a.h1 * 0.30) + a.mie * (a.h2 * 0.35);
                    sun * k.map(|x| x / (1.0 + x))
                        * step(-0.12, 0.25, up)
                        * self.dim(a, self.path(a, 0.0, 0.9)).map(|x| x.powf(0.5))
                }),
                None => (if up > 0.0 { V::all(1.0) } else { V::default() }, V::default()),
            };
            let mu = nn.dot(l).max(0.0) * if self.air.is_some() { step(-0.02, 0.02, up) } else { step(0.0, 0.012, up) };
            let mut lit = sun * t * mu;
            if cl > 0.0 || (self.cloud > 0.0 && !rough) {
                let side = l - n0 * up;
                let sl = side.len().max(1e-6);
                let hs = 9e3 / self.f.r;
                let reach = (hs * sl / up.max(0.04)).min(0.03);
                let mut sh = 1.0;
                if !rough {
                    for i in 1..=4 {
                        let k = reach * (i as f64 / 4.5).powi(2);
                        let q = self.turn.tr((n0 + side * (k / sl)).norm());
                        let top = self.clouds(q, foot.max(k * 0.15));
                        let need = cl + k * up.max(0.02) / hs / sl;
                        sh *= 1.0 - 0.6 * step(-0.05, 0.25, top - need) * step(0.1, 0.4, top)
                    }
                }
                lit = lit * sh.max(0.12);
                if cl > 0.08 {
                    let g = if rough {
                        n0
                    } else {
                        let f = |m: V| self.clouds(m, foot);
                        let ee = e.max(3e-4);
                        let g = (a * (f((n + a * ee).norm()) - cl) + c * (f((n + c * ee).norm()) - cl)) * (0.0045 / ee);
                        self.turn.ap((n - g).norm())
                    };
                    let k = 0.45 * up.max(0.0) + 0.55 * g.dot(l).max(0.0);
                    let hi = match &self.air {
                        Some(a) => self.dim(a, self.path(a, if self.f.id == "regret" { 24e3 } else { 7e3 }, up)),
                        None => V::all(1.0),
                    };
                    out += (sun * hi * (k * sh) + sky * 0.8) * self.cloud_rho * (veil / PI)
                }
            }
            let al = (-d).dot(l).clamp(-1.0, 1.0).acos();
            let dusty = if self.air.is_none() && self.f.cap.is_none() { 0.80 + 0.5 * (-al / 0.4).exp() } else { 1.0 };
            let mut c2 = rho * (lit * dusty + sky) / PI;
            if sea > 0.3 {
                let hv = (l - d).norm();
                let nh = n0.dot(hv).max(1e-3);
                let a2 = if self.f.id == "regret" { 0.010f64 } else { 0.022 };
                let t2 = (1.0 - nh * nh) / (nh * nh);
                let dd = (-t2 / a2).exp() / (PI * a2 * nh.powi(4));
                let fr = 0.025 + 0.975 * (1.0 - hv.dot(l).max(0.0)).powi(5);
                c2 += sun * t * (dd * fr / (4.0 * n0.dot(-d).max(0.08))) * step(-0.02, 0.03, up) * sea
            }
            out += c2 * (1.0 - veil)
        }
        out
    }
    pub fn height(&self, n: V, foot: f64) -> f64 {
        self.face(&Band::new(BandKind::Visible), n, foot, true).1
    }
}
