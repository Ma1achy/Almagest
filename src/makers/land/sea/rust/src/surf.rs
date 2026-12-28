use super::*;

impl Shore {
    pub fn at(&self, x: f32, y: f32, t: f64) -> Surf {
        let m = if self.map.edge(x, y) < 0.985 {
            self.map.soft(x, y)
        } else {
            return Surf { calm: 1.0, bed: -20.0, ..Default::default() };
        };
        let bed = if m[7] < -2.0 && matches!(self.s.kind, Kind::Beach | Kind::Islands | Kind::Place(_)) {
            m[7]
        } else {
            self.s.ground(x, y, 0.05).z
        };
        let level = self.s.kind == Kind::Rocks;
        let d = if level { -m[7] } else { -bed };
        let hs = self.s.hs;
        let mut o = Surf { bed, dx: m[2], dy: m[3], ..Default::default() };
        let l = m[2].hypot(m[3]).max(1e-4);
        o.dx /= l;
        o.dy /= l;
        o.calm = smooth(-0.05, 1.1 * hs + 1.2, d);
        let a = m[0].hypot(m[1]);
        let k = m[4].max(0.02);
        let (sn, co) = ((self.w as f64 * t) % std::f64::consts::TAU).sin_cos();
        let ph = m[1].atan2(m[0]);
        let (sn, co) = (sn as f32, co as f32);
        let _ = (sn, co);
        let q = ((self.w as f64 * t) - ph as f64) / std::f64::consts::TAU;
        let c = self.w / k;
        let dep = d.max(0.03);
        for back in 0..3 {
            let nn = (q + 0.5).floor() - back as f64;
            let th = ((q - nn) * std::f64::consts::TAU) as f32;
            let id = nn as i32;
            let set = 0.80
                + 0.26 * (id as f32 * 0.83 + self.s.seed as f32).sin()
                + 0.22 * grad3(x / 55.0, y / 55.0, id as f32 * 1.7, self.s.seed + 9);
            let hf = 2.0 * a * set.max(0.2);
            let past = m[5]
                + 14.0 * (set - 0.9)
                + 4.0 * grad3(x / 17.0, y / 17.0, id as f32 * 2.3, self.s.seed + 11);
            let lim = 0.80 * dep;
            let broken = smooth(-1.0, 3.0, past);
            let h = mix(hf.max(0.0), (hf * 0.9).min(lim * mix(1.0, 0.62, smooth(8.0, 40.0, past))), broken)
                .min(1.05 * dep + 0.02);
            let far = th / k;
            if back == 0 {
                let steep = sat(hf / (0.8 * dep));
                if steep < 0.35 {
                    let g = smooth(0.35, 0.10, steep);
                    o.h += g * h * 0.5 * th.cos();
                }
                let g = 1.0 - smooth(0.35, 0.10, steep);
                if g > 0.0 {
                    let sharp = 1.0 + 2.6 * steep.powi(2);
                    let bore = smooth(5.0, 16.0, past);
                    let lean = smooth(-13.0, 0.0, past) * smooth(20.0, 7.0, past);
                    let wd = 1.0 / (k * sharp);
                    let e = far
                        / if far > 0.0 {
                            wd * (1.0 + 0.7 * bore)
                        } else {
                            wd * (1.0 - 0.72 * lean.max(0.75 * bore))
                        };
                    let b = 1.0 / (1.1 * e.abs()).min(18.0).cosh().powi(2);
                    let rough = if bore > 0.0 {
                        0.16 * bore
                            * (fbm(x / 1.6 + id as f32 * 3.1, y / 1.6 - 0.4 * t as f32, 71, 3))
                            * smooth(1.6, 0.3, e.abs())
                    } else {
                        0.0
                    };
                    o.h += g
                        * h
                        * (b * (1.0 + rough) - 0.17 * (1.0 - (th.abs() / std::f32::consts::PI)).max(0.0))
                        - g * 0.05 * (2.0 * a).min(lim);
                    let stage = smooth(-4.0, 7.0, past);
                    let fall = stage * (1.0 - bore);
                    let ragged = 0.80
                        + 0.30 * grad3(x / 3.1, y / 3.1, id as f32 * 1.37, self.s.seed + 13)
                        + 0.14 * grad3(x / 0.8, y / 0.8, id as f32 * 1.37, self.s.seed + 14);
                    let tip = (-((e + 0.30) / 0.24).powi(2)).exp();
                    let _ = c;
                    o.run += g * h * (lean * 0.95 * b * b + 1.35 * fall * ragged * tip);
                    o.h -= g * h * 0.62 * fall * fall * tip;
                    let under = smooth(-0.24, -0.46, e) * tip * fall;
                    o.h -= g * h * 0.17 * under;
                    o.run -= g * h * 0.30 * under;
                }
            }
            if past > -2.0 && hf > 0.05 {
                let age = far / c.max(0.5);
                let front = if back == 0 { smooth(-0.55, -0.30, far / (0.5 * h + 0.25)) } else { 1.0 };
                let str = smooth(-2.0, 5.0, past) * smooth(0.10, 0.35, hf / hs);
                let tau = (2.2 + 1.3 * sat(past / 40.0)) * self.s.linger;
                let life = str
                    * front
                    * if age < 0.0 {
                        1.0
                    } else {
                        (0.35 * (-(age / 0.9)).exp() + 0.68 * (-(age / tau)).exp()).min(1.0) * 1.0
                    };
                let patch = {
                    let k = smooth(0.4, 2.6, age);
                    if k > 0.0 {
                        let z = id as f32 * 1.7;
                        let (wx, wy) = (
                            x + 2.5 * grad2(x / 6.0, y / 6.0, self.s.seed + 17),
                            y + 2.5 * grad2(x / 6.0, y / 6.0, self.s.seed + 18),
                        );
                        let n = 0.75 * grad3(wx / 21.0, wy / 21.0, z, self.s.seed + 15)
                            + 0.75 * grad3(wx / 8.0, wy / 8.0, z, self.s.seed + 16)
                            + 0.45 * grad3(wx / 3.2, wy / 3.2, z, self.s.seed + 19);
                        (1.0 + 2.4 * k * n - 0.25 * k).max(0.0)
                    } else {
                        1.0
                    }
                };
                o.life = o.life.max(life * patch);
                if back == 0 {
                    o.fresh = o.fresh.max(str * front * (-(age.max(0.0)) / 0.8).exp());
                }
                o.plume = o.plume.max(str * front * (-(age.max(0.0)) / 6.0).exp());
            }
        }
        if d < 0.5 {
            let nn = q.floor();
            let pl = (q - nn) as f32;
            let id = nn as i32;
            let r = 0.55
                * hs.min(1.6)
                * (1.0
                    + 0.7 * (frac(hash(id, 1, 1, self.s.seed)) - 0.5)
                    + 0.40 * grad3(x / 23.0, y / 23.0, id as f32 * 1.37, self.s.seed + 5)
                    + 0.16 * grad3(x / 6.0, y / 6.0, id as f32 * 1.37, self.s.seed + 6));
            let up = r * (1.0 - (2.0 * pl - 1.0).powi(2)) * if pl < 0.5 { 1.0 } else { 0.92 } - 0.10;
            if level {
                let k = smooth(0.35, 0.0, d);
                o.h = mix(o.h, o.h.max(up), k);
                let gap = o.h - bed;
                let hem = smooth(0.10, 0.0, gap);
                o.life = o.life.max(0.75 * hem * k);
                o.wet = smooth(r + 0.25, r, bed);
                o.life = sat(o.life);
                return o;
            }
            let film = up - bed.max(0.0);
            let k = smooth(0.5, 0.12, d);
            if film > 0.0 {
                o.h = o.h.max(bed.max(0.0) + film.min(0.09) * smooth(0.0, 0.03, film) * k);
                let hem = (-film / 0.022).exp();
                o.life = o
                    .life
                    .max(k * (0.95 * hem + 0.42 * (-film / 0.16).exp() * if pl < 0.5 { 1.2 } else { 0.9 }));
                o.fresh = o.fresh.max(k * hem * if pl < 0.55 { 0.8 } else { 0.25 });
            }
            let top = 0.55 * hs.min(1.6) * 1.15;
            o.wet = smooth(top * 1.05, top * 0.75, bed);
        }
        o.life = sat(o.life);
        o
    }
}
