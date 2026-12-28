use crate::{core::*, foam::*, sky::*, tiles::*};
use planet_water::{foam::Lace, mirror, phase, Optics};
pub struct Scene {
    pub sea: Sea,
    pub foam: Foam,
    pub sky: Sky,
    pub water: Optics,
    pub lace: Lace,
}
impl Scene {
    fn wet(
        &self,
        x: f32,
        y: f32,
        fp: f32,
        v: V3,
        e: [f32; 2],
        height_m: f32,
        gx: f32,
        gy: f32,
        s: &Surface,
        fr: &Froth,
        sun: f32,
        dist: f32,
    ) -> V3 {
        let (cover, lump) = if self.foam.u > 12.0 {
            let (sn, co) = self.foam.dir.sin_cos();
            let (a, b) = (co * x + sn * y, -sn * x + co * y);
            let k = 1.0 + 0.9 * smooth(12.0, 20.0, self.foam.u) + 2.6 * smooth(24.0, 38.0, self.foam.u);
            self.lace.cover(a / k + 0.25 * b, b * 1.25, fr.life, fp)
        } else {
            self.lace.cover(x, y, fr.life, fp / (1.0 + 0.8 * fr.old))
        };
        let nrm = unit([-gx, -gy, 1.0]);
        let st = self.sky.sun;
        let (r, f) = self.water(gx, gy, s, v, e, sun);
        let ed = add(mul(self.sky.e, sun * st[2].max(0.0)), self.sky.amb, 1.0);
        let opt = &self.water;
        let under = mul(had(ed, opt.bubbles(sat(0.48 * fr.plume))), 1.03 / std::f32::consts::PI);
        let mut o = add(r, under, 1.0 - f);
        let back = -(st[0] * v[0] + st[1] * v[1]);
        let hs = self.sea.hs;
        if sun > 0.02 && hs > 0.2 && dist < 900.0 && st[2] > 0.0 && !self.water.opaque {
            let c = {
                let s1 = gx * e[0] + gy * e[1];
                let hs = if height_m > 0.35 * self.sea.hs {
                    hs.min(2.5 * height_m.max(self.sea.hs))
                } else {
                    self.sea.hs
                };
                let top = height_m / hs.max(0.1);
                let l = hs * (0.9 - 0.8 * top).clamp(0.12, 2.0);
                let ph = phase((0.55 + 0.42 * back.max(0.0)).min(0.99));
                mul(
                    had(
                        had(self.sky.e, add(self.water.scatter, [1.0; 3], 0.35 * fr.plume * fr.plume)),
                        self.water.through(2.2 * l),
                    ),
                    ph * 0.45 * l.min(2.5) * sat(0.25 + 1.8 * s1) * smooth(-0.2, 0.7, top) * back.max(0.0),
                )
            };
            o = add(o, c, sun);
        }
        if cover > 0.0 {
            let f = self.froth(nrm, lump, fr, sun, fp);
            o = mix3(o, f, cover);
        }
        o
    }
    fn froth(&self, n: V3, lump: f32, fr: &Froth, sun: f32, _fp: f32) -> V3 {
        let s = self.sky.sun;
        let mu = dot(n, s).max(0.0) * 0.7 + 0.3 * s[2].max(0.0);
        let al = (0.32 + 0.26 * fr.fresh + 0.10 * fr.life) * (1.0 + 0.55 * lump);
        let e =
            add(mul(self.sky.e, sun * mu * (1.0 + 0.8 * lump).max(0.15)), self.sky.amb, 1.0 + 0.40 * lump);
        mul(e, al.clamp(0.08, 0.85) / std::f32::consts::PI)
    }
    fn water(&self, gx: f32, gy: f32, s: &Surface, v: V3, e: [f32; 2], sun: f32) -> (V3, f32) {
        let n1 = self.water.n;
        let sky = &self.sky;
        let (ex, ey) = (e[0], e[1]);
        let v1 = s.vxx * ex * ex + 2.0 * s.vxy * ex * ey + s.vyy * ey * ey + 1e-6;
        let v2 = s.vxx * ey * ey - 2.0 * s.vxy * ex * ey + s.vyy * ex * ex + 1e-6;
        let s1 = gx * ex + gy * ey;
        let s2 = -gx * ey + gy * ex;
        let sd = v1.sqrt();
        let hv = -v[0].hypot(v[1]);
        let wid = 2.0 * v2.sqrt() * (v[2] + 0.12);
        let (mut r, mut fr, mut sw) = ([0f32; 3], 0f32, 0f32);
        let nodes = if sd < 0.004 { 1 } else { 3 };
        const X: [f32; 3] = [-1.732, 0.0, 1.732];
        const W: [f32; 3] = [1.0 / 6.0, 2.0 / 3.0, 1.0 / 6.0];
        for q in 0..nodes {
            let (m1, wq) = match nodes {
                1 => (s1, 1.0),
                2 => (s1 + (2.0 * q as f32 - 1.0) * sd, 0.5),
                _ => (s1 + X[q] * sd, W[q]),
            };
            let il = 1.0 / (1.0 + m1 * m1 + s2 * s2).sqrt();
            let ch = (v[2] - hv * m1) * il;
            if ch <= 0.001 {
                continue;
            }
            let f = mirror(ch, n1);
            let k = 2.0 * ch * il;
            let (nx, ny) = (-(m1 * ex - s2 * ey), -(m1 * ey + s2 * ex));
            let mut d = [k * nx - v[0], k * ny - v[1], k - v[2]];
            let wt = wq * ch / il;
            let mut dim = 1.0;
            if d[2] < 0.03 {
                dim = 1.0 - 0.62 * smooth(0.03, -0.30, d[2]);
                d[2] = (d[2] - 0.03).abs() * 1.3 + 0.03;
            }
            r = add(r, self.sky.dome(unit(d), wid + if nodes == 1 { 0.0 } else { 0.9 * sd }), wt * f * dim);
            fr += wt * f;
            sw += wt;
        }
        if sw > 0.0 {
            r = mul(r, 1.0 / sw);
            fr /= sw;
        }
        let st = sky.sun;
        if sun > 0.002 && st[2] > -0.02 {
            let hh = add(st, v, 1.0);
            if hh[2] > 1e-3 {
                let (zx, zy) = (-hh[0] / hh[2] - gx, -hh[1] / hh[2] - gy);
                let w = sky.disc * sky.disc / 14.0 + 1.5e-5;
                let (a, d, b) = (s.vxx + w, s.vyy + w, s.vxy);
                let dt = (a * d - b * b).max(1e-12);
                let q = (d * zx * zx - 2.0 * b * zx * zy + a * zy * zy) / (2.0 * dt);
                if q < 14.0 {
                    let hl = dot(hh, hh).sqrt();
                    let c2 = (hh[2] / hl).powi(2).max(0.12);
                    let ch = dot(hh, v) / hl;
                    let mv = (v[2] - v[0] * gx - v[1] * gy).max(0.03);
                    let g = mirror(ch, n1) * (-q).exp()
                        / (std::f32::consts::TAU * dt.sqrt())
                        / (4.0 * mv * c2 * c2)
                        * sun
                        / (1.0 + lam(sat(st[2]), a + d) + lam(sat(v[2]), a + d));
                    r = add(r, sky.e, g);
                }
            }
        }
        (r, fr)
    }
}
impl Scene {
    pub fn lit(
        &self,
        p: V3,
        g: [f32; 2],
        s: &Surface,
        v: V3,
        e: [f32; 2],
        fr: &Froth,
        fp: f32,
        dist: f32,
    ) -> V3 {
        self.wet(p[0], p[1], fp, v, e, p[2], g[0], g[1], s, fr, 1.0, dist)
    }
}
impl Scene {
    pub fn level_mirror(&self, gx: f32, gy: f32, s: &Surface, v: V3, e: [f32; 2], sun: f32) -> (V3, f32) {
        self.water(gx, gy, s, v, e, sun)
    }
}
fn lam(c: f32, s2: f32) -> f32 {
    let v = c / (2.0 * s2 * (1.0 - c * c).max(1e-9)).sqrt();
    if v > 2.5 {
        0.0
    } else if v < 0.02 {
        14.1
    } else {
        let t = 1.0 / (1.0 + 0.327_591_1 * v);
        let x = (-v * v).exp();
        let er = ((((1.061_405_4 * t - 1.453_152) * t + 1.421_413_8) * t - 0.284_496_74) * t + 0.254_829_6)
            * t
            * x;
        (x / (v * 1.772_453_9) - er) / 2.0
    }
}
