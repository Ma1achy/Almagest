//! Where the water of the climate goes: down the finer land to the sea, into lakes, or into closed basins that end as salt.
//! Run-off is handed from each climate cell to the land inside it so that not a drop is made or lost; closed lakes grow until they evaporate what reaches them.
use crate::{climate::*, grid::*, m::*};
use std::{cmp::Ordering, collections::BinaryHeap};
#[derive(PartialEq)] struct At(f32, u32); impl Eq for At {} impl Ord for At { fn cmp(&self, o: &Self) -> Ordering { o.0.partial_cmp(&self.0).unwrap().then(o.1.cmp(&self.1)) } } impl PartialOrd for At { fn partial_cmp(&self, o: &Self) -> Option<Ordering> { Some(self.cmp(o)) } }
#[derive(Default, Debug, Clone)] pub struct WaterCount { /** 1000 km3 a year */ pub given: f64, pub to_sea: f64, pub lakes: f64, pub largest: f64, pub closed_area: f64, pub lake_area: f64, pub land_area: f64 }
pub struct Rivers { pub n: usize, /** water runs to this cell */ pub to: Vec<u32>, /** mean flow, m3/s, and its first yearly wave */ pub q: Vec<f32>, pub qc: Vec<f32>, pub qs: Vec<f32>, /** share under a lake; share crusted with salt */ pub lake: Vec<f32>, pub salt: Vec<f32>, /** water level, m */ pub level: Vec<f32>, pub count: WaterCount }
fn near(n: usize, i: usize) -> [u32; 8] {
    let (f, y, x) = (i / (n * n), (i / n % n) as i32, (i % n) as i32); let m = n as i32; let mut o = [i as u32; 8];
    for (k, (a, b)) in [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)].into_iter().enumerate() { let (p, q) = (x + a, y + b); o[k] = if p >= 0 && q >= 0 && p < m && q < m { (f * n * n) as u32 + (q * m + p) as u32 } else { let d = chart(f, p as f64 + 0.5, q as f64 + 0.5, n); let (g, u, v) = place(d); let c = |t: f32| ((t * n as f32) as usize).min(n - 1); (g * n * n + c(v) * n + c(u)) as u32 } } o
}
/// Area of a cell on the unit sphere, near enough (exact sum restored by the caller).
fn cell_area(n: usize, i: usize) -> f32 { let q = std::f64::consts::FRAC_PI_4; let t = |k: usize| { let a = ((k as f64 + 0.5) / n as f64 * 2.0 - 1.0) * q; sin(a) / cos(a) }; let (u, v) = (t(i % n), t(i / n % n)); let s = 2.0 * q / n as f64; let r = 1.0 + u * u + v * v; (s * s * (1.0 + u * u) * (1.0 + v * v) / (r * r.sqrt())) as f32 }
impl Rivers {
    pub fn new(cl: &Climate, n: usize, h: &[f32]) -> Rivers {
        let c = 6 * n * n; let k = n / cl.g.n; let nc = cl.g.n; assert!(k * nc == n); let a2 = cl.r.radius as f64 * cl.r.radius as f64; let coarse = |i: usize| i / (n * n) * nc * nc + i / n % n / k * nc + i % n / k; let mut area = vec![0f32; c]; let ap = P(area.as_mut_ptr()); par(24, |t| for i in t * c / 24..(t + 1) * c / 24 { ap.slice(i, 1)[0] = cell_area(n, i) });
        // run-off by month, its mean and first wave; shared out over the land inside each climate cell
        let mut land = vec![0f64; cl.g.c]; for i in 0..c { if h[i] > 0.0 { land[coarse(i)] += area[i] as f64 } } let (mut q, mut qc, mut qs) = (vec![0f32; c], vec![0f32; c], vec![0f32; c]); let mut wc = WaterCount::default(); let yr = 86400.0 * 365.25;
        let mut r3 = vec![[0f32; 3]; cl.g.c]; for m in 0..M { let a = 2.0 * std::f64::consts::PI * (m as f64 + 0.5) / M as f64; for j in 0..cl.g.c { let r = cl.run[m][j] * (1.0 - cl.sea[j]); r3[j][0] += r / 12.0; r3[j][1] += r * cos(a) as f32 / 6.0; r3[j][2] += r * sin(a) as f32 / 6.0; } }
        let mut lost = 0f64; for j in 0..cl.g.c { let v = r3[j][0] as f64 * cl.g.area[j] as f64 * a2; wc.given += v * yr * 1e-15; if land[j] <= 0.0 { lost += v * yr * 1e-15 } } wc.to_sea += lost;
        for i in 0..c { if h[i] > 0.0 { let j = coarse(i); let w = (area[i] as f64 / land[j] * cl.g.area[j] as f64 * a2 * 1e-3) as f32; q[i] = r3[j][0] * w; qc[i] = r3[j][1] * w; qs[i] = r3[j][2] * w; } }
        // flood from the sea inward: every cell learns its way out and the level water must reach to take it (Barnes, Lehman & Mulla 2014, PRIOR)
        let mut to: Vec<u32> = (0..c as u32).collect(); let mut level: Vec<f32> = h.to_vec(); let mut done = vec![false; c]; let mut heap = BinaryHeap::new(); let mut order: Vec<u32> = vec![];
        let mut any = false; for i in 0..c { if h[i] <= 0.0 { done[i] = true; any = true; if near(n, i).iter().any(|&j| h[j as usize] > 0.0) { heap.push(At(0.0, i as u32)) } } } if !any { let b = (0..c).fold(0, |b, i| if h[i] < h[b] { i } else { b }); done[b] = true; heap.push(At(h[b], b as u32)); }
        while let Some(At(z, i)) = heap.pop() { for j in near(n, i as usize) { let u = j as usize; if done[u] { continue } done[u] = true; to[u] = i; level[u] = h[u].max(z); order.push(j); heap.push(At(level[u], j)); } }
        // basins: cells joined under one level. The cell nearest the way out is their mouth
        let mut mouth: Vec<u32> = (0..c as u32).collect(); for &j in &order { let (u, p) = (j as usize, to[j as usize] as usize); if level[u] > h[u] + 0.5 { mouth[u] = if level[p] > h[p] + 0.5 && (level[p] - level[u]).abs() < 0.01 { mouth[p] } else { j } } }
        let mut held: std::collections::BTreeMap<u32, Vec<u32>> = Default::default(); for &j in &order { let u = j as usize; if level[u] > h[u] + 0.5 { held.entry(mouth[u]).or_default().push(j) } }
        let (mut lake, mut salt) = (vec![0f32; c], vec![0f32; c]); let mut dry = vec![0f32; cl.g.c]; for j in 0..cl.g.c { for m in 0..M { dry[j] += (cl.pet[m][j] * 1.1 - cl.rain[m][j]) / 12.0 } }
        for &j in order.iter().rev() { let u = j as usize; if mouth[u] == j { if let Some(v) = held.get(&j) { let deep = v.iter().map(|&k| level[k as usize] - h[k as usize]).fold(0.0, f32::max);
                if deep > 8.0 || v.len() > 3 { let loss = |k: u32| { let k = k as usize; (dry[coarse(k)].max(0.0) as f64) * area[k] as f64 * a2 * 1e-3 }; let need: f64 = v.iter().map(|&k| loss(k)).sum(); let come = q[u] as f64;
                    if come >= need { for &k in v { lake[k as usize] = 1.0 } let s = ((come - need) / come.max(1e-9)) as f32; wc.lakes += need * yr * 1e-9 * 1e-3; q[u] *= s; qc[u] *= 0.4 * s; qs[u] *= 0.4 * s; }
                    else { let mut w = v.clone(); w.sort_by(|a, b| h[*a as usize].partial_cmp(&h[*b as usize]).unwrap().then(a.cmp(b))); let mut left = come; let floor = h[w[0] as usize]; for &k in &w { let e = loss(k).max(1e-9); let z = (left / e).min(1.0); lake[k as usize] = z as f32; left -= z * e; let up = h[k as usize] - floor; salt[k as usize] = if v.len() < 7 { 0.0 } else { ((1.0 - z as f32) * exp(-up / 25.0) * smooth(1.0e-6, 9.0e-6, dry[coarse(k as usize)])).min(1.0) }; wc.closed_area += area[k as usize] as f64 * a2 * 1e-6; if left <= 0.0 && up > 80.0 { break } }
                        wc.lakes += come * yr * 1e-12; q[u] = 0.0; qc[u] = 0.0; qs[u] = 0.0; level[u] = h[u]; } } } }
            let p = to[u] as usize; if h[p] <= 0.0 && done[p] && p != u { wc.to_sea += q[u] as f64 * yr * 1e-12; wc.largest = wc.largest.max(q[u] as f64); } else { q[p] += q[u]; qc[p] += qc[u]; qs[p] += qs[u]; } }
        for i in 0..c { let a = area[i] as f64 * a2 * 1e-6; if h[i] > 0.0 { wc.land_area += a; wc.lake_area += a * lake[i] as f64 } }
        Rivers { n, to, q, qc, qs, lake, salt, level, count: wc }
    }
}
