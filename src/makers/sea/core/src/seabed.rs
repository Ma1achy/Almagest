use super::*;

impl Spec {
    pub fn ground(&self, x: f32, y: f32, fp: f32) -> Ground {
        let s = self.seed;
        let (x, y) = (x + self.at[0], y + self.at[1]);
        let mut g = Ground::default();
        match self.kind {
            Kind::Beach => {
                let wav = 9.0 * grad2(y / 95.0, 0.3, s) + 4.0 * grad2(y / 31.0, 1.3, s + 1);
                let d = x + wav * if x > 0.0 { 1.0 } else { 0.35 };
                let rip = smooth(0.25, 0.75, grad2(y / 75.0, 7.7, s + 2) + 0.15);
                g.z = if d < 0.0 {
                    -d * 0.045 * (1.0 + 0.4 * smooth(-10.0, -60.0, d))
                } else {
                    -(0.030 * d + 0.35 * (d / 22.0).min(1.0))
                        + 1.15 * (1.0 - rip) * (-((d - 105.0) / 30.0).powi(2)).exp()
                        + 0.35 * (-((d - 34.0) / 12.0).powi(2)).exp() * (0.4 + grad2(y / 40.0, 3.1, s + 3))
                };
                g.z -= 0.002 * (d - 300.0).max(0.0) * 6.0;
                g.z = g.z.max(-14.0);
                if d < -45.0 {
                    g.z += 2.2 * smooth(-45.0, -75.0, d) * (0.7 + 0.8 * fbm(x / 22.0, y / 22.0, s + 6, 3));
                }
            }
            Kind::Cove => {
                let c = 60.0 * (x / 230.0).cos() + 26.0 * fbm(x / 160.0, 0.5, s, 4);
                let d = -(y - c + 20.0);
                g.z = if d < 0.0 {
                    (-d * 0.09).min(6.0)
                        + 1.6 * smooth(8.0, 30.0, -d) * (1.0 + fbm(x / 30.0, y / 30.0, s + 4, 4))
                } else {
                    -(0.034 * d + 0.00016 * d * d).min(15.0)
                };
                let r = ((x + 150.0) / 170.0).powi(2) + ((y + 95.0) / 88.0).powi(2);
                let r2 = ((x - 235.0) / 125.0).powi(2) + ((y + 75.0) / 95.0).powi(2);
                let e = 0.55 * fbm(x / 70.0, y / 70.0, s + 8, 5);
                let k = smooth(1.12, 0.62, r.sqrt() + e * 0.6).max(smooth(1.12, 0.6, r2.sqrt() + e * 0.6))
                    * smooth(2.0, 16.0, d);
                if k > 0.0 {
                    let top = -1.0
                        - 0.0075 * (d - 40.0).max(0.0)
                        - 0.7 * fbm(x / 26.0, y / 26.0, s + 9, 5)
                        - 0.45 * fbm(x / 4.5, y / 4.5, s + 12, 3) * smooth(3.0, 1.0, fp);
                    g.z = mix(g.z, top.max(g.z).min(-0.25), k);
                    g.reef = smooth(0.25, 0.7, k);
                }
            }
            Kind::Islands => {
                g.z = -24.0;
                for i in 0..5 {
                    let h = |k: i32| frac(hash(i, k, 7, s));
                    let (ox, oy) = ((h(0) - 0.5) * 900.0, (h(1) - 0.5) * 760.0);
                    let r = 55.0 + 105.0 * h(2) * h(2) + if i == 0 { 60.0 } else { 0.0 };
                    let (dx, dy) = ((x - ox) / r, (y - oy) / r * (0.8 + 0.7 * h(3)));
                    let d = dx.hypot(dy) + 0.30 * fbm(x / (0.9 * r), y / (0.9 * r), s + 10 * i as u32, 6);
                    let z = if d < 1.0 {
                        0.42 * r * (1.0 - d).powf(0.62)
                            + 4.0 * fbm(x / 24.0, y / 24.0, s + 3, 5) * smooth(1.0, 0.9, d)
                    } else {
                        -(d - 1.0) * r * 0.30
                    };
                    if z > g.z {
                        g.z = z;
                    }
                }
                g.rock = smooth(-7.0, -1.0, g.z);
                g.reef = 0.5 * smooth(-12.0, -4.0, g.z) * (1.0 - g.rock);
            }
            Kind::Rocks => {
                g.z = -0.055 * (x + 2.5 * grad2(y / 14.0, 0.0, s)) - 0.3;
                let tilt = 0.10 * (0.5 * x + 0.8 * y);
                let e = 0.95 * fbm(x / 12.0, y / 12.0, s + 1, 4) - 0.010 * (x - 9.0).abs();
                let m = smooth(0.02, 0.22, e);
                if m > 0.0 {
                    let (u, w) = (x * 0.94 + y * 0.34, y * 0.94 - x * 0.34);
                    let b = blocks(u, w, 3.4, s + 5, fp);
                    let bed = ((tilt + 0.25 * fbm(u / 5.0, w / 5.0, s + 41, 3)) * 2.2).fract().abs();
                    let step = 0.30 * smooth(0.0, 0.12, bed) - 0.10 * bed;
                    let r = -0.75
                        + 1.9 * m.powf(0.7) * (0.75 + 0.5 * e)
                        + 0.85 * b * m
                        + step * m
                        + 0.10 * fbm(x / 0.7, y / 0.7, s + 40, 5) * smooth(0.5, 0.05, fp)
                        + if fp < 0.25 {
                            let (a, q, id) =
                                cells(u / 0.62 + 0.2 * grad2(u / 0.5, w / 0.5, s + 60), w / 0.40, s + 61, 0);
                            let (a2, q2, id2) = cells(u / 0.17, w / 0.12, s + 62, 0);
                            0.20 * (frac(id) - 0.5) - 0.11 * smooth(0.16, 0.0, q - a)
                                + (0.055 * (frac(id2) - 0.5) - 0.022 * smooth(0.2, 0.0, q2 - a2))
                                    * smooth(0.08, 0.02, fp)
                                + 0.02 * grad2(x / 0.035, y / 0.035, s + 63) * smooth(0.02, 0.005, fp)
                        } else {
                            0.0
                        };
                    if r > g.z {
                        g.z = r;
                        g.rock = 1.0;
                    }
                }
                let mut st = 0.0f32;
                for (l, q) in [(1.7f32, 50u32), (0.8, 51), (0.36, 52)] {
                    if l < 2.0 * fp {
                        break;
                    }
                    let (wx, wy) = (
                        0.16 * grad2(x / l * 1.9, y / l * 1.9, s + q + 20),
                        0.16 * grad2(x / l * 1.9, y / l * 1.9, s + q + 21),
                    );
                    let (d, d2, id) = cells(x / l + wx, y / l + wy, s + q, 0);
                    let r = 0.24 + 0.30 * frac(id);
                    let e = (1.0 - d / r).min((d2 - d) * 1.6);
                    if frac(id.wrapping_mul(7919)) < 0.45 && e > 0.0 {
                        let facet =
                            0.75 + 0.35 * grad2(x / l * 2.3 + frac(id) * 9.0, y / l * 2.3, s + q + 22);
                        st = st
                            .max(l * (0.30 + 0.35 * frac(id >> 4)) * smooth(0.0, 0.42, e).powf(0.7) * facet);
                    }
                }
                if st > 0.02 && g.rock < 0.5 {
                    g.z += st + 0.035 * fbm(x / 0.22, y / 0.22, s + 44, 3) * smooth(0.12, 0.02, fp);
                    g.rock = 1.0;
                }
            }
            Kind::Place(id) => {
                let b = crate::coast::site::bed(id, s, x, y, fp);
                g.z = b.z;
                g.reef = b.reef;
                g.grass = b.weed;
                if let Some(t) = OLD_TOP.get() {
                    if t.edge(x, y) < 0.99 {
                        let r = t.read(x, y);
                        if r[1] > 0.5 && r[0] > g.z {
                            g.z = r[0];
                            g.rock = 1.0;
                            g.grass = 0.0;
                        }
                    }
                }
            }
            Kind::Lagoon => {
                let d = -2.3
                    - 1.7 * fbm(x / 60.0, y / 60.0, s, 3)
                    - 0.012 * x.max(0.0)
                    - 6.0 * smooth(70.0, 190.0, x);
                g.z = d + 0.045
                    * (y / 0.42 + 1.6 * grad2(x / 3.0, y / 3.0, s + 2)).sin()
                    * smooth(0.6, 0.15, fp)
                    * smooth(-0.3, 0.3, grad2(x / 21.0, y / 21.0, s + 3));
                let gr = smooth(0.10, 0.35, fbm(x / 34.0 + 5.0, y / 26.0, s + 4, 5));
                g.grass = gr;
                let (p, q, id) = cells(x / 9.0, y / 9.0, s + 6, 0);
                let r = 0.16 + 0.32 * frac(id);
                let e = p + 0.22 * fbm(x / 1.6, y / 1.6, s + 7, 4);
                if frac(id >> 3) < 0.55 && e < r && q > 0.0 {
                    let k = (1.0 - (e / r).max(0.0)).powf(0.55);
                    let kn = {
                        let (a, b, _) = cells(x / 0.38, y / 0.38, s + 8, 0);
                        0.16 * (b - a)
                    };
                    g.z += (0.55 + 1.3 * frac(id.wrapping_mul(31)))
                        * k
                        * (1.0 + 0.25 * fbm(x / 0.7, y / 0.7, s + 9, 3))
                        + kn * k
                        + k * (0.13 * fbm(x / 0.31, y / 0.31, s + 14, 4) * smooth(0.15, 0.02, fp)
                            + 0.05
                                * {
                                    let (a, b, _) = cells(x / 0.09, y / 0.09, s + 15, 0);
                                    b - a
                                }
                                * smooth(0.05, 0.01, fp));
                    g.reef = smooth(0.0, 0.2, k);
                    g.grass *= 1.0 - g.reef;
                }
            }
        }
        g.z -= self.tide;
        g
    }
}
