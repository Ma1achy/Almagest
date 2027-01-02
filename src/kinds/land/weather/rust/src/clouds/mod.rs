const KEEP: [f32; 4] = [38.0, 0.02, 0.08, 0.33];
use crate::math::{mix, par, smooth, P};
use crate::noise::*;
use crate::weather::*;

pub const K: usize = 24;
pub const LAY: [usize; 4] = [0, 3, 12, 6];
pub type Col = [f32; K];
pub struct Sky {
    pub fine: Fine,
    pub model: Model,
    pub r: f64,
    pub land: Land,
    pub pages: Vec<Page>,
    pub kind: u32,
    pub top: f64,
    pub hours: f64,
    pub flow: V,
    pub plain: bool,
    pub packed: bool,
    pub relief: Option<valley::Relief>,
    pub fog: Option<drain::Fog>,
    pub vox: Vec<crate::grow::Vox>,
    pub hold: Option<crate::grow::Hold>,
    pub storms_held: Vec<crate::grow::Hold>,
    pub catch: Option<std::sync::Mutex<std::collections::BTreeMap<u32, (f64, crate::grow::Seed)>>>,
}

#[path = "ground/land.rs"]
mod land;
#[path = "ground/page.rs"]
mod page;
mod column;
pub(crate) mod drain;
mod families;
pub(crate) mod star_depth;
pub(crate) mod thermal;
pub(crate) mod valley;
pub(crate) mod wisps;
mod density;
pub use land::Land;
pub use page::Page;

#[inline]
pub(crate) fn blend(t: f32, f: f32) -> f32 {
    let a = f.clamp(0.0, 1.0) * t / (t + 9.0);
    9.0 * a / (1.0 - a)
}
pub fn streak(p: V, along: V, aspect: f64, long: f64, cut: f64, h: f64, s: u32) -> f32 {
    let up = unit(p);
    let side = cross(up, along);
    let (mut l, mut a, mut sum, mut tot, mut o) = (long, 1.0f64, 0.0, 0.0, 0u32);
    while l > 0.09 {
        tot += a * a;
        let w = ((l / cut - 1.6) / 1.6).clamp(0.0, 1.0);
        if w > 0.0 {
            let g = 3.0 * aspect * l;
            let q = [p[0] / g + 0.31 * o as f64, p[1] / g + 0.17 * o as f64, p[2] / g + 0.77 * o as f64];
            let f = [q[0].floor(), q[1].floor(), q[2].floor()];
            let t = [0, 1, 2].map(|k| smooth(0.34, 0.66, (q[k] - f[k]) as f32) as f64);
            let (mut m, mut n2) = (0.0, 0.0);
            for c in 0..8usize {
                let b = [c & 1, c >> 1 & 1, c >> 2];
                let mut wc = 1.0;
                for k in 0..3 {
                    wc *= if b[k] == 1 { t[k] } else { 1.0 - t[k] }
                }
                if wc < 1e-3 {
                    continue;
                }
                let r = [
                    (q[0] - f[0] - b[0] as f64) * g,
                    (q[1] - f[1] - b[1] as f64) * g,
                    (q[2] - f[2] - b[2] as f64) * g,
                ];
                let sd = hash(
                    f[0] as i32 + b[0] as i32,
                    f[1] as i32 + b[1] as i32,
                    f[2] as i32 + b[2] as i32,
                    s.wrapping_add(31 * o),
                );
                m += wc * noise([dot(r, along) / (aspect * l), dot(r, side) / l, dot(r, up) / l], sd) as f64;
                n2 += wc * wc;
            }
            sum += a * w * m / n2.sqrt();
        }
        a *= (0.5f64).powf(h);
        l *= 0.49;
        o += 1;
    }
    (sum / tot.sqrt()) as f32
}

impl Sky {
    fn other(&self, d: V, tx: f64, f: &[f32; C]) -> Col {
        let r = self.r;
        let p = sc(d, r);
        let mut c = [0f32; K];
        let la = d[2].clamp(-1.0, 1.0).asin();
        let (e, n) = frame(d);
        let al = |u: f32, v: f32| {
            let s = ((u * u + v * v) as f64).sqrt().max(0.5);
            add(sc(e, u as f64 / s), n, v as f64 / s)
        };
        let cut = tx;
        match self.kind {
            1 => {
                let wh = al(f[ch::UH], f[ch::UH + 1]);
                let h = self.land.read(d)[0] * 1e-3;
                let up = self.land.read(unit(add(d, wh, -110.0 / r)))[0] * 1e-3;
                let deg = (la as f32).to_degrees();
                let th = f[ch::TH];
                let g = 0.75 * th + 0.75 * fbm(p, 420.0, 6.0, cut, 0.5, 12).0;
                let st = 1.49 * streak(p, wh, 6.0, 170.0, cut, 0.45, 71);
                let belt = (-((deg - 9.0) / 13.0).powi(2)).exp();
                let hood = smooth(50.0, 70.0, deg) + 0.55 * smooth(-52.0, -72.0, deg);
                let oro = smooth(5.0, 18.0, 0.55 * up + 0.45 * h.max(up) + 2.2 * g + 1.2 * st);
                let a = 0.62 * belt + 0.95 * hood + 1.45 * oro + 0.30 * g + 0.17 * st - 0.52;
                let t = 0.80 * soft(a, 0.06).powf(1.5).min(1.8);
                let z = (12.0 + 12.0 * oro + 4.0 * th).max(h + 2.0);
                c[6] = z;
                c[7] = z + 6.0;
                c[8] = t / 6.0;
                let s = -((deg + 34.0) / 9.0).powi(2)
                    - ((d[1].atan2(d[0]).to_degrees() as f32 + 118.0) / 24.0).powi(2);
                let q = warp_(p, 90.0, 500.0, 61);
                let cell = {
                    let (x, y, _) = worley(sc(q, 1.0 / 95.0), 62);
                    (smooth(0.0, 0.5, y - x) - 0.5) * (1.0 - smooth(0.1, 0.3, (tx / 95.0) as f32))
                };
                let a = 1.25 * s.exp()
                    + 0.42 * f[ch::TL] * smooth(-3.0, 0.0, s)
                    + 0.35 * fbm(q, 260.0, 4.0, cut, 0.45, 63).0
                    + 0.30 * cell
                    - 0.62
                    - 0.5 * smooth(-1.0, -4.0, s);
                let t = 4.5 * soft(a, 0.05).powf(1.3).min(1.8);
                if t > 0.0 {
                    c[0] = h.max(-6.0) + 0.1;
                    c[1] = c[0] + 3.0 + 9.0 * soft(a, 0.01).min(1.4);
                    c[2] = t / (c[1] - c[0]);
                }
            }
            2 => {
                let lon = d[1].atan2(d[0]);
                let lo = lon + 1.5 * la.abs().powf(1.25);
                let q = [r * la.cos() * lo.cos(), r * la.cos() * lo.sin(), r * la.sin() * 1.6];
                let sg = la.signum();
                let wind = unit(add(sc(e, -1.0), n, 0.10 * sg + 0.45 * la));
                let big = 1.49 * fbm(q, 6500.0, 700.0, cut, 0.7, 21).0;
                let q2 = warp_(q, 160.0, 1500.0, 26);
                let s = 1.49 * streak(q2, wind, 9.0, 2400.0, cut, 0.55, 22);
                let low = smooth(0.75, 0.25, la.abs() as f32);
                let (x, y, _) = worley(sc(warp_(p, 90.0, 700.0, 27), 1.0 / 330.0), 28);
                let cell = (0.42 - (y - x))
                    * 1.4
                    * low
                    * smooth(0.0, 0.5, (lon - 0.35).cos() as f32)
                    * (1.0 - smooth(0.1, 0.3, (tx / 330.0) as f32));
                let fine = fbm(q2, 240.0, 10.0, cut, 0.4, 23).0;
                let y_ =
                    (0.5 + 0.5 * (lo - 0.6).cos() as f32) * (0.35 + 0.65 * smooth(1.0, 0.1, la.abs() as f32));
                let collar = smooth(0.80, 1.02, la.abs() as f32);
                let hole = smooth(1.12, 1.35, la.abs() as f32);
                let m = 0.55 + 0.75 * (y_ - 0.45) + 0.24 * big + 0.27 * s + 0.40 * cell + 0.08 * fine
                    - 0.62 * collar
                    + 0.35 * hole;
                c[9] = m.clamp(0.02, 1.6);
                let hgt = 0.35 * s + 0.5 * cell + 0.3 * big;
                c[3] = 48.5;
                c[4] = 62.0 + 0.3 * hgt;
                c[5] = 24.0 / 13.5;
                c[6] = c[4];
                c[7] = 71.0 - 5.0 * smooth(0.9, 1.3, la.abs() as f32) + 0.9 * hgt;
                c[8] = 6.5 / (c[7] - c[6]);
            }
            3 => {
                let g = 1.49 * fbm(warp_(p, 60.0, 500.0, 36), 900.0, 5.0, cut, 0.5, 31).0;
                let s = 1.49 * streak(p, e, 7.0, 420.0, cut, 0.45, 32);
                let lf = la as f32;
                let zone =
                    (-((lf + 1.28) / 0.24).powi(2)).exp() + 0.55 * (-((lf + 0.70) / 0.08).powi(2)).exp();
                let lo = lf.sin().abs().max(0.02);
                let x = (d[1].atan2(d[0]) as f32 - 0.95) * 2575.0;
                let arrow = (-((lf.abs() * 2575.0 - 0.45 * (x + 700.0).max(0.0)) / 90.0).powi(2)).exp()
                    * smooth(-700.0, -600.0, x)
                    * smooth(900.0, 300.0, x);
                let _ = lo;
                let a = 0.42 * g + 0.40 * s * smooth(1.1, 0.8, lf.abs()) + 1.9 * zone + 1.5 * arrow - 1.75;
                let t = 11.0 * soft(a, 0.02).min(2.0);
                c[3] = 12.0;
                c[4] = 13.0 + 17.0 * soft(a, 0.02).min(1.0);
                c[5] = t / (c[4] - c[3]);
            }
            _ => {
                let wl = al(f[ch::UH], f[ch::UH + 1]);
                let th = f[ch::TH];
                let lat = d[2] as f32;
                let g = 0.65 * th
                    + 0.55 * 1.49 * streak(warp_(p, 1500.0, 16000.0, 46), wl, 7.0, 15000.0, cut, 0.55, 42)
                    + 0.30 * 1.49 * fbm(warp_(p, 700.0, 6000.0, 47), 5200.0, 100.0, cut, 0.45, 43).0;
                let (x, y, _) = worley(sc(warp_(p, 1500.0, 9000.0, 48), 1.0 / 7000.0), 49);
                let cell = (smooth(0.0, 0.5, y - x) - 0.5) * smooth(0.25, 0.7, lat.abs());
                let a = (1560.0 - f[ch::T]) / 190.0 + 0.55 * g + 0.45 * cell;
                let t = 7.5 * soft(a, 0.03).min(2.0).powf(1.3);
                let z = 1050.0 + 130.0 * g + 90.0 * cell;
                c[6] = z - 260.0;
                c[7] = z + 260.0;
                c[8] = t / 520.0;
            }
        }
        c
    }
}

fn warp_(p: V, a: f64, l: f64, s: u32) -> V {
    [
        p[0] + a * noise(sc(p, 1.0 / l), s) as f64,
        p[1] + a * noise(sc(p, 1.0 / l), s + 1) as f64,
        p[2] + a * noise(sc(p, 1.0 / l), s + 2) as f64,
    ]
}

#[inline]
pub fn spots(p: V, r: f64, size: f64, s: u32, reach: f64, mut f: impl FnMut(V, u32)) {
    sources(p, r, size, s, reach, |v, _, key| f(v, key))
}

fn sources(p: V, r: f64, size: f64, s: u32, reach: f64, mut f: impl FnMut(V, V, u32)) {
    let g = sc(p, 1.0 / size);
    let rg = r / size;
    let u = sc(p, 1.0 / r);
    let n = |k: usize| ((g[k] - reach - 0.5).floor() as i32, (g[k] + reach + 0.5).floor() as i32);
    let (a, b, c) = (n(0), n(1), n(2));
    let r2 = reach * reach;
    for z in c.0..=c.1 {
        for y in b.0..=b.1 {
            for x in a.0..=a.1 {
                let m = [x as f64 + 0.5 - g[0], y as f64 + 0.5 - g[1], z as f64 + 0.5 - g[2]];
                let up = dot(m, u);
                if up.abs() > 1.40 || dot(m, m) - up * up > (reach + 0.87) * (reach + 0.87) {
                    continue;
                }
                let h = hash(x, y, z, s);
                let q = [
                    x as f64 + (h & 1023) as f64 / 1023.0,
                    y as f64 + ((h >> 10) & 1023) as f64 / 1023.0,
                    z as f64 + ((h >> 20) & 1023) as f64 / 1023.0,
                ];
                let l2 = dot(q, q);
                if l2 < (rg - 0.5) * (rg - 0.5) || l2 > (rg + 0.5) * (rg + 0.5) {
                    continue;
                }
                let v = add(p, q, -r / l2.sqrt());
                if dot(v, v) > r2 * size * size {
                    continue;
                }
                f(v, sc(q, 1.0 / l2.sqrt()), hash(x, y, z, s ^ 0x5bd1e995));
            }
        }
    }
}
