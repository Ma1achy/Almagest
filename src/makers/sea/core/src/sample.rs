use super::*;

#[derive(Clone, Copy)]
struct Corner {
    i: i32,
    j: i32,
    co: f32,
    si: f32,
    mir: f32,
    ox: f32,
    oy: f32,
}
pub struct Reader<'a> {
    pub sea: &'a Sea,
    pub winds: &'a Winds,
    tab: Vec<Corner>,
    pub n: [u64; 2],
}
const TAB: usize = 1024;
impl<'a> Reader<'a> {
    pub fn new(sea: &'a Sea, winds: &'a Winds) -> Self {
        Reader {
            sea,
            winds,
            tab: vec![
                Corner { i: i32::MAX, j: 0, co: 0.0, si: 0.0, mir: 0.0, ox: 0.0, oy: 0.0 };
                TAB * sea.bands.len()
            ],
            n: [0; 2],
        }
    }
    #[inline]
    fn corner(&mut self, bi: usize, i: i32, j: i32) -> Corner {
        let b = &self.sea.bands[bi];
        let h = hash(i, j, 5, b.seed);
        let q = bi * TAB + (h as usize & (TAB - 1));
        let c = self.tab[q];
        if c.i == i && c.j == j {
            return c;
        }
        let cx = (i as f32 + 0.5 * j as f32) * b.patch;
        let cy = j as f32 * b.patch * 0.866_025_4;
        let mut r = Rand(h as u64);
        let a = match b.swell {
            Some(s) => self.sea.swells[s].dir + 0.05 * r.n() as f32,
            None => {
                let w = self.winds.read(cx, cy);
                w.dy.atan2(w.dx) + 0.09 * r.n() as f32
            }
        };
        let mir = if r.u() < 0.5 { -1.0 } else { 1.0 };
        let (si, co) = a.sin_cos();
        let (qx, qy) = (co * cx + si * cy, mir * (-si * cx + co * cy));
        let c = Corner {
            i,
            j,
            co,
            si,
            mir,
            ox: (r.u() as f32 - (qx / b.side).fract()),
            oy: (r.u() as f32 - (qy / b.side).fract()),
        };
        self.tab[q] = c;
        c
    }

    pub fn read(&mut self, x: f32, y: f32, fp: f32, full: bool) -> Surface {
        let s = self.sea;
        let w = self.winds.read(x, y);
        let mut o = Surface { u: w.u, gust: w.gust, film: w.film, dx: w.dx, dy: w.dy, ..Default::default() };
        let (mut var, mut press) = (0.0f32, 0.0f32);
        for bi in 0..s.bands.len() {
            let b = &s.bands[bi];
            let mut g = if b.swell.is_some() {
                1.0
            } else {
                let u = ((w.u + (w.gust - w.u) * b.quick) * 2.0).clamp(0.0, NU as f32 - 1.001);
                let i = u as usize;
                (b.gain[i] + (b.gain[i + 1] - b.gain[i]) * (u - i as f32)) * (1.0 - 0.75 * w.film * b.quick)
            };
            if s.ride > 0.0 && b.quick > 0.05 && full {
                let a = 2.6 * s.ride * b.quick;
                let e = (a * press).clamp(-1.8, 1.8) - a * a * var;
                g *= e.clamp(-2.5, 1.4).exp();
            }
            let g2 = g * g;
            if g2 * (b.up + b.cross) < 1e-9 {
                continue;
            }
            let tx = b.side / b.n as f32;
            let lod = (fp / tx).max(1.0).log2();
            let top = b.lv.len() - 1;
            let wl = std::f32::consts::TAU / b.k0;
            if wl < s.drop * fp || lod >= top as f32 {
                if full {
                    let (c, z) = match b.swell {
                        Some(q) => {
                            let d = s.swells[q].dir;
                            (d.cos(), d.sin())
                        }
                        None => (w.dx, w.dy),
                    };
                    o.spread(b.up * g2, b.cross * g2, c, z);
                }
                continue;
            }
            if !full && wl < 2.0 * fp {
                continue;
            }
            let mut g = g;
            if b.quick > 0.3 && s.drawn < 1.0 {
                let k = mix(1.0, s.drawn, smooth(0.3, 0.7, b.quick));
                if full {
                    o.spread(b.up * g2 * (1.0 - k), b.cross * g2 * (1.0 - k), w.dx, w.dy);
                }
                g *= k.sqrt();
            }
            let l0 = lod as usize;
            let f = lod - l0 as f32;
            let v = y / (b.patch * 0.866_025_4);
            let u = x / b.patch - 0.5 * v;
            let (i, j) = (floor(u), floor(v));
            let (p, q) = (u - i as f32, v - j as f32);
            let up = p + q < 1.0;
            let mut cs = if up {
                [(i, j, 1.0 - p - q), (i + 1, j, p), (i, j + 1, q)]
            } else {
                [(i + 1, j + 1, p + q - 1.0), (i, j + 1, 1.0 - p), (i + 1, j, 1.0 - q)]
            };
            let mut sum = 0.0;
            for c in cs.iter_mut() {
                c.2 = c.2 * c.2 * (3.0 - 2.0 * c.2);
                if bi >= s.patched {
                    c.2 = c.2.powi(6);
                }
                sum += c.2 * c.2;
            }
            let k = 1.0 / sum.sqrt();
            let (mut dxx, mut dyy) = (0.0, 0.0);
            for c in cs {
                let w0 = c.2 * k * g;
                if c.2 * k < if bi >= s.patched { 0.06 } else { 0.02 } {
                    continue;
                }
                let c = self.corner(bi, c.0, c.1);
                let r = s.bands[bi].sample(
                    (c.co * x + c.si * y) / b.side + c.ox,
                    c.mir * (-c.si * x + c.co * y) / b.side + c.oy,
                    l0,
                    f,
                );
                o.reads += if bi < 2 || !full { 2 } else { 1 };
                let (co, si, m) = (c.co, c.si, c.mir);
                o.h += w0 * r[0];
                o.x += w0 * (co * r[1] - si * r[2] * m);
                o.y += w0 * (si * r[1] + co * r[2] * m);
                if !full {
                    continue;
                }
                let (a0, a1, a2, a3, a4) = (r[3], r[4] * m, r[5], r[6], r[7] * m);
                let (cc, ss, cs) = (co * co, si * si, co * si);
                o.sx += w0 * (co * a0 - si * a1);
                o.sy += w0 * (si * a0 + co * a1);
                let (x2, y2) =
                    (w0 * (cc * a2 - 2.0 * cs * a4 + ss * a3), w0 * (ss * a2 + 2.0 * cs * a4 + cc * a3));
                dxx += x2;
                dyy += y2;
                o.xy += w0 * (cs * (a2 - a3) + (cc - ss) * a4);
                let v1 = (r[8] - r[3] * r[3]).max(0.0);
                let v2 = (r[9] - r[3] * r[4]) * m;
                let v3 = (r[10] - r[4] * r[4]).max(0.0);
                let w2 = w0 * w0;
                o.vxx += w2 * (cc * v1 - 2.0 * cs * v2 + ss * v3);
                o.vyy += w2 * (ss * v1 + 2.0 * cs * v2 + cc * v3);
                o.vxy += w2 * (cs * (v1 - v3) + (cc - ss) * v2);
            }
            o.xx += dxx;
            o.yy += dyy;
            if b.swell.is_none() {
                press -= dxx + dyy;
                var += 0.8 * g2 * (b.up + b.cross);
            }
        }
        if full {
            let u = (w.gust * 2.0).clamp(0.0, NU as f32 - 1.001);
            let i = u as usize;
            let a = 2.2 * s.ride;
            let e = (a * press).clamp(-1.8, 1.8) - a * a * var;
            let t = (s.tail[i] + (s.tail[i + 1] - s.tail[i]) * (u - i as f32))
                * (1.0 - 0.8 * w.film)
                * (2.0 * e).clamp(-3.0, 1.6).exp();
            o.spread(0.55 * t, 0.45 * t, w.dx, w.dy);
        }
        self.n[0] += o.reads as u64;
        self.n[1] += 1;
        o
    }
}
impl Surface {
    #[inline]
    fn spread(&mut self, a: f32, c: f32, co: f32, si: f32) {
        self.vxx += a * co * co + c * si * si;
        self.vyy += a * si * si + c * co * co;
        self.vxy += (a - c) * co * si;
    }
}
