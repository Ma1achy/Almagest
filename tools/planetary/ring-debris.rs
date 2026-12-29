//! Debris from breakups, each piece on its own free orbit, closed form in time: `rings_debris` of cloud/rings-ice-2 (swarm/wide.rs), its orbits word for word. Here the pieces fall into a
//! map by radius and angle about the planet's axis and not into a picture: depth of stones, of dust, sum of heights, of their squares, and glow of fresh impacts. With LINE, an angle in
//! the equator, they fall into one about that line, on which they were all made: along it, by the log of the distance from it, and round it; then stones, dust and glow by volume.
//! ring-debris SRC N T J2 AREA DAMP SEED NR NPHI R0 R1 OUT [LINE]     SRC: rows of 14 numbers as text. OUT: NR x NPHI x 5 floats of 32 bits, by angle and then radius.
use std::f64::consts::PI; type D = [f64; 3];
fn mix(mut z: u64) -> u64 { z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9); z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb); z ^ (z >> 31) }
struct Rng(u64);
impl Rng {
    fn u(&mut self) -> f64 { self.0 = self.0.wrapping_add(0x9e3779b97f4a7c15); (mix(self.0) >> 11) as f64 * (1.0 / 9007199254740992.0) }
    fn g(&mut self) -> f64 { let a = (1.0 - self.u()).ln(); (-2.0 * a).sqrt() * (2.0 * PI * self.u()).cos() }
}
fn dot(a: &D, b: &D) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn cross(a: &D, b: &D) -> D { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
/// Places along the line: close together where the rings cross; distances from it, in even ratios; angles. As in body/ring-debris.wgsl.
const LN: usize = 90; const LD: usize = 56; const LA: usize = 112; const LX: [f64; 4] = [0.0, 1.4, 2.3, 5.0]; const LK: [f64; 4] = [0.0, 9.0, 32.0, 44.5]; const LR: f64 = 0.006; const LG: f64 = 0.1225;
fn along(u: f64) -> f64 { let x = u.abs(); let k = if x < LX[1] { 0 } else if x < LX[2] { 1 } else { 2 }; 44.5 + u.signum() * (LK[k] + (x - LX[k]) / (LX[k + 1] - LX[k]) * (LK[k + 1] - LK[k])) }
fn place(i: f64) -> f64 { let x = (i - 44.5).abs(); let k = if x < LK[1] { 0 } else if x < LK[2] { 1 } else { 2 }; (i - 44.5).signum() * (LX[k] + (x - LK[k]) / (LK[k + 1] - LK[k]) * (LX[k + 1] - LX[k])) }
fn main() {
    let v: Vec<String> = std::env::args().collect(); let f = |i: usize| v[i].parse::<f64>().unwrap(); let s: Vec<f64> = std::fs::read_to_string(&v[1]).unwrap().split_whitespace().map(|x| x.parse().unwrap()).collect();
    let (n, t, j2, area, damp, seed, nr, na, r0, r1) = (f(2) as i64, f(3), f(4), f(5), f(6), f(7) as i64, f(8) as usize, f(9) as usize, f(10), f(11)); let ns = s.len() / 14; let nt = 4usize; let per = n as usize / nt / ns; let s = &s; let line = v.get(13).map(|x| x.parse::<f64>().unwrap());
    let parts: Vec<Vec<f64>> = std::thread::scope(|h| (0..nt).map(|q| h.spawn(move || { let mut b = vec![0f64; if line.is_some() { LN * LD * LA * 3 } else { nr * na * 5 }];
        for si in 0..ns { let z = &s[si * 14..si * 14 + 14]; let cnt = (per as f64 * z[7] * ns as f64) as usize; for i in 0..cnt {
            let mut g = Rng(mix((i as u64) << 8 ^ (q as u64) << 3 ^ si as u64 ^ (seed as u64) << 50)); let t0 = z[9] + (z[10] - z[9]) * g.u(); let te = t - t0; if te <= 0.0 { continue; } let sp = z[6] * (0.25 + 1.1 * (1.0 - g.u()).powf(-0.45).min(6.0) * 0.5); let k = g.u() < z[12]; let sp = if k { sp * 1.8 } else { sp }; let x = [z[0] + z[8] * g.g(), z[1] + z[8] * g.g(), z[2] + z[8] * g.g()]; let vv = [z[3] + sp * g.g(), z[4] + sp * g.g(), z[5] + sp * g.g()];
            // elements
            let rr = dot(&x, &x).sqrt(); let v2 = dot(&vv, &vv); let a = 1.0 / (2.0 / rr - v2); if a <= 0.0 { continue; } let hv = cross(&x, &vv); let hh = dot(&hv, &hv).sqrt(); let rv = dot(&x, &vv); let ev = [(v2 - 1.0 / rr) * x[0] - rv * vv[0], (v2 - 1.0 / rr) * x[1] - rv * vv[1], (v2 - 1.0 / rr) * x[2] - rv * vv[2]]; let ec0 = dot(&ev, &ev).sqrt(); let low = a * (1.0 - ec0) < 1.0;
            let hn = [hv[0] / hh, hv[1] / hh, hv[2] / hh]; let inc = hn[2].clamp(-1.0, 1.0).acos(); let om = hn[0].atan2(-hn[1]); let nn = [om.cos(), om.sin(), 0.0]; let mm = cross(&hn, &nn); let w0 = dot(&ev, &mm).atan2(dot(&ev, &nn)); let ea = (rv / a.sqrt()).atan2(1.0 - rr / a); let m0 = ea - ec0 * ea.sin(); let m = a.powf(-1.5);
            // the bulge turns node and long axis; bumps round the orbit and settle it into the common plane
            let p = a * (1.0 - ec0 * ec0); let kj = 1.5 * j2 * m / (p * p); let om = om - kj * inc.cos() * te; let w0 = w0 + kj * (2.0 - 2.5 * inc.sin().powi(2)) * te; let dm = (-damp * te * if k { 0.25 } else { 1.0 }).exp(); let ec = ec0 * dm; let inc = if inc < PI / 2.0 { inc * dm } else { PI - (PI - inc) * dm };
            let ma = m0 + m * te; if low && ((ma / (2.0 * PI)).floor() != (m0 / (2.0 * PI)).floor()) { continue; }      // it has met the planet
             let mut ee = ma; for _ in 0..6 { ee -= (ee - ec * ee.sin() - ma) / (1.0 - ec * ee.cos()); } let (px, py) = (a * (ee.cos() - ec), a * (1.0 - ec * ec).sqrt() * ee.sin()); let (cw, sw, co, so, ci, si_) = (w0.cos(), w0.sin(), om.cos(), om.sin(), inc.cos(), inc.sin()); let (x1, y1) = (cw * px - sw * py, sw * px + cw * py); let pt = [co * x1 - so * ci * y1, so * x1 + co * ci * y1, si_ * y1];

            if let Some(at) = line { let hot = if z[13] > 0.0 && te < z[13] { 1.0 - te / z[13] } else { 0.0 }; let (cx, sx) = (at.cos(), at.sin()); let (u, y, h) = (pt[0] * cx + pt[1] * sx, pt[1] * cx - pt[0] * sx, pt[2]); if u.abs() > LX[3] { continue; } let d = (y * y + h * h).sqrt(); let (a, b_, c) = (along(u), ((d / LR).ln() / LG).max(0.0), (h.atan2(y) / (2.0 * PI)).rem_euclid(1.0) * LA as f64 - 0.5);
                if b_ >= (LD - 1) as f64 || a < 0.0 || a >= (LN - 1) as f64 { continue; } let (i, j, l) = (a as usize, b_ as usize, c.floor()); let (fa, fb, fc) = (a - i as f64, b_ - j as f64, c - l); for q in 0..8usize { let (qa, qb, qc) = (q & 1, q >> 1 & 1, q >> 2); let w = (if qa == 1 { fa } else { 1.0 - fa }) * (if qb == 1 { fb } else { 1.0 - fb }) * (if qc == 1 { fc } else { 1.0 - fc }); let o = ((((l as i64 + qc as i64).rem_euclid(LA as i64)) as usize * LN + i + qa) * LD + j + qb) * 3; b[o + if k { 1 } else { 0 }] += w; b[o + 2] += w * hot * hot; }
                continue; }
            let r = (pt[0] * pt[0] + pt[1] * pt[1]).sqrt(); let x = (r - r0) / (r1 - r0) * nr as f64 - 0.5; let y = (pt[1].atan2(pt[0]) / (2.0 * PI)).rem_euclid(1.0) * na as f64 - 0.5; if x < 0.0 || x >= (nr - 1) as f64 { continue; }
            let hot = if z[13] > 0.0 && te < z[13] { 1.0 - te / z[13] } else { 0.0 }; let (i, j) = (x as usize, y.floor()); let (gx, gy) = (x - i as f64, y - j); for (a, b_, w) in [(0, 0, (1.0 - gx) * (1.0 - gy)), (1, 0, gx * (1.0 - gy)), (0, 1, (1.0 - gx) * gy), (1, 1, gx * gy)] { let c = (((j as i64 + b_).rem_euclid(na as i64)) as usize * nr + i + a) * 5; b[c + if k { 1 } else { 0 }] += w; b[c + 2] += w * pt[2]; b[c + 3] += w * pt[2] * pt[2]; b[c + 4] += w * hot * hot; }
        } } b })).collect::<Vec<_>>().into_iter().map(|h| h.join().unwrap()).collect());
    if line.is_some() {
        let mut o: Vec<u8> = Vec::new(); for l in 0..LA { for i in 0..LN { let dx = 0.5 * (place((i + 1).min(LN - 1) as f64) - place(i.max(1) as f64 - 1.0)) * if i == 0 || i == LN - 1 { 2.0 } else { 1.0 }; for j in 0..LD { let e = |k: f64| LR * (LG * k).exp(); let lo = if j == 0 { 0.0 } else { e(j as f64 - 0.5) }; let vol = 0.5 * (e(j as f64 + 0.5).powi(2) - lo * lo) * 2.0 * PI / LA as f64 * dx; for c in 0..3 { let x: f64 = parts.iter().map(|p| p[((l * LN + i) * LD + j) * 3 + c]).sum(); o.extend(((x * area / n as f64 / vol) as f32).to_le_bytes()); } } } }
        std::fs::write(&v[12], o).unwrap(); return;
    }
    let mut o: Vec<u8> = Vec::with_capacity(nr * na * 20); let dr = (r1 - r0) / nr as f64;
    for j in 0..na { for i in 0..nr { let r = r0 + (i as f64 + 0.5) * dr; let cell = r * dr * 2.0 * PI / na as f64; for c in 0..5 { let x: f64 = parts.iter().map(|p| p[(j * nr + i) * 5 + c]).sum(); o.extend(((x * area / n as f64 / cell) as f32).to_le_bytes()); } } }
    std::fs::write(&v[12], o).unwrap();
}
