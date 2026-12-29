// Takes the grain out of bounced light. Each half of the samples is smoothed with weights learnt from the other half (dual-buffer non-local means, after
// Rousselle and others 2012 and 2013, read as search summaries), so noise never steers its own filter. Colour of the surface is divided out first: leaf edges, veins and bark are untouched.
use crate::m::*;
use std::sync::{atomic::{AtomicUsize, Ordering}, Mutex};
pub struct Buf { pub w: usize, pub h: usize, pub a: Vec<V>, pub b: Vec<V>, pub alb: Vec<V>, pub nrm: Vec<V>, pub dep: Vec<f32> }
fn rows<F: Fn(usize) -> Vec<V> + Sync>(h: usize, f: F) -> Vec<V> { let out = Mutex::new(vec![vec![]; h]); let next = AtomicUsize::new(0); crate::alone::scope(|s| { for _ in 0..4 { s.spawn(|| loop { let y = next.fetch_add(1, Ordering::Relaxed); if y >= h { break; } let r = f(y); out.lock().unwrap()[y] = r; }); } }); out.into_inner().unwrap().concat() }
/// rad: half width of the search window. Returns light with the surface colour put back.
/// feat: how much surface colour, tilt and depth hold the filter back; less when a lens has blurred them.
pub fn calm(q: &Buf, rad: i32, k: f32, feat: f32) -> Vec<V> {
    let (w, h) = (q.w as i32, q.h as i32); let at = |x: i32, y: i32| (y.max(0).min(h - 1) * w + x.max(0).min(w - 1)) as usize; let dv = |v: V, a: V| V(v.0 / (a.0 + 0.01), v.1 / (a.1 + 0.01), v.2 / (a.2 + 0.01));
    let a: Vec<V> = q.a.iter().zip(&q.alb).map(|(v, a)| dv(*v, *a)).collect(); let b: Vec<V> = q.b.iter().zip(&q.alb).map(|(v, a)| dv(*v, *a)).collect();
    // spread of the mean from the two halves, evened over 5 x 5
    let raw: Vec<V> = a.iter().zip(&b).map(|(x, y)| { let d = *x - *y; d * d * 0.5 }).collect(); let var = rows(q.h, |y| (0..w).map(|x| { let mut s = V::all(0.0); for j in -2..3 { for i in -2..3 { s += raw[at(x + i, y as i32 + j)]; } } s * (1.0 / 25.0) }).collect());
    let one = |from: &Vec<V>, guide: &Vec<V>| rows(q.h, |y| { let y = y as i32; (0..w).map(|x| { let p = at(x, y); let (np, dp, ap) = (q.nrm[p], q.dep[p], q.alb[p]); let mut s = V::all(0.0); let mut n = 0.0; let mut top = 0.0f32;
        for j in -rad..=rad { for i in -rad..=rad { if i == 0 && j == 0 { continue; } let (x2, y2) = (x + i, y + j); if x2 < 0 || y2 < 0 || x2 >= w || y2 >= h { continue; } let r = at(x2, y2); let dn = np - q.nrm[r]; let dd = (dp - q.dep[r]).abs() / (0.03 * dp.min(q.dep[r]) + 0.02); let da = ap - q.alb[r]; let f = dn.dot(dn) * 1.6 + dd.min(4.0) * 0.45 + da.dot(da) * 12.0; let f = f * feat; if f > 7.0 { continue; }
            let mut d = 0.0; for v in -1..2 { for u in -1..2 { let (e, g) = (at(x + u, y + v), at(x2 + u, y2 + v)); let z = guide[e] - guide[g]; let (ve, vg) = (var[e], var[g]); for c in 0..3 { d += (z[c] * z[c] - (ve[c] + ve[c].min(vg[c]))) / (1e-7 + k * k * (ve[c] + vg[c])); } } } let t = (-(d / 27.0).max(0.0) - f).exp(); if t > top { top = t; } s += from[r] * t; n += t; } }
        let c = top.max(0.02); (s + from[p] * c) * (1.0 / (n + c)) }).collect() });
    let (fa, fb) = (one(&a, &b), one(&b, &a)); fa.iter().zip(&fb).zip(&q.alb).map(|((x, y), a)| (*x + *y) * 0.5 * (*a + V::all(0.01))).collect()
}
/// Light from lit mist: smooth except where a trunk stands in front, so it is spread wide and only depth holds it back.
pub fn mist(q: &[V], dep: &[f32], w: usize, h: usize) -> Vec<V> { let mut v = q.to_vec(); for step in [1i32, 2, 4] { let o = v.clone(); v = rows(h, |y| { let y = y as i32; (0..w as i32).map(|x| { let p = (y * w as i32 + x) as usize; let mut s = V::all(0.0); let mut n = 0.0; for j in -2i32..3 { for i in -2i32..3 { let (a, b) = (x + i * step, y + j * step); if a < 0 || b < 0 || a >= w as i32 || b >= h as i32 { continue; } let r = (b * w as i32 + a) as usize; let dd = (dep[p].min(150.0) - dep[r].min(150.0)).abs() / (0.12 * dep[p].min(dep[r]).min(150.0) + 0.05); let t = (-(i * i + j * j) as f32 * 0.35 - dd).exp(); s += o[r] * t; n += t; } } s * (1.0 / n) }).collect() }); } v }
