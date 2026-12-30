use super::*;

impl Sky {
    // source: ESTIMATE, rain extinction 0.365 R^0.63; 1/km
    #[inline]
    pub fn rain(&self, p: V, foot: f64, c: &Col) -> f32 {
        if c[11] < 0.2 || self.kind > 0 {
            return 0.0;
        }
        let rr = dot(p, p).sqrt();
        let z = (rr - self.r) as f32;
        let b = c[3].max(0.5);
        if z > b + 0.25 || z < 0.0 {
            return 0.0;
        }
        let h = (b - z) as f64;
        let (e, n) = frame(sc(p, 1.0 / rr));
        let q = add(add(p, e, -0.06 * h * c[20] as f64 * 0.3), n, -0.06 * h * c[21] as f64 * 0.3);
        let u = sc(q, 1.0 / rr * 6371.0);
        let mut m = 0f32;
        for (i, l) in [3.1f64, 1.3, 0.55, 0.24].into_iter().enumerate() {
            let v = (1.0 - smooth(0.25, 0.7, (foot / l) as f32)) * [0.7, 0.65, 0.5, 0.35][i];
            if v > 0.0 {
                m += v * noise(sc(u, 1.0 / l), 95 + i as u32);
            }
        }
        let dry = smooth(-0.25, 0.9, z / b + 0.35 * (c[11] / 30.0).min(1.5));
        (0.030 * (c[11] - 0.2) * smooth(0.2, 6.0, c[11]))
            * (1.1 * m).exp()
            * dry
            * smooth(b + 0.25, b - 0.05, z)
    }
    #[inline]
    pub fn ext(&self, p: V, foot: f64) -> (f32, f32, Col, f64) {
        let mut a = self.cloud(p, foot);
        if let (Some(f), Some(g)) = (&self.fog, &self.relief) {
            let k = f.ext(g, p, foot);
            if self.kind == 1 {
                a.1 += k;
            } else {
                a.0 += k;
            }
        }
        a
    }

    #[inline]
    pub fn mist(&self, d: V) -> f32 {
        match (&self.fog, &self.relief) {
            (Some(f), Some(g)) => f.lid(g, d),
            _ => -1.0,
        }
    }

    #[inline]
    pub fn way(&self, p: V) -> f64 {
        let mut w = 1e9f64;
        for v in &self.vox {
            w = w.min(v.way(p));
        }
        w
    }

    pub fn gather(&mut self, h: &crate::grow::Hold) -> Vec<crate::grow::Seed> {
        self.hold = None;
        self.catch = Some(std::sync::Mutex::new(Default::default()));
        let me = &*self;
        let (e, n) = frame(h.c);
        for (half, step) in [(h.near, 0.24f64), (h.far, 2.0)] {
            if half <= 0.0 {
                continue;
            }
            let m = (2.0 * half / step) as usize;
            par(m, |j| {
                let mut f = [0f32; C];
                for i in 0..m {
                    let (x, y) = ((i as f64 + 0.5) * step - half, (j as f64 + 0.5) * step - half);
                    let d = unit(add(add(h.c, e, x / me.r), n, y / me.r));
                    me.fine.read(d, &mut f);
                    me.column(d, if step < 1.0 { 0.05 } else { 0.5 }, &f);
                }
            });
        }
        let map = self
            .catch
            .take()
            .expect("catch was set before gather")
            .into_inner()
            .expect("catch mutex holds no poison");
        map.into_values()
            .map(|x| x.1)
            .filter(|s| h.has(s.d, s.kind > 0, s.rad))
            .collect()
    }

    #[inline]
    pub fn cloud(&self, p: V, foot: f64) -> (f32, f32, Col, f64) {
        let mut a = self.pages_at(p, foot);
        for v in &self.vox {
            if let Some((e, _)) = v.ext(p, foot, sc(self.flow, self.hours - 48.0)) {
                if e > 0.0 {
                    a.0 += e;
                    a.2[10] = 1.0;
                    a.2[9] = 1.0;
                    a.2[15] = 9.0;
                }
                break;
            }
        }
        a
    }

    #[inline]
    fn pages_at(&self, p: V, foot: f64) -> (f32, f32, Col, f64) {
        let rr = dot(p, p).sqrt();
        let z = (rr - self.r) as f32;
        let d = sc(p, 1.0 / rr);
        let (mut c, mut tx) = self.read(d);
        if tx > 1e8 {
            return (0.0, 0.0, c, tx);
        }
        if z > c[1].max(c[4]).max(c[7]).max(c[13]) + 1.0 {
            return (0.0, 0.0, c, tx);
        }
        let c0 = c;
        let blk = Block::get();
        let near = self.kind == 0
            && !self.plain
            && foot < 2.7
            && (z < c[1].max(c[4]) + 0.9 && (c[2] > 0.0 || c[5] > 0.0));
        let mut zz = z;
        let mut u = 0f32;
        let mut wd = 1f32;
        let depth = if z < c[1] + 0.3 { c[1] - c[0] } else { c[4] - c[3] };
        let big = smooth(2.5, 7.0, c[4] - c[3]) * smooth(0.5, 6.0, c[5] * (c[4] - c[3]));
        if near {
            let (mut am, mut tot, mut lost) = (0f32, 1e-6f32, 0f32);
            let mut l = 3.4f64;
            let mut v = [0f64; 3];
            let mut lump = 0f64;
            let mut b0 = 0f32;
            let ff = foot as f32;
            let hs = ((c[10] * if c[15] > 0.02 { 1.0 } else { 1.0 - smooth(0.04, 0.22, ff) }).max(big)
                * (1.0 - smooth(0.35, 1.05, ff))) as f64;
            let th_ = self.hours - 48.0;
            let up_ = sc(p, -3.6 * th_ / rr);
            let pb = add(add(p, self.flow, -th_), up_, 1.0);
            for o in 0..8 {
                let fit = (1.0 - smooth(0.45, 1.1, l as f32 / depth.max(0.25))) as f64;
                let fade = ((l / foot - 2.2) / 2.6).clamp(0.0, 1.0);
                let a = fit * (l / 3.4).powf(0.55);
                tot += (a * a) as f32;
                lost += (a * a * (1.0 - fade * fade)) as f32;
                if fade * fit > 0.0 {
                    let g = 1.0 / l;
                    let q = [
                        (0.8 * pb[0] + 0.6 * pb[1]) * g + 5.1 * o as f64,
                        (0.8 * pb[1] - 0.6 * pb[0]) * g,
                        pb[2] * g - 3.3 * o as f64,
                    ];
                    let b = blk.read(q);
                    if o >= 2 {
                        b0 +=
                            (b[0] + 0.45 * b[1]) * fade as f32 * [0.0, 0.0, 0.7, 0.6, 0.45, 0.3, 0.2, 0.1][o];
                    }
                    am += b[0] * (fade * a) as f32;
                    lump += b[0] as f64 * fade * fit * l * 0.95;
                    if o < 7 {
                        for i in 0..3 {
                            v[i] += b[1 + i] as f64
                                * fade
                                * fit
                                * l
                                * if o < 3 {
                                    if c[22] > 0.01 {
                                        0.42
                                    } else {
                                        0.22
                                    }
                                } else {
                                    0.30
                                };
                        }
                    }
                }
                l /= 2.05;
            }
            u = 1.0 - cdf(am / (0.165 * tot.sqrt()));
            wd = 0.07 + 0.6 * (lost / tot).sqrt();
            if hs > 0.05 {
                let lift =
                    smooth(0.0, 0.35, (z - c[0].min(if c[5] > 0.0 { c[3] } else { 1e9 })) / depth.max(0.2))
                        as f64;
                let s = hs * (0.75 + 0.25 * lift);
                let q = [p[0] + v[0] * s, p[1] + v[1] * s, p[2] + v[2] * s];
                let rq = dot(q, q).sqrt();
                let (c2, t2) = self.read(sc(q, 1.0 / rq));
                if t2 < 1e8 {
                    c = c2;
                    tx = t2;
                    zz = z + (((rq - rr) * 0.8 - 0.35 * lump * hs) * lift) as f32
                        - (0.055 * hs * (1.0 - lift)) as f32 * (b0 * 2.4).clamp(-1.5, 1.5);
                }
            }
        }
        let nw = 1.0 - smooth(0.30, 0.90, foot as f32);
        let fill = |k: f32, prof: f32, heap: f32, solid: f32| -> f32 {
            let m = k * prof;
            let heap = heap.min(1.0) * nw;
            if !near || heap < 0.02 || m <= 0.0 {
                return m;
            }
            let ks = solid.max(1.25 * k);
            let f = ((m / ks - 0.13) * 3.4 + 0.10).clamp(0.0, 1.15);
            let e = ks * smooth(-wd, wd, f - u) * smooth(0.0, 0.12, f);
            mix(m, e, heap)
        };
        let prof = |b: f32, t: f32, rb: f32, rt: f32| -> f32 {
            if zz <= b || zz >= t {
                return 0.0;
            }
            ((zz - b) / rb).min(1.0) * ((t - zz) / rt).min(1.0)
        };
        let (h1, h2) = (c[1] - c[0], c[4] - c[3]);
        let lo = if c[2] > 0.0 && h1 > 0.01 {
            let (rb, rt) = (0.12 * h1, mix(0.22, 0.42, c[10]) * h1);
            let rb = if near { rb.min(0.06) } else { rb };
            fill(
                c[2],
                prof(c[0], c[1], rb, rt) * h1 / (h1 - 0.5 * (rb + rt)),
                c[10] * 1.3 * (1.0 - smooth(0.04, 0.22, foot as f32)),
                30.0,
            )
        } else {
            0.0
        };
        let lo = if near && c[15] > 0.01 && nw > 0.0 {
            let hz = zz - c[0];
            let e = if hz <= 0.0 || hz >= h1 {
                0.0
            } else {
                let foot_ = 1.0 - smooth(0.0, (0.30 * h1).clamp(0.10, 0.45), hz);
                let g = c[15] * (1.0 - (hz / h1).powf(2.4)) - 0.13 * foot_;
                let ramp = smooth(0.0, 0.16, hz);
                34.0 * (0.25 + 0.75 * ramp)
                    * smooth(-wd * 0.55 - 0.10 * foot_, wd * 0.55 + 0.10 * foot_, g / 0.62 - u * u.sqrt())
                    * smooth(0.0, 0.03, hz)
                    * smooth(0.0, 0.05, g)
            };
            mix(lo, e, nw * smooth(0.0, 0.015, c[15]))
        } else {
            lo
        };
        let de = if c[5] > 0.0 && h2 > 0.0 {
            let (rb, rt) = ((0.10 * h2).min(0.25), (0.14 * h2).min(1.1));
            fill(
                c[5],
                prof(c[3], c[4], rb, rt) * h2 / (h2 - 0.5 * (rb + rt)),
                smooth(0.36, 0.6, c[9]),
                17.0,
            )
        } else {
            0.0
        };
        let de = if near && c[22] > 0.0 && nw > 0.0 {
            let hz = zz - c[3];
            let e = if hz <= 0.0 || hz >= h2 {
                0.0
            } else {
                let foot_ = 1.0 - smooth(0.0, 0.8, hz);
                let g = c[22] * (1.0 - (hz / h2).powi(5))
                    - 0.10 * foot_
                    - 0.12 * smooth(0.10, 0.5, hz / h2) * smooth(1.0, 0.7, hz / h2);
                30.0 * (0.25 + 0.75 * smooth(0.0, 0.25, hz))
                    * smooth(-wd * 0.55, wd * 0.55, g / 0.62 - u * u.sqrt())
                    * smooth(0.0, 0.03, hz)
                    * smooth(0.0, 0.05, g)
            };
            mix(de, e, nw)
        } else {
            de
        };
        let mi = if c0[14] > 0.0 && z > c0[12] && z < c0[13] {
            let x = (z - c0[12]) / (c0[13] - c0[12]);
            c0[14]
                * 6.0
                * x
                * (1.0 - x)
                * if c0[23] > 0.01 {
                    let y = x * (c0[13] - c0[12]) / 0.30;
                    mix(
                        1.0,
                        1.45 * smooth(0.02, 0.30, (y - y.floor() - 0.5).abs()) + 0.10,
                        c0[23] * smooth(0.35, 0.9, c0[13] - c0[12]),
                    )
                } else {
                    1.0
                }
        } else {
            0.0
        };
        let c0 = if self.kind == 0
            && foot < 0.22
            && !self.plain
            && c0[8] * (c0[7] - c0[6]) > 0.4
            && z > c0[6] - 0.6
            && z < c0[7] + 0.6
        {
            let th = self.hours - 48.0;
            let pb = add(p, self.flow, -th);
            let g = smooth(0.22, 0.09, foot as f32) as f64;
            let mut v = [0f64; 3];
            let mut l = 5.2f64;
            let firm = smooth(0.6, 2.2, c0[7] - c0[6]) as f64;
            for o in 0..4 {
                let k = ((l / foot - 1.8) / 2.4).clamp(0.0, 1.0);
                if k > 0.0 {
                    let b = blk.read([pb[0] / l + 3.7 * o as f64, pb[1] / l, pb[2] / l]);
                    for i in 0..3 {
                        v[i] += b[1 + i] as f64 * k * l * 0.17 + 0.10 * b[0] as f64 * k * l * d[i];
                    }
                }
                l /= 2.1;
            }
            let q = add(p, v, g * (0.25 + 0.75 * firm));
            let rq = dot(q, q).sqrt();
            let (mut n, t2) = self.read(sc(q, 1.0 / rq));
            if t2 < 1e8 {
                let up = ((rq - rr) * g) as f32;
                n[6] -= up;
                n[7] -= up;
                for k in [0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14, 15, 22] {
                    n[k] = c0[k]
                }
                n
            } else {
                c0
            }
        } else {
            c0
        };
        let mi = if self.kind == 0 && c0[14] > 6.0 && c0[23] < 0.01 && z <= c0[12] && z > c0[12] - 1.1 {
            let h = (c0[12] - z) as f64;
            let (e, n) = frame(d);
            let q = add(add(p, e, -0.05 * h * h * c0[20] as f64), n, -0.05 * h * h * c0[21] as f64);
            let u = sc(q, 6371.0 / rr);
            let mut m = 0f32;
            for (i, l) in [5.2f64, 1.5, 0.5].into_iter().enumerate() {
                if l > 2.0 * foot {
                    m += [0.9, 0.7, 0.5][i] * noise(sc(u, 1.0 / l), 97 + i as u32);
                }
            }
            mi + 0.05 * c0[14] * smooth(0.25, 1.3, m) * (-1.9 * h as f32).exp()
        } else {
            mi
        };
        let hi = if self.kind == 0 && foot < 0.6 && z > c0[6] && z < c0[7] && c0[8] > 0.0 {
            let h = (c0[7] - z) as f64;
            let (e, n) = frame(d);
            let k = 0.052 * h * h;
            let q =
                self.read(unit(add(add(d, e, k * c0[20] as f64 / self.r), n, k * c0[21] as f64 / self.r))).0;
            let x = ((q[7] - z) / (q[7] - q[6]).max(0.05)).clamp(0.0, 1.0);
            let head =
                smooth(0.0, 0.10, x) * (1.0 - x).powf(0.8) * (1.0 + 1.3 * (-(x / 0.16).powi(2)).exp()) / 0.70;
            let tau = |c: &Col| c[8] * (c[7] - c[6]);
            let thick = smooth(2.5, 7.0, tau(&q).max(tau(&c0)));
            let y = (z - c0[6]) / (c0[7] - c0[6]);
            mix(
                if thick < 1.0 { q[8] * head } else { 0.0 },
                c0[8]
                    * mix(
                        1.16 * smooth(0.0, 0.10, y) * smooth(0.0, 0.20, 1.0 - y),
                        6.0 * y * (1.0 - y),
                        smooth(0.10, 0.5, foot as f32),
                    ),
                thick,
            )
        } else if c0[8] > 0.0 && z > c0[6] && z < c0[7] {
            let x = (z - c0[6]) / (c0[7] - c0[6]);
            c0[8] * 6.0 * x * (1.0 - x)
        } else {
            0.0
        };
        let ice = if self.kind > 0 { 0.0 } else { smooth(6.0, 10.0, z) };
        (lo + mi + de * (1.0 - ice), hi + de * ice, c, tx)
    }
}
