use super::det::{self, Same};
use crate::core::*;
#[derive(Clone, Copy, Debug)]
pub struct Swell {
    pub hs: f32,
    pub period: f32,
    pub dir: f32,
}
pub struct Input<'a> {
    pub n: usize,
    pub cx: f32,
    pub cy: f32,
    pub half: f32,
    pub swell: Swell,
    pub bed: &'a (dyn Fn(f32, f32) -> f32 + Sync),
    pub hard: &'a (dyn Fn(f32, f32) -> f32 + Sync),
    pub g: f32,
}
pub const SIZES: [f32; 4] = [0.35, 0.8, 1.25, 1.8];
pub const N: usize = 29;
pub mod at {
    pub const T: usize = 0;
    pub const A: usize = 1;
    pub const DX: usize = 2;
    pub const DY: usize = 3;
    pub const RC: usize = 4;
    pub const RS: usize = 5;
    pub const H: usize = 6;
    pub const S: usize = 10;
    pub const XI: usize = 14;
    pub const K: usize = 15;
    pub const BED: usize = 16;
    pub const D: usize = 17;
    pub const WX: usize = 18;
    pub const WY: usize = 19;
    pub const KR: usize = 20;
    pub const LAG: usize = 21;
    pub const TR: usize = 22;
    pub const Q: usize = 23;
    pub const UX: usize = 24;
    pub const UY: usize = 25;
    pub const SLOPE: usize = 26;
    pub const UP: usize = 27;
    pub const PAST: usize = 28;
}
pub struct Map {
    pub p: Page<N>,
    pub swell: Swell,
    pub g: f32,
    pub steps: usize,
    pub deep: f32,
    pub kx: f64,
    pub ky: f64,
    pub t0: f64,
}
/// source: Weggel (1972), ESTIMATE
pub fn gamma(slope: f64, h: f64, period: f64, g: f64) -> f64 {
    let e = |a: f64| det::exp(-a * slope);
    let a = 43.75 * (1.0 - e(19.0));
    let b = 1.56 / (1.0 + e(19.5));
    (b - a * h / (g * period * period)).max(0.6)
}
/// source: Stockdon et al. (2006) (set-up, swash in m)
pub fn runup(slope: f64, h: f64, period: f64, g: f64) -> (f64, f64) {
    let l = g * period * period / std::f64::consts::TAU;
    let r = (h * l).max(0.0).sqrt();
    (0.35 * slope * r, r * (0.563 * slope * slope + 0.004).sqrt())
}
fn near(n: usize, o: usize) -> [Option<usize>; 4] {
    let (i, j) = (o % n, o / n);
    [
        if i > 0 { Some(o - 1) } else { None },
        if i + 1 < n { Some(o + 1) } else { None },
        if j > 0 { Some(o - n) } else { None },
        if j + 1 < n { Some(o + n) } else { None },
    ]
}
#[derive(PartialEq)]
struct Item(f64, usize);
impl Eq for Item {}
impl PartialOrd for Item {
    fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(o))
    }
}
impl Ord for Item {
    fn cmp(&self, o: &Self) -> std::cmp::Ordering {
        o.0.total_cmp(&self.0).then(o.1.cmp(&self.1))
    }
}
pub fn march(
    n: usize,
    dx: f64,
    slow: &(dyn Fn(usize) -> f64),
    t: &mut [f64],
    mut told: Option<&mut Vec<u32>>,
) {
    let mut heap = std::collections::BinaryHeap::new();
    let mut done = vec![false; n * n];
    for (o, v) in t.iter().enumerate() {
        if v.is_finite() {
            heap.push(Item(*v, o));
        }
    }
    while let Some(Item(v, o)) = heap.pop() {
        if done[o] || v > t[o] {
            continue;
        }
        done[o] = true;
        for q in near(n, o).into_iter().flatten() {
            if done[q] {
                continue;
            }
            let s = slow(q);
            if !s.is_finite() {
                continue;
            }
            let f = s * dx;
            let nb = near(n, q);
            let m = |a: Option<usize>, b: Option<usize>| {
                a.map_or(f64::MAX, |x| t[x]).min(b.map_or(f64::MAX, |x| t[x]))
            };
            let (a, b) = (m(nb[0], nb[1]), m(nb[2], nb[3]));
            let (a, b) = (a.min(b), a.max(b));
            let r = if b - a >= f { a + f } else { 0.5 * (a + b + (2.0 * f * f - (b - a) * (b - a)).sqrt()) };
            if r < t[q] {
                t[q] = r;
                if let Some(w) = told.as_mut() {
                    w[q] = w[o];
                }
                heap.push(Item(r, q));
            }
        }
    }
}
#[derive(Clone, Copy)]
struct Soak {
    share: f64,
    left: f32,
}
// source: OURS, a run that is to hold only what comes in must throw nothing back, or the sides of the square, which know of no wave that runs back, cut it into a pattern along an even shore. So a strip before every shore takes the wave in, as wide as the wave walks in so many periods; what it takes is known, f/2 a second of its way, and is given back afterwards
// source: MEASURED on even beaches of .03, .1 and .2, waves of 5, 9 and 14 s at 0 to 40 degrees: the height along the shore swung by up to 46 % before, by 13 % at most with this strip
const SOAK_PERIODS: f64 = 1.6;
fn soaked(n: usize, dx: f64, w: f64, wet: &[bool], kk: &[[f64; 2]], t: &[f64]) -> Vec<Soak> {
    let slow = |o: usize| if wet[o] { kk[o][0] / w } else { f64::INFINITY };
    let mut away = vec![f64::INFINITY; n * n];
    for o in 0..n * n {
        if wet[o] && near(n, o).into_iter().flatten().any(|q| !wet[q]) {
            away[o] = 0.5 * dx * slow(o);
        }
    }
    march(n, dx, &slow, &mut away, None);
    let period = std::f64::consts::TAU / w;
    let mut all: Vec<Soak> = away.iter().map(|a| Soak { share: smooth(1.0, 0.0, (a / (SOAK_PERIODS * period)) as f32) as f64, left: 1.0 }).collect();
    let mut order: Vec<usize> = (0..n * n).filter(|o| wet[*o] && t[*o].is_finite()).collect();
    order.sort_by(|a, b| t[*a].total_cmp(&t[*b]).then(a.cmp(b)));
    let mut took = vec![0f64; n * n];
    for o in order {
        let nb = near(n, o);
        let (mut sum, mut c) = (0.0, 0.0);
        for (a, b) in [(nb[0], nb[1]), (nb[2], nb[3])] {
            let first = [a, b].into_iter().flatten().filter(|q| t[*q] < t[o]).min_by(|a, b| t[*a].total_cmp(&t[*b]));
            if let Some(q) = first {
                sum += (t[o] - t[q]) * took[q];
                c += t[o] - t[q];
            }
        }
        let rate = 0.25 * w * all[o].share / kk[o][1];
        // source: OURS, a crest takes no less than the walk over a cell to cross one; where the sides or the sea tell the times, two places beside each other may be told almost the same
        if c > 0.0 {
            let walk = slow(o) * dx;
            took[o] = sum / c + walk * walk * rate / c.max(walk);
        }
        all[o].left = det::exp(-took[o]) as f32;
    }
    all
}
struct Run<'a> {
    n: usize,
    dx: f64,
    w: f64,
    per: usize,
    steps: usize,
    cell: &'a [[f32; 3]],
    wet: &'a [bool],
    rim: &'a [[f32; 3]],
}
impl Run<'_> {
    fn go(&self) -> Vec<[f32; 2]> {
        let n = self.n;
        let dt = std::f64::consts::TAU / self.w / self.per as f64;
        let r = (dt * dt / (self.dx * self.dx)) as f32;
        let dt2 = (dt * dt) as f32;
        let dtf = dt as f32;
        let mut a = vec![0f32; n * n];
        let mut b = vec![0f32; n * n];
        let mut acc = vec![[0f32; 2]; n * n];
        for st in 0..self.steps {
            let ph = (st + 1) as f64 / self.per as f64;
            let (sn, co) = det::sin_cos(std::f64::consts::TAU * ph.fract());
            let (sn, co) = (sn as f32, co as f32);
            let ramp = smooth(0.0, 3.0, ph as f32);
            {
                let a = &a;
                par(&mut b, n * 16, |c, rows| {
                    for (q, o) in rows.iter_mut().enumerate() {
                        let z = c * n * 16 + q;
                        if !self.wet[z] {
                            *o = 0.0;
                            continue;
                        }
                        let (i, j) = (z % n, z / n);
                        let v = a[z];
                        let k = self.cell[z];
                        let mut l = 0.0;
                        let mut f = |m: usize| {
                            if self.wet[m] {
                                l += (k[0] + self.cell[m][0]) * 0.5 * (a[m] - v);
                            }
                        };
                        if i > 0 {
                            f(z - 1);
                        }
                        if i + 1 < n {
                            f(z + 1);
                        }
                        if j > 0 {
                            f(z - n);
                        }
                        if j + 1 < n {
                            f(z + n);
                        }
                        let d = 0.5 * k[2] * dtf;
                        let mut x = (2.0 * v - (1.0 - d) * *o + r * l - dt2 * k[1] * v) / (1.0 + d);
                        let m = self.rim[z];
                        if m[0] > 0.0 {
                            let (s, c) = (m[2], m[1]);
                            x += (ramp * (co * c + sn * s) - x) * m[0];
                        }
                        *o = x;
                    }
                });
            }
            std::mem::swap(&mut a, &mut b);
            if st + self.per >= self.steps {
                let k = 2.0 / self.per as f32;
                let a = &a;
                par(&mut acc, n * 16, |c, x| {
                    for (q, o) in x.iter_mut().enumerate() {
                        let v = a[c * n * 16 + q] * k;
                        o[0] += v * co;
                        o[1] += v * sn;
                    }
                });
            }
        }
        acc
    }
}
fn even<const C: usize>(v: &mut Vec<[f32; C]>, wet: &[bool], n: usize, times: usize) {
    even_each(v, wet, n, &vec![times; n * n]);
}
fn even_each<const C: usize>(v: &mut Vec<[f32; C]>, wet: &[bool], n: usize, times: &[usize]) {
    let mut b = v.clone();
    for round in 0..times.iter().copied().max().unwrap_or(0) {
        {
            let v = &*v;
            par(&mut b, n * 16, |c, r| {
                for (q, o) in r.iter_mut().enumerate() {
                    let z = c * n * 16 + q;
                    if !wet[z] || times[z] <= round {
                        *o = v[z];
                        continue;
                    }
                    let mut s = v[z];
                    let mut m = 1.0;
                    for k in near(n, z).into_iter().flatten() {
                        if wet[k] {
                            for e in 0..C {
                                s[e] += v[k][e];
                            }
                            m += 1.0;
                        }
                    }
                    for e in 0..C {
                        o[e] = s[e] / m;
                    }
                }
            });
        }
        std::mem::swap(v, &mut b);
    }
}
// source: the length of a wave grows with its own height as well as with the depth, so its number is that over the bed and four tenths of the wave
fn over(depth_m: f64, hs: f64, w: f64, g: f64) -> [f64; 2] {
    let e = (depth_m + 0.4 * hs.min(0.78 * depth_m + 0.12)).max(0.08);
    let k = det::number(w, e, g);
    [k, det::group(k, e)]
}

// source: OURS, a sea that reaches the outer edge of a square of coast: its height and the way it runs there, and the seconds that its crests took to it
pub struct Arrival { pub hs: f32, pub way: f32, pub seconds: f64 }
// source: Snell, over a bed that sinks straight out what runs along the shore stays as it was in deep water, so a slanting wave is followed by the rest of its number; Longuet-Higgins and Stewart 1964, the flow of energy between two rays stays the same
// source: OURS, ESTIMATE, land and banks on the way are passed as if they lay two metres deep
pub fn arrives(deep_sea: &Swell, depths_m: &[f64], steps_m: &[f64], edge_m: f64, g: f64) -> Arrival {
    let (hs, w) = (deep_sea.hs as f64, std::f64::consts::TAU / deep_sea.period as f64);
    let (sn, co) = det::sin_cos(deep_sea.dir as f64);
    let k0 = w * w / g;
    let ky = k0 * sn;
    let out = |d: f64| {
        let k = over(d.max(2.0), hs, w, g)[0];
        (k * k - ky * ky).max(0.0).sqrt()
    };
    let mut seconds = 0.0;
    for (pair, step) in depths_m.windows(2).zip(steps_m) {
        seconds += step * 0.5 * (out(pair[0]) + out(pair[1])) / w;
    }
    let k = det::number(w, edge_m, g);
    let slant = ky / k;
    let straight = (1.0 - slant * slant).max(0.05).sqrt();
    let grown = (0.5 * w / k0 * co.abs() / (det::group(k, edge_m) * w / k * straight)).sqrt();
    Arrival { hs: (hs * grown) as f32, way: det::atan2(slant, -straight) as f32, seconds }
}

impl Map {
    pub fn solve(s: &Input) -> Map {
        use at::*;
        let (n, g) = (s.n, s.g as f64);
        let mut p: Page<N> = Page::new(n, s.cx, s.cy, s.half);
        let dx = p.texel() as f64;
        let w = std::f64::consts::TAU / s.swell.period as f64;
        let per_s = s.swell.period as f64;
        let hs = s.swell.hs as f64;
        let mut bed: Vec<[f32; 2]> = vec![[0.0; 2]; n * n];
        {
            let q = Page::<1> { n, cx: s.cx, cy: s.cy, half: s.half, d: vec![] };
            par(&mut bed, n, |j, r| {
                for (i, o) in r.iter_mut().enumerate() {
                    let (x, y) = q.place(i, j);
                    *o = [(s.bed)(x, y), (s.hard)(x, y)];
                }
            });
        }
        let wet: Vec<bool> = bed.iter().map(|b| b[0] < -0.03).collect();
        let deep = bed.iter().fold(0f32, |a, b| a.max(-b[0])) as f64;
        let k0 = det::number(w, deep, g);
        let rad = (0.05 * std::f64::consts::TAU / det::number(w, (1.3 * hs).max(0.5), g) / dx).max(1.0);
        let mut soft: Vec<[f32; 1]> = bed.iter().map(|b| [b[0]]).collect();
        even(&mut soft, &wet, n, ((rad * rad * 1.25) as usize).clamp(1, 60));
        for o in 0..n * n {
            if !wet[o] {
                soft[o][0] = bed[o][0];
            } else {
                soft[o][0] = soft[o][0].min(-0.02);
            }
        }
        let kk: Vec<[f64; 2]> = {
            let mut v = vec![[0f64; 2]; n * n];
            par(&mut v, n, |j, r| {
                for (i, o) in r.iter_mut().enumerate() {
                    *o = over((-soft[j * n + i][0] as f64).max(0.0), hs, w, g);
                }
            });
            v
        };
        let (sn, co) = det::sin_cos(s.swell.dir as f64);
        let (kx, ky) = (k0 * co, k0 * sn);
        let (x0, y0) = p.place(n - 1, n / 2);
        let mut t = vec![f64::INFINITY; n * n];
        let mut top = vec![0f64; 3 * n];
        for (q, j) in [0usize, n - 1].into_iter().enumerate() {
            let y = p.place(0, j).1 as f64;
            let mut a = ky * (y - y0 as f64) / w;
            for i in (0..n).rev() {
                let o = j * n + i;
                if !wet[o] {
                    break;
                }
                let k = kk[o][0];
                if i + 1 < n {
                    a += dx * (k * k - ky * ky).max(0.0).sqrt() / w;
                }
                top[q * n + i] = a;
                if (ky > 0.0) == (q == 0) || i + 1 == n {
                    t[o] = a;
                }
            }
        }
        let _ = x0;
        for j in 0..n {
            let o = j * n + n - 1;
            if wet[o] {
                t[o] = ky * (p.place(0, j).1 as f64 - y0 as f64) / w;
            }
        }
        let inflow = t.clone();
        march(n, dx, &|o| if wet[o] { kk[o][0] / w } else { f64::INFINITY }, &mut t, None);
        let band = 20.0;
        let cg0 = det::group(k0, deep) * w / k0;
        let rim: Vec<[f32; 3]> = (0..n * n)
            .map(|o| {
                if !wet[o] {
                    return [0.0; 3];
                }
                let (i, j) = (o % n, o / n);
                let e = (n - 1 - i) as f64;
                let side = j.min(n - 1 - j) as f64;
                let m = e.min(side);
                if m >= band {
                    return [0.0; 3];
                }
                let x = p.place(i, j);
                let ph = if e <= side {
                    let mut a = ky * (x.1 as f64 - y0 as f64) / w;
                    for q in i + 1..n {
                        let k = kk[j * n + q - 1][0];
                        a += dx * (k * k - ky * ky).max(0.0).sqrt() / w;
                    }
                    a
                } else {
                    let q = if j < n / 2 { 0 } else { 1 };
                    let yy = p.place(0, if q == 0 { 0 } else { n - 1 }).1 as f64;
                    top[q * n + i] + ky * (x.1 as f64 - yy) / w
                };
                let k = kk[o];
                let cg = k[1] * w / k[0];
                let c1 = (1.0 - (ky / k[0]).powi(2)).max(0.05).sqrt();
                let h = (cg0 * (co.abs()) / (cg * c1)).max(0.0).sqrt().min(2.5);
                let (a, b) = det::sin_cos(w * ph);
                [((1.0 - m / band).powi(2)) as f32 * 0.5, (h * b) as f32, (h * a) as f32]
            })
            .collect();
        let soak = soaked(n, dx, w, &wet, &kk, &t);
        let rim_soaked: Vec<[f32; 3]> = rim.iter().zip(&soak).map(|(r, s)| [r[0], r[1] * s.left, r[2] * s.left]).collect();
        let cell = |loss: bool, wall: bool| -> Vec<[f32; 3]> {
            let mut v = vec![[0f32; 3]; n * n];
            par(&mut v, n, |j, r| {
                for (i, o) in r.iter_mut().enumerate() {
                    let z = j * n + i;
                    if !wet[z] {
                        continue;
                    }
                    let [k, m] = kk[z];
                    let c = w / k;
                    let cg = c * m;
                    let mut f = 0.0;
                    for q in near(n, z).into_iter().flatten() {
                        if !wet[q] {
                            let kr = if wall { throws(bed[q][1] as f64) } else { 0.0 };
                            f += (1.0 - kr) / (1.0 + kr) * cg / dx;
                        }
                    }
                    if i == 0 {
                        f += cg / dx;
                    }
                    {
                        let d = -soft[z][0];
                        let strand = smooth(0.45 * hs as f32 + 0.1, 0.0, d) as f64;
                        f += 0.5 * w * if wall { strand * (1.0 - bed[z][1] as f64) } else { strand.max(soak[z].share) };
                    }
                    if loss {
                        let d = (-soft[z][0] as f64).max(0.05);
                        let x = hs / (0.78 * d);
                        f += 0.17 * cg / d * smooth(0.8, 1.4, x as f32) as f64;
                    }
                    *o = [(c * cg) as f32, (w * w - k * k * c * cg) as f32, f as f32];
                }
            });
            v
        };
        let cmax = kk
            .iter()
            .zip(&wet)
            .filter(|a| *a.1)
            .map(|(k, _)| w * w / (k[0] * k[0]) * k[1])
            .fold(0.0, f64::max)
            .sqrt();
        let per = (per_s / (0.62 * dx / cmax).min(per_s / 24.0)).ceil() as usize;
        let far = t.iter().filter(|v| v.is_finite()).fold(0.0, |a: f64, b| a.max(*b))
            - inflow.iter().fold(f64::MAX, |a, b| a.min(*b));
        let steps = ((1.5 * far / per_s).ceil() as usize + 6).min(60) * per;
        let run = |c: Vec<[f32; 3]>, rim: &[[f32; 3]]| Run { n, dx, w, per, steps, cell: &c, wet: &wet, rim }.go();
        let given_back = |mut f: Vec<[f32; 2]>| {
            for (v, s) in f.iter_mut().zip(&soak) {
                v[0] /= s.left;
                v[1] /= s.left;
            }
            f
        };
        let free = given_back(run(cell(false, false), &rim_soaked));
        let worn = given_back(run(cell(true, false), &rim_soaked));
        let full = run(cell(true, true), &rim);
        let back = |f: &[[f32; 2]]| -> Vec<[f32; 2]> {
            let mut v: Vec<[f32; 2]> = vec![[0.0; 2]; n * n];
            par(&mut v, n, |j, r| {
                for (i, o) in r.iter_mut().enumerate() {
                    let z = j * n + i;
                    if wet[z] && t[z].is_finite() {
                        let (s, c) = det::sin_cos(w * t[z]);
                        let (s, c) = (s as f32, c as f32);
                        *o = [f[z][0] * c + f[z][1] * s, f[z][1] * c - f[z][0] * s];
                    }
                }
            });
            v
        };
        // source: OURS, MEASURED where two squares meet: what runs back from a shore and from the sides of a square stands as ripples half a wave long, so the height of the waves that come in is evened over a third of the wave of each place; over that of the surf alone it stood up to a third off in deeper water, and otherwise in each square
        let times: Vec<usize> = kk.iter().map(|k| ((0.32 * std::f64::consts::TAU / k[0] / dx).powi(2) * 1.25).clamp(4.0, 900.0) as usize).collect();
        let mut gf = back(&free);
        even_each(&mut gf, &wet, n, &times);
        let mut gw = back(&worn);
        even_each(&mut gw, &wet, n, &times);
        let mut rest = vec![[0f32; 2]; n * n];
        par(&mut rest, n, |j, r| {
            for (i, o) in r.iter_mut().enumerate() {
                let z = j * n + i;
                if !wet[z] || !t[z].is_finite() {
                    continue;
                }
                let (s, c) = det::sin_cos(w * t[z]);
                let (s, c) = (s as f32, c as f32);
                let m = gw[z];
                *o = [full[z][0] - (m[0] * c - m[1] * s), full[z][1] - (m[0] * s + m[1] * c)];
            }
        });
        let mut ord: Vec<u32> =
            (0..(n * n) as u32).filter(|o| wet[*o as usize] && t[*o as usize].is_finite()).collect();
        ord.sort_by(|a, b| t[*a as usize].total_cmp(&t[*b as usize]).then(a.cmp(b)));
        let mut lag = vec![0f64; n * n];
        let mut seen = vec![false; n * n];
        for o in &ord {
            let o = *o as usize;
            let mut m = 0.0;
            let mut c = 0.0;
            for q in near(n, o).into_iter().flatten() {
                if seen[q] {
                    m += lag[q];
                    c += 1.0;
                }
            }
            let m = if c > 0.0 { m / c } else { 0.0 };
            let a = gf[o];
            let e = det::atan2(a[1] as f64, a[0] as f64);
            let e = if a[0].hyp(a[1]) < 0.04 { m } else { m + det::wrap(e - m) };
            lag[o] = m + (e - m).clamp(-0.4, 0.4);
            seen[o] = true;
        }
        let mut tt: Vec<[f32; 2]> = (0..n * n)
            .map(|o| if seen[o] { [(t[o] + lag[o] / w) as f32, gf[o][0].hyp(gf[o][1])] } else { [0.0; 2] })
            .collect();
        even(&mut tt, &seen, n, 6);
        let mut way = vec![[0f32; 2]; n * n];
        par(&mut way, n, |j, r| {
            for (i, o) in r.iter_mut().enumerate() {
                let z = j * n + i;
                if !seen[z] {
                    continue;
                }
                let f = |a: Option<usize>, b: Option<usize>| {
                    let u = a.filter(|q| seen[*q]);
                    let v = b.filter(|q| seen[*q]);
                    let c = u.is_some() as i32 + v.is_some() as i32;
                    if c == 0 {
                        0.0
                    } else {
                        (tt[v.unwrap_or(z)][0] - tt[u.unwrap_or(z)][0]) / c as f32
                    }
                };
                let q = near(n, z);
                *o = [f(q[0], q[1]), f(q[2], q[3])];
            }
        });
        even(&mut way, &seen, n, 12);
        for o in way.iter_mut() {
            let l = (o[0] * o[0] + o[1] * o[1]).sqrt();
            if l > 0.0 {
                o[0] /= l;
                o[1] /= l;
            }
        }
        let slope = |o: usize| -> f64 {
            let (i, j) = ((o % n) as i64, (o / n) as i64);
            let r = ((1.2 * hs / 0.05 / dx) as i64).clamp(3, 14);
            let b = |k: i64| {
                let (a, b) =
                    (i + (k as f64 * way[o][0] as f64) as i64, j + (k as f64 * way[o][1] as f64) as i64);
                soft[(b.clamp(0, n as i64 - 1) * n as i64 + a.clamp(0, n as i64 - 1)) as usize][0] as f64
            };
            ((b(r) - b(-r)) / (2.0 * r as f64 * dx)).max(0.0)
        };
        #[derive(Clone, Copy)]
        struct Br {
            share: [f32; 4],
            s: [f32; 4],
            xi: f32,
            h: [f32; 4],
            past: f32,
        }
        let mut br = vec![Br { share: [1.0; 4], s: [-6.0; 4], xi: 0.3, h: [0.0; 4], past: 0.0 }; n * n];
        let mut ready = vec![false; n * n];
        let l0 = g * per_s * per_s / std::f64::consts::TAU;
        for o in &ord {
            let o = *o as usize;
            let (i, j) = (o % n, o / n);
            let (vx, vy) = (way[o][0] as f64, way[o][1] as f64);
            let (qi, wi) = (if vx < 0.0 { i + 1 } else { i.wrapping_sub(1) }, vx.abs());
            let (qj, wj) = (if vy < 0.0 { j + 1 } else { j.wrapping_sub(1) }, vy.abs());
            let mut up = Br { share: [0.0; 4], s: [0.0; 4], xi: 0.0, h: [0.0; 4], past: 0.0 };
            let mut c = 0.0f32;
            for (a, b, k) in [(qi, j, wi), (i, qj, wj)] {
                if a < n && b < n && ready[b * n + a] && k > 1e-6 {
                    let q = &br[b * n + a];
                    let k = k as f32;
                    for m in 0..4 {
                        up.share[m] += k * q.share[m];
                        up.s[m] += k * q.s[m];
                    }
                    up.xi += k * q.xi;
                    up.past += k * q.past;
                    c += k;
                }
            }
            if c > 0.0 {
                for m in 0..4 {
                    up.share[m] /= c;
                    up.s[m] /= c;
                }
                up.xi /= c;
                up.past /= c;
            } else {
                up = Br { share: [1.0; 4], s: [-6.0; 4], xi: 0.3, h: [0.0; 4], past: 0.0 };
            }
            let ds = dx / (vx.abs() + vy.abs()).max(0.7);
            let d = (-soft[o][0] as f64).max(0.02);
            let cp = w / kk[o][0];
            let a = tt[o][1] as f64;
            let sl = slope(o);
            let mut b = up;
            for m in 0..4 {
                let whole = SIZES[m] as f64 * hs * a;
                let mut h = whole * (up.share[m] as f64).sqrt();
                let gm = gamma(sl, whole.max(0.05), per_s, g);
                let was = up.s[m] > 0.0;
                let mut on = was;
                if h > gm * d {
                    on = true;
                } // source: Dally, Dean & Dalrymple (1985)
                if on {
                    let st = 0.42 * d;
                    let k = 0.17 + 1.2 * sl;
                    let e = st * st + (h * h - st * st) * det::exp(-k * ds / d);
                    h = e.max(0.0).sqrt().min(1.15 * gm * d);
                    let gone =
                        smooth(0.46, 0.34, (h / d) as f32) as f64 * smooth(0.45, 1.0, (d / hs) as f32) as f64;
                    let _ = &mut on;
                    b.s[m] = (up.s[m].max(0.0) as f64 * (1.0 - 0.25 * gone * (ds / d).min(1.0))
                        + ds / cp * (1.0 - 5.0 * gone))
                        .min(60.0) as f32;
                    if b.s[m] <= 0.0 {
                        b.s[m] = -2.5;
                    }
                    if !was {
                        let x = sl / (whole.max(0.02) / l0).sqrt();
                        if m == 1 || up.xi == 0.3 {
                            b.xi = x as f32;
                        }
                    }
                } else {
                    let r = h / (gm * d);
                    let aim = 6.0 * (r - 1.0);
                    b.s[m] = (up.s[m] as f64
                        + (aim - up.s[m] as f64) * (0.4 * ds / (2.0 * hs).max(1.0)).min(1.0))
                    .min(0.0)
                    .max(aim.min(0.0) - 2.0) as f32;
                    if r > 0.999 {
                        b.s[m] = 0.0;
                    }
                }
                b.share[m] = if whole > 1e-4 { ((h / whole).powi(2)).min(1.0) as f32 } else { 0.0 };
                b.h[m] = h as f32;
            }
            {
                let old = up.past as f64 * det::exp(-ds / cp / 9.0);
                let new = smooth(0.0, 2.0, b.s[2]) as f64;
                b.past = old.max(new) as f32;
            }
            br[o] = b;
            ready[o] = true;
        }
        for o in 0..n * n {
            if !ready[o] {
                continue;
            }
            let d = (-soft[o][0] as f64).max(0.02);
            let sl = slope(o);
            for m in 0..4 {
                if br[o].s[m] <= 0.0 && br[o].s[m] > -2.4 {
                    let r = br[o].h[m] as f64 / (gamma(sl, (br[o].h[m] as f64).max(0.05), per_s, g) * d);
                    br[o].s[m] = (6.0 * (r - 1.0)).clamp(-6.0, 0.0) as f32;
                }
            }
        }
        let mut sm: Vec<[f32; 10]> = br
            .iter()
            .map(|b| {
                let mut v = [0.0; 10];
                v[9] = b.past;
                v[..4].copy_from_slice(&b.h);
                v[4..8].copy_from_slice(&b.s);
                v[8] = b.xi;
                v
            })
            .collect();
        even(&mut sm, &ready, n, ((1.4 * hs / dx).powi(2) * 1.25).clamp(3.0, 60.0) as usize);
        let mut src: Vec<u32> = (0..(n * n) as u32).collect();
        let mut dist: Vec<f64> = (0..n * n).map(|o| if seen[o] { 0.0 } else { f64::INFINITY }).collect();
        march(n, dx, &|_| 1.0, &mut dist, Some(&mut src));
        let mut wall: Vec<f64> =
            (0..n * n).map(|o| if !wet[o] && bed[o][1] > 0.5 { 0.0 } else { f64::INFINITY }).collect();
        let mut whose: Vec<u32> = (0..(n * n) as u32).collect();
        let any = wall.iter().any(|v| *v == 0.0);
        if any {
            march(n, dx, &|_| 1.0, &mut wall, Some(&mut whose));
        }
        let flow = currents(n, dx, &soft, &wet, &way, &sm, hs, per_s, g);
        let mut left = vec![f64::INFINITY; n * n];
        let mut from: Vec<u32> = (0..(n * n) as u32).collect();
        let mut push = vec![0f32; n * n];
        for o in 0..n * n {
            if seen[o] && near(n, o).into_iter().flatten().any(|q| !wet[q] && bed[q][1] > 0.5) {
                left[o] = 0.0;
                push[o] = (sm[o][1] / (0.8 * hs as f32)).min(1.6);
            }
        }
        if any {
            let r = 0.17 * (g * hs).sqrt() + 0.25;
            march(
                n,
                dx,
                &|o| {
                    if seen[o] {
                        1.0 / (r + 0.35 * flow[o][0].hyp(flow[o][1]) as f64)
                    } else {
                        f64::INFINITY
                    }
                },
                &mut left,
                Some(&mut from),
            );
        }
        let up0 = |o: usize| {
            let q = src[o] as usize;
            let (i, j) = ((q % n) as i64, (q / n) as i64);
            let r = ((0.9 * hs / 0.06 / dx) as i64).clamp(2, 12);
            let b = |k: i64| {
                let a = (i + (k as f64 * way[q][0] as f64) as i64).clamp(0, n as i64 - 1);
                let c = (j + (k as f64 * way[q][1] as f64) as i64).clamp(0, n as i64 - 1);
                (bed[(c * n as i64 + a) as usize][0] as f64).clamp(-1.2 * hs, 1.2 * hs)
            };
            ((b(r) - b(-r)) / (2.0 * r as f64 * dx)).clamp(0.01, 0.5)
        };
        let mut shore: Vec<[f32; 2]> = vec![[0.0; 2]; n * n];
        par(&mut shore, n, |j, r| {
            for (i, o) in r.iter_mut().enumerate() {
                let z = j * n + i;
                let q = src[z] as usize;
                let b = up0(z);
                let a = tt[q][1] as f64;
                let up = runup(b, hs * a.min(1.2), per_s, g).0;
                let d = (-soft[z][0] as f64).max(0.0);
                let db = (hs * a / 0.78).max(0.1);
                *o = [b as f32, (up * smooth(1.0, 0.0, (d / db) as f32) as f64) as f32];
            }
        });
        let all = vec![true; n * n];
        even(&mut shore, &all, n, 8);
        for o in 0..n * n {
            let q = src[o] as usize;
            let m = &mut p.d[o];
            m[T] = tt[q][0];
            m[A] = tt[q][1];
            m[DX] = way[q][0];
            m[DY] = way[q][1];
            m[RC] = rest[q][0];
            m[RS] = rest[q][1];
            if seen[o] {
                m[UX] = flow[o][0];
                m[UY] = flow[o][1];
            }
            for k in 0..4 {
                m[H + k] = sm[q][k];
                m[S + k] = sm[q][4 + k];
            }
            m[XI] = sm[q][8];
            m[PAST] = sm[q][9];
            m[K] = kk[q][0] as f32;
            m[BED] = if !wet[o] && bed[o][1] > 0.5 { soft[q][0] } else { soft[o][0] };
            m[D] = if any {
                if !wet[o] && bed[o][1] > 0.5 {
                    -(dist[o] as f32)
                } else {
                    wall[o] as f32
                }
            } else {
                1e4
            };
            m[KR] = if any { throws(bed[whose[o] as usize][1] as f64) as f32 } else { 0.0 };
            if left[o].is_finite() {
                m[LAG] = left[o] as f32;
                let f = from[o] as usize;
                m[TR] = tt[f][0];
                m[Q] = push[f];
            } else {
                m[LAG] = 1e3;
            }
            m[SLOPE] = shore[o][0];
            m[UP] = shore[o][1];
        }
        if any {
            let d: Vec<f32> = p.d.iter().map(|m| m[D]).collect();
            par(&mut p.d, n, |j, r| {
                for (i, o) in r.iter_mut().enumerate() {
                    let f = |a: usize, b: usize| d[b.min(n - 1) * n + a.min(n - 1)];
                    let (a, b) =
                        (f(i + 1, j) - f(i.saturating_sub(1), j), f(i, j + 1) - f(i, j.saturating_sub(1)));
                    let l = (a * a + b * b).sqrt().max(1e-6);
                    o[WX] = a / l;
                    o[WY] = b / l;
                }
            });
        }
        Map { p, swell: s.swell, g: s.g, steps: 3 * steps, deep: deep as f32, kx, ky, t0: y0 as f64 }
    }
    pub fn hollow(v: &super::shots::Shot) -> Map {
        let (sn, co) = det::sin_cos(v.way.to_radians() as f64);
        let w = std::f64::consts::TAU / v.period as f64;
        let k = det::number(w, v.deep as f64, 9.81);
        Map {
            p: Page { n: v.n, cx: v.cx, cy: v.cy, half: v.half, d: vec![] },
            swell: Swell { hs: v.hs, period: v.period, dir: v.way.to_radians() },
            g: 9.81,
            steps: 0,
            deep: v.deep,
            kx: k * co,
            ky: k * sn,
            t0: 0.0,
        }
    }
    #[cfg(test)]
    pub fn stamp(&self) -> u64 {
        let mut h = 0xcbf29ce484222325u64;
        for m in &self.p.d {
            for v in m {
                h = (h ^ v.to_bits() as u64).wrapping_mul(0x100000001b3);
            }
        }
        h
    }
}
/// source: ESTIMATE, within 0.7–1 wall reflection range (Miche's rule)
fn throws(hard: f64) -> f64 {
    0.06 + 0.72 * hard
}
#[allow(clippy::too_many_arguments)]
fn currents(
    n: usize,
    dx: f64,
    bed: &[[f32; 1]],
    wet: &[bool],
    way: &[[f32; 2]],
    sm: &[[f32; 10]],
    hs: f64,
    period: f64,
    g: f64,
) -> Vec<[f32; 2]> {
    let mut f = vec![[0f32; 2]; n * n];
    par(&mut f, n, |j, r| {
        for (i, o) in r.iter_mut().enumerate() {
            let z = j * n + i;
            if !wet[z] {
                continue;
            }
            let d = (-bed[z][0] as f64).max(0.15);
            let h = sm[z][1] as f64;
            let on = smooth(-0.6, 0.6, sm[z][5]) as f64;
            let c = (g * d).sqrt();
            let loss = on * 0.17 * 0.125 * g * (h * h - 0.176 * d * d).max(0.0) * c / d;
            let a = loss / c / d;
            *o = [(a * way[z][0] as f64) as f32, (a * way[z][1] as f64) as f32];
        }
    });
    let _ = (hs, period);
    let cr = 0.012;
    let co = |z: usize| {
        let d = (-bed[z][0]).max(0.15);
        cr as f32 / (d * d)
    };
    let mut psi = vec![0f32; n * n];
    let mut rhs = vec![0f32; n * n];
    for j in 1..n - 1 {
        for i in 1..n - 1 {
            let z = j * n + i;
            if wet[z] {
                rhs[z] = ((f[z + 1][1] - f[z - 1][1]) - (f[z + n][0] - f[z - n][0])) * 0.5 * dx as f32;
            }
        }
    }
    let e: Vec<f32> = (0..n * n).map(co).collect();
    let om = 1.85f32;
    for _ in 0..160 {
        for red in 0..2 {
            let q = psi.clone();
            let (e, rhs, q) = (&e, &rhs, &q);
            par(&mut psi, n, |j, r| {
                if j == 0 || j + 1 == n {
                    return;
                }
                for i in 1..n - 1 {
                    if (i + j) % 2 != red {
                        continue;
                    }
                    let z = j * n + i;
                    if !wet[z] || i + 3 > n {
                        continue;
                    }
                    let (mut s, mut c) = (0.0, 0.0);
                    for k in [z - 1, z + 1, z - n, z + n] {
                        let m = 0.5 * (e[z] + e[k]);
                        let m = if wet[k] { m } else { 4.0 * e[z] };
                        s += m * q[k];
                        c += m;
                    }
                    let v = (s + rhs[z]) / c;
                    r[i] += om * (v - r[i]);
                }
            });
        }
    }
    let mut u = vec![[0f32; 2]; n * n];
    for j in 1..n - 1 {
        for i in 1..n - 1 {
            let z = j * n + i;
            if wet[z] {
                let d = (-bed[z][0]).max(0.25);
                let (a, b) = (
                    (psi[z + n] - psi[z - n]) / (2.0 * dx as f32 * d),
                    -(psi[z + 1] - psi[z - 1]) / (2.0 * dx as f32 * d),
                );
                let l = (a * a + b * b).sqrt();
                let k = 1.0 / (1.0 + l / 2.2);
                u[z] = [a * k, b * k];
            }
        }
    }
    even(&mut u, wet, n, 6);
    u
}
