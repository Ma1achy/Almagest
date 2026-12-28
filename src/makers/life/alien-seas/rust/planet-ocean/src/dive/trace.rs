use super::{floor::*, life::*, light::*, matter::*, waves::*};
use crate::{camera::*, core::*, sky::AboveWater, tiles::*};
use planet_water::{
    mirror,
    noise::{grad3, hash, unit as frac},
    refract,
};
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
pub struct Lamp {
    pub at: V3,
    pub to: V3,
    pub power: f32,
    pub hot: f32,
    pub edge: f32,
    pub warm: f32,
}
pub struct Dive {
    pub strata: Vec<[f32; 3]>,
    pub waves: Waves,
    pub lighting: super::illumination::Lighting,
    pub water: Water,
    pub for_life: Water,
    pub nets: Option<Nets>,
    pub floor: Floor,
    pub shelf: Shelf,
    pub cam: Cam,
    pub at: V3,
    pub lamps: Vec<Lamp>,
    pub t: f32,
    pub dome: f32,
    pub steps: usize,
    pub murk: f32,
    pub alive: f32,
    pub count: [AtomicU64; 5],
    pub grey: bool,
    pub life: Option<Life>,
    pub current: [f32; 2],
    pub alien: Option<crate::alien::life::Life>,
    pub brine: Option<crate::alien::brine::Brine>,
}
#[derive(Clone, Copy)]
pub struct Got {
    pub sharp: S,
    pub soft: S,
    pub t: f32,
}
const FAR: f32 = 140.0;
#[cfg(test)]
impl Dive {
    pub fn dir(&self, x: f32, y: f32) -> V3 {
        unit(self.cam.ray(x, y))
    }
    fn lamp_at(&self, l: &Lamp) -> (V3, V3) {
        let c = &self.cam;
        let m = |v: V3| add(add(mul(c.r, v[0]), c.u, v[1]), c.f, v[2]);
        (add(self.at, m(l.at), 1.0), unit(m(l.to)))
    }
    pub fn lamp_on(&self, l: &Lamp, p: V3) -> (S, V3, f32) {
        self.lamp(l, p)
    }
    fn lamp(&self, l: &Lamp, p: V3) -> (S, V3, f32) {
        let (o, d) = self.lamp_at(l);
        let q = add(o, p, -1.0);
        let r2 = dot(q, q).max(1e-3);
        let r = r2.sqrt();
        let w = mul(q, 1.0 / r);
        let a = (-dot(w, d)).clamp(-1.0, 1.0).acos();
        let ring = 1.0 + 0.10 * (a * 34.0).sin() * (-a * 5.0).exp();
        let f = (0.85 * (-(a / l.hot).powi(2)).exp() + 0.15) * smooth(l.edge, l.edge * 0.72, a) * ring;
        let k = self.water.k;
        let b = &self.water.bands;
        (
            each(|i| {
                l.power * f / r2
                    * exp(-k[i] * r)
                    * (1.0 + (1.0 - l.warm) * (b.nm(i) - 550.0) / 180.0).max(0.1)
            }),
            w,
            r,
        )
    }

    pub fn smoke(&self, p: V3) -> f32 {
        let mut s = 0.0;
        for v in &self.floor.vents {
            if !v.hot {
                continue;
            }
            let m = v.mouth();
            let h = p[2] - m[2] + 0.05;
            if h < 0.0 || h > 9.0 {
                continue;
            }
            let drift = 0.055 * h * h;
            let (cx, cy) = (m[0] + self.current[0] * drift, m[1] + self.current[1] * drift);
            let w = 0.030 + 0.115 * h;
            let rise = self.t * 0.55;
            let id = v.id * 13;
            let q = [p[0], p[1], p[2] - rise / (1.0 + 0.35 * h)];
            let l = 0.55 * w + 0.03;
            let wob = [
                grad3(q[0] / 0.7, q[1] / 0.7, q[2] / 0.5, id),
                grad3(q[0] / 0.7, q[1] / 0.7, q[2] / 0.5, id + 1),
            ];
            let (dx, dy) = (p[0] - cx - 0.55 * w * wob[0], p[1] - cy - 0.55 * w * wob[1]);
            let ro = dx.hypot(dy) / w;
            if ro > 2.3 {
                continue;
            }
            let n = grad3(q[0] / l, q[1] / l, q[2] / l, id + 2)
                + 0.55 * grad3(q[0] / l * 2.1, q[1] / l * 2.1, q[2] / l * 2.1, id + 3)
                + 0.3 * grad3(q[0] / l * 4.5, q[1] / l * 4.5, q[2] / l * 4.5, id + 4);
            let e = smooth(0.0, 0.65, 1.0 - ro + 0.75 * n);
            s += e * 55.0 * (0.030 / w).powf(1.25) * smooth(9.0, 5.0, h);
        }
        s
    }
    fn clouds(&self, p: V3) -> f32 {
        let c = self.puffs(p);
        if self.strata.is_empty() {
            return c;
        }
        // source: measured thin layers (10 cm to 3.5 m)
        let mut x = 0.0;
        for s in &self.strata {
            let lift = 0.55
                * s[1]
                * (2.2 * grad3(p[0] / 9.0, p[1] / 9.0, 0.02 * self.t, 311)
                    + 1.1 * grad3(p[0] / 2.7, p[1] / 2.7, 0.05 * self.t, 312));
            let u = (p[2] - s[0] - lift) / s[1];
            if u.abs() < 3.0 {
                x += s[2]
                    * (-u * u).exp()
                    * (0.75 + 0.9 * grad3(p[0] / 4.0, p[1] / 4.0, p[2] / 0.6, 313)).max(0.1);
            }
        }
        (c + x).max(0.15)
    }
    fn puffs(&self, p: V3) -> f32 {
        if self.murk <= 0.0 {
            return 1.0;
        }
        let q = [p[0] - self.t * 0.1, p[1], p[2] * 2.2];
        (1.0 + self.murk
            * (1.1 * grad3(q[0] / 5.5, q[1] / 5.5, q[2] / 5.5, 301)
                + 0.8 * grad3(q[0] / 2.1, q[1] / 2.1, q[2] / 2.1, 302)
                + 0.5 * grad3(q[0] / 0.8, q[1] / 0.8, q[2] / 0.8, 303)))
        .max(0.12)
    }
    #[inline]
    pub fn sun_at(&self, p: V3) -> (S, f32) {
        match &self.nets {
            None => ([0.0; N], 0.0),
            Some(n) => {
                let z = (-p[2]).max(0.0);
                (sm(self.lighting.sun_in, fade(self.water.k, z / n.sun[2])), 0.0)
            }
        }
    }
    pub fn lit(&self, p: V3, n: V3, c: &Coat, v: V3, fp: f32, near: bool) -> S {
        let z = (-p[2]).max(0.0);
        let up = add(p, n, 0.004 + 0.8 * fp);
        let mut e = [0.0; N];
        let mut shine = [0.0; N];
        let t = unit(if n[2].abs() < 0.9 { cross(n, [0.0, 0.0, 1.0]) } else { cross(n, [1.0, 0.0, 0.0]) });
        let b = cross(n, t);
        let spin =
            6.2832 * frac(hash((p[0] * 977.0) as i32, (p[1] * 977.0) as i32, (p[2] * 977.0) as i32, 9));
        let mut around = [0.0; N];
        let mut shut = 0.0;
        let reach = 2.5;
        let k = if near { 6 } else { 3 };
        for i in 0..k {
            let (d, w) = if i == 0 {
                (n, 1.0 / k as f32)
            } else {
                let a = spin + 6.2832 * i as f32 / (k - 1) as f32;
                (add(add(mul(n, 0.55), t, 0.835 * a.cos()), b, 0.835 * a.sin()), 1.0 / k as f32)
            };
            let mut o = if near { self.floor.free(up, d, 0.02, reach, 0.35) } else { 0.8 };
            if near && o > 0.0 && self.life.as_ref().map_or(false, |l| l.meet(up, d, 0.9, true).is_some()) {
                o *= 0.15;
            }
            around = sa(around, self.lighting.field.on(z, d), o * w);
            shut += (1.0 - o) * w;
        }
        let mut hid = 1f32;
        if let Some(a) = &self.alien {
            let o = a.open(up);
            hid = o;
            around = sk(around, mix(1.0, o, 0.8 + 0.2 * n[2].max(0.0)));
        }
        let own = self.floor.mean(&self.shelf);
        let mut sun_e = [0.0; N];
        if let Some(q) = &self.nets {
            let s = self.sun_at(p).0;
            sun_e = s;
            let c0 = dot(n, q.sun);
            if c0 > 0.0 {
                let blur = 1.0 - exp(-0.35 * (self.water.c[4] - self.water.k[4]) * z / q.sun[2]);
                let net = q.floor(p, blur);
                let mut sh = if net > 0.02
                    && self.life.as_ref().map_or(false, |l| l.meet(up, q.sun, 12.0, true).is_some())
                {
                    0.0
                } else {
                    1.0f32
                };
                if near && net > 0.0 && sh > 0.0 {
                    let mut t = 0.004 + 1.5 * fp;
                    for _ in 0..9 {
                        let h = self.floor.dist(add(up, q.sun, t), fp.max(0.3 * t * 0.02)).0;
                        sh = f32::min(sh, sat(0.5 + 0.5 * (h + 0.25 * fp) / (0.014 * t + 0.6 * fp)));
                        if sh <= 0.0 {
                            break;
                        }
                        t += (h * 0.9).max(0.0035 + 0.12 * t);
                        if t > 0.4 {
                            break;
                        }
                    }
                }
                if let Some(a) = &self.alien {
                    if net * sh > 0.0 {
                        sh *= a.sunlit(up, q.sun, near);
                    }
                }
                e = sk(s, c0 * net * sh);
                if c.shine > 0.0 {
                    let h = unit(add(v, q.sun, 1.0));
                    let g =
                        (dot(n, h).max(0.0)).powf(2.0 / (c.width * c.width)) / (6.2832 * c.width * c.width);
                    shine = sk(s, net * sh * c0 * c.shine * g * 6.0);
                }
            }
        }
        let pit = if near && fp < 0.03 {
            let a = (0.02f32).max(2.0 * fp);
            let h = self.floor.dist(add(p, n, a), fp).0;
            0.6 + 0.4 * sat(h / (0.8 * a))
        } else {
            1.0
        };
        let bounce = sm(own, sa(self.lighting.field.on(z, [0.0, 0.0, 1.0]), sun_e, 0.55));
        e = sa(e, around, pit);
        e = sa(e, bounce, shut * pit);
        if let Some(a) = &self.alien {
            e = sa(e, a.alight(up, Some(n), &self.water), pit);
        }
        for l in &self.lamps {
            let (s, w, r) = self.lamp(l, p);
            let c0 = dot(n, w);
            if c0 > 0.0 && s[4] > 1e-6 {
                let sh = self.alien.as_ref().map_or(1.0, |a| a.through(up, w, r - 0.05))
                    * if near {
                        let mut v = if self
                            .life
                            .as_ref()
                            .map_or(false, |l| l.meet(up, w, r - 0.05, true).is_some())
                        {
                            0.0
                        } else {
                            self.floor.free(up, w, 0.02, r - 0.05, 0.05)
                        };
                        let mut t = 0.004 + 1.5 * fp;
                        for _ in 0..7 {
                            let h = self.floor.dist(add(up, w, t), fp).0;
                            v = v.min(sat(0.5 + 0.5 * (h + 0.4 * fp) / (0.05 * t + 0.6 * fp)));
                            if v <= 0.0 {
                                break;
                            }
                            t += h.max(0.004 + 0.12 * t);
                            if t > 0.3 {
                                break;
                            }
                        }
                        v
                    } else {
                        1.0
                    };
                e = sa(e, s, c0 * sh);
                if c.shine > 0.0 {
                    let h = unit(add(v, w, 1.0));
                    let g =
                        (dot(n, h).max(0.0)).powf(2.0 / (c.width * c.width)) / (6.2832 * c.width * c.width);
                    shine = sa(shine, s, sh * c0 * c.shine * g * 6.0);
                }
            }
        }
        let r = if self.grey { [0.3; N] } else { c.r };
        sa(sk(sm(e, r), 1.0 / std::f32::consts::PI), shine, 1.0)
    }
    fn sun_disc(&self, r: V3, wide: f32) -> f32 {
        let cs = dot(r, self.lighting.sky.sun);
        let w = self.lighting.sky.disc * 0.7 + wide;
        (-(1.0 - cs).max(0.0) / (w * w) * 2.0 * 0.5).exp() / (std::f32::consts::PI * w * w)
    }
    fn heaven(&self, d: V3, wide: f32) -> S {
        self.water.bands.lift(self.lighting.sky.dome([d[0], d[1], d[2].max(0.004)], wide))
    }
    pub fn water_ray(&self, rd: &mut Reader, o: V3, d: V3, px: f32, far0: f32, seed: u32, level: u32) -> Got {
        let w = &self.water;
        let mut n = 0;
        let mut end = FAR.min(9.0 / w.k.iter().fold(9f32, |a, b| a.min(*b)).max(0.05));
        if self.nets.is_none() && self.lamps.is_empty() {
            end = end.min(60.0);
        }
        let hit = self.floor.march(o, d, 0.01, end, px, &mut n);
        self.count[0].fetch_add(n as u64, Relaxed);
        self.count[4].fetch_add(1, Relaxed);
        let limit = hit.map_or(end, |h| h.0);
        let grown = self.life.as_ref().and_then(|l| l.meet(o, d, limit, false));
        let mut limit = grown.as_ref().map_or(limit, |g| g.t);
        let mut over = [0.0; N];
        let mut gone = [1f32; N];
        let beast = self
            .alien
            .as_ref()
            .and_then(|a| self.meet_life(a, o, d, &mut limit, px, far0, &mut over, &mut gone, level));
        let (grown, hit) = if beast.is_some() { (None, None) } else { (grown, hit) };
        let pool = self.brine.as_ref().and_then(|b| b.meet(o, d, limit));
        if let Some(b) = pool {
            limit = b;
        }
        let wet = if self.waves.shut || o[2] > 3.0 {
            None
        } else {
            self.waves.meet(rd, o, d, 0.0005, limit, px.max(0.0003))
        };
        let (mut l, t);
        if let Some(u) = wet {
            t = u;
            let p = add(o, d, t);
            let fp = (far0 + t) * px / d[2].abs().max(0.12);
            l = self.from_below(rd, p, d, fp.max(0.002), px, far0 + t, seed, level);
        } else if pool.is_some() {
            t = limit;
            l = self.brine.as_ref().expect("only brine has a boundary").look(
                self,
                rd,
                add(o, d, t),
                d,
                px,
                far0 + t,
                seed,
                level,
            );
        } else if let Some((u, b)) = beast {
            t = u;
            l = b;
        } else if let Some(g) = grown {
            t = g.t;
            let p = add(o, d, t);
            let fp = ((far0 + t) * px).max(0.00003);
            let s = self.life.as_ref().expect("a life hit requires a population").skin(&g, d, p, fp);
            let c = Coat { r: s.r, shine: s.shine, width: 0.4 };
            let deep = 0.45 + 0.55 * s.open;
            l = sk(self.lit(p, s.n, &c, mul(d, -1.0), fp, level < 2), deep);
            if s.thin[4] > 0.0 {
                l = sa(
                    l,
                    self.lit(
                        p,
                        mul(s.n, -1.0),
                        &Coat { r: s.thin, shine: 0.0, width: 1.0 },
                        mul(d, -1.0),
                        fp,
                        false,
                    ),
                    1.0,
                );
            }
        } else if let Some((u, what, id)) = hit {
            t = u;
            let p = add(o, d, t);
            let fp = ((far0 + t) * px).max(0.00003);
            let m = self.floor.normal(p, fp * 1.2);
            if what == 3 {
                l = self.ice_from_below(p, m, fp);
            } else {
                let c = self.floor.coat(&self.shelf, p, m, what, id, fp);
                l = self.lit(p, m, &c, mul(d, -1.0), fp, level < 2);
            }
        } else {
            t = end;
            let p = add(o, d, t);
            l = self.lighting.field.radiance((-p[2]).max(0.0), mul(d, -1.0));
        }
        let col = self.lighting.field.column(mul(d, -1.0));
        let steps = if level == 0 { self.steps } else { self.steps / 4 };
        let mut haze = [0.0; N];
        let jit = frac(hash(seed as i32, 7, level as i32, 3));
        let q = self.nets.as_ref();
        let ph = q.map_or([0.0; N], |q| w.turn(dot(d, q.sun)));
        let reach = t.min(end);
        let alive = self.alien.as_ref();
        let smoky = self.floor.vents.iter().any(|v| v.hot);
        let sunny = q.is_some();
        let mut a = 0f32;
        let mut depth = 0f32;
        let shape = |x: f32| reach * x.powf(1.7);
        for i in 0..steps {
            let b = shape((i + 1) as f32 / steps as f32);
            let len = b - a;
            let m = a + len * jit;
            a = b;
            let p = add(o, d, m);
            let z = (-p[2]).max(0.0);
            let cl = self.clouds(p);
            let dl = len * cl;
            let mid = depth + 0.5 * dl;
            depth += dl;
            let tr = fade(w.k, mid);
            if tr[2].max(tr[3]) < 1e-5 && tr[1] < 1e-5 {
                break;
            }
            let mut s = self.lighting.field.pick(&col, z);
            if let Some(a) = alive {
                s = sk(s, a.open(p));
                s = sa(s, sm(a.alight(p, None, w), each(|i| w.bm[i] + 0.35 * w.bp[i])), 0.0796);
            }
            if sunny {
                let q = q.expect("sunny requires a light grid");
                let u = q.place(p);
                let net = q.beam(u, z) * q.open(u, z) * alive.map_or(1.0, |a| a.sunlit(p, q.sun, false));
                let f = fade(w.k, z / q.sun[2]);
                s = each(|i| s[i] + ph[i] * self.lighting.sun_in[i] * f[i] * net);
            }
            if m < 14.0 {
                for lm in &self.lamps {
                    let (e, to, _) = self.lamp(lm, p);
                    if e[4] > 1e-7 {
                        let ph = w.turn(dot(d, mul(to, -1.0)) * -1.0);
                        s = sa(s, sm(e, ph), 1.0);
                    }
                }
            }
            haze = each(|i| haze[i] + tr[i] * s[i] * dl);
        }
        if smoky && level < 2 {
            let hz = d[0].hypot(d[1]).max(1e-3);
            let mut spans: Vec<(f32, f32)> = vec![];
            for v in &self.floor.vents {
                if !v.hot {
                    continue;
                }
                let m = v.mouth();
                let at = |cx: f32, cy: f32| ((cx - o[0]) * d[0] + (cy - o[1]) * d[1]) / (hz * hz);
                let mut tc = at(m[0], m[1]);
                let mut h = 0.0;
                for _ in 0..3 {
                    h = (o[2] + d[2] * tc - m[2]).clamp(0.0, 9.0);
                    let k = 0.055 * h * h;
                    tc = at(m[0] + self.current[0] * k, m[1] + self.current[1] * k);
                }
                let r = (2.6 * (0.03 + 0.115 * h) + 0.10) / hz;
                let (a, b) = ((tc - r).max(0.0), (tc + r).min(t));
                if b > a {
                    spans.push((a, b));
                }
            }
            spans.sort_by(|a, b| a.0.total_cmp(&b.0));
            let mut gone = 1f32;
            let mut glow = [0.0; N];
            let mut last = 0f32;
            for (a, b) in spans {
                let a = a.max(last);
                if b <= a {
                    continue;
                }
                last = b;
                let ns = 30;
                let dt = (b - a) / ns as f32;
                for i in 0..ns {
                    let m = a + (i as f32 + jit) * dt;
                    let p = add(o, d, m);
                    let s = self.smoke(p);
                    if s < 1e-3 {
                        continue;
                    }
                    let k = exp(-s * dt);
                    let tr = fade(w.k, m);
                    let mut e = sk(self.lighting.field.on((-p[2]).max(0.0), mul(d, -1.0)), 0.5);
                    for lm in &self.lamps {
                        let (x, to, _) = self.lamp(lm, p);
                        let deep = self.smoke(add(p, to, 0.05)) * 0.12 + self.smoke(add(p, to, 0.16)) * 0.2;
                        e = sa(e, x, exp(-deep) * 0.6);
                    }
                    let g = gone * (1.0 - k);
                    glow = each(|i| glow[i] + g * tr[i] * e[i] * 0.014);
                    gone *= k;
                }
            }
            l = sk(l, gone);
            haze = sa(sk(haze, mix(1.0, gone, 0.5)), glow, 1.0);
        }
        let (c, k) = (fade(w.c, depth), fade(w.k, depth));
        self.count[1].fetch_add(steps as u64, Relaxed);
        Got {
            sharp: each(|i| l[i] * c[i] * gone[i] + haze[i] + over[i]),
            soft: each(|i| l[i] * gone[i] * (k[i] - c[i]).max(0.0)),
            t,
        }
    }
    #[allow(clippy::too_many_arguments)]
    fn meet_life(
        &self,
        a: &crate::alien::life::Life,
        o: V3,
        d: V3,
        limit: &mut f32,
        px: f32,
        far0: f32,
        over: &mut S,
        gone: &mut S,
        level: u32,
    ) -> Option<(f32, S)> {
        let mut t0 = 0.0;
        for _ in 0..14 {
            let h = a.first(add(o, d, t0), d, *limit - t0)?;
            let t = t0 + h.t;
            let fp = ((far0 + t) * px).max(3e-5);
            let (r, thru, n, shine, width, glow) = a.skin(&h, fp);
            let tau = a.clear(&h);
            let l = self.lit_life(
                a,
                h.p,
                n,
                h.face,
                r,
                thru,
                shine,
                width,
                mul(d, -1.0),
                fp,
                level < 2,
                tau > 0.0,
                a.soft(&h),
            );
            let l = sa(l, glow, 1.0);
            if tau <= 0.0 {
                *limit = t;
                return Some((t, l));
            }
            let tau = tau * (1.0 + 0.6 * r[3]);
            let k = (tau / dot(h.n, d).abs().max(0.07)).min(3.0);
            let see = exp(-k);
            let f = fade(self.water.c, t);
            *over = each(|i| over[i] + gone[i] * f[i] * (l[i] * (1.0 - see) + glow[i] * see));
            *gone = each(|i| gone[i] * (see + (1.0 - see) * 0.45 * thru[i]));
            t0 = t + 1e-3 + 0.15 * fp;
            if t0 >= *limit {
                return None;
            }
        }
        None
    }
    #[allow(clippy::too_many_arguments)]
    fn lit_life(
        &self,
        a: &crate::alien::life::Life,
        p: V3,
        n: V3,
        face: V3,
        r: S,
        thru: S,
        shine: f32,
        width: f32,
        v: V3,
        fp: f32,
        near: bool,
        jelly: bool,
        soft: f32,
    ) -> S {
        let creep = |c: f32| -> S {
            each(|i| {
                let w = soft * (0.35 + 0.65 * i as f32 / (N - 1) as f32);
                (c + w).max(0.0) / (1.0 + w).powi(2)
            })
        };
        let deep = soft > 0.0 && !jelly;
        let z = (-p[2]).max(0.0);
        let up = add(p, face, 0.003 + 0.4 * fp);
        let dn = add(p, face, -0.003 - 0.4 * fp);
        let own = self.floor.mean(&self.shelf);
        let film = thru[3].max(thru[6]) > 0.004 || jelly;
        let mut front = [0.0; N];
        let mut back = [0.0; N];
        let mut hi = [0.0; N];
        let (x, y) = crate::alien::mesh::basis(n);
        let spin =
            6.2832 * frac(hash((p[0] * 977.0) as i32, (p[1] * 977.0) as i32, (p[2] * 977.0) as i32, 19));
        let k = if near { 4 } else { 1 };
        for i in 0..k {
            let e = spin + 6.2832 * i as f32 / k as f32;
            let q = if k == 1 { n } else { add(add(mul(n, 0.62), x, 0.785 * e.cos()), y, 0.785 * e.sin()) };
            let open = if near { a.through(up, q, 1.6) } else { 0.8 };
            front = sa(front, self.lighting.field.on(z, q), open / k as f32);
            front = sa(front, sm(self.lighting.field.on(z, q), own), 0.5 * (1.0 - open) / k as f32);
        }
        let sky = a.open(up);
        front = sk(front, mix(1.0, sky, 0.75 + 0.25 * n[2]));
        if film {
            back = sk(self.lighting.field.on(z, mul(n, -1.0)), sky.max(0.85 * a.open(add(p, [0.0, 0.0, 1.0], 1.1))));
        }
        if let Some(q) = &self.nets {
            let s = self.sun_at(p).0;
            let c0 = dot(n, q.sun);
            let u = q.place(p);
            if c0 > if deep { -soft } else { 0.0 } || film {
                let e = q.beam(u, z)
                    * q.open(u, z)
                    * a.sunlit(
                        if c0 > 0.0 {
                            up
                        } else if deep {
                            add(up, q.sun, 0.02)
                        } else {
                            dn
                        },
                        q.sun,
                        near,
                    );
                if e > 0.0 {
                    if deep {
                        front = sa(front, sm(s, creep(c0)), e);
                    }
                    if c0 > 0.0 {
                        if !deep {
                            front = sa(front, s, e * c0);
                        }
                        if shine > 0.0 {
                            let h = unit(add(v, q.sun, 1.0));
                            let g = dot(n, h).max(0.0).powf(2.0 / (width * width)) / (6.2832 * width * width);
                            hi = sa(hi, s, e * c0 * shine * g * 6.0);
                        }
                    } else {
                        back = sa(back, s, -e * c0);
                    }
                    if jelly {
                        back = sa(back, s, 0.35 * e);
                        front = sa(front, s, 0.25 * e);
                    }
                }
            }
        }
        for l in &self.lamps {
            let (s, w, d) = self.lamp(l, p);
            if s[4] < 1e-7 {
                continue;
            }
            let c0 = dot(n, w);
            if c0 > 0.0 {
                let sh = if near { a.through(up, w, d - 0.05) } else { 1.0 };
                front = if deep { sa(front, sm(s, creep(c0)), sh) } else { sa(front, s, sh * c0) };
                if shine > 0.0 {
                    let h = unit(add(v, w, 1.0));
                    let g = dot(n, h).max(0.0).powf(2.0 / (width * width)) / (6.2832 * width * width);
                    hi = sa(hi, s, sh * c0 * shine * g * 6.0);
                }
            } else if film {
                back = sa(back, s, -c0);
            }
        }
        front = sa(front, a.alight(up, Some(n), &self.water), 1.0);
        if film {
            back = sa(back, a.alight(dn, Some(mul(n, -1.0)), &self.water), 1.0);
        }
        let c = dot(n, v).max(0.0);
        let sheen = shine * (1.0 + 9.0 * (1.0 - c).powi(5));
        if near && shine > 0.03 {
            let m = add(mul(n, 2.0 * c), v, -1.0);
            hi = sa(hi, self.lighting.field.radiance(z, mul(m, -1.0)), sheen.min(1.0) * a.open(up));
        }
        sa(sk(sa(sm(front, r), sm(back, thru), 1.0), 1.0 / std::f32::consts::PI), hi, 1.0)
    }
    fn from_below(
        &self,
        rd: &mut Reader,
        p: V3,
        d: V3,
        fp: f32,
        px: f32,
        far: f32,
        seed: u32,
        level: u32,
    ) -> S {
        let s = self.waves.skin(rd, p[0], p[1], fp);
        let nr = self.water.n;
        let sd = (0.5 * s.var).sqrt();
        let mut l = [0.0; N];
        let mut back = 0.0;
        let spin = 6.2832 * frac(seed);
        let k = if sd < 0.004 { 1 } else { 3 };
        let mut mean = [0.0f32; 3];
        for i in 0..k {
            let a = spin + 2.0944 * i as f32;
            let r = if k == 1 { 0.0 } else { std::f32::consts::SQRT_2 * sd };
            let n = unit([s.sx + r * a.cos(), s.sy + r * a.sin(), -1.0]);
            let ch = -dot(d, n);
            if ch <= 0.0 {
                back += 1.0 / k as f32;
                mean = add(mean, d, 1.0);
                continue;
            }
            let f = mirror(ch, 1.0 / nr);
            back += f / k as f32;
            mean = add(mean, add(d, n, 2.0 * ch), 1.0);
            if let Some(q) = refract(d, n, nr) {
                let q = unit(q);
                let q = [q[0], q[1], q[2].max(0.004)];
                let wide = 1.2 * sd + px;
                let mut e = self.heaven(q, wide);
                if self.nets.is_some() {
                    e = sa(e, self.water.bands.lift(self.lighting.sky.e), self.sun_disc(q, wide));
                }
                l = sa(l, e, (1.0 - f) * nr * nr / k as f32);
            }
        }
        if back > 0.01 {
            let m = unit(mean);
            let m = if m[2] > -0.02 { unit([m[0], m[1], -0.02]) } else { m };
            let e = if level < 2 {
                let g = self.water_ray(
                    rd,
                    add(p, [0.0, 0.0, -1.0], 0.004),
                    m,
                    px + 1.5 * sd * 0.3,
                    far,
                    seed ^ 0x55,
                    level + 2,
                );
                sa(g.sharp, g.soft, 1.0)
            } else {
                self.lighting.field.radiance((-p[2]).max(0.0), mul(m, -1.0))
            };
            l = sa(l, e, back);
        }
        l
    }
    fn ice_from_below(&self, p: V3, n: V3, fp: f32) -> S {
        let s = 5u32;
        let g = |l: f32, q: u32| grad3(p[0] / l, p[1] / l, p[2] / l, s ^ q) * smooth(0.8, 0.2, fp / l);
        let thick = (-p[2]).max(0.05);
        let crack = {
            let a = planet_water::noise::cells(
                p[0] / 13.0 + 0.25 * g(3.0, 9),
                p[1] / 13.0 + 0.25 * g(3.0, 10),
                8,
                0,
            );
            smooth(0.022, 0.0, a.1 - a.0) * smooth(-0.1, 0.2, g(9.0, 11))
        };
        let t = exp(-thick * 0.75) * (0.75 + 0.7 * g(6.0, 1) + 0.25 * g(0.7, 2)).max(0.12)
            + 1.6 * crack * exp(-0.3 * thick);
        let brown = sat(0.3 + 0.9 * g(1.6, 3) + 0.5 * g(0.35, 4));
        let algae = self.shelf.get(CORAL_TAN);
        let mut e = sk(self.lighting.ice_light, t);
        e = each(|i| {
            e[i] * mix(1.0, 0.35 + 2.2 * algae[i], 0.55 * brown)
                * exp(-0.35 * thick * [0.05, 0.03, 0.03, 0.05, 0.10, 0.22, 0.42, 0.70][i])
        });
        let z = thick;
        let mut o = sk(e, 0.55 + 0.45 * n[2].abs());
        let r = self.shelf.get(WATER_ICE);
        let mut back = self.lighting.field.on(z, n);
        for l in &self.lamps {
            let (x, w, _) = self.lamp(l, p);
            back = sa(back, x, dot(n, w).max(0.0));
        }
        o = sa(o, sm(back, r), 1.0 / std::f32::consts::PI);
        o
    }
    pub fn air_ray(&self, rd: &mut Reader, o: V3, d: V3, px: f32, seed: u32) -> Got {
        let mut n = 0;
        let land = if d[2] < 0.05 { self.floor.march(o, d, 0.01, 160.0, px, &mut n) } else { None };
        self.count[0].fetch_add(n as u64, Relaxed);
        let wet = self.waves.meet(rd, o, d, 0.0005, land.map_or(4000.0, |l| l.0), px);
        let b = &self.water.bands;
        if let Some(a) = &self.alien {
            if let Some(h) = a.first(o, d, wet.unwrap_or(400.0).min(400.0)) {
                if h.p[2] > -0.3 {
                    return self.dry_life(a, &h, o, d, px);
                }
            }
        }
        if let Some(t) = wet {
            let p = add(o, d, t);
            let fp = (t * px / d[2].abs().max(0.03)).clamp(0.002, 60.0);
            let s = self.waves.skin(rd, p[0], p[1], fp);
            let sd = (0.5 * s.var).sqrt();
            let spin = 6.2832 * frac(seed);
            let mut l = [0.0; N];
            let nr = self.water.n;
            let mut f0 = 0.0;
            let k = 3;
            for i in 0..k {
                let a = spin + 2.0944 * i as f32;
                let r = std::f32::consts::SQRT_2 * sd;
                let nn = unit([-s.sx + r * a.cos(), -s.sy + r * a.sin(), 1.0]);
                let ch = (-dot(d, nn)).max(0.02);
                let f = mirror(ch, nr);
                f0 += f / k as f32;
                let q = add(d, nn, 2.0 * ch);
                let q = unit([q[0], q[1], q[2].max(0.004)]);
                let wide = 1.2 * sd + px;
                let mut e = self.heaven(q, wide);
                if self.nets.is_some() {
                    e = sa(e, b.lift(self.lighting.sky.e), self.sun_disc(q, wide));
                }
                l = sa(l, e, f / k as f32);
            }
            let nn = unit([-s.sx, -s.sy, 1.0]);
            if let Some(q) = refract(d, nn, 1.0 / nr) {
                let q = unit(q);
                let g = if t < 90.0 {
                    let g = self.water_ray(
                        rd,
                        add(p, [0.0, 0.0, -1.0], 0.003 + 0.0005 * t),
                        q,
                        px * 0.75,
                        t,
                        seed ^ 0x99,
                        1,
                    );
                    sa(g.sharp, g.soft, 1.0)
                } else {
                    self.lighting.field.radiance(0.0, mul(q, -1.0))
                };
                let up = if t < 90.0 { g } else { g };
                l = sa(l, up, (1.0 - f0) / (nr * nr));
            }
            let (add_, tr) = self.lighting.sky.veil(o[2].max(0.1), d, t);
            return Got { sharp: sa(sm(l, b.lift(tr)), b.lift(add_), 1.0), soft: [0.0; N], t };
        }
        if let Some((t, what, id)) = land {
            let p = add(o, d, t);
            let fp = t * px;
            let m = self.floor.normal(p, fp * 1.2);
            let c = self.floor.coat(&self.shelf, p, m, what, id, fp);
            let sun = b.lift(self.lighting.sky.e);
            let s = dot(m, self.lighting.sky.sun).max(0.0)
                * self.floor.free(add(p, m, 0.01), self.lighting.sky.sun, 0.02, 30.0, 0.02);
            let e = sa(sk(sun, s), b.lift(self.lighting.sky.amb), 0.5 + 0.5 * m[2]);
            return Got { sharp: sk(sm(e, c.r), 1.0 / std::f32::consts::PI), soft: [0.0; N], t };
        }
        Got { sharp: b.lift(self.lighting.sky.view(d)), soft: [0.0; N], t: 1e6 }
    }
    fn dry_life(
        &self,
        a: &crate::alien::life::Life,
        h: &crate::alien::life::Hit,
        o: V3,
        d: V3,
        px: f32,
    ) -> Got {
        let b = &self.water.bands;
        let fp = (h.t * px).max(3e-5);
        let (r, thru, n, shine, width, _) = a.skin(h, fp);
        let v = mul(d, -1.0);
        let up = add(h.p, h.face, 0.002 + 0.4 * fp);
        let sun = self.lighting.sky.sun;
        let c0 = dot(n, sun);
        let soft = a.soft(h);
        let sh = a.through(if c0 > 0.0 { up } else { add(h.p, h.face, -0.002 - 0.4 * fp) }, sun, 12.0);
        let e = b.lift(self.lighting.sky.e);
        let amb = b.lift(self.lighting.sky.amb);
        let open = 0.5 + 0.5 * n[2];
        let sea = sk(sa(sk(amb, 0.05), self.lighting.field.on(0.0, [0.0, 0.0, -1.0]), 0.5), 1.0 - open);
        let mut front = sa(sk(amb, open * a.through(up, unit(add(n, [0.0, 0.0, 1.0], 0.6)), 1.5)), sea, 1.0);
        front = sa(
            front,
            e,
            sh * if soft > 0.0 {
                (c0 + 0.5 * soft).max(0.0) / (1.0 + 0.5 * soft).powi(2)
            } else {
                c0.max(0.0)
            },
        );
        let back = sa(sk(amb, 1.0 - open), e, sh * (-c0).max(0.0));
        let mut l = sk(sa(sm(front, r), sm(back, thru), 1.0), 1.0 / std::f32::consts::PI);
        let half = unit(add(v, sun, 1.0));
        let wet = shine.max(0.03);
        let w = width.min(0.16);
        let g = dot(n, half).max(0.0).powf(2.0 / (w * w)) / (6.2832 * w * w);
        l = sa(l, e, sh * c0.max(0.0) * wet * g * 6.0);
        let c = dot(n, v).max(0.0);
        let m = add(mul(n, 2.0 * c), d, 1.0);
        if m[2] > 0.0 {
            l = sa(l, self.heaven(unit(m), 0.12), wet * (1.0 + 20.0 * (1.0 - c).powi(5)));
        }
        let (add_, tr) = self.lighting.sky.veil(o[2].max(0.1), d, h.t);
        Got { sharp: sa(sm(l, b.lift(tr)), b.lift(add_), 1.0), soft: [0.0; N], t: h.t }
    }
    pub fn eye(&self, rd: &mut Reader, x: f32, y: f32, seed: u32) -> Got {
        let d = self.dir(x, y);
        let px = self.cam.px() * 0.75;
        let r = self.dome.max(0.0);
        let p = add(self.at, d, r);
        let near = self.at[2].abs() < self.waves.top + r + 0.01;
        if !near {
            return if self.at[2] < 0.0 {
                self.water_ray(rd, p, d, px, 0.0, seed, 0)
            } else {
                self.air_ray(rd, p, d, px, seed)
            };
        }
        let gap = p[2] - self.waves.height(rd, p[0], p[1], 0.004);
        if gap < 0.0 {
            return self.water_ray(rd, p, d, px, 0.0, seed, 0);
        }
        if r <= 0.0 {
            return self.air_ray(rd, p, d, px, seed);
        }
        let climb = 0.0019 * (1.0 + 0.25 * grad3(p[0] * 14.0, p[1] * 14.0, self.t * 0.8, 6));
        if gap < climb {
            let s = gap / climb;
            let g = self.air_ray(rd, p, d, px, seed);
            let dark = sk(
                self.lighting.field.radiance(0.3, mul(unit([d[0], d[1], -0.35]), -1.0)),
                mix(0.85, 0.35, smooth(0.0, 0.4, s)),
            );
            let sky = self.heaven(unit([d[0], d[1], 0.7]), 0.3);
            let l = smix(
                smix(dark, sky, 0.75 * smooth(0.35, 0.72, s)),
                sa(g.sharp, g.soft, 1.0),
                smooth(0.70, 1.0, s),
            );
            return Got { sharp: l, soft: [0.0; N], t: r };
        }
        self.air_ray(rd, p, d, px, seed)
    }
    #[cfg(test)]
    pub fn draw(&self) -> (Vec<V3>, Vec<f32>) {
        let c = &self.cam;
        let ss = c.ss;
        let mut out = vec![[0f32; 7]; c.w * c.h];
        par(&mut out, c.w, |j, row| {
            let mut rd = self.waves.reader();
            for (i, o) in row.iter_mut().enumerate() {
                let (mut a, mut b, mut t) = ([0.0; N], [0.0; N], 0.0f32);
                let m = (ss * ss) as u32;
                for q in 0..m {
                    let (qx, qy) = (q % ss as u32, q / ss as u32);
                    let h = hash(i as i32, j as i32, q as i32, 11);
                    let g = self.eye(
                        &mut rd,
                        i as f32 + (qx as f32 + 0.25 + 0.5 * frac(h)) / ss as f32,
                        j as f32 + (qy as f32 + 0.25 + 0.5 * frac(h.rotate_left(13))) / ss as f32,
                        h,
                    );
                    a = sa(a, g.sharp, 1.0 / m as f32);
                    b = sa(b, g.soft, 1.0 / m as f32);
                    t += 1.0 / g.t.max(0.01) / m as f32;
                }
                let (a, b) = (self.water.bands.rgb(&a), self.water.bands.rgb(&b));
                *o = [a[0], a[1], a[2], b[0], b[1], b[2], 1.0 / t];
            }
            self.count[2].fetch_add(rd.n[0], Relaxed);
            self.count[3].fetch_add(rd.n[1], Relaxed);
        });
        let mut far: Vec<V3> = out.iter().map(|o| [o[3], o[4], o[5]]).collect();
        let depth: Vec<f32> = out.iter().map(|o| o[6]).collect();
        blur(&mut far, c.w, c.h, c.px());
        (
            out.iter().zip(&far).map(|(o, b)| [o[0] + b[0], o[1] + b[1], o[2] + b[2]]).collect(),
            depth,
        )
    }
}
/// source: Petzold small-angle scattering shares
pub fn blur(p: &mut [V3], w: usize, h: usize, px: f32) {
    let src = p.to_vec();
    let mut sum = vec![[0f32; 3]; w * h];
    for (deg, share) in [(0.35f32, 0.42f32), (1.3, 0.30), (3.8, 0.28)] {
        let mut q = src.clone();
        let r = ((deg.to_radians() / px) * 0.5).round().max(1.0) as usize;
        for _ in 0..3 {
            boxes(&mut q, w, h, r);
        }
        for (s, v) in sum.iter_mut().zip(&q) {
            *s = add(*s, *v, share);
        }
    }
    p.copy_from_slice(&sum);
}
fn boxes(p: &mut [V3], w: usize, h: usize, r: usize) {
    let line = |src: &dyn Fn(usize) -> V3, n: usize, out: &mut dyn FnMut(usize, V3)| {
        let at = |i: isize| src(i.clamp(0, n as isize - 1) as usize);
        let mut s = [0f32; 3];
        for i in -(r as isize)..=r as isize {
            s = add(s, at(i), 1.0);
        }
        let k = 1.0 / (2 * r + 1) as f32;
        for i in 0..n as isize {
            out(i as usize, mul(s, k));
            s = add(add(s, at(i + r as isize + 1), 1.0), at(i - r as isize), -1.0);
        }
    };
    par(p, w, |_, row| {
        let old = row.to_vec();
        line(&|i| old[i], w, &mut |i, v| row[i] = v);
    });
    let old = p.to_vec();
    let mut t = vec![[0f32; 3]; w * h];
    par(&mut t, h, |x, col| line(&|j| old[j * w + x], h, &mut |j, v| col[j] = v));
    par(p, w, |j, row| {
        for (x, o) in row.iter_mut().enumerate() {
            *o = t[x * h + j];
        }
    });
}
