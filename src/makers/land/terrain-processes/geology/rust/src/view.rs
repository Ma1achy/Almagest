use crate::{globe::*, grid::*, m::*, noise::*, optics::*, patch::*, plates::*, rock::*};
pub struct Scene<'a> {
    pub g: &'a Globe,
    pub rk: &'a Rocks,
    pub s: &'a Site,
    pub nodes: Nodes,
    pub wet: f32,
    pub cold: f32,
    pub fine: bool,
    pub grey: bool,
}
#[derive(Clone, Copy, Default)]
pub struct Spot {
    pub h: f32,
    pub gx: f32,
    pub gy: f32,
}
#[inline]
fn h01(a: i32, b: i32, c: i32, s: u32) -> f32 {
    (hash(a, b, c, s) >> 9 & 0xffff) as f32 / 65536.0
}

impl<'a> Scene<'a> {
    #[inline]
    pub fn mapped(&self, x: f64, y: f64, fp: f32) -> (f32, f32) {
        let m = x.abs().max(y.abs());
        let mut h = 0.0;
        let mut left = 1f32;
        let mut dx = 0.0;
        for p in self.s.p.iter().rev() {
            let q = 1.0 - smooth(0.80, 0.93, (m / p.half) as f32);
            if q <= 0.0 {
                continue;
            }
            let w = left * q;
            let read = |k: usize| {
                let (a, n) = if k == 0 { (&p.h, p.w) } else { (&p.mips[k - 1].1, p.mips[k - 1].0) };
                let c = 2.0 * p.half / n as f64;
                let (u, v) = ((x + p.half) / c - 0.5, (y + p.half) / c - 0.5);
                if k == 0 {
                    spl(a, n, u, v)
                } else {
                    bil(a, n, u, v)
                }
            };
            let l = (fp / (1.2 * p.dx as f32)).max(1.0).log2().min(p.mips.len() as f32 - 0.01);
            let k = l as usize;
            let t = l - k as f32;
            h += w * if t < 0.02 { read(k) } else { read(k) * (1.0 - t) + read(k + 1) * t };
            dx += w * p.dx as f32;
            left -= w;
            if left < 1e-3 {
                return (h, dx);
            }
        }
        let d = f3(self.s.f.dir(x, y));
        (h + left * cubic(&self.g.w.h, self.g.n, d), dx + left * self.g.dx())
    }
    fn layer(&self, x: f64, y: f64, f: &dyn Fn(&Patch) -> &Vec<f32>, g: &dyn Fn(D3) -> f32) -> f32 {
        let m = x.abs().max(y.abs());
        for p in self.s.p.iter().rev() {
            if m < 0.9 * p.half {
                return bil(f(p), p.w, (x + p.half) / p.dx - 0.5, (y + p.half) / p.dx - 0.5);
            }
        }
        g(self.s.f.dir(x, y))
    }

    pub fn ground(&self, x: f64, y: f64, fp: f32, full: bool) -> Spot {
        let (h, dx) = self.mapped(x, y, fp);
        let e = (dx * 0.9).max(fp) as f64;
        if !full || !self.fine || fp > dx * 2.2 {
            return Spot { h, gx: 0.0, gy: 0.0 };
        }
        let gx = (self.mapped(x + e, y, fp).0 - self.mapped(x - e, y, fp).0) / (2.0 * e) as f32;
        let gy = (self.mapped(x, y + e, fp).0 - self.mapped(x, y - e, fp).0) / (2.0 * e) as f32;
        let sl = (gx * gx + gy * gy).sqrt();
        let mut o = Spot { h, gx, gy };
        let rc = &self.g.s.rc;
        if h <= 0.0 && rc.sea > 0.0 {
            return o;
        }
        let wet = if rc.rain > 0.0 {
            1.0
        } else if rc.ice > 0.5 {
            0.55
        } else {
            0.30
        };
        let (mut sx, mut sy) = (gx, gy);
        // source: Johansen erosion filter idea (search)
        let mut l = dx * 5.0;
        let mut k = 0;
        while l > fp * 2.5 && k < 9 {
            let s = (sx * sx + sy * sy).sqrt();
            let amt = smooth(0.12, 0.55, s) * wet * smooth(1.25, 0.75, sl);
            if amt > 0.01 && l > 0.8 {
                let on = smooth(2.5, 5.0, l / fp);
                let (vx, vy) = (-sy / s, sx / s);
                let (qx, qy) = (x / l as f64, y / l as f64);
                let (cx, cy) = (qx.floor() as i64, qy.floor() as i64);
                let (mut a, mut b, mut wt, mut deep) = (0f32, 0f32, 1e-4f32, 0f32);
                let wid = 1.35 * (1.0 + 0.45 * noise([qx * 0.23, qy * 0.23, k as f64 + 0.5], 612));
                for j in -1..=1i64 {
                    for i in -1..=1i64 {
                        let hh = hash((cx + i) as i32, (cy + j) as i32, k, 611);
                        let own = 0.25 + 1.5 * (hh >> 24) as f32 / 255.0;
                        let px = (cx + i) as f64 + (hh & 255) as f64 / 255.0;
                        let py = (cy + j) as f64 + (hh >> 8 & 255) as f64 / 255.0;
                        let (ux, uy) = ((qx - px) as f32, (qy - py) as f32);
                        let r2 = ux * ux + uy * uy;
                        if r2 > 2.2 {
                            continue;
                        }
                        let w = exp(-2.3 * r2) - 0.0063;
                        let ph = 6.2832 * ((ux * vx + uy * vy) * wid + (hh >> 16 & 255) as f32 / 255.0);
                        a += own * w * cos(ph as f64) as f32;
                        b += own * w * sin(ph as f64) as f32;
                        deep += own * w;
                        wt += w
                    }
                }
                let m = (a * a + b * b).sqrt();
                let c = a / m.max(0.25 * wt);
                let z = 0.5 - (0.5 - 0.5 * c).max(0.0).powf(0.62);
                let amp = 0.105 * l * s.min(1.1) * amt * on * (deep / wt).min(1.5);
                o.h += amp * z;
                let ds = amp / l * 8.0 * (b / m.max(0.25 * wt));
                sx += vx * ds * 0.5;
                sy += vy * ds * 0.5;
            }
            l *= 0.46;
            k += 1
        }
        let p = [x, y, 0.37];
        let mut l = (dx * 1.6).min(90.0);
        let rough = 0.016 + 0.035 * smooth(0.25, 0.9, sl) + 0.016 * (1.0 - self.wet);
        let mut z = 0;
        while l > fp * 2.2 && l > 0.02 {
            let w = smooth(2.2, 4.4, l / fp);
            o.h += w * l * rough * noise([p[0] / l as f64, p[1] / l as f64, 0.37 + z as f64], 900 + z);
            l *= 0.46;
            z += 1
        }
        if fp < 1.2 {
            let cold = self.cold * smooth(0.30, 0.18, sl);
            let (rim, rise) = if cold > 0.0 { crate::forms::frost(x, y, gx, gy) } else { (0.0, 0.0) };
            o.h += cold * smooth(1.2, 0.5, fp) * (rise + 0.10 * rim);
            if fp < 0.8 {
                let s = self.stones(x, y, fp, sl, 0.95 * cold * rim - 0.75 * cold * (1.0 - rim));
                o.h += s
            }
        }
        if let Some(k) = &self.s.spring {
            let (h, _, _) = k.at(x as f32, y as f32, o.h);
            o.h = h;
        }
        o
    }

    #[inline]
    pub fn solid(&self, sl: f32) -> f32 {
        let w = self.wet;
        smooth(mix(0.32, 0.62, w), mix(0.75, 1.05, w), sl)
    }

    pub fn clear(&self, x: f64, y: f64, z: f64, fp: f32) -> (f32, Spot) {
        let (c, s) = self.clear0(x, y, z, fp);
        if let Some(a) = &self.s.arch {
            let p = [x as f32, y as f32, z as f32];
            let mut d = a.solid(p);
            if d < 3.0 && d > -6.0 && fp < 2.0 {
                let (l, v) = self.lie(x, y);
                d -= 0.62 * self.face(&l, v, p, fp, 3.0).0.clamp(-3.6, 1.6)
            } else {
                d *= 0.6
            }
            let d = 0.7 * d;
            if d < c {
                return (d, Spot { gx: 2.0, gy: 0.0, ..s });
            }
        }
        (c, s)
    }
    fn clear0(&self, x: f64, y: f64, z: f64, fp: f32) -> (f32, Spot) {
        let far = self.mapped(x, y, fp);
        let c0 = z as f32 - far.0;
        let room = (far.1 * 0.75).max(3.0).min(900.0);
        let by = self.s.spring.map(|k| (x as f32 - k.x).hypot(y as f32 - k.y) < 330.0).unwrap_or(false);
        if !self.fine || !by && (c0 > room || c0 < -room) {
            return (
                if c0 > 0.0 { c0 - room * 0.6 } else { c0 }.max(if c0 > 0.0 { 0.25 * c0 } else { -1e9 }),
                Spot { h: far.0, gx: 0.0, gy: 0.0 },
            );
        }
        let s = self.ground(x, y, fp, true);
        let mut c = z as f32 - s.h;
        let sl = (s.gx * s.gx + s.gy * s.gy).sqrt();
        let st = self.solid(sl) * sl.clamp(0.85, 2.5);
        if st > 0.0 && c.abs() < 26.0 * st + 1.0 && fp < 9.0 {
            let (l, v) = self.lie(x, y);
            let (o, _) = self.face(&l, v, [x as f32, y as f32, z as f32], fp, 99.0);
            c -= st * if o > 0.0 { 0.55 * o } else { o }
        }
        (c, s)
    }
}

#[path = "outcrop.rs"]
mod outcrop;
#[path = "skin.rs"]
mod skin;
#[path = "stones.rs"]
mod stones;
