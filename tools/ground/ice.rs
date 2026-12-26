//! Light thrown by ice crystals in the air, by direction, for a sun at one height: the tracer of cloud/planet-air (phases.py, _ice) with the mix of cloud/planet-effects (py/tables.py, ice). Rays are
//! followed through six-sided prisms: plates that lie flat, plates that wobble, and crystals turned every way. rustc --edition 2021 -O tools/ground/ice.rs -o ice && ./ice 20 src/makers/ground/effects/ice-20.bin
//! Written: 720 heights from straight down, by 720 bearings from the sun's to the one opposite (both sides are alike), each 4 pi p in red, green and blue as nine bits and a shared power of two (rgb9e5).
use std::f64::consts::PI;
struct Rng(u64); impl Rng { fn u(&mut self) -> f64 { self.0 = self.0.wrapping_add(0x9e3779b97f4a7c15); let mut z = self.0; z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9); z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb); ((z ^ (z >> 31)) >> 11) as f64 / (1u64 << 53) as f64 } fn n(&mut self) -> f64 { (-2.0 * (1.0 - self.u()).ln()).sqrt() * (2.0 * PI * self.u()).cos() } }
type V = [f64; 3]; fn dot(a: V, b: V) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] } fn mul(a: V, k: f64) -> V { [a[0] * k, a[1] * k, a[2] * k] } fn add(a: V, b: V) -> V { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] } fn unit(a: V) -> V { mul(a, 1.0 / dot(a, a).sqrt()) } fn cross(a: V, b: V) -> V { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
const NEL: usize = 720; const NAZ: usize = 1440; const NB: usize = 700;
/// One colour: counts by angle, by look direction, and how many crystals were hit.
fn ice(n: usize, index: f64, ratio: f64, plate: bool, el: f64, tilt: f64, seed: u64) -> (Vec<f64>, Vec<f64>, f64) {
    let mut ang = vec![0.0; NB]; let mut sky = vec![0.0; if plate { NEL * NAZ } else { 0 }]; let mut hits = 0.0; let mut r = Rng(seed); let mut p = [[0.0; 3]; 8]; let mut far = [1.0; 8];
    for k in 0..6 { p[k] = [(k as f64 * PI / 3.0).cos(), (k as f64 * PI / 3.0).sin(), 0.0]; } p[6][2] = 1.0; p[7][2] = -1.0; far[6] = ratio; far[7] = ratio; let big = (4.0 / 3.0 + ratio * ratio).sqrt();
    for _ in 0..n {
        let e = el + 0.267f64.to_radians() * (2.0 * r.u() - 1.0) * 0.8; let d0 = [e.cos(), 0.0, -e.sin()];
        let (z, x) = if plate { let z = unit([r.n() * tilt, r.n() * tilt, 1.0]); let f = 2.0 * PI * r.u(); (z, [f.cos(), f.sin(), 0.0]) } else { let c = 2.0 * r.u() - 1.0; let f = 2.0 * PI * r.u(); let s = (1.0 - c * c).sqrt(); ([s * f.cos(), s * f.sin(), c], [r.n(), r.n(), r.n()]) };
        let x = unit(add(x, mul(z, -dot(x, z)))); let y = cross(z, x); let mut d = [dot(d0, x), dot(d0, y), dot(d0, z)];
        let u = unit(cross(d, if d[2].abs() < 0.9 { [0.0, 0.0, 1.0] } else { [1.0, 0.0, 0.0] })); let v = cross(d, u); let q = big * r.u().sqrt(); let f = 2.0 * PI * r.u(); let mut o = add(add(mul(u, q * f.cos()), mul(v, q * f.sin())), mul(d, -3.0 * big));
        let (mut lo, mut hi, mut face) = (-1e9, 1e9, 9usize);
        for k in 0..8 { let den = dot(p[k], d); let num = far[k] - dot(p[k], o); if den.abs() < 1e-12 { if num < 0.0 { hi = -1e9; } continue; } let s = num / den; if den < 0.0 { if s > lo { lo = s; face = k; } } else if s < hi { hi = s; } }
        if lo >= hi || face > 7 { continue; } hits += 1.0; o = add(o, mul(d, lo)); let (mut inside, mut out) = (false, false);
        for _ in 0..20 {
            let nrm = p[face]; let dn = dot(d, nrm); let ci = dn.abs(); let eta = if inside { index } else { 1.0 / index }; let s2 = eta * eta * (1.0 - ci * ci); let (mut re, mut ct) = (1.0, 0.0);
            if s2 < 1.0 { ct = (1.0 - s2).sqrt(); let a = (eta * ci - ct) / (eta * ci + ct); let b = (ci - eta * ct) / (ci + eta * ct); re = 0.5 * (a * a + b * b); }
            let m = mul(nrm, if dn > 0.0 { 1.0 } else { -1.0 }); if r.u() < re { d = add(d, mul(m, -2.0 * ci)); } else { d = add(mul(d, eta), mul(m, ct - eta * ci)); inside = !inside; } d = unit(d); if !inside { out = true; break; }
            let (mut best, mut to) = (1e9, face); for k in 0..8 { let den = dot(p[k], d); if den > 1e-12 { let s = (far[k] - dot(p[k], o)) / den; if s < best && k != face { best = s; to = k; } } } if best > 1e8 { break; } o = add(o, mul(d, best.max(0.0))); face = to;
        }
        if !out { continue; } let w = add(add(mul(x, d[0]), mul(y, d[1])), mul(z, d[2])); let th = dot(w, d0).clamp(-1.0, 1.0).acos(); ang[(((th / PI).sqrt() * NB as f64) as usize).min(NB - 1)] += 1.0;
        if plate { let e = (-w[2]).clamp(-1.0, 1.0).asin(); let a = w[1].atan2(w[0]); sky[(((e / PI + 0.5) * NEL as f64) as usize).min(NEL - 1) * NAZ + (((a / (2.0 * PI) + 0.5) * NAZ as f64) as usize).min(NAZ - 1)] += 1.0; }
    }
    (ang, sky, hits)
}
fn main() {
    let a: Vec<String> = std::env::args().collect(); let deg: f64 = a[1].parse().unwrap(); let el = deg.to_radians(); let less = a.get(3).map_or(1, |x| x.parse::<usize>().unwrap()); let edge = |j: usize| -PI / 2.0 + PI * j as f64 / NEL as f64; let mut all = vec![[0.0f64; 3]; NEL * NAZ];
    // The angle from the sun at each cell's middle.
    let th = |j: usize, i: usize| { let e = 0.5 * (edge(j) + edge(j + 1)); let b = (i as f64 + 0.5) / NAZ as f64 * 2.0 * PI - PI; (e.sin() * el.sin() + e.cos() * el.cos() * b.cos()).clamp(-1.0, 1.0).acos() };
    let done: Vec<(Vec<f64>, Vec<f64>)> = std::thread::scope(|s| { let t: Vec<_> = [0.610f64, 0.550, 0.465].iter().enumerate().map(|(i, l)| s.spawn(move || { let m = 1.3031 + 0.00257 / (l * l); let mut sky = vec![0.0; NEL * NAZ];
        for (k, (tilt, share, n)) in [(1.2f64, 0.30, 9_000_000), (4.0, 0.15, 5_000_000)].into_iter().enumerate() { let (_, s, h) = ice(n / less, m, 0.18, true, el, tilt.to_radians(), 77 + 1000 * i as u64 + k as u64); for j in 0..NEL { let om = (edge(j + 1).sin() - edge(j).sin()) * 2.0 * PI / NAZ as f64; for b in 0..NAZ { sky[j * NAZ + b] += share * 0.5 * (s[j * NAZ + b] + s[j * NAZ + NAZ - 1 - b]) / h * 4.0 * PI / om; } } }
        let mut any = vec![0.0; NB]; for (k, ratio) in [0.5f64, 1.6].into_iter().enumerate() { let (a, _, h) = ice(5_000_000 / less, m, ratio, false, 0.0, 0.0, 99 + 1000 * i as u64 + k as u64); for b in 0..NB { any[b] += a[b] / h; } }
        let e = |b: usize| PI * (b as f64 / NB as f64).powi(2); for b in 0..NB { any[b] *= 0.5 * 4.0 * PI / (2.0 * PI * (e(b).cos() - e(b + 1).cos())); } (sky, any) })).collect(); t.into_iter().map(|t| t.join().unwrap()).collect() });
    let mid = |b: usize| 0.5 * PI * ((b as f64 / NB as f64).powi(2) + ((b + 1) as f64 / NB as f64).powi(2));
    for (c, (sky, any)) in done.iter().enumerate() { for j in 0..NEL { for i in 0..NAZ { let t = th(j, i); let mut b = ((t / PI).sqrt() * NB as f64) as usize; while b > 0 && mid(b.min(NB - 1)) > t { b -= 1; } let b = b.min(NB - 2); let f = ((t - mid(b)) / (mid(b + 1) - mid(b))).clamp(0.0, 1.0); all[j * NAZ + i][c] = sky[j * NAZ + i] + 0.55 * (any[b] * (1.0 - f) + any[b + 1] * f); } } }
    // Close to the sun the straight way through belongs to the disc itself.
    let (mut sum, mut n) = ([0.0; 3], 0.0); for j in 0..NEL { for i in 0..NAZ { let t = th(j, i).to_degrees(); if t > 1.0 && t < 1.6 { for c in 0..3 { sum[c] += all[j * NAZ + i][c]; } n += 1.0; } } } for j in 0..NEL { for i in 0..NAZ { if th(j, i).to_degrees() < 1.0 { all[j * NAZ + i] = sum.map(|x| x / n); } } }
    let at = |az: f64, e: f64| { let j = ((e / 180.0 + 0.5) * NEL as f64) as usize; let i = ((az / 360.0 + 0.5) * NAZ as f64) as usize; [0, 1, 2].map(|c| ((i - 2..i + 3).map(|i| all[j * NAZ + i][c]).sum::<f64>() / 5.0 * 10.0).round() / 10.0) }; println!("ice {deg}: side sun {:?}, over the sun at 22 degrees {:?}, at 12 {:?}", at(23.2, deg), at(0.0, deg + 22.0), at(0.0, deg + 12.0));
    // Half the light goes through the crystal, half bends round it into a lobe narrower than the glare of the disc.
    let mut out = Vec::with_capacity(NEL * NAZ * 2); for j in 0..NEL { for i in NAZ / 2..NAZ { let v = all[j * NAZ + i].map(|x| 0.5 * x); let top = v[0].max(v[1]).max(v[2]).max(1e-9); let e = (top.log2().floor() as i32 + 1).clamp(-15, 16); let k = 2f64.powi(9 - e); let q = v.map(|x| ((x * k).round() as u32).min(511)); out.extend_from_slice(&(q[0] | q[1] << 9 | q[2] << 18 | ((e + 15) as u32) << 27).to_le_bytes()); } } std::fs::write(&a[2], out).unwrap();
}
