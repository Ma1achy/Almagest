//! Takes the grain of few paths out: means over patches that look alike, each half of the samples weighted by the other half, kept to the edges of colour and facing.
use crate::{g::*, trace::Film};
fn par(n: usize, f: impl Fn(usize) -> Vec<V> + Sync) -> Vec<V> { let next = std::sync::atomic::AtomicUsize::new(0); let o = std::sync::Mutex::new(vec![vec![]; n]); std::thread::scope(|s| { for _ in 0..4 { s.spawn(|| loop { let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if i >= n { break } let r = f(i); o.lock().unwrap()[i] = r }); } }); o.into_inner().unwrap().concat() }
/// `k`: strength, 1 usual, 0 off. Works on light raised to a third, so that dark and bright count alike.
pub fn calm(f: &Film, k: f32, reach: i32) -> Vec<V> {
    let (w, h) = (f.w as i32, f.h as i32); if k <= 0.0 { return (0..f.a.len()).map(|i| (f.a[i] + f.b[i]) * 0.5).collect() }
    let mean: f32 = (0..f.a.len()).map(|i| (f.a[i] + f.b[i]).max().min(1e6)).sum::<f32>() / f.a.len() as f32 * 0.5; let c = |v: V| { let q = |x: f32| (x.max(0.0) / mean.max(1e-12) + 0.002).cbrt(); V(q(v.0), q(v.1), q(v.2)) }; let a: Vec<V> = f.a.iter().map(|v| c(*v)).collect(); let b: Vec<V> = f.b.iter().map(|v| c(*v)).collect(); let at = |x: i32, y: i32| (y.clamp(0, h - 1) * w + x.clamp(0, w - 1)) as usize;
    // spread of a pixel's own light from the two halves, smoothed
    let var: Vec<V> = par(h as usize, |y| (0..w).map(|x| { let mut s = 0.0; let mut n = 0.0; for j in -2..3 { for i in -2..3 { let q = at(x + i, y as i32 + j); let d = a[q] - b[q]; s += d.dot(d) / 3.0; n += 1.0 } } V::all(s / n * 0.5 + 1e-6) }).collect());
    // where the lens blurs, colour and facing of the first surface are themselves uncertain: they count for less there
    let soft: Vec<f32> = par(h as usize, |y| (0..w).map(|x| { let (mut m, mut m2, mut n) = (V::default(), 0.0, 0.0); for j in -1..2 { for i in -1..2 { let q = at(x + i, y as i32 + j); let t = f.nrm[q]; m += t; m2 += t.dot(t); n += 1.0 } } let m = m * (1.0 / n); let short = (1.0 - f.nrm[at(x, y as i32)].len()).max(0.0); V::all(1.0 / (1.0 + 14.0 * short * short + 0.0 * (m2 / n - m.dot(m)))) }).collect()).iter().map(|v| v.0).collect();
    let pass = |src: &Vec<V>, guide: &Vec<V>| par(h as usize, |y| { let y = y as i32; (0..w).map(|x| { let p = at(x, y); let mut s = src[p] * 1.0; let mut t = 1.0f32; let vp = var[p].0;
        for j in -reach..reach + 1 { for i in -reach..reach + 1 { if i == 0 && j == 0 { continue } let (qx, qy) = (x + i, y + j); if qx < 0 || qy < 0 || qx >= w || qy >= h { continue } let q = at(qx, qy);
            let da = f.alb[p] - f.alb[q]; let dn = f.nrm[p] - f.nrm[q]; let g = (da.dot(da) * 90.0 + dn.dot(dn) * 5.0) * soft[p].min(soft[q]); if g > 4.0 { continue }
            let mut d2 = 0.0; for (u, v) in [(0, 0), (-1, 0), (1, 0), (0, -1), (0, 1), (-2, -2), (2, -2), (-2, 2), (2, 2)] { let (m, n) = (at(x + u, y + v), at(qx + u, qy + v)); let e = guide[m] - guide[n]; let vs = var[m].0 + var[n].0; d2 += (e.dot(e) / 3.0 - vs).max(-vs) / (0.02 * vp + 0.5 * k * k * vs + 1e-7) } let e = d2 / 9.0; let l = (-(e.max(0.0) + g)).exp(); if l > 1e-3 { s += src[q] * l; t += l } } }
        s * (1.0 / t) }).collect() });
    let x = pass(&a, &b); let y = pass(&b, &a); (0..x.len()).map(|i| { let m = (x[i] + y[i]) * 0.5; let q = |x: f32| ((x * x * x) - 0.002).max(0.0) * mean; V(q(m.0), q(m.1), q(m.2)) }).collect()
}
/// NumPy's own file, height x width x 3 of f32.
pub fn npy(path: &str, w: usize, h: usize, d: &[V]) { let mut s = format!("{{'descr': '<f4', 'fortran_order': False, 'shape': ({h}, {w}, 3), }}"); while (10 + s.len() + 1) % 64 != 0 { s.push(' ') } s.push('\n'); let mut o = b"\x93NUMPY\x01\x00".to_vec(); o.extend((s.len() as u16).to_le_bytes()); o.extend(s.as_bytes()); for v in d { for x in [v.0, v.1, v.2] { o.extend(x.to_le_bytes()) } } std::fs::write(path, o).unwrap() }
