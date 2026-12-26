//! cloud/cmb field.py, by line: the primordial field and anything linear made from it, at any place and time.
//! The random numbers are those of the engine's universe (src/universe/noise.ts): one hash, one set of lattices, one set of windows.
use crate::fft::{fast_len, Volume};
use crate::table::{interp, interp_down, Tables};
use std::f64::consts::PI;

pub const TOP: f64 = 512.0;
pub fn spacing(band: usize) -> f64 { TOP / (1u64 << band) as f64 }
/// Reach of a kernel, cells: far enough to hold the sound horizon.
pub fn reach(band: usize) -> usize { 28.max((230.0 / spacing(band)).ceil() as usize) }

#[inline(always)]
fn mix(mut h: u64) -> u64 {
    h = (h ^ (h >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
    h = (h ^ (h >> 27)).wrapping_mul(0x94D049BB133111EB);
    h ^ (h >> 31)
}
/// Unit normal of one cell.
pub fn cell(x: i64, y: i64, z: i64, band: usize, seed: u64) -> f32 {
    let mut h = seed.wrapping_mul(0x9E3779B97F4A7C15).wrapping_add(band as u64);
    for c in [x, y, z] { h = mix((h ^ c as u64).wrapping_add(0x9E3779B97F4A7C15)); }
    let g = mix(h);
    let u = ((h >> 11) as f64 + 0.5) / 9007199254740992.0;
    let v = (g >> 11) as f64 / 9007199254740992.0;
    ((-2.0 * u.ln()).sqrt() * (2.0 * PI * v).cos()) as f32
}

/// Squared band window; the bands sum to one.
pub fn window2(k: f64, band: usize) -> f64 {
    let u = (k.max(1e-30) * 4.0 * spacing(band) / PI).log2();
    if band == 0 && u < 0.0 { return 1.0; }
    let a = u.abs().min(1.0);
    let c = (PI / 2.0 * a * a * a * (a * (6.0 * a - 15.0) + 10.0)).cos();
    c * c
}
/// Turns unit noise into curvature on this band. `amp`: power at `pivot` and its slope.
fn curvature_amp(k: f64, band: usize, p: &[f64]) -> f64 {
    let k = k.max(1e-12);
    let power = p[0] * (k / p[1]).powf(p[2] - 1.0);
    (2.0 * PI * PI / (k * k * k) * power * window2(k, band) / spacing(band).powi(3)).sqrt()
}
fn wave(i: usize, n: usize, h: f64) -> f64 { let j = if 2 * i < n { i as f64 } else { i as f64 - n as f64 }; 2.0 * PI * j / (n as f64 * h) }

/// One band's kernels in space, two to a volume, cut at their reach.
pub struct Shapes { band: usize, side: usize, pairs: Vec<(Vec<f32>, Vec<f32>)>, count: usize }
/// Their transforms on one torus. They are even, so these are plain numbers, and two go as the parts of one.
pub struct Kernels { band: usize, m: [usize; 3], pairs: Vec<(Vec<f32>, Vec<f32>)>, count: usize }
/// `u`: rows of S(k), one for each kernel, on the wave numbers ln `lk`.
pub fn shapes(band: usize, lk: &[f64], u: &[&[f64]], amp: &[f64]) -> Shapes {
    let (h, reach) = (spacing(band), reach(band));
    let mut n = if reach > 40 { 2 * reach + 2 } else { 4 * reach };
    n = fast_len(n.max(2 * reach + 2));
    n += n % 2;
    // the inverse of the cubic spline's own blur, so that spline taps return the field
    let b: Vec<f64> = (0..n).map(|i| 3.0 / (2.0 + (wave(i, n, h) * h).cos())).collect();
    // round but for that blur: one number for each |k|^2 in steps of the torus
    let sq = |i: usize| { let j = i.min(n - i); j * j };
    let base = 2.0 * PI / (n as f64 * h);
    let round: Vec<Vec<f64>> = u.iter().map(|row| (0..=3 * (n / 2) * (n / 2)).map(|q| {
        if q == 0 { return 0.0; }
        let k = base * (q as f64).sqrt();
        let a = curvature_amp(k, band, amp);
        if a == 0.0 { 0.0 } else { a * interp(k.max(1e-12).ln(), lk, row) }
    }).collect()).collect();
    let (r_, side) = (reach as i64, 2 * reach + 1);
    let pairs = round.chunks(2).map(|two| {
        let mut v = Volume::new([n; 3]);
        for i in 0..n { for j in 0..n { for l in 0..n {
            let (q, c, o) = (sq(i) + sq(j) + sq(l), b[i] * b[j] * b[l], (i * n + j) * n + l);
            v.re[o] = (two[0][q] * c) as f32;
            if two.len() > 1 { v.im[o] = (two[1][q] * c) as f32; }
        } } }
        v.back();
        let (mut re, mut im) = (vec![0f32; side * side * side], vec![0f32; side * side * side]);
        for x in -r_..=r_ { for y in -r_..=r_ { for z in -r_..=r_ {
            let r = ((x * x + y * y + z * z) as f64).sqrt();
            let t = ((reach as f64 - r) / (0.3 * reach as f64)).clamp(0.0, 1.0);
            let c = (t * t * (3.0 - 2.0 * t)) as f32;
            let w = |q: i64| q.rem_euclid(n as i64) as usize;
            let (from, to) = ((w(x) * n + w(y)) * n + w(z), (((x + r_) as usize * side) + (y + r_) as usize) * side + (z + r_) as usize);
            re[to] = v.re[from] * c; im[to] = v.im[from] * c;
        } } }
        (re, im)
    }).collect();
    Shapes { band, side, pairs, count: u.len() }
}
impl Shapes {
    pub fn on(&self, m: [usize; 3]) -> Kernels {
        let (side, r) = (self.side, (self.side / 2) as i64);
        let pairs = self.pairs.iter().map(|(re, im)| {
            let mut w = Volume::new(m);
            let at = |i: usize, n: usize| (i as i64 - r).rem_euclid(n as i64) as usize;
            for x in 0..side { for y in 0..side { for z in 0..side {
                let (from, to) = ((x * side + y) * side + z, (at(x, m[0]) * m[1] + at(y, m[1])) * m[2] + at(z, m[2]));
                w.re[to] = re[from]; w.im[to] = im[from];
            } } }
            // the transform of re + i im has the one's in its real part and the other's in its imaginary part
            w.forward();
            (w.re, w.im)
        }).collect();
        Kernels { band: self.band, m, pairs, count: self.count }
    }
}
pub fn torus(n: [usize; 3], band: usize) -> [usize; 3] { n.map(|a| fast_len((a + 2 * reach(band)).next_multiple_of(8))) }

/// Spline coefficients on cells [lo, lo+n), one volume after another for each kernel; the kernels change fastest in what comes back.
pub fn volumes(lo: [i64; 3], n: [usize; 3], seed: u64, k: &Kernels) -> Vec<f32> {
    let (r, m, c) = (reach(k.band), k.m, k.count);
    let mut w = Volume::new(m);
    for i in 0..n[0] + 2 * r { for j in 0..n[1] + 2 * r { for l in 0..n[2] + 2 * r {
        w.re[(i * m[1] + j) * m[2] + l] = cell(lo[0] - r as i64 + i as i64, lo[1] - r as i64 + j as i64, lo[2] - r as i64 + l as i64, k.band, seed);
    } } }
    w.forward();
    let mut out = vec![0f32; c * n[0] * n[1] * n[2]];
    let pairs = k.pairs.len();
    for (p, (a, b)) in k.pairs.iter().enumerate() {
        let mut v = if p + 1 == pairs { std::mem::replace(&mut w, Volume::new([1; 3])) } else { w.clone() };
        for i in 0..a.len() { let (x, y) = (v.re[i], v.im[i]); v.re[i] = x * a[i] - y * b[i]; v.im[i] = x * b[i] + y * a[i]; }
        v.back();
        for i in 0..n[0] { for j in 0..n[1] { for l in 0..n[2] {
            let (from, to) = (((i + r) * m[1] + j + r) * m[2] + l + r, ((i * n[1] + j) * n[2] + l) * c + 2 * p);
            out[to] = v.re[from];
            if 2 * p + 1 < c { out[to + 1] = v.im[from]; }
        } } }
    }
    out
}

#[inline(always)]
pub fn bspline(f: f64) -> [f32; 4] {
    let a = 1.0 - f;
    [(a * a * a / 6.0) as f32, ((4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0) as f32, ((4.0 - 6.0 * a * a + 3.0 * a * a * a) / 6.0) as f32, (f * f * f / 6.0) as f32]
}
/// sum_c w[c] v[c] at a point in cells of the volume; it needs two cells of margin.
#[inline(always)]
pub fn tap(v: &[f32], n: [usize; 3], w: &[f32], px: f64, py: f64, pz: f64) -> f32 {
    let (i, j, k) = (px.floor(), py.floor(), pz.floor());
    let (x, y, z) = (bspline(px - i), bspline(py - j), bspline(pz - k));
    let (i, j, k, c) = (i as usize - 1, j as usize - 1, k as usize - 1, w.len());
    let mut t = 0.0;
    for a in 0..4 { for b in 0..4 {
        let row = &v[((((i + a) * n[1] + j + b) * n[2]) + k) * c..][..4 * c];
        let g = x[a] * y[b];
        for d in 0..4 {
            let mut q = 0.0;
            for e in 0..c { q += w[e] * row[d * c + e]; }
            t += g * z[d] * q;
        }
    } }
    t
}

/// One stretch of the line of sight, one band: samples at even distances, with the weights of each kernel.
struct Ray<'a> { band: usize, r: Vec<f64>, w: Vec<f32>, u: Vec<&'a [f64]> }

/// Which source: temperature, the potential of polarisation, the potential of the bending.
#[derive(Clone, Copy, PartialEq)]
pub enum Source { T, E, L }
/// First and last redshift, longest step (cMpc), last band.
pub const RANGES_T: [(f64, f64, f64, usize); 3] = [(600.0, 1700.0, 5.0, 9), (150.0, 600.0, 20.0, 3), (0.0, 150.0, 40.0, 2)];
pub const RANGES_E: [(f64, f64, f64, usize); 2] = [(600.0, 1700.0, 5.0, 9), (0.5, 20.0, 40.0, 2)];
pub const RANGES_L: [(f64, f64, f64, usize); 1] = [(0.02, 1080.0, 60.0, 3)];

fn stretch<'a>(t: &'a Tables, s: Source, range: usize, band: usize) -> Option<Ray<'a>> {
    let (name, dr, step) = match s { Source::T => ("T", RANGES_T[range].2, 0.5), Source::E => ("E", RANGES_E[range].2, 0.5), Source::L => ("L", RANGES_L[range].2, 1.0) };
    let key = format!("{name}{range}{band}");
    if !t.has(&format!("{key}U")) { return None; }
    let (u, v, at) = (t.get(&format!("{key}U")), t.get(&format!("{key}V")), t.get(&format!("{name}{range}x")));
    let (from, count) = (at.v[0] as usize, at.v[1] as usize);
    let (xs, cs) = (&t.get("x").v[from..from + count], &t.get("chi").v[from..from + count]);
    let h = spacing(band);
    let n = (((cs[0] - cs[count - 1]) / (step * h).min(dr)).ceil() as usize + 2).max(24);
    let (a, b) = (cs[count - 1].max(1.0), cs[0]);
    let r: Vec<f64> = (0..n).map(|i| a + (b - a) * i as f64 / (n - 1) as f64).collect();
    let (c, dr) = (u.dims[0], r[1] - r[0]);
    let mut w = vec![0f32; n * c];
    for i in 0..n {
        let x = interp_down(r[i], cs, xs);
        let mut g = dr * hub(t, x);
        if i == 0 || i == n - 1 { g *= 0.5; }
        if s == Source::E { g /= r[i] * r[i]; }
        for e in 0..c { w[i * c + e] = (interp(x, xs, &v.v[e * count..(e + 1) * count]) * g) as f32; }
    }
    Some(Ray { band, r, w, u: u.v.chunks(u.dims[1]).collect() })
}
/// Conformal Hubble rate at x = ln a, 1/Mpc.
pub fn hub(t: &Tables, x: f64) -> f64 { let (c, a) = (&t.get("cosmos").v, x.exp()); c[0] * (c[1] / a + c[2] / (a * a) + c[3] * a * a).sqrt() }

/// Integral over the way of S(k, x) R, seen along the unit vectors `d` from `obs`, for noise bands bottom..=top. Two directions of `d` to a row of 3.
pub fn project(t: &Tables, s: Source, d: &[f64], bottom: usize, top: usize, seed: u64, obs: [f64; 3], tile: usize) -> Vec<f64> {
    let np = d.len() / 3;
    let mut out = vec![0f64; np];
    let ranges = match s { Source::T => 3, Source::E => 2, Source::L => 1 };
    let last = |r: usize| match s { Source::T => RANGES_T[r].3, Source::E => RANGES_E[r].3, Source::L => RANGES_L[r].3 };
    // the cone that the rays fill
    let mut cen = [0f64; 3];
    for p in 0..np { for a in 0..3 { cen[a] += d[3 * p + a]; } }
    let l = (cen[0] * cen[0] + cen[1] * cen[1] + cen[2] * cen[2]).sqrt().max(1e-9 * np as f64);
    for c in cen.iter_mut() { *c /= l; }
    let ang = (0..np).map(|p| (0..3).map(|a| d[3 * p + a] * cen[a]).sum::<f64>()).fold(f64::INFINITY, f64::min).clamp(-1.0, 1.0).acos();
    let (lk, amp) = (&t.get("lk").v, &t.get("primal").v);
    for range in 0..ranges { for band in bottom..=top.min(last(range)) {
        let Some(ray) = stretch(t, s, range, band) else { continue };
        let (h, r) = (spacing(ray.band), &ray.r);
        let (first, end, size) = (r[0], r[r.len() - 1], tile as f64 * spacing(ray.band));
        let mut todo: Vec<([i64; 3], Vec<u32>)> = vec![];
        let (a, b): (Vec<i64>, Vec<i64>) = obs.iter().map(|o| (((o - end) / size).floor() as i64, ((o + end) / size).floor() as i64)).unzip();
        for i in a[0]..=b[0] { for j in a[1]..=b[1] { for k in a[2]..=b[2] {
            let c0 = [i as f64 * size - obs[0], j as f64 * size - obs[1], k as f64 * size - obs[2]];
            let near = c0.iter().map(|&c| 0f64.clamp(c, c + size).powi(2)).sum::<f64>().sqrt();
            let far = c0.iter().map(|&c| c.abs().max((c + size).abs()).powi(2)).sum::<f64>().sqrt();
            if far < first || near > end { continue; }
            let mid = c0.map(|c| c + size / 2.0);
            let (dm, rad) = ((mid[0] * mid[0] + mid[1] * mid[1] + mid[2] * mid[2]).sqrt(), size * 0.8661);
            if dm > rad && ang < PI && ((mid[0] * cen[0] + mid[1] * cen[1] + mid[2] * cen[2]) / dm).clamp(-1.0, 1.0).acos() - (rad / dm).asin() > ang { continue; }
            // a tile that no ray meets between its ends is not made
            let hit: Vec<u32> = (0..np as u32).filter(|&p| meets(&d[3 * p as usize..], c0, size, h, first, end).is_some()).collect();
            if !hit.is_empty() { todo.push(([i, j, k], hit)); }
        } } }
        if todo.is_empty() { continue; }
        let shape = shapes(band, lk, &ray.u, amp);
        // the last few sizes of torus, so that tiles alike share their kernels
        let mut kept: Vec<Kernels> = vec![];
        let (c, dr) = (ray.u.len(), r[1] - r[0]);
        for (at, hit) in todo {
            let lo = at.map(|v| v * tile as i64);
            let c0 = [0, 1, 2].map(|a| lo[a] as f64 * h - obs[a]);
            let place = |p: u32, i: usize| [0, 1, 2].map(|a| (obs[a] + d[3 * p as usize + a] * r[i]) / h - lo[a] as f64);
            // whole cells decide the owner, so a ray along a tile's face belongs to exactly one tile
            let owns = |g: &[f64; 3]| g.iter().all(|&g| { let f = g.floor(); f >= 0.0 && f < tile as f64 });
            let run = |p: u32| {
                let (t0, t1) = meets(&d[3 * p as usize..], c0, size, h, first, end).unwrap();
                (((t0 - first) / dr) as i64 - 1).max(0) as usize..(((t1 - first) / dr) as usize + 2).min(r.len())
            };
            // only the part of the tile that the rays use is made
            let (mut least, mut most) = ([i64::MAX; 3], [i64::MIN; 3]);
            for &p in &hit { for i in run(p) { let g = place(p, i); if owns(&g) { for a in 0..3 { least[a] = least[a].min(g[a] as i64); most[a] = most[a].max(g[a] as i64); } } } }
            if least[0] > most[0] { continue; }
            let n = [0, 1, 2].map(|a| (most[a] - least[a] + 1) as usize + 5);
            let m = torus(n, band);
            let which = kept.iter().position(|k| k.m == m).unwrap_or_else(|| { if kept.len() > 2 { kept.remove(0); } kept.push(shape.on(m)); kept.len() - 1 });
            let vol = volumes([0, 1, 2].map(|a| lo[a] + least[a] - 2), n, seed, &kept[which]);
            for p in hit {
                let mut sum = 0f64;
                for i in run(p) {
                    let g = place(p, i);
                    if owns(&g) { let q = [0, 1, 2].map(|a| g[a] - least[a] as f64 + 2.0); sum += tap(&vol, n, &ray.w[i * c..(i + 1) * c], q[0], q[1], q[2]) as f64; }
                }
                out[p as usize] += sum;
            }
        }
    } }
    out
}
fn meets(d: &[f64], c0: [f64; 3], size: f64, h: f64, first: f64, end: f64) -> Option<(f64, f64)> {
    let (mut t0, mut t1) = (first, end);
    for a in 0..3 {
        let (u, v, q) = (c0[a], c0[a] + size, d[a]);
        if q.abs() < 1e-9 { if u > 1e-3 * h || v < -1e-3 * h { return None; } continue; }
        let (u, v) = (u / q, v / q);
        t0 = t0.max(u.min(v)); t1 = t1.min(u.max(v));
    }
    if t1 < t0 { None } else { Some((t0, t1)) }
}
