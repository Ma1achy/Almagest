//! Ovals of whole planets, placed by following the body's own field lines (cloud/planet-aurora: field.py, globe.py, worlds.py). Body axes, lengths in radii, z the axis of its spin; fields in nanotesla.
use crate::foot::{back, gn, lay, storm_arcs, substorm, Lay, Phase};
type V = [f64; 3];
fn dot(a: V, b: V) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn cross(a: V, b: V) -> V { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn len(a: V) -> f64 { dot(a, a).sqrt() }
fn unit(a: V) -> V { let l = len(a); [a[0] / l, a[1] / l, a[2] / l] }
const PI: f64 = std::f64::consts::PI;
/// A field by its Gauss coefficients at the surface, and dipoles buried in a crust: place 3, moment 3.
pub struct Field { n: usize, g: [[f64; 5]; 5], h: [[f64; 5]; 5], crust: Vec<[f64; 6]> }
// source: IGRF-13, JRM09 (degree 3), Voyager (Uranus)
const EARTH: &[(usize, usize, f64, f64)] = &[(1, 0, -29376.2, 0.0), (1, 1, -1413.8, 4523.0), (2, 0, -2554.5, 0.0), (2, 1, 2947.2, -3142.5), (2, 2, 1666.2, -846.6), (3, 0, 1374.2, 0.0), (3, 1, -2410.6, -52.0), (3, 2, 1251.5, 236.4), (3, 3, 465.5, -541.1), (4, 0, 897.0, 0.0), (4, 1, 801.8, 281.3), (4, 2, 56.6, -126.0), (4, 3, -283.4, 217.4), (4, 4, 22.5, -374.5)];
const JUPITER: &[(usize, usize, f64, f64)] = &[(1, 0, 410244.7, 0.0), (1, 1, -71498.3, 21330.5), (2, 0, 11670.4, 0.0), (2, 1, -56835.8, -42027.3), (2, 2, 48689.5, 19353.2), (3, 0, 4018.6, 0.0), (3, 1, -37791.1, -32957.3), (3, 2, 15926.3, 42084.5), (3, 3, -2710.5, -27544.2)];
const URANUS: &[(usize, usize, f64, f64)] = &[(1, 0, 11893.0, 0.0), (1, 1, 11579.0, -15684.0), (2, 0, -6030.0, 0.0), (2, 1, -12587.0, 6116.0), (2, 2, 196.0, 4759.0), (3, 0, 2705.0, 0.0), (3, 1, 1188.0, -7095.0), (3, 2, -4808.0, -1616.0), (3, 3, -2412.0, -2608.0)];
impl Field {
    fn of(rows: &[(usize, usize, f64, f64)]) -> Field { let mut f = Field { n: 4, g: [[0.0; 5]; 5], h: [[0.0; 5]; 5], crust: vec![] }; for &(n, m, a, b) in rows { f.g[n][m] = a; f.h[n][m] = b; } f }
    // source: cloud/planet-aurora field.py (crust, seed 4)
    fn dead() -> Field {
        let mut field = Field::of(&[]);
        field.n = 1;
        field.crust = include_str!("../../crust.txt").lines().map(|row| {
            let mut words = row.split_whitespace();
            let dipole = std::array::from_fn(|_| {
                let word = words.next().expect("each embedded dipole gives a position and a moment");
                word.parse().expect("the crust generator prints floating-point coordinates")
            });
            assert!(words.next().is_none(), "each dipole has two three-dimensional vectors");
            dipole
        }).collect();
        field
    }
    pub fn dipole(&self) -> V { [self.g[1][1], self.h[1][1], self.g[1][0]] }
    pub fn offset(&self) -> V { let (g, h) = (&self.g, &self.h); let (g0, g1, h1) = (g[1][0], g[1][1], h[1][1]); let b2 = g0 * g0 + g1 * g1 + h1 * h1; if b2 == 0.0 { return [0.0; 3]; } let s3 = 3f64.sqrt(); let l0 = 2.0 * g0 * g[2][0] + s3 * (g1 * g[2][1] + h1 * h[2][1]); let l1 = -g1 * g[2][0] + s3 * (g0 * g[2][1] + g1 * g[2][2] + h1 * h[2][2]); let l2 = -h1 * g[2][0] + s3 * (g0 * h[2][1] - h1 * g[2][2] + g1 * h[2][2]); let e = (l0 * g0 + l1 * g1 + l2 * h1) / (4.0 * b2); [(l1 - g1 * e) / (3.0 * b2), (l2 - h1 * e) / (3.0 * b2), (l0 - g0 * e) / (3.0 * b2)] }
    fn at(&self, [x, y, z]: V) -> V { let n_ = self.n; let ir2 = 1.0 / (x * x + y * y + z * z); let mut b = [0.0; 3]; let mut v = [[0f64; 7]; 7]; let mut w = [[0f64; 7]; 7]; v[0][0] = ir2.sqrt();
        for m in 0..n_ + 2 { let mf = m as f64; if m > 0 { let k = (2.0 * mf - 1.0) * ir2; v[m][m] = k * (x * v[m - 1][m - 1] - y * w[m - 1][m - 1]); w[m][m] = k * (x * w[m - 1][m - 1] + y * v[m - 1][m - 1]); } for n in m + 1..n_ + 2 { let nf = n as f64; let a = (2.0 * nf - 1.0) * z * ir2; v[n][m] = a * v[n - 1][m]; w[n][m] = a * w[n - 1][m]; if n > m + 1 { let q = (nf + mf - 1.0) * ir2; v[n][m] -= q * v[n - 2][m]; w[n][m] -= q * w[n - 2][m]; } v[n][m] /= nf - mf; w[n][m] /= nf - mf; } }
        for n in 1..=n_ { for m in 0..=n { let (mut g, mut h) = (self.g[n][m], self.h[n][m]); if g == 0.0 && h == 0.0 { continue; } if m > 0 { let mut s = 2.0; for k in n - m + 1..=n + m { s /= k as f64; } let s = s.sqrt(); g *= s; h *= s; }
            if m == 0 { b[0] += g * v[n + 1][1]; b[1] += g * w[n + 1][1]; } else { let f = ((n - m + 2) * (n - m + 1)) as f64; b[0] += 0.5 * (g * v[n + 1][m + 1] + h * w[n + 1][m + 1] - f * (g * v[n + 1][m - 1] + h * w[n + 1][m - 1])); b[1] += 0.5 * (g * w[n + 1][m + 1] - h * v[n + 1][m + 1] + f * (g * w[n + 1][m - 1] - h * v[n + 1][m - 1])); } b[2] += (n - m + 1) as f64 * (g * v[n + 1][m] + h * w[n + 1][m]); } }
        for c in &self.crust { let p = [x - c[0], y - c[1], z - c[2]]; let q = dot(p, p); let iq = 1.0 / q; let i5 = iq * iq * iq.sqrt(); let d = 3.0 * (p[0] * c[3] + p[1] * c[4] + p[2] * c[5]); for k in 0..3 { b[k] += (d * p[k] - c[3 + k] * q) * i5; } } b }
    fn trace(&self, mut p: V, sgn: f64, stop: f64, rmax: f64, eps: f64, most: usize) -> (V, f64) { let mut top = 0f64; let more = if self.crust.is_empty() { 0.85 } else { 0.0 }; for k in 0..most { let r = len(p); top = top.max(r); if (r < stop && k > 2) || r > rmax { break; } let s = sgn * eps * r * (0.15 + 3.0 * (r - stop) / r + more).min(1.0); let b = self.at(p); let q = s / (len(b) + 1e-30); let m = [p[0] + 0.5 * q * b[0], p[1] + 0.5 * q * b[1], p[2] + 0.5 * q * b[2]]; let b = self.at(m); let q = s / (len(b) + 1e-30); for i in 0..3 { p[i] += q * b[i]; } } (p, top) }
    fn reach(&self, p: V, stop: f64, rmax: f64, eps: f64, most: usize) -> f64 { let s = if dot(self.at(p), p) > 0.0 { 1.0 } else { -1.0 }; self.trace(p, s, stop, rmax, eps, most).1 }
}
fn way(n: usize, j: usize, i: usize) -> V { let a = PI / 2.0 - (j as f64 + 0.5) / n as f64 * PI; let o = (i as f64 + 0.5) / (2 * n) as f64 * 2.0 * PI; [a.cos() * o.cos(), a.cos() * o.sin(), a.sin()] }
fn net(n: usize, f: impl Fn(V) -> f64) -> Vec<f64> { (0..2 * n * n).map(|q| f(way(n, q / (2 * n), q % (2 * n)))).collect() }
fn read(a: &[f64], n: usize, p: V) -> f64 { let m = 2 * n; let lon = p[1].atan2(p[0]).rem_euclid(2.0 * PI); let x = lon / (2.0 * PI) * m as f64 - 0.5; let y = ((PI / 2.0 - p[2].asin()) / PI * n as f64 - 0.5).max(0.0).min(n as f64 - 1.001); let i = x.floor(); let j = y as usize; let (u, v) = (x - i, y - j as f64); let i0 = (i as i64).rem_euclid(m as i64) as usize; let i1 = (i0 + 1) % m; (a[j * m + i0] * (1.0 - u) + a[j * m + i1] * u) * (1.0 - v) + (a[(j + 1) * m + i0] * (1.0 - u) + a[(j + 1) * m + i1] * u) * v }
/// How far out each foot point's line goes, as the angle whose sine is one over the root of that, degrees; 0: for ever.
fn invariant(f: &Field, h0: f64) -> Vec<f64> { net(180, |p| { let k = 1.0 + h0; let r = f.reach([p[0] * k, p[1] * k, p[2] * k], 1.0 + 0.9 * h0, 80.0, 0.05, 900) / k; r.max(1.0).powf(-0.5).asin().to_degrees() }) }
/// An oval: the field, radius in km, way to the star, storm clock, seed, height of the feet; where it lies and how wide it is, degrees; flux, energy, seconds, its share at noon, how broad its arcs are.
struct Oval { r: f64, star: V, storm: Phase, seed: u64, colat: f64, width: f64, flux: f64, energy: f64, t: f64, noon: f64, broad: f64 }
pub const N: usize = 1500;
pub const OWN: usize = 750;
pub struct Map { pub n: usize, pub v: Vec<[f64; 2]> }
fn many(a: f64, b: f64, s: i64) -> f64 { gn(a, b, s) + 0.5 * gn(2.3 * a, 2.3 * b, s + 1) + 0.3 * gn(6.0 * a, 6.0 * b, s + 2) }
/// Flux, mW/m2, and log2 of keV over the ball; and for each point its hour angle from midnight and `invariant`.
fn oval(f: &Field, inv: &[f64], o: &Oval) -> (Map, Vec<[f64; 2]>) { ring(f, inv, o, N) }
fn ring(f: &Field, inv: &[f64], o: &Oval, rows: usize) -> (Map, Vec<[f64; 2]>) { let d = f.dipole(); let ax = unit(d); let off = f.offset(); let star = o.star; let s = dot(star, ax); let tail = unit([ax[0] * s - star[0], ax[1] * s - star[1], ax[2] * s - star[2]]); let e2 = cross(ax, tail); let turn = PI / 180.0;
    let at: Vec<(f64, f64, f64)> = (0..2 * rows * rows).map(|q| { let p = way(rows, q / (2 * rows), q % (2 * rows)); let v = read(inv, 180, p); let c = unit([p[0] - off[0], p[1] - off[1], p[2] - off[2]]); (dot(c, e2).atan2(dot(c, tail)), v, dot(c, ax)) }).collect(); let mut out = vec![[0f64; 2]; 2 * rows * rows];
    for side in [1.0, -1.0] { let round = 2.0 * PI * (o.colat * turn).sin() * o.r; let dx = (round / 9000.0).max(1.5); let nx = (round / dx) as usize; let h = o.width * o.r * turn; let ny = (3.2 * h / dx) as usize; let m = Lay { nx, ny, x0: -(nx as f64) * dx / 2.0, y0: -1.3 * h, dx }; let k = h / 330.0;
        let mut a = storm_arcs(&o.storm, o.seed + if side < 0.0 { 50 } else { 0 }, 0.0, 4); for (i, a) in a.iter_mut().enumerate() { a[0] *= k; a[1] *= k.max(0.6) * o.broad; a[5] *= k; a[4] *= k; a[12] = 0.16 * h * (0.7 + 0.6 * i as f64 / 3.0); a[13] = 0.15 * nx as f64 * dx / 2.0 * [1.0, 0.8, 0.6, 0.5][i]; a[7] *= 0.5; if i > 0 { a[2] *= 0.7; } a[1] *= [1.6, 1.1, 1.8, 1.2][i]; }
        let mut map = vec![[0f32; 4]; nx * ny]; for a in &a { let p = back(&m, a, o.t); lay(&mut map, &p, &m, a, o.t, 0); } let g: Vec<f64> = map.iter().map(|c| (c[0] + c[2]) as f64).collect();
        for (q, (mlt, v, up)) in at.iter().enumerate() { let own = if *up > 0.0 { 1.0 } else if *up < 0.0 { -1.0 } else { 0.0 }; if own != side { continue; } let y = (v - o.colat) * -PI / 180.0 * o.r / (0.45 + 0.55 * (mlt / 2.0).cos().powi(2)); let x = mlt * (o.colat * turn).sin() * o.r; let night = o.noon + (1.0 - o.noon) * (0.5 + 0.5 * (mlt - 0.15).cos()).powf(1.3); let (fx, fy) = ((x - m.x0) / dx, (y - m.y0) / dx);
            if fx > 0.0 && fx < nx as f64 - 1.01 && fy > 0.0 && fy < ny as f64 - 1.01 { let (i, j) = (fx as usize, fy as usize); let (u, w) = (fx - i as f64, fy - j as f64); out[q][0] += ((g[j * nx + i] * (1.0 - u) + g[j * nx + i + 1] * u) * (1.0 - w) + (g[(j + 1) * nx + i] * (1.0 - u) + g[(j + 1) * nx + i + 1] * u) * w) * night * o.flux / 30.0; }
            out[q][0] += (-(y / (0.55 * h)).powi(2)).exp() * night * o.flux * 0.075 * (1.0 + 0.6 * many(mlt * 2.2 + 7.0, y / (0.5 * h), o.seed as i64 + 9)); } }
    for v in out.iter_mut() { v[1] = o.energy.log2() + 0.25 * (v[0] / o.flux).max(0.15).log2(); } (Map { n: rows, v: out }, at.iter().map(|a| [a.0, a.1]).collect()) }
fn feet(f: &Field, r: f64, lon: f64, h0: f64, tail: usize) -> [Vec<V>; 2] { let mut out = [vec![], vec![]]; /* source: worlds.py */ for k in 0..5 * tail / 2 { let l = lon + (0.4 * k as f64).to_radians(); let p = [r * l.cos(), r * l.sin(), 0.0]; for s in [1.0, -1.0] { let q = unit(f.trace(p, s, 1.0 + h0, 60.0, 0.01, 4000).0); out[if q[2] > 0.0 { 0 } else { 1 }].push(q); } } out }
fn noise(p: V, f: f64, s: i64) -> f64 { let [mut x, y, z] = [p[0] * f, p[1] * f, p[2] * f]; x += 0.8 * gn(y * 0.5, z * 0.5, s + 9); gn(x + 3.1, y + 0.6 * z, s) + 0.5 * gn(2.1 * x + 0.7 * z, 2.1 * y, s + 1) + 0.28 * gn(4.3 * x, 4.3 * y + 3.0 * z, s + 2) }
// source: cloud/planet-aurora worlds.py
pub fn world(which: usize, star: V) -> (Map, V, V) { let done = |f: &Field, m: Map| { let d = f.dipole(); let ax = if len(d) > 0.0 { unit(d) } else { [0.0; 3] }; (m, ax, f.offset()) };
    match which {
        0 => { let f = Field::of(EARTH); let m = oval(&f, &invariant(&f, 0.017), &Oval { r: 6371.0, star, storm: substorm(1500.0), seed: 7, colat: OVALS[0].0, width: OVALS[0].1, flux: 70.0, energy: 10.0, t: 1500.0, noon: 0.12, broad: 1.0 }).0; done(&f, m) }
        1 => { let f = Field::of(EARTH); let mut m = oval(&f, &invariant(&f, 0.017), &Oval { r: 6371.0, star, storm: substorm(900.0), seed: 12, colat: OVALS[1].0, width: 9.0, flux: 900.0, energy: 9.0, t: 900.0, noon: 0.35, broad: 1.3 }).0; for v in m.v.iter_mut() { v[0] += 2.0; } done(&f, m) }
        2 => { let f = Field::of(JUPITER); let (mut m, at) = oval(&f, &invariant(&f, 0.004), &Oval { r: 71492.0, star, storm: substorm(700.0), seed: 3, colat: 15.8, width: 3.2, flux: 130.0, energy: 25.0, t: 700.0, noon: 0.55, broad: 1.7 }); let moons: Vec<(f64, [Vec<V>; 2], bool)> = [(5.90, 140.0, 1.0), (9.40, 200.0, 0.14), (14.97, 160.0, 0.24)].iter().map(|&(r, l, w): &(f64, f64, f64)| (w, feet(&f, r, l.to_radians(), 0.004, if r < 6.0 { 110 } else { 12 }), r < 6.0)).collect();
            for (q, v) in m.v.iter_mut().enumerate() { let p = way(N, q / (2 * N), q % (2 * N)); let deg = at[q][1];
                if deg < 26.0 { let n1 = noise(p, 11.0, 4); let n2 = noise([p[0] + 0.035 * n1, p[1] + 0.035 * n1, p[2] + 0.035 * n1], 24.0, 14); let fil = ((-(n2 / 0.13).powi(2)).exp() * (0.35 + 1.1 * n1).max(0.0).min(1.6) + 0.18 * (0.6 + n1).max(0.0).min(2.0)) * (0.5 + 0.9 * noise(p, 5.0, 24)).max(0.05).min(2.0); for (c, w, f) in [(11.5, 1.8, 15.0), (8.0, 2.8, 11.0)] { v[0] += f * (-((deg - c) / w).powi(2)).exp() * fil; } }
                for (power, sides, io) in &moons { let c = &sides[if p[2] > 0.0 { 0 } else { 1 }]; if c.is_empty() || dot(p, c[0]).max(dot(p, c[c.len() / 2])).max(dot(p, c[c.len() - 1])) < 0.6 { continue; } let spot = |i: usize, w: f64, km: f64| w * (-(dot(p, c[i]).min(1.0).max(-1.0).acos() * 71492.0 / km).powi(2)).exp(); v[0] += spot(0, 260.0 * power, 520.0); if *io { v[0] += spot(12, 75.0, 330.0) + spot(24, 40.0, 330.0); } let q = 2.0 / (700.0f64 / 71492.0).powi(2); let mut far = 0f64; for k in (0..c.len()).step_by(2) { far = far.max((-q * (1.0 - dot(p, c[k])) - k as f64 * 0.4 / 38.0).exp()); } v[0] += far * 34.0 * power; } } done(&f, m) }
        3 => { let f = Field::of(URANUS); let m = oval(&f, &invariant(&f, 0.03), &Oval { r: 25559.0, star, storm: substorm(500.0), seed: 9, colat: 15.0, width: 3.4, flux: 60.0, energy: 8.0, t: 500.0, noon: 0.5, broad: 2.0 }).0; done(&f, m) }
        _ => { let f = Field::dead(); let lift = |p: V| [p[0] * 1.038, p[1] * 1.038, p[2] * 1.038]; let b: Vec<V> = (0..2 * 180 * 180).map(|q| f.at(lift(way(180, q / 360, q % 360)))).collect(); let steep: Vec<f64> = b.iter().enumerate().map(|(q, b)| dot(*b, way(180, q / 360, q % 360)).abs() / len(*b)).collect(); let far = net(180, |p| ((f.reach(lift(p), 1.03, 4.0, 0.03, 400).ln() - 1.14f64.ln()) / 0.2).max(0.0).min(1.0)); let strong: Vec<f64> = b.iter().map(|b| (len(*b) / 60.0 - 0.3).max(0.0).min(1.0)).collect(); let n = 1400;
            let v = (0..2 * n * n).map(|q| { let p = way(n, q / (2 * n), q % (2 * n)); let night = (0.25 - dot(p, star)).max(0.0).min(1.0).sqrt(); let f = ((read(&steep, 180, p) - 0.80) / 0.15).max(0.0).min(1.0) * read(&far, 180, p) * read(&strong, 180, p) * night * (0.5 + 1.3 * noise(p, 9.0, 3)).max(0.0).min(2.0) * (1.0 + 0.5 * noise(p, 40.0, 8)); [f.max(0.0) * 24.0 + 0.025, 1.0] }).collect(); done(&f, Map { n, v }) }
    } }
/// Any world: its size, km, the height of the feet in radii, then what `Oval` needs and the field's coefficients g and h of degrees 1 to 3.
pub fn own(star: V, v: &[f64]) -> (Map, V, V) { let mut rows = vec![]; let mut k = 0; for n in 1..4 { for m in 0..n + 1 { rows.push((n, m, v[11 + 2 * k], v[12 + 2 * k])); k += 1; } } let f = Field::of(&rows); let m = ring(&f, &invariant(&f, v[1]), &Oval { r: v[0], star, storm: substorm(v[8]), seed: v[2] as u64, colat: v[3], width: v[4], flux: v[5], energy: v[6], t: v[8], noon: v[7], broad: v[9] }, OWN).0; (m, unit(f.dipole()), f.offset()) }
// source: wind.py (magnetopause, storm_index, oval); deg
const OVALS: [(f64, f64); 2] = [(27.63278597082828, 7.88), (45.26031070457354, 9.0)];
