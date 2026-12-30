use crate::{
    clouds::streak,
    kinds::*,
    math::{mix, smooth},
    noise::{fbm, noise, quantile, sc, soft, worley, worley3, Block},
    weather::{add, cross, dot, frame, unit, V},
};

pub type Stuff = [f32; 4];
type P = [f32; 3];
const TAU: f32 = std::f32::consts::TAU;
#[inline]
fn blk(x: f32, y: f32, z: f32, l: f32, o: f32) -> [f32; 4] {
    let g = 1.0 / l as f64;
    Block::get().read([
        x as f64 * g + 5.17 * o as f64,
        y as f64 * g - 2.31 * o as f64,
        z as f64 * g + 3.7 * o as f64,
    ])
}
#[inline]
fn seen(l: f32, foot: f32) -> f32 {
    smooth(1.6, 3.6, l / foot.max(1e-5))
}

pub struct Plan2 {
    half: [f32; 3],
    n: usize,
    d: [Vec<[f32; 4]>; 3],
}
pub const PAGES: ([f32; 3], usize) = ([11.0, 46.0, 175.0], 1152);
impl Plan2 {
    #[inline]
    pub fn read(&self, x: f32, y: f32, foot: f32) -> Option<[f32; 4]> {
        let m = x.abs().max(y.abs());
        let n = self.n;
        let first = if foot > 0.2 {
            2
        } else if foot > 0.05 {
            1
        } else {
            0
        };
        for l in first..3 {
            let h = self.half[l];
            let c = 2.0 * h / n as f32;
            if m < h - c {
                let (u, v) = ((x + h) / c - 0.5, (y + h) / c - 0.5);
                let (i, j) = (u as usize, v as usize);
                let (a, b) = (u - i as f32, v - j as f32);
                let d = &self.d[l];
                let o = j * n + i;
                let mut r = [0f32; 4];
                for k in 0..4 {
                    r[k] = (d[o][k] * (1.0 - a) + d[o + 1][k] * a) * (1.0 - b)
                        + (d[o + n][k] * (1.0 - a) + d[o + n + 1][k] * a) * b
                }
                return Some(r);
            }
        }
        None
    }
}
impl Sheet {
    pub fn span(&self) -> (f32, f32) {
        let d = self.top - self.base;
        if self.hill[0] > 0.0 {
            return (self.base - 0.2 * self.hill[0], self.top + 1.15 * self.hill[0]);
        }
        (
            self.base - self.fall * 1.15 - self.pouches - 0.12 * d,
            self.top + d * (1.7 * self.turrets + 0.25) + self.breaking[1] * 1.1,
        )
    }
    pub fn fibrous(&self) -> bool {
        self.ice > 0.5 && (self.threads > 0.35 || self.top - self.base > 0.45 || self.lumpy < 0.35)
    }
    pub fn at(&self, q: P, foot: f32, hours: f32, plan: Option<&Plan2>) -> (Stuff, f32) {
        let whole = |x: f32, y: f32, foot: f32, s: f32, c: f32, ko: f32| {
            plan.and_then(|p| p.read(x + self.drift[0] * hours, y + self.drift[1] * hours, foot))
                .unwrap_or_else(|| self.bulk(x, y, foot, s, c, ko))
        };
        let mut o = [0f32; 4];
        if self.cover < 0.02 {
            return (o, 1e3);
        }
        let (lo, hi) = self.span();
        if q[2] < lo {
            return (o, lo - q[2]);
        }
        if q[2] > hi {
            return (o, q[2] - hi);
        }
        if self.hill[0] > 0.0 {
            return self.plate(q, foot);
        }
        let (x, y) = (q[0] - self.drift[0] * hours, q[1] - self.drift[1] * hours);
        let (s, c) = self.dir.to_radians().sin_cos();
        let z = q[2];
        let d = (self.top - self.base).max(0.03);
        let ko = 0.137 * self.key as f32;
        if self.fibrous() {
            let v = self.thread(x, y, z, foot, s, c, ko);
            o[1] = v * self.ice;
            o[0] = v * (1.0 - self.ice);
            return (o, (0.12 * d).clamp(0.03, 0.10));
        }
        let a = whole(x, y, foot, s, c, ko);
        let (mut zb, mut zt, f, cc) = (a[0], a[1], a[2], a[3]);
        if self.pouches > 0.0 {
            let l = 1.35f32;
            let w = blk(x, y, 0.0, 3.0 * l, 9.0);
            let (d1, _, id) =
                worley([(x / l + 0.25 * w[1]) as f64, (y / l + 0.25 * w[2]) as f64, 0.5], 77 + self.key);
            let k = 0.45 + 0.55 * (id & 255) as f32 / 255.0;
            let dome = (1.0 - (d1 / 0.62).powi(2)).max(0.0).sqrt();
            zb -= self.pouches * k * dome * (0.6 + 0.8 * w[3]).clamp(0.0, 1.0)
        }
        let mut gone = 1f32;
        if self.pits > 0.05 {
            let gap = 34.0f32;
            let (i, j) = ((x / gap).floor(), (y / gap).floor());
            let slot = (hours / 1.6 + 0.37 * (i + 3.0 * j)).floor();
            let h = |k: u32| {
                (crate::noise::hash(i as i32, j as i32, slot as i32 * 8 + k as i32, 83 + self.key) & 0xffff)
                    as f32
                    / 65536.0
            };
            if h(0) < 0.85 * self.pits {
                let age = (hours / 1.6 + 0.37 * (i + 3.0 * j)).rem_euclid(1.0);
                let r = 0.3 + 3.6 * age.sqrt() * (0.6 + 0.5 * h(1));
                let (cx, cy) = ((i + 0.3 + 0.4 * h(2)) * gap, (j + 0.3 + 0.4 * h(3)) * gap);
                let t = TAU * h(4);
                let (dx, dy) = (x - cx, y - cy);
                let (al, ac) = (dx * t.cos() + dy * t.sin(), dy * t.cos() - dx * t.sin());
                let long = 1.0 + 1.6 * h(5) * h(5);
                let w = blk(x, y, 0.0, 1.6, ko + 21.0);
                let rr = ((al / long).powi(2) + ac * ac).sqrt() / r + 0.10 * w[1];
                let fade = smooth(1.0, 0.85, age);
                gone = 1.0 - fade * smooth(1.0, 0.86, rr);
                if gone < 1.0 && z < zt + 0.05 {
                    let h_ = (zt - z).max(0.0);
                    let far = 0.5 + 1.3 * age;
                    let k = h_ / far;
                    if k < 1.0 {
                        let (px, py) = (dx - self.trail[0] * k * 0.35, dy - self.trail[1] * k * 0.35);
                        let (al, ac) = (px * t.cos() + py * t.sin(), py * t.cos() - px * t.sin());
                        let q0 = ((al / long).powi(2) + ac * ac).sqrt() / (0.62 * r);
                        let th = blk(px, py * 0.4, h_ * 0.3, 0.9, ko + 22.0);
                        let fine = blk(px, py * 0.4, h_ * 0.3, 0.3, ko + 23.0);
                        o[1] += fade
                            * 1.6
                            * smooth(1.0, 0.1, q0 + 0.5 * th[1])
                            * (0.5 + 0.9 * th[2] + 0.6 * fine[1] * seen(0.3, foot)).max(0.0)
                            * smooth(1.0, 0.3, k)
                            * smooth(0.0, 0.1, h_ + 0.05)
                    }
                }
                if gone <= 0.0 {
                    return (o, 0.0);
                }
            }
        }
        let mut sheer = 0f32;
        if self.breaking[1] > 0.0 && f > -0.3 {
            let r = self.curl(x, y, z, mix(zt, self.base + 0.7 * d, 0.85), foot, ko);
            zt = mix(zt, r.0, r.1);
            sheer = r.1
        }
        let small = (0.40 * self.cell).min(0.85 * d + 0.03);
        let amp = small
            * (1.0 - 0.30 * sheer)
            * mix(0.21, 0.36, self.fray)
            * mix(0.45, 1.0, self.lumpy.max(self.fray));
        let sd = (z - zb).min(zt - z).min(f * 0.55 * self.cell.min(1.4 * d + 0.1));
        if sd < -1.3 * amp && self.fall <= 0.0 {
            return (o, (-sd - 1.3 * amp) * 0.55);
        }
        if sd > -1.3 * amp {
            let mut l = small;
            let mut n = 0f32;
            let mut w = 1f32;
            let mut lost = 0f32;
            let mut k = 0;
            while l > 0.006 && k < 6 {
                let v = seen(l, foot);
                if v > 0.0 {
                    let r = if k & 1 == 0 { (x, y) } else { (0.8 * x + 0.6 * y, 0.8 * y - 0.6 * x) };
                    let b = blk(r.0, r.1, z * 1.15, l, ko + 1.7 * k as f32);
                    n += w * v * mix(2.4 * (b[0] - 0.20), 0.9 * b[1 + k % 3], self.fray)
                } else {
                    lost += w * w
                }
                w *= 0.56;
                l *= 0.47;
                k += 1
            }
            let g = sd + amp * n;
            let soft = 0.006 + 0.4 * foot + 0.30 * amp * self.fray + 0.35 * amp * lost.sqrt();
            let e = smooth(-0.6 * soft, soft, g);
            if e > 0.0 {
                let hz = ((z - zb) / (zt - zb).max(0.02)).clamp(0.0, 1.0);
                let wet = mix(mix(0.38, 1.35, hz), 1.0, self.ice.max(1.0 - self.lumpy));
                let thin = mix(1.0, 0.45 + 0.55 * smooth(0.0, 0.9, f), 0.4 + 0.6 * self.fray);
                let v = self.ext * e * wet * thin * mix(1.0, 0.7 + 0.6 * cc, 0.5 * self.lumpy) * gone;
                o[0] += v * (1.0 - self.ice);
                o[1] += v * self.ice
            }
        }
        let calm = if sd > 1.6 * amp + 0.05 { (0.4 * sd).min(0.12) } else { 0.0 };
        if self.fall > 0.05 && z < zb + 0.1 * d {
            let h = (self.base + 0.2 * d - z).max(0.0);
            let t = h / self.fall;
            if t < 1.1 {
                let k = t * (0.4 + 0.6 * t);
                let (px, py) = (x - self.trail[0] * k, y - self.trail[1] * k);
                let b = whole(px, py, foot.max(0.05), s, c, ko);
                let grain = blk(px, py, 0.0, 0.55, ko + 4.0)[1] * 0.5
                    + blk(px, py, 0.0, 0.21, ko + 5.0)[2] * 0.35 * seen(0.21, foot);
                let v = smooth(0.15, 1.1, b[2] + 0.5 * grain)
                    * smooth(1.08, 0.35, t)
                    * (0.6 + 0.9 * grain).max(0.06);
                o[1] += v * (1.3 + 0.06 * self.ext).min(3.2)
            }
        }
        (o, if sd < -1.3 * amp { ((-sd - 1.3 * amp) * 0.55).min(0.08) } else { calm })
    }

    pub fn on_sphere(&self, p: V, z: f32, foot: f32, hours: f32) -> Stuff {
        let mut o = [0f32; 4];
        if self.cover < 0.02 {
            return o;
        }
        let (lo, hi) = self.span();
        if z < lo || z > hi {
            return o;
        }
        let r = dot(p, p).sqrt();
        let up = sc(p, 1.0 / r);
        let (e, n) = frame(up);
        let (sn, cs) = self.dir.to_radians().sin_cos();
        let along = unit(add(sc(e, sn as f64), n, cs as f64));
        let across = unit(cross(up, along));
        let d = (self.top - self.base).max(0.03);
        let ko = 0.137 * self.key as f32;
        if self.fibrous() {
            // source: cloud/planet-clouds-4 clouds.rs, combed high-ice streaks and falling trails on the sphere.
            let fall = self.fall.max(0.45) + d;
            let h = (self.top - z).max(0.0);
            let t = h / fall;
            if t > 1.12 {
                return o;
            }
            let k = t * t.sqrt();
            let q0 = add(add(p, e, -(self.trail[0] * k) as f64), n, -(self.trail[1] * k) as f64);
            let bend = noise(sc(q0, 1.0 / 28.0), 44u32.wrapping_add(self.key));
            let q = add(q0, across, 2.8 * bend as f64);
            let big = 1.49 * streak(q, along, 6.5, 18.0, foot.max(0.06) as f64, 0.34, 45u32.wrapping_add(self.key))
                + 0.45 * fbm(q, 14.0, 0.35, foot.max(0.06) as f64, 0.45, 46u32.wrapping_add(self.key)).0;
            let fine = 1.49 * streak(q, along, 9.5, 3.6, foot.max(0.03) as f64, 0.28, 75u32.wrapping_add(self.key));
            let patch = 1.49 * fbm(p, 32.0, 4.0, foot.max(0.1) as f64, 0.45, 79u32.wrapping_add(self.key)).0;
            let g = 1.30 * fine + 0.85 * big + 0.50 * patch + quantile(self.cover.clamp(0.03, 0.985)) * 1.10;
            let head = smooth(0.0, 0.20, (self.top - z) / d) * smooth(1.0, 0.62, (self.top - z) / fall);
            let thin = smooth(1.12, 0.18, t);
            let e_val = smooth(0.32, 1.65, g);
            let v = self.ext * 2.4 * e_val * e_val * thin * head.max(0.0) * mix(1.0, 1.75, smooth(0.28, 0.0, t));
            o[1] = v * self.ice;
            o[0] = v * (1.0 - self.ice);
            return o;
        }
        if self.lumpy > 0.25 && self.ice < 0.5 {
            // source: cloud/planet-clouds-4 clouds.rs, GOES-16 nested cellular domes and open-cell transition on the sphere.
            let warp3 = |q: V, a: f64, l: f64, s: u32| -> V {
                [
                    q[0] + a * noise(sc(q, 1.0 / l), s) as f64,
                    q[1] + a * noise(sc(q, 1.0 / l), s + 1) as f64,
                    q[2] + a * noise(sc(q, 1.0 / l), s + 2) as f64,
                ]
            };
            let mut cf = 0f32;
            let mut miss = 0f32;
            let mut all = 0f32;
            let mut bumps = 0f32;
            let scales = [
                (64.0f64, 0.62f32), (31.0, 0.70), (15.0, 0.52), (7.0, 0.28),
                (3.2, 0.16), (1.5, 0.10), (0.7, 0.07), (0.33, 0.05),
            ];
            for (i, (l, am)) in scales.into_iter().enumerate() {
                let v = 1.0 - smooth(0.16, 0.42, foot / l as f32);
                all += am * am;
                miss += am * am * (1.0 - v * v);
                if v <= 0.0 { continue; }
                let sd = 351u32.wrapping_add(7 * i as u32).wrapping_add(self.key);
                let q = warp3(warp3(p, l * 0.24, l * 0.9, sd), l * 0.10, l * 0.33, sd + 3);
                let (a, b, _) = worley(sc(q, 1.0 / l), sd);
                let dome = 2.6 * (0.52 - a) + 0.7 * (smooth(0.0, 0.22, b - a) - 0.72);
                cf += am * v * dome;
                if l < 8.0 {
                    bumps += v * (0.07 * l as f32).min(0.06 + 0.015 * l as f32) * dome;
                }
            }
            let miss = miss / all.max(1e-6);
            let swirl = warp3(p, 58.0, 240.0, 381u32.wrapping_add(self.key));
            let band = 1.49 * streak(swirl, along, 4.2, 210.0, foot.max(0.5) as f64, 0.48, 385u32.wrapping_add(self.key));
            let pocket_n = 1.49 * fbm(warp3(p, 18.0, 75.0, 393), 180.0, 9.0, foot as f64, 0.55, 391u32.wrapping_add(self.key)).0;
            let region = 0.70 * band + 0.55 * 1.49 * fbm(swirl, 280.0, 18.0, foot as f64, 0.45, 11u32.wrapping_add(self.key)).0;
            let local_cov = (self.cover + 0.38 * region - 0.38 * smooth(0.35, 1.35, pocket_n)).clamp(0.0, 0.99);
            let full = 2.6 * (local_cov - 0.44);
            let open = 1.0 - smooth(-0.22, 0.45, full - 0.90 * smooth(0.55, 1.45, pocket_n));
            let cell_sz = 28.0f64;
            let sn = 1.0 - smooth(0.05, 0.16, foot / cell_sz as f32);
            let (e_cell, cor_cell) = if sn > 0.0 {
                let q = warp3(warp3(p, cell_sz * 0.17, cell_sz * 1.6, 31), cell_sz * 0.065, cell_sz * 0.30, 34);
                let (a, b, c) = worley3(sc(q, 1.0 / cell_sz), 5u32.wrapping_add(self.key));
                ((b - a).max(0.0), (c - a).max(0.0))
            } else { (0.25, 0.45) };
            let wall = 1.0 - smooth(0.04, 0.40, e_cell);
            let knot = 1.0 - smooth(0.05, 0.50, cor_cell);
            let mc = 0.06 + 0.68 * full.min(1.1) + 0.32 * cf;
            let mo = 0.48 * full - 0.34 + (1.25 * wall * (0.50 + 0.80 * knot) - 0.45) * sn + 0.24 * cf;
            let tc_ = soft(mc, 0.008 + 0.066 * miss).min(1.6);
            let to_ = soft(mo, 0.014 + 0.36 * (1.0 - sn)).min(2.0);
            let t_val = mix(tc_, to_, open);
            if t_val <= 0.005 {
                return o;
            }
            let zb = self.base + d * 0.12 * (1.0 - t_val.min(1.0));
            let dome_h = d * (0.22 + 0.78 * t_val.min(1.4).sqrt()) * (1.0 + 0.40 * cf).max(0.20) + bumps * 0.7;
            let zt = zb + dome_h.min(d * 1.15).max(0.04);
            let sd = (z - zb).min(zt - z);
            let soft_e = (0.012 + 0.18 * foot).min(0.18 * d);
            let e_val = smooth(-0.6 * soft_e, soft_e, sd);
            if e_val <= 0.0 {
                return o;
            }
            let hz = ((z - zb) / (zt - zb).max(0.03)).clamp(0.0, 1.0);
            let water_prof = mix(0.42, 1.40, hz);
            // source: cloud/planet-clouds-4 clouds.rs, marine stratocumulus extinction bounded to keep edges smooth.
            let k_ext = (self.ext * 0.55 * t_val.powf(1.30) * (0.52 * cf).clamp(-1.0, 0.90).exp() * (1.0 - 0.02 * miss))
                .min(self.ext * 1.35);
            let v = k_ext * e_val * water_prof;
            o[0] = v * (1.0 - self.ice);
            o[1] = v * self.ice;
            return o;
        }
        if self.lumpy < 0.15 && self.rolls > 0.7 && self.ice < 0.5 {
            let hz = (z - self.base) / d;
            if hz <= 0.0 || hz >= 1.0 {
                return o;
            }
            // source: cloud/planet-clouds-4 clouds.rs, stacked laminar wave plates.
            let y_lam = (z - self.base) / 0.18;
            let plates = mix(1.0, 1.55 * smooth(0.02, 0.34, (y_lam - y_lam.floor() - 0.5).abs()) + 0.06, smooth(0.22, 0.70, d));
            let prof = 4.0 * hz * (1.0 - hz);
            let v = self.ext * prof * plates * self.cover;
            o[0] = v * (1.0 - self.ice);
            o[1] = v * self.ice;
            return o;
        }
        let cos_lat = (p[0].hypot(p[1]) / r).max(0.05);
        let x = (p[1].atan2(p[0]) * r * cos_lat) as f32;
        let y = (p[2].atan2(p[0].hypot(p[1])) * r) as f32;
        let _ = ko;
        self.at([x, y, z], foot, hours, None).0
    }

    pub fn plan(&self, x: f32, y: f32, foot: f32, hours: f32) -> [f32; 4] {
        let (s, c) = self.dir.to_radians().sin_cos();
        self.bulk(x - self.drift[0] * hours, y - self.drift[1] * hours, foot, s, c, 0.137 * self.key as f32)
    }

    fn bulk(&self, x: f32, y: f32, foot: f32, s: f32, c: f32, ko: f32) -> [f32; 4] {
        let d = (self.top - self.base).max(0.03);
        let l = self.cell.max(0.05);
        let far = blk(x, y, 0.0, 9.0 * l, ko);
        let mid = blk(x, y, 0.0, 3.1 * l, ko + 2.0);
        let (x1, y1) = (x + 0.42 * l * mid[1] + 0.9 * l * far[2], y + 0.42 * l * mid[2] + 0.9 * l * far[3]);
        let (u, v) = (x1 * s + y1 * c, x1 * c - y1 * s);
        let long = 1.0 + 4.5 * self.rolls;
        let see = seen(l, 1.2 * foot);
        let cc = if see > 0.0 && self.lumpy > 0.02 {
            let (a, b, id) = worley([(u / (l * long)) as f64, (v / l) as f64, 0.5], 31 + self.key);
            let size = 0.72 + 0.5 * (id & 255) as f32 / 255.0;
            let dome = (1.0 - (a / (0.88 * size)).powi(2)).max(0.0);
            let dome = dome * smooth(0.0, 0.16, b - a).max(0.35);
            let roll = 0.5 + 0.5 * (TAU * v / l + 1.6 * mid[3]).cos();
            let q = mix(dome, roll, 0.75 * self.rolls);
            let q = if self.holes > 0.0 { mix(q, smooth(0.25, 0.72, a), self.holes) } else { q };
            mix(0.48, q, see)
        } else {
            0.48
        };
        let big = 0.95 * far[1]
            + 0.55 * mid[3]
            + 0.8
                * noise(
                    [(x / (30.0 + 9.0 * l)) as f64, (y / (30.0 + 9.0 * l)) as f64, 0.3 + self.key as f64],
                    91,
                );
        let v = self.lumpy * 2.3 * (cc - 0.48) + 0.8 * big;
        let spread = (self.lumpy * self.lumpy * 0.62 + 0.42).sqrt();
        let f = v / spread + quantile(self.cover.clamp(0.02, 0.995));
        let full = smooth(-0.1, 1.5, f);
        let thick = d * mix(0.30, 1.0, full) * (1.0 - self.lumpy * 0.62 * (1.0 - cc));
        let sag = d * self.lumpy * 0.34 * (1.0 - cc) + d * (0.10 + 0.10 * self.fray) * mid[2];
        let mut zt = self.base + sag + thick;
        if self.turrets > 0.02 {
            let t = blk(x, y, 0.0, 0.42 * l, ko + 7.0);
            zt += d
                * self.turrets
                * 1.7
                * smooth(0.35, 1.0, cc + 0.35 * t[1])
                * smooth(0.1, 0.9, f)
                * (0.55 + 0.6 * t[0])
        }
        [self.base + sag, zt, f, cc]
    }
    fn thread(&self, x: f32, y: f32, z: f32, foot: f32, s: f32, c: f32, ko: f32) -> f32 {
        let d = (self.top - self.base).max(0.05);
        let fall = self.fall.max(0.15) + d;
        let h = (self.top - z).max(0.0);
        let t = h / fall;
        if t > 1.12 {
            return 0.0;
        }
        let k = t * t.sqrt();
        let bend = noise([(x / 34.0) as f64, (y / 34.0) as f64, 0.7 + ko as f64], 44);
        let (px, py) = (x - self.trail[0] * k + 2.6 * bend * c, y - self.trail[1] * k - 2.6 * bend * s);
        let (u, v) = (px * s + py * c, px * c - py * s);
        let big = noise([(u / 26.0) as f64, (v / 13.0) as f64, 1.3 + ko as f64], 45)
            + 0.55 * noise([(u / 9.0) as f64, (v / 5.5) as f64, 2.3 + ko as f64], 46);
        let mut f = 0f32;
        let mut w = 1f32;
        let mut l = (1.9 * self.cell).clamp(0.5, 3.4);
        let long = mix(1.6, 6.5, self.threads * smooth(0.25, 0.8, self.cover));
        let mut n = 0f32;
        for o in 0..7 {
            let q = seen(1.7 * l, foot);
            if q > 0.0 {
                let b = blk(
                    u / (long * (1.0 + 0.55 * o as f32 * self.threads)),
                    v,
                    0.35 * h,
                    l,
                    ko + 1.3 * o as f32,
                );
                let h = b[1 + o % 3];
                f += w * q * if o < 2 { h } else { mix(h, 1.7 * (0.22 - h.abs()), 0.7 * self.threads) }
            }
            n += w * w;
            w *= 0.76;
            l *= 0.52
        }
        let f = f / n.sqrt() * 1.85 + 0.95 * big;
        let cut = quantile(self.cover.clamp(0.03, 0.985)) * 1.35;
        let g = f + cut;
        let head = smooth(1.0, 0.80, z.max(self.base) / self.top.max(0.1) * 0.0 + (z - self.top + d) / d);
        let thin = smooth(1.1, 0.25, t);
        let e = smooth(-0.35, 2.3, g);
        self.ext * 1.25 * e * e * thin * head.max(0.0) * mix(1.0, 1.35, smooth(0.35, 0.0, t))
    }
    fn curl(&self, x: f32, y: f32, z: f32, zt: f32, foot: f32, ko: f32) -> (f32, f32) {
        let (l, a) = (self.breaking[0], self.breaking[1]);
        let (s, c) = (self.dir + 90.0).to_radians().sin_cos();
        let w = blk(x, y, 0.0, 7.0 * l, ko + 11.0);
        let on = smooth(-0.35, 0.35, w[1] + 0.25);
        if on <= 0.0 || seen(l, foot) <= 0.0 {
            return (zt, 0.0);
        }
        let u = (x * s + y * c) / l + 0.35 * w[2];
        let p = (u - u.floor() - 0.5) * 2.0;
        let zc = zt + 0.15 * a;
        let (px, pz) = (p * 1.25, (z - zc) / a.max(0.02));
        let r2 = px * px + pz * pz;
        let tw = 4.6 * (-1.35 * r2).exp();
        let (sn, cn) = tw.sin_cos();
        let q = pz * cn - px * sn;
        let lift = 0.42 * (TAU * u).cos();
        let h = -(q + 0.12) * a * 0.8 + lift * a * 0.35;
        (z + h, on)
    }
    pub fn lifted(&self, x: f32, y: f32, z: f32) -> f32 {
        let [a, l, past, half, _] = self.hill;
        let xc = x + past;
        let side = smooth(
            4.2 * half + 14.0,
            1.3 * half + 3.0,
            (y + 6.0 * noise([(x / 40.0) as f64, (y / 22.0) as f64, 0.5], 51)).abs(),
        );
        let up = (z - self.base).max(0.0);
        let hump = (-(xc / half).powi(2)).exp() * (-up / (0.35 * l)).exp() * 0.9;
        let wob = 0.16 * noise([(y / 15.0) as f64, 0.2, 0.9], 52)
            + 0.05 * noise([(y / 5.0) as f64, (x / 9.0) as f64, 0.9], 53);
        let lee = smooth(-0.1 * l, 0.35 * l, xc)
            * (-(xc.max(0.0)) / (4.2 * l)).exp()
            * (TAU * ((xc - 0.12 * up) / l - 0.62 + wob)).cos();
        let peaks =
            0.10 + 0.98 * smooth(-0.32, 0.42, noise([(y / 9.0) as f64, 0.35 * (xc / l) as f64, 0.3], 56));
        a * side * peaks * (hump + lee)
    }
    fn plate(&self, q: P, foot: f32) -> (Stuff, f32) {
        let e = self.lifted(q[0], q[1], q[2]);
        let z0 = q[2] - e;
        let d = self.top - self.base;
        if z0 < self.base - 0.1 || z0 > self.top + 0.1 {
            return ([0.0; 4], 0.08);
        }
        let lack = self.hill[4];
        let leaf = noise([(z0 / (0.16 * d.max(0.3))) as f64, 0.37 * self.key as f64, 0.1], 54)
            + 0.3 * noise([(z0 / (0.09 * d.max(0.3))) as f64, 0.77, 0.4 * self.key as f64], 55);
        let edge = smooth(self.base - 0.1, self.base + 0.12 * d, z0)
            * smooth(self.top + 0.1, self.top - 0.25 * d, z0);
        let b = blk(q[0], 0.55 * q[1], q[2] * 2.0, 1.1, 3.0);
        let fine = (0.018 * b[1] + 0.008 * blk(q[0], q[1], q[2], 0.3, 4.0)[2] * seen(0.3, foot))
            * self.hill[0].min(1.0);
        let g = (e - lack * (1.0 + 0.36 * leaf + 1.3 * (1.0 - edge)) + fine) / self.hill[0];
        let v = self.ext * smooth(0.0, 0.16, g) * (0.35 + 1.2 * g.max(0.0)).min(1.3);
        (
            [v * (1.0 - self.ice), v * self.ice, 0.0, 0.0],
            if g < -0.12 { ((-g - 0.1) * 0.10 * self.hill[0]).min(0.12) } else { 0.0 },
        )
    }
}

pub struct Roof {
    pub s: Storm,
    pub at: [f32; 2],
    pub age: f32,
    pub key: u32,
}
impl Roof {
    pub fn at(&self, q: P, foot: f32) -> (Stuff, f32) {
        let s = &self.s;
        let mut o = [0f32; 4];
        let (x, y, z) = (q[0] - self.at[0], q[1] - self.at[1], q[2]);
        let (sn, cs) = s.dir.to_radians().sin_cos();
        let r = (x * x + y * y).sqrt();
        let mut way = 1e3f32;
        let (lx, ly) = (s.lean[0] * s.top * 0.55, s.lean[1] * s.top * 0.55);
        if s.roof > 0.05 {
            let (ax, ay) = (x - lx, y - ly);
            let (al, ac) = (ax * sn + ay * cs, ax * cs - ay * sn);
            let a = s.wide * 2.7;
            let lid = s.top - 0.5;
            let depth_scale = ((s.top - s.base) / 11.0).clamp(0.42, 1.25);
            if z > lid - 5.5 * depth_scale && z < lid + 1.6 {
                let ice = crate::anvil::anvil(al, ac, a, s.reach, self.key, foot.max(0.15));
                if ice.t > 0.0 {
                    let zt = lid + ice.top * depth_scale;
                    let thick = ice.thick * 1.15 * depth_scale;
                    let mut zb = zt - thick;
                    let hang = s.pouches * smooth(-0.35 * a, 0.9 * a, al) * smooth(1.05, 0.7, ice.far);
                    if hang > 0.02 {
                        let l = 1.25f32;
                        let w = blk(x, y, 0.0, 3.2 * l, 9.0);
                        let (d1, _, id) = worley(
                            [(x / l + 0.3 * w[1]) as f64, (y / l + 0.3 * w[2]) as f64, 0.5],
                            77 + self.key,
                        );
                        let k = 0.4 + 0.6 * (id & 255) as f32 / 255.0;
                        zb -= 0.95 * depth_scale
                            * hang
                            * k
                            * (1.0 - (d1 / 0.60).powi(2)).max(0.0).sqrt()
                            * smooth(-0.5, 0.4, w[3])
                    }
                    let b = blk(ax, ay, z, 1.7, 2.0);
                    let c = blk(0.8 * ax + 0.6 * ay, 0.8 * ay - 0.6 * ax, z, 0.6, 3.0);
                    let f = 0.16 * b[1]
                        + 0.07 * c[2] * seen(0.6, foot)
                        + 0.03 * blk(ax, ay, z, 0.2, 4.0)[1] * seen(0.2, foot);
                    let g = (z - zb).min(zt - z) + f * thick.min(1.5);
                    let fall = smooth(0.0, 2.6 * depth_scale, zb - z);
                    let e = smooth(-0.05, 0.10 + 0.4 * foot, g);
                    o[1] += s.roof * ice.t / thick.max(0.3)
                        * e
                        * (1.0 + 3.0 * hang * smooth(zt - 0.85 * thick, zb, z));
                    if z < zb && ice.far < 1.0 {
                        o[1] += 0.03 * s.roof * (1.0 - fall) * smooth(1.0, 0.6, ice.far)
                    }
                }
            } else {
                way = way.min((lid - 5.5 * depth_scale - z).max(z - lid - 1.6))
            }
        }
        if s.cap > 0.05 {
            let zc = s.base + 0.62 * (s.top - s.base);
            let w = 1.5 * s.wide;
            let rr = ((x - lx * 0.6).powi(2) + (y - ly * 0.6).powi(2)).sqrt() / w;
            if rr < 1.0 && (z - zc).abs() < 1.6 {
                let dome = zc + 1.1 * (1.0 - rr * rr);
                let t = 0.16 * (1.0 - rr * rr).sqrt();
                o[0] += 14.0 * s.cap * smooth(0.0, 0.05, t - (z - dome).abs())
            }
        }
        let reach = s.wide * 1.9 + 2.0;
        let bow = |a: f32| reach * (1.0 - 0.10 * (a * 2.0).cos());
        let ang = x.atan2(y) - (sn).atan2(cs);
        let front = ang.cos();
        let wig = 0.9 * noise([(ang * 2.2) as f64, 0.3, self.key as f64], 61)
            + 0.35 * noise([(ang * 7.0) as f64, 1.3, self.key as f64], 62);
        let ahead = r - bow(ang) - wig;
        if s.shelf > 0.05 && z < s.base + 1.0 && ahead < 1.6 && ahead > -4.0 && front > -0.35 {
            let on = s.shelf * smooth(-0.3, 0.25, front);
            let foot_ = 0.32 * s.base;
            let mut best = -9f32;
            for t in 0..5 {
                let k = t as f32;
                let nose = 0.55 - 0.62 * k + 0.10 * noise([(ang * 5.0) as f64, k as f64, 0.2], 63);
                let zc = foot_
                    + (s.base - foot_) * (0.10 + 0.21 * k)
                    + 0.05 * noise([(ang * 9.0) as f64, k as f64 * 3.1, 0.6], 64);
                let half = 0.105 * s.base.max(0.6) * (1.0 + 0.25 * k);
                let sl = zc + 0.20 * (ahead - nose).min(0.0).abs().sqrt() * 0.5;
                let g = half * (1.0 - smooth(-0.55, 0.0, ahead - nose) * 0.9) - (z - sl).abs();
                let g = g.min((nose - ahead) * 0.6);
                best = best.max(g)
            }
            let deep = (-0.7 - ahead)
                .min(
                    z - (0.62 * s.base
                        + 0.10 * noise([(x / 0.5) as f64, (y / 0.5) as f64, (z / 0.4) as f64], 66)),
                )
                .min(s.base + 0.9 - z);
            best = best.max(deep);
            let b = blk(x, y, z * 1.6, 0.42, 1.0);
            let c = blk(x, y, z, 0.15, 2.0);
            let rough = mix(0.035, 0.12, smooth(0.0, -1.6, ahead));
            let g = best + rough * b[1] + 0.4 * rough * c[2] * seen(0.15, foot);
            o[0] += 48.0 * on * smooth(-0.01, 0.045 + 0.3 * foot, g)
        }
        if s.roll > 0.05 && z < 1.9 {
            let a2 = ahead - 5.5;
            if a2.abs() < 1.2 && front > -0.2 {
                let zc = 0.62;
                let rr = 0.30
                    * (1.0
                        + 0.34 * noise([(ang * 6.0) as f64, 0.7, 0.1], 67)
                        + 0.15 * noise([(ang * 23.0) as f64, 0.2, 0.1], 68));
                let (dx, dz) = (a2, z - zc);
                let d = (dx * dx + dz * dz).sqrt();
                let th = dz.atan2(dx) + 2.2 * d;
                let b = blk(ang * r * 0.35, th * 0.35, d, 0.5, 5.0);
                let g = rr - d
                    + 0.12 * b[1]
                    + 0.07 * blk(ang * r * 0.4, th * 0.4, d, 0.19, 6.0)[1] * seen(0.19, foot)
                    + 0.03 * blk(x, y, z, 0.07, 6.0)[2] * seen(0.07, foot);
                o[0] += 42.0 * s.roll * smooth(-0.2, 0.2, front) * smooth(0.0, 0.07, g)
            }
        }
        if s.wall > 0.05 {
            let (wx, wy) =
                (x + 0.75 * s.wide * cs - 0.35 * s.wide * sn, y - 0.75 * s.wide * sn - 0.35 * s.wide * cs);
            let d = (wx * wx + wy * wy).sqrt();
            if d < 3.2 && z < s.base + 0.8 {
                let th = wx.atan2(wy);
                let spin = blk(
                    1.2 * (th + 1.6 / (d + 0.4)).cos() * d,
                    1.2 * (th + 1.6 / (d + 0.4)).sin() * d,
                    z * 1.4,
                    0.7,
                    8.0,
                );
                let zb =
                    s.base - 0.52 * s.base * s.wall * smooth(1.55, 0.65, d + 0.18 * spin[1]) + 0.07 * spin[2];
                let g = (z - zb).min(s.base + 0.7 - z).min(2.3 - d + 0.3 * spin[1])
                    + 0.05 * blk(x, y, z, 0.2, 9.0)[1];
                o[0] += 55.0 * smooth(-0.02, 0.07, g)
            }
            if s.funnel > 0.05 {
                let tz = z / s.base;
                let (bx, by) =
                    (0.22 * (2.4 * tz + 0.4).sin() + 0.35 * (tz - 1.0), 0.16 * (3.1 * tz + 1.0).sin());
                let (fx, fy) = (wx - bx, wy - by);
                let d = (fx * fx + fy * fy).sqrt();
                let low = 1.0 - s.funnel;
                let rad = mix(0.045, 0.34, tz.clamp(0.0, 1.2).powf(1.7)) * (0.6 + 0.6 * s.funnel);
                if d < rad + 0.3 {
                    let th = fx.atan2(fy) + 7.0 * tz + 0.12 / (d + 0.03);
                    let b = blk(th * 0.6, z * 0.6, d * 2.0, 0.55, 7.0);
                    let g = (rad * (1.0 + 0.14 * b[1]) - d).min((tz - low) * s.base);
                    o[0] += 60.0 * smooth(-0.01, 0.035, g) * smooth(1.15, 0.95, tz);
                    let dust = smooth(0.35 * s.base, 0.0, z) * smooth(0.42, 0.10, d - 0.15 * b[2]);
                    o[2] += 9.0 * s.funnel * dust
                }
            }
        }
        let e = self.rain(x, y, z, foot);
        o[3] += e[0];
        o[1] += e[1];
        if e[0] + e[1] > 0.0 {
            way = 0.0
        }
        if o.iter().any(|x| *x > 0.0) {
            way = 0.0
        } else if z < s.base + 1.2 {
            way = way.min(((ahead.abs() - 7.0).max(0.0) * 0.6).max(if r > reach + 9.0 { 1.0 } else { 0.0 }))
        }
        (o, way)
    }
    fn rain(&self, x: f32, y: f32, z: f32, foot: f32) -> [f32; 2] {
        let s = &self.s;
        if s.rain < 0.05 || z > s.ice_from {
            return [0.0; 2];
        }
        let (sn, cs) = s.dir.to_radians().sin_cos();
        let h = (s.base - z).max(0.0);
        let (px, py) = (x - 0.35 * s.wide * sn + h * (0.22 * sn), y - 0.35 * s.wide * cs + h * (0.22 * cs));
        let r = (px * px + py * py).sqrt() / s.wide;
        if r > 1.7 {
            return [0.0; 2];
        }
        let shaft = blk(px, py, 0.05 * z, 1.5, 12.0);
        let thin = blk(px, py, 0.10 * z, 0.38, 13.0);
        let f = smooth(1.55, 0.35, r + 0.45 * shaft[1])
            * (0.55 + 0.55 * shaft[2] + 0.35 * thin[1] * seen(0.38, foot)).max(0.04);
        [falls_ext(s.rain * f), 0.0]
    }
}
// source: ESTIMATE, after Atlas (1/km from mm/h)
pub fn falls_ext(r: f32) -> f32 {
    if r <= 0.0 {
        0.0
    } else {
        0.21 * r.powf(0.63)
    }
}
