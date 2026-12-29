//! Rings made of single pieces, anywhere, at any time: swarm/ of cloud/rings-ice-2 (ringed-giants), as it is but for threads and clocks, which a browser has not. Whole rings (wide.rs)
//! are in the trace already (body/ring-tilted.wgsl, ring-debris.wgsl). The functions of the old door stay for proofs; the engine comes in by door.rs. No dependencies.
#![allow(clippy::all)]
pub mod place; pub mod shape; pub mod light; pub mod door;
use place::*;
/// Fill `out` (n x 12 floats: x y z r, quaternion, id unit class main as bits) and return how many pieces there are.
#[no_mangle] pub extern "C" fn rings_swarm(kind: *const f64, want: *const f64, t: f64, steps: i64, out: *mut Body, cap: i64) -> i64 {
    let k = Kind::read(kind); let w = want_of(want); let b = swarm(&k, &w, t, steps as usize); let n = (b.len() as i64).min(cap); if !out.is_null() { unsafe { std::ptr::copy_nonoverlapping(b.as_ptr(), out, n as usize) } } b.len() as i64
}
pub fn want_of(p: *const f64) -> Want { let v = unsafe { std::slice::from_raw_parts(p, 11) }; Want { eye: [v[0], v[1], v[2]], f: [v[3], v[4]], cosh: v[5], near: v[6], pix: v[7], far: v[8], fade: [v[9], v[10]] } }
#[no_mangle] pub extern "C" fn rings_crowd(kind: *const f64, t: f64, x: *const f64, y: *const f64, n: i64, out: *mut f64) {
    let k = Kind::read(kind); let (x, y, n) = unsafe { (std::slice::from_raw_parts(x, n as usize), std::slice::from_raw_parts(y, n as usize), n as usize) }; let f = |a: &[f64], s: f64| a.iter().fold(f64::INFINITY, |m, v| m.min(v * s)) * s; let ys: Vec<f64> = y.iter().map(|v| v * k.dir).collect();
    let w = Wakes::new(&k, [f(x, 1.0), f(x, -1.0), f(&ys, 1.0), f(&ys, -1.0)], t, None); let o = par(n.div_ceil(4096), |q| (q * 4096..((q + 1) * 4096).min(n)).map(|i| w.crowd(x[i], ys[i])).collect::<Vec<_>>()); let mut i = 0; for v in o { for a in v { unsafe { *out.add(i) = a; } i += 1; } }
}
#[no_mangle] pub extern "C" fn rings_shape(kind: *const f64, id: u32, r: f64, n: i64) -> f64 {   // mean silhouette area over the ball's, by rays
    let k = Kind::read(kind); let s = shape::Shape::new(&k, id, r as f32); let mut g = Rng(id as u64 + 5); let mut hit = 0; let lim = 1.0f64;
    for _ in 0..n { let z = 2.0 * g.u() - 1.0; let a = std::f64::consts::TAU * g.u(); let q = (1.0 - z * z).sqrt(); let v = [(q * a.cos()) as f32, (q * a.sin()) as f32, z as f32]; let (rr, b) = (lim * g.u().sqrt(), std::f64::consts::TAU * g.u()); let (u, w) = light::basis(v); let (x, y) = ((rr * b.cos()) as f32, (rr * b.sin()) as f32); let o = [u[0] * x + w[0] * y, u[1] * x + w[1] * y, u[2] * x + w[2] * y]; let h = (1.0 - (x * x + y * y)).max(0.0).sqrt(); if light::march(&s, [o[0] - v[0] * h, o[1] - v[1] * h, o[2] - v[2] * h], v, 0.0, 2.0 * h, 2, 0.004) < 1e9 { hit += 1; } }
    hit as f64 / n as f64
}
