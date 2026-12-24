//! Turbulence carried by an orbiting, shearing disc, as a function of place and time without history (`swirl.py`, `disc-bake.wgsl`).
//! Patches of noise are born, sheared by the orbit and replaced; the squares of their weights add to one, so mean and spread never change.
use std::f64::consts::PI;

pub const BAND: f64 = 0.75; // width of one ring band in ln r
const TP: f64 = 2.0 * PI;

pub fn hash(i: i64, j: i64, k: i64, s: i64) -> u32 {
    let w = |v: i64, m: u32| (v as u32).wrapping_mul(m);
    let h = w(i, 374761393).wrapping_add(w(j, 668265263)).wrapping_add(w(k, 1440662683)).wrapping_add(w(s, 1274126177));
    finish(h)
}
fn finish(mut h: u32) -> u32 {
    h = (h ^ (h >> 15)).wrapping_mul(2246822519);
    h = (h ^ (h >> 13)).wrapping_mul(3266489917);
    h ^ (h >> 16)
}
fn corner(h: u32, x: f64, y: f64, z: f64) -> f64 {
    let q = finish(h) & 15;
    let u = if q < 8 { x } else { y };
    let v = if q < 4 { y } else if q == 12 || q == 14 { x } else { z };
    (if q & 1 == 1 { -u } else { u }) + (if q & 2 == 2 { -v } else { v })
}
/// Gradient noise of variance 1, repeating after `ny` whole cells in y.
pub fn noise(x: f64, y: f64, z: f64, ny: i64, s: i64) -> f64 {
    let (fx, fy, fz) = (x.floor(), y.floor(), z.floor());
    let (i, mut j, k) = (fx as i64, fy as i64, fz as i64);
    let (x, y, z) = (x - fx, y - fy, z - fz);
    let ease = |t: f64| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (a, b, c) = (ease(x), ease(y), ease(z));
    j = j.rem_euclid(ny);
    let jj = if j + 1 == ny { 0 } else { j + 1 };
    let i0 = (i as u32).wrapping_mul(374761393).wrapping_add((s as u32).wrapping_mul(1274126177));
    let i1 = i0.wrapping_add(374761393);
    let (j0, j1) = ((j as u32).wrapping_mul(668265263), (jj as u32).wrapping_mul(668265263));
    let k0 = (k as u32).wrapping_mul(1440662683);
    let k1 = k0.wrapping_add(1440662683);
    let g = |i: u32, x: f64, k: u32, z: f64| corner(i.wrapping_add(j0).wrapping_add(k), x, y, z) * (1.0 - b) + corner(i.wrapping_add(j1).wrapping_add(k), x, y - 1.0, z) * b;
    let near = g(i0, x, k0, z) * (1.0 - c) + g(i0, x, k1, z - 1.0) * c;
    let far = g(i1, x - 1.0, k0, z) * (1.0 - c) + g(i1, x - 1.0, k1, z - 1.0) * c;
    (near * (1.0 - a) + far * a) * 3.72
}

/// What the pattern is made of. Names and meaning as in `model.py`.
#[derive(Clone, Debug)]
pub struct Pattern {
    pub spin: f64, pub life: f64, pub cells: f64, pub octaves: usize, pub slope: f64, pub warp: f64, pub rise: f64, pub tall: f64,
    pub ridge: f64, pub seed: i64, pub born: f64, pub rough: f64, pub fine: f64, pub lean: f64, pub wide: f64, pub ease: f64, pub large: f64,
}
/// One patch alive at a radius: weight, time since birth (GM/c^3), seed, age in local orbits.
#[derive(Clone, Copy, Default)]
pub struct Patch { pub w: f64, pub age: f64, pub seed: i64, pub turns: f64 }

/// Length of a patch's life in ring band `jj`, GM/c^3.
pub fn life(p: &Pattern, jj: i64) -> f64 { p.life * TP * ((1.5 * jj as f64 * BAND).exp() + p.spin) }
/// Where band `jj`'s clock starts, as a share of a life.
pub fn offset(jj: i64) -> f64 { (hash(jj, 7, 3, 11) & 0xffff) as f64 / 65536.0 }
/// Seed of life number `k` in band `jj`, set `l`. The high word enters only when it is not 0, so short times keep their old seeds.
pub fn patch_seed(p: &Pattern, jj: i64, k: i128, l: i64) -> i64 {
    let hi = (k >> 32) as i64;
    let s = if hi == 0 { 0 } else { hash(hi, hi >> 32, 1, 29) as i64 };
    (hash(jj, (k & 0xffff_ffff) as i64, l, 5 + p.seed + s) & 0xfffff) as i64
}

pub fn patches(lr: f64, t: f64, p: &Pattern) -> ([Patch; 4], usize) {
    let b = lr / BAND; let j = b.floor(); let mut f = b - j; f = f * f * (3.0 - 2.0 * f);
    let om = 1.0 / ((1.5 * lr).exp() + p.spin); let (mut o, mut n) = ([Patch::default(); 4], 0);
    for q in 0..2 {
        let jj = j as i64 + q; let wb = if q == 1 { (0.5 * PI * f).sin() } else { (0.5 * PI * f).cos() };
        if wb < 1e-3 { continue; }
        let len = life(p, jj); let ph = t / len + offset(jj);
        for l in 0..2 {
            let x = ph + 0.5 * l as f64; let k = x.floor(); let x = x - k; let w = wb * (PI * x).sin();
            if w < 1e-3 { continue; }
            o[n] = Patch { w, age: x * len, seed: patch_seed(p, jj, k as i128, l), turns: x * len * om / TP }; n += 1;
        }
    }
    (o, n)
}

fn tame(v: f64) -> f64 { let x = (v / 3.2).powi(2); v / (1.0 + x * x * x).powf(1.0 / 6.0) }

/// Rounded field, ridge field, largest two octaves (mean 0, variance 1 each), and the share of the first's variance too fine to see.
/// `foot`: size of a pixel over r. `zr`: height over r.
pub fn fields(lr: f64, phi: f64, zr: f64, t: f64, p: &Pattern, foot: f64) -> [f64; 4] {
    let (m, n) = patches(lr, t, p); let om = 1.0 / ((1.5 * lr).exp() + p.spin); let b0 = p.large; let sl = p.slope;
    let amp = |e: usize| if e == 0 { b0 } else { 1.0 };
    let ft = (foot * foot + p.ease * p.ease).sqrt(); let both = b0 * b0 + 2f64.powf(-2.0 * sl);
    let (mut tot, mut tof) = (0.0, 0.0);
    for e in 0..p.octaves { let a2 = amp(e).powi(2); tot += a2 * 2f64.powf(-2.0 * sl * e as f64); tof += a2 * 2f64.powf(-2.0 * p.fine * e as f64); }
    let (mut s0, mut s1, mut s2, mut kept, mut full) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for q in &m[..n] {
        let (w, sd) = (q.w, q.seed);
        let born = p.born * (0.7 + 0.6 * ((sd * 7919) & 1023) as f64 / 1023.0);
        let mut y0 = (phi - om * q.age + born * lr) / TP; y0 -= y0.floor();
        let sh = born + TP * 1.5 * q.turns; let st = (p.wide * p.wide + sh * sh).sqrt(); let mut x0 = lr / TP * p.wide;
        let ny = ((p.cells * (0.8 + 0.8 * ((sd * 6271) & 1023) as f64 / 1023.0) + 0.5) as i64).max(3); let nf = ny as f64;
        let z0 = (zr - p.rise * q.turns) * st / (TP * p.tall);
        if p.lean > 0.0 { x0 += p.lean * zr / TP * p.wide * (0.6 + 0.5 * noise(x0 * nf * 1.7 + 41.3, y0 * nf, 7.7, ny, sd + 55)) * if sd & 1 == 1 { 1.0 } else { -1.0 }; }
        let (mut dx, mut dy, mut c, mut f, mut big, mut rough) = (0.0, 0.0, 0.0, 0.0, 0.0, 1.0);
        for e in 0..p.octaves {
            let cell = (ny << e) as f64 * st / TP; let fd = (1.5 - 2.2 * p.ease * cell).clamp(0.0, 1.0);
            full += (w * fd * amp(e)).powi(2) * 2f64.powf(-2.0 * sl * e as f64);
        }
        for e in 0..p.octaves {
            let ne = ny << e; let en = e as f64; let nn = ne as f64; let am = 2f64.powf(-sl * en) * amp(e); let mut fd = 1.0;
            if ft > 0.0 { fd = (1.5 - 2.2 * ft * nn * st / TP).clamp(0.0, 1.0); if fd <= 0.0 { break; } }
            let mut v = noise(x0 * nn + dx * nn + 17.3 * en, y0 * nn + dy * nn, z0 * nn + 5.1 * en, ne, sd + 131 * e as i64);
            if e == 2 { rough = (p.rough * big / both.sqrt() - p.rough * p.rough).exp(); }
            let g = rough * (0.815 - v.abs()) * 1.725; if e >= 2 { v *= rough; }
            c += am * v * fd; f += 2f64.powf(-p.fine * en) * fd * g * amp(e); kept += w * w * am * am * fd * fd;
            if e < 2 { big += am * v * fd; }
            if e < 3 { dx += p.warp * v / nn / st; dy += p.warp * noise(x0 * nn + 91.7, y0 * nn, z0 * nn + 3.3, ne, sd + 977 + e as i64) / nn; }
        }
        s0 += w * c; s1 += w * f; s2 += w * big;
    }
    [tame(s0 / tot.sqrt()), tame(s1 / tof.sqrt()), tame(s2 / both.sqrt()), (1.0 - kept / full.max(1e-12)).max(0.0)]
}

/// Heat is let go in thin sheets, and light leaks out where the column is thin.
pub fn heat(o: &[f64; 4]) -> f64 { 0.55 * o[2] - 0.45 * o[0] + 0.70 * o[1] }
/// The pattern of the density.
pub fn lumps(o: &[f64; 4], ridge: f64) -> f64 { o[0] * (1.0 - ridge).sqrt() - o[1] * ridge.sqrt() }

/// The pattern at `n` places and moments spread evenly over the disc (a fixed sequence, so the same on every machine).
pub fn sample(p: &Pattern, n: usize, f: impl Fn(&[f64; 4]) -> f64) -> Vec<f64> {
    let g = 1.1673039782614187f64; // steps of an even sequence in four dimensions (Roberts 2018)
    let a = [1.0 / g, 1.0 / (g * g), 1.0 / g.powi(3), 1.0 / g.powi(4)];
    (0..n).map(|i| { let u = |k: usize| (0.5 + a[k] * (i + 1) as f64).fract(); f(&fields(1.1 + 3.0 * u(0), TP * u(1), 0.3 * u(2) - 0.15, 1e6 * u(3), p, 0.0)) }).collect()
}
