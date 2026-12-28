use super::*;

impl Coast {
    pub fn surf(&self, l0: &Loc, x: f32, y: f32, t: f64, fp: f32, full: bool) -> Surf {
        let mut l = *l0;
        let g = self.map.g;
        let sd = self.seed;
        let raw = self.bed(x, y, fp.max(0.03));
        let mut b = raw;
        b.z = self.bed(x, y, fp.max(0.8)).z;
        let dep = if b.z > -0.8 || l.d < 0.8 { -b.z } else { l.d };
        let hs = self.map.swell.hs;
        let mut o = Surf { bed: raw.z, dx: l.dx, dy: l.dy, ..Default::default() };
        let q = self.beat(t, &l);
        let n0 = self.last(q, l.c);
        let per = self.period();
        let hb = (hs * l.a).max(0.05);
        let near = l.s[1] > -3.0 || l.s[3] > -3.0;
        let id = |n: i32| n as f32 * 1.37 + 0.2;
        o.calm = smooth(-0.05, 0.9 * hb + 0.7, dep).max(0.5 * smooth(0.02, 0.3, dep))
            * (1.0 - 0.55 * smooth(0.05, 0.6, l.q) * smooth(26.0, 4.0, l.lag));
        let mut sum = 0.0;
        let gap;
        let mut ws = [Wave::default(); 4];
        for k in 0..4 {
            let n = n0 + 1 - k as i32;
            l.rag = if near {
                0.95 * gn(V(l.c / 13.0, id(n), 0.3), sd + 31)
                    + if k < 2 {
                        0.42 * gn(V(l.c / 3.7, id(n), 0.3), sd + 32)
                            + 0.16 * gn(V(l.c / 1.3, id(n), 0.3), sd + 33)
                    } else {
                        0.0
                    }
            } else {
                0.0
            };
            l.rag *= 0.65 + 0.35 * hb;
            ws[k] = self.wave(&l, q, n);
        }
        gap = (ws[1].age - ws[0].age).max(0.3);
        let lam = std::f32::consts::TAU / l.k;
        let deff = (l.d + 0.35 * hb).max(0.12);
        for k in 0..2 {
            let mut w = ws[k];
            if w.behind < 0.0 {
                w.s -= w.age.abs().min(1.6);
            }
            let own = smooth(1.0, 0.70, w.age.abs() / gap);
            let h = w.h.min(0.95 * (dep.max(0.0) + 0.35 * hb) + 0.02)
                * if near {
                    1.0 + smooth(-3.0, -0.5, w.s)
                        * (0.34 * gn(V(l.c / 6.5, id(w.n), 0.7), sd + 34)
                            + 0.16 * gn(V(l.c / 1.9, id(w.n), 0.7), sd + 35))
                } else {
                    1.0
                };
            if h < 1e-3 {
                continue;
            }
            let r = (1.0 + w.s / 6.0).clamp(0.0, 1.0);
            let wid = (deff * deff * deff / (0.75 * h.max(0.01))).sqrt().min(lam / 5.3).max(0.6 * h);
            let lean = smooth(0.45, 0.97, r);
            let wf = mix(wid, 0.85 * h, lean);
            let bore = smooth(0.4, 2.6, w.s);
            let back = mix(wid * (1.0 + 0.25 * lean), 0.16 * lam + 1.2 * h, bore);
            let u = w.behind;
            let sech = |x: f32| {
                let c = x.abs().min(16.0).cosh();
                1.0 / (c * c)
            };
            if u >= 0.0 {
                let z = h * mix(
                    sech(u / back),
                    (-(u / back) * 1.25).exp() * (1.0 - 0.0 * u),
                    bore * smooth(0.0, 0.5 * back, u),
                );
                sum += z * own;
                let _ = lean;
                continue;
            }
            let v = -u;
            let zs = h * sech(v / wf);
            let on = smooth(-1.4, -0.15, w.s)
                * smooth(0.02, 0.09, h)
                * if l.kr > 0.0 && l.wall < 6.0 * hs { 1.0 } else { smooth(0.03, 0.22, dep) }
                * if l.kr > 0.0 { smooth(0.5 * h, 3.0 * h + 0.5, l.wall) } else { 1.0 };
            if on <= 0.0 || v > LF * h {
                sum += zs * own;
                continue;
            }
            let pl = throws(l.xi) * smooth(0.15, 0.4, h);
            let f = v / (LF * h);
            let (ax, mut z) = face(f, h, w.s, pl, g);
            let tail = h * sech(LF * h / wf);
            z = tail + z * (1.0 - tail / h);
            let si = plunge(h, g);
            let wild = bore.max(pl * smooth(0.75 * si, 1.3 * si, w.s));
            let rough = if wild > 0.0 {
                let tq = t as f32 * 1.9;
                let a = V(l.c / 0.9, v / 0.7 + id(w.n), tq);
                0.30 * gn(a * (1.0 / h.max(0.3)), sd + 41)
                    + 0.15 * gn(a * (2.3 / h.max(0.3)), sd + 42)
                    + 0.035 * gn(a * 2.9, sd + 43)
            } else {
                0.0
            };
            let rise = pl * (-((w.s - si - 0.28) / 0.24).powi(2)).exp();
            z += wild
                * h
                * f
                * (1.0 - f)
                * 2.5
                * gn(V(l.c / (0.9 + 0.5 * h), id(w.n), t as f32 * 0.7), sd + 45);
            z += wild * rough * h * (4.0 * f * (1.0 - f)).max(0.15)
                + rise
                    * h
                    * 0.55
                    * (-((f - 0.60) / 0.13).powi(2)).exp()
                    * (1.0 + 1.4 * gn(V(l.c / 0.8, id(w.n), 0.2), sd + 44)).max(0.1);
            let go = mix(v, ax, 1.0);
            o.run += on * (go - v);
            sum += mix(zs, z, on) * own;
            let spill = f < 1.05 * smooth(0.0, 1.6, w.s);
            let lip = pl * smooth(0.45 * si, 0.95 * si, w.s) * smooth(0.10, 0.27, f) * smooth(0.60, 0.50, f);
            let down = smooth(0.8 * si, 1.15 * si, w.s) * smooth(1.06, 0.86, f);
            let white = mix(
                if spill {
                    smooth(1.05 * smooth(0.0, 1.6, w.s), 0.62 * smooth(0.0, 1.6, w.s), f)
                } else {
                    0.0
                },
                lip.max(down),
                pl,
            ) * on;
            o.life = o.life.max(0.97 * white);
            o.fresh = o.fresh.max(white);
            o.plume = o.plume.max(white);
            o.sheet = o.sheet.max(on * pl * smooth(0.0, 0.3, w.s) * smooth(1.35 * si, si, w.s));
            o.thin = o.thin.max(h);
        }
        let part = {
            let (a, b) = (ws[1], ws[0]);
            let u = (a.age / (a.age - b.age).max(0.1)).clamp(0.0, 1.0);
            mix(a.h, b.h, u)
        };
        let mean = part * (0.33 + 0.10 * smooth(0.0, 3.0, l.s[1])).min(0.42);
        let ph = std::f64::consts::TAU * q + std::f64::consts::TAU / per as f64 * l.t;
        let (sn, co) = ph.rem_euclid(std::f64::consts::TAU).sin_cos();
        let amp = 0.5
            * hs
            * smooth(0.0, 0.7, l.d)
            * {
                let u = (ws[1].age / gap).clamp(0.0, 1.0);
                mix(size(n0 - 1, l.c, sd), size(n0, l.c, sd), u).max(0.35)
            }
            * 1.15;
        let rest = (l.rc * co as f32 + l.rs * sn as f32) * amp;
        let cap = 0.55 * dep.max(0.05) + 0.1;
        o.h = sum - mean + l.up + cap * (rest / cap).tanh();
        let c = std::f32::consts::TAU / per / l.k;
        let swing = {
            let u = part / (2.0 * l.k * deff.max(0.4)).max(0.2);
            let e = (ws[1].age / per).clamp(0.0, 1.0);
            u * (smooth(0.0, 0.32, e) - smooth(0.25, 1.0, e))
                * if l.kr > 0.0 { smooth(0.0, 2.5 * hs, l.wall) } else { 1.0 }
        };
        o.lx = l.dx * swing;
        o.ly = l.dy * swing;
        let mut old = 0.0f32;
        if full {
            for k in 1..4 {
                let w = ws[k];
                if w.s < -0.3 || w.age < 0.0 {
                    continue;
                }
                let a = w.age
                    - (b.z + 0.12).max(0.0) / l.slope / (0.8 * (g * hb).sqrt()).max(1.0)
                        * if l.kr > 0.0 { 0.0 } else { 1.0 };
                if a < 0.0 {
                    continue;
                }
                let late = w.age - a;
                let str = if late > 0.0 {
                    mix(
                        1.0,
                        smooth(
                            0.0,
                            1.5,
                            a + 1.1 * gn(V(l.x / 1.3, l.y / 1.3, id(w.n)), sd + 58)
                                + 0.6 * gn(V(l.x / 0.4, l.y / 0.4, id(w.n)), sd + 59),
                        ),
                        smooth(0.0, 0.4, late),
                    )
                } else {
                    1.0
                } * smooth(-0.3, 1.2, w.s)
                    * smooth(0.28, 0.75, w.size)
                    * smooth(0.04, 0.5, hb);
                let tau = self.linger * (2.1 + 1.6 * smooth(0.0, 6.0, w.s));
                let life = str
                    * (0.50 * (-(a / 1.0)).exp()
                        + 0.40 * (-(a / tau)).exp()
                        + 0.13 * (-(a / (4.2 * tau))).exp());
                let tear = smooth(0.3, 2.6, a);
                let z = id(w.n);
                let (px, py) = (
                    l.c - 0.8 * a * (l.uy * self.cs[0] - l.ux * self.cs[1]),
                    self.cs[0] * l.x + self.cs[1] * l.y,
                );
                let nz = gn(V(px / 9.0 + 0.5 * gn(V(px / 7.0, py / 7.0, z), sd + 54), py / 15.0, z), sd + 51)
                    * 0.85
                    + 0.75 * gn(V(px / 3.6, py / 5.6, z), sd + 52)
                    + 0.55 * gn(V(px / 1.5, py / 2.1, z), sd + 53);
                let patch = (1.0 + 2.1 * tear * nz - 0.18 * tear).max(0.0);
                if life * patch > o.life {
                    o.life = life * patch;
                    old = smooth(0.8, 7.0, a);
                }
                o.fresh = o.fresh.max(str * (-(a / 0.7)).exp());
                o.plume = o.plume.max(str * (-(a / 5.5)).exp());
            }
        }
        o.old = old;
        if full && l.past > 0.02 {
            let e = l.past;
            let l = Loc { x: l.x - o.lx, y: l.y - o.ly, c: l.c - 0.13 * (t % 1e5) as f32, ..l };
            let v = V(
                l.c / 11.0 + 0.6 * gn(V(l.c / 9.0, l.y / 9.0, 0.3), sd + 57),
                (self.cs[0] * l.x + self.cs[1] * l.y) / 6.5,
                t as f32 / 19.0,
            );
            let n = gn(v, sd + 55) + 0.6 * gn(V(v.0 * 2.9, v.1 * 2.7, v.2 * 1.6), sd + 56);
            let k = 0.85 * e * self.linger.min(1.0) * smooth(0.05, 0.6, hb);
            let life = (k * (0.22 + 0.70 * n)).clamp(0.0, 0.7);
            if life > o.life {
                o.life = life;
                o.old = 0.75;
            }
            o.plume = o.plume.max(0.28 * k);
        }
        {
            let m = 0.13 * (t % 1e5) as f32;
            o.lx -= self.cs[1] * m;
            o.ly += self.cs[0] * m;
        }
        if full && l.q > 0.02 && l.lag < 40.0 {
            let l = Loc {
                lag: (l.lag
                    * (1.0
                        + 1.1 * gn(V(l.x / 2.6, l.y / 2.6, 0.5), sd + 63)
                        + 0.6 * gn(V(l.x / 0.9, l.y / 0.9, 0.5), sd + 64))
                    + 0.8 * gn(V(l.x / 1.4, l.y / 1.4, 0.5), sd + 65))
                .max(0.0),
                q: l.q * smooth(0.0, 1.1, hs),
                ..l
            };
            let qr = (t - l.tr as f64 - l.lag as f64) / per as f64;
            let m = self.last(qr, l.c);
            for k in 0..2 {
                let n = m - k;
                let a = ((qr - n as f64 - late(n, l.c, sd) as f64) * per as f64) as f32;
                let str = l.q * size(n, l.c, sd) * 0.95;
                let puls = (-(a / 2.6)).exp() * smooth(-0.1, 0.5, a);
                let nz = 1.0
                    + 1.3 * gn(V(l.x / 3.4, l.y / 3.4, id(n)), sd + 61)
                    + 0.9 * gn(V(l.x / 1.2, l.y / 1.2, id(n)), sd + 62);
                let life =
                    (str * (0.62 + 1.2 * puls) * (-(l.lag / ((5.0 + 1.6 * hs) * self.linger))).exp() * nz)
                        .clamp(0.0, 0.95);
                let touch = 0.97
                    * smooth(3.4, 0.3, l.lag)
                    * smooth(0.10, 0.55, str)
                    * (1.0 + 0.5 * nz.min(1.0) - 0.4).min(1.0);
                let life = life.max(touch);
                if life > o.life {
                    o.life = life;
                    o.old = smooth(1.0, 9.0, l.lag);
                }
                o.fresh = o.fresh.max(0.8 * life * puls * smooth(3.0, 0.3, l.lag));
                o.plume = o.plume.max((str * (-(l.lag / 9.0)).exp()).min(0.9));
            }
        }
        if l.wall < 1.2 * hs + 0.5 && l.kr > 0.0 {
            let head = -(l.dx * l.wx + l.dy * l.wy);
            let k = smooth(1.2 * hs + 0.5, 0.0, l.wall);
            let u = (sum - mean).max(0.0) * (g / deff.max(0.5)).sqrt();
            o.h += k
                * (0.55 * head.max(0.0) - 0.30 * (-head).max(0.0) - 0.22 * (1.0 - head.abs()))
                * (u * u / (2.0 * g)).min(0.28 * hs)
                + k * 0.10
                    * hs
                    * smooth(0.0, 1.0, l.q)
                    * gn(V(l.x / 0.9, l.y / 0.9, t as f32 * 1.5), sd + 71);
        }
        if b.z > -0.9 && l.slope < 0.45 && l.kr < 0.5 || b.z > -0.6 {
            let up = self.setup(&l);
            let mut even = 0.0f32;
            let (mut z, mut hem, mut away, mut line, mut thick) = (-9.0f32, 0.0f32, 1e3f32, 0.0f32, 0.0f32);
            let sl = l.slope;
            let e = b.z - up;
            for k in 0..5 {
                let n = n0 - k;
                let a = self.wave(&l, q, n).age;
                let (s, r, len) = self.wash(&l, n, a);
                if s > z {
                    z = s;
                }
                if s > -5.0 {
                    even = f32::max(
                        even,
                        s / r.max(1e-3)
                            * 0.5
                            * hb.min(2.0)
                            * (0.3 + 0.7 * smooth(0.02, 0.12, sl))
                            * size(n, 0.0, sd),
                    );
                }
                if s > -5.0 {
                    let dx = (s - e) / sl;
                    if dx > 0.0 {
                        let th = (dx * dx / (9.0 * (a + 0.6).powi(2))).min(0.05 * r.max(0.05) + 0.016 * dx)
                            * smooth(0.0, 1.5, a);
                        thick = thick.max(th);
                    }
                    let rise = a < 0.44 * len;
                    let wd = if rise { 0.30 + 0.5 * r } else { 0.10 };
                    let k = (-(dx / wd).powi(2)).exp() * if dx < 0.0 { 0.0 } else { 1.0 };
                    hem = hem.max(k * if rise { 0.95 } else { 0.35 * smooth(len, 0.44 * len, a) });
                    if dx > 0.0 {
                        let foam = (0.62 * (-(dx / (2.0 + 5.0 * r))).exp() + 0.22)
                            * if rise { 1.0 } else { smooth(1.05 * len, 0.35 * len, a) };
                        let nz = 1.0
                            + 1.5 * gn(V(l.y / 2.1, dx / 3.2, id(n)), sd + 81)
                            + 0.8 * gn(V(l.y / 0.7, dx / 0.9, id(n)), sd + 82);
                        o.life = o.life.max(
                            (foam * nz * (0.15 + 0.85 * smooth(0.08, 0.9, hb))).clamp(0.0, 0.95)
                                * smooth(0.0, 0.03, r),
                        );
                        o.old = o.old.max(smooth(0.2, 1.0, a / len));
                    }
                }
                let top = r;
                if a > 0.0 && e < top {
                    let v = (1.0 - (e.max(0.0) / top.max(1e-3))).max(0.0).sqrt();
                    let gone = a - len * (0.44 + 0.56 * v);
                    if gone > 0.0 {
                        away = away.min(gone);
                    } else if a > len * 0.44 * (1.0 - v) {
                        away = 0.0;
                    }
                }
                if a > 0.44 * len {
                    let m = ((e - top) / sl).abs();
                    line = f32::max(
                        line,
                        (-(m / 0.07).powi(2)).exp()
                            * (-(a - 0.44 * len) / 9.0).exp()
                            * smooth(0.0, 0.6, gn(V(l.y / 0.8, id(n), 0.4), sd + 83) + 0.5),
                    );
                }
            }
            if full {
                let up = smooth(-0.7, 0.05, b.z) * 0.62 * even.max(0.0).min(1.5) / sl.max(0.03)
                    * if l.kr > 0.0 { 0.35 } else { 1.0 };
                o.lx += l.dx * up;
                o.ly += l.dy * up;
            }
            let film = z - e;
            let lev = if film > 0.0 { b.z + thick.max(0.004 * smooth(0.0, 0.05, film)) } else { b.z - 0.05 };
            {
                let d = o.h - lev;
                let m = 0.5 * (o.h + lev + (d * d + 0.0004).sqrt());
                o.h = mix(o.h, m, smooth(-0.55, 0.0, b.z));
            }
            o.life = o
                .life
                .max(hem * smooth(-0.9, -0.1, b.z))
                .max(0.8 * line * smooth(up * 0.6, up * 0.6 + 0.02, b.z));
            o.fresh = o.fresh.max(0.8 * hem);
            if b.z > up * 0.6 {
                o.plume *= smooth(0.0, 0.10, thick);
            }
            let r2 =
                1.1 * {
                    let (_, s) = runup(sl as f64, hb as f64, per as f64, g as f64);
                    0.5 * s as f32
                } * (1.0
                    + 0.16 * gn(V(l.y / 19.0, 0.5, 0.5), sd + 84)
                    + 0.08 * gn(V(l.y / 5.0, 0.5, 0.5), sd + 85));
            o.wet = smooth(1.04 * r2 + 0.02, 0.96 * r2, e);
            let sink = if b.stony > 0.5 { 1.6 } else { 5.5 };
            o.shine = if away < 900.0 { (-(away / sink)).exp() } else { 0.0 };
            o.shine = o.shine.max(0.30 * smooth(0.55 * r2, 0.1 * r2, e));
        }
        if dep < 1.2 {
            let k = smooth(1.2, 0.3, dep) * smooth(0.0, 0.03, o.h - raw.z);
            let tq = t as f32;
            o.h += k
                * (0.0060 * gn(V(l.x / 0.42 + 1.1 * tq, l.y / 0.75, tq * 0.9), sd + 87)
                    + 0.0030 * gn(V(l.x / 0.17 + 1.9 * tq, l.y / 0.26, tq * 1.7), sd + 88));
        }
        if o.h < raw.z && o.wet == 0.0 {
            o.wet = smooth(b.z + 0.01, b.z - 0.3 * hs, b.z - o.h);
        }
        for p in self.site.basins() {
            let r = ((l.x - p[0]) / p[2]).hypot((l.y - p[1]) / p[3]);
            if r < 1.6 {
                let mut up = 0.0;
                let mut stir = 0.0f32;
                for k in 1..4 {
                    let w = ws[k];
                    let a = w.age - p[5];
                    if a > 0.0 {
                        let e = (w.size - 0.45).max(0.0);
                        up += 0.17 * e * smooth(0.0, 1.4, a) * (-(a / 7.0)).exp();
                        stir = stir.max(e.min(1.0) * (-(a / 4.5)).exp() * smooth(0.0, 0.4, a));
                    }
                }
                let lev = p[4] - self.tide + up;
                if lev > o.h {
                    let rip =
                        stir * 0.030 * gn(V(l.x / 0.5 - 0.9 * t as f32, l.y / 0.35, t as f32 * 0.9), sd + 95)
                            + 0.004 * gn(V(l.x / 0.22, l.y / 0.22, t as f32 * 1.4), sd + 96);
                    o.h = lev + rip;
                    o.run = 0.0;
                    o.calm = 0.25;
                    let nz = gn(V((l.x + 0.25 * t as f32) / 0.9, l.y / 0.6, t as f32 * 0.12), sd + 97)
                        + 0.6 * gn(V((l.x + 0.25 * t as f32) / 0.3, l.y / 0.22, t as f32 * 0.2), sd + 98);
                    o.life =
                        (stir * smooth(-0.4, 1.0, (l.x - p[0]) / p[2]) * (0.55 + 1.2 * nz)).clamp(0.0, 0.9);
                    o.old = 0.3;
                    o.plume = 0.5 * stir * o.life;
                    o.fresh = 0.0;
                    o.bed = -9.0;
                }
            }
        }
        o.life = sat(o.life);
        o
    }
}
