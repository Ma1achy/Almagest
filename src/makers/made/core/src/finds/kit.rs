//! Small helpers shared by the scenes: options, suns, skies, own stuff.
pub use super::{globe::*, land::*, mats::*, math::*, mesh::*, shapes::*, trace::*};
pub type O = std::collections::BTreeMap<String, String>;
pub type Made = (Scene, Cam);
pub fn g(o: &O, k: &str, d: f64) -> f64 { o.get(k).map_or(d, |v| v.parse().unwrap()) }
pub const Z: V = V(0., 0., 1.);
pub const RE: f64 = 6.36e6;
pub fn deg(a: f64) -> f64 { a.to_radians() }
/// Direction from bearing (0 = +y, 90 = +x) and height, degrees.
pub fn way(az: f64, up: f64) -> V { let (a, u) = (deg(az), deg(up)); v(a.sin() * u.cos(), a.cos() * u.cos(), u.sin()) }
/// A star of angular radius `half` degrees and temperature `t`, giving `light` times the Sun's light at Earth.
pub fn star(d: V, half: f64, t: f64, light: f64) -> Sun {
    let far = 1.496e11; let rad = far * deg(half).sin(); let b = Band::new(BandKind::Visible);
    let raw = b.body(t).lum() * PI * (rad / far).powi(2); Sun { at: d * far, rad, temp: t, share: light * 133.0 / raw, via: None }
}
pub fn sun(az: f64, up: f64) -> Sun { star(way(az, up), 0.2666, 5772.0, 1.0) }
/// The world one stands on, as air and far ground; its ground lies `under` metres below z = 0.
pub fn sky(s: &mut Scene, air: f64, tint: [f64; 8], under: f64) { let mut w = Globe::new(v(0., 0., -RE - under), RE, Kind::Living, 3); w.kind = Kind::Bare; w.air = air; w.cloud = 0.0; w.tint = tint; s.far.push(Box::new(w)); if air > 0.3 { s.stars = 0.0 } }
pub fn cam(eye: V, look: V, lens: f64) -> Cam { Cam { eye, look, up: Z, lens, open: 0.0, sharp: 1.0 } }
/// Opening in thousandths of the scene's unit, sharp at `at`.
pub fn soft(mut c: Cam, open: f64, at: V) -> Cam { c.open = open; c.sharp = (at - c.eye).dot((c.look - c.eye).norm()); c }
/// Another stuff in a slot of the shared table, for this scene alone.
pub fn stuff(s: &mut Scene, k: K, m: Mat) { s.mats[k as usize] = m }
pub const SAND: [f64; 8] = [0.08, 0.17, 0.27, 0.36, 0.42, 0.45, 0.4, 0.06];
pub const SNOW: [f64; 8] = [0.86, 0.88, 0.87, 0.85, 0.78, 0.10, 0.05, 0.02];
pub const SALT: [f64; 8] = [0.40, 0.58, 0.62, 0.64, 0.66, 0.5, 0.4, 0.08];
pub const GREY: [f64; 8] = [0.10, 0.17, 0.19, 0.205, 0.24, 0.28, 0.28, 0.1];
pub const WOOD: [f64; 8] = [0.05, 0.10, 0.155, 0.225, 0.36, 0.38, 0.3, 0.07];
/// A net round the eye: fine in the cone it looks into, coarse behind.
pub fn ground(s: &mut Scene, eye: V, look: V, r0: f64, r1: f64, half: f64, n: (usize, usize), f: &(dyn Fn(f64, f64) -> f64 + Sync), k: &(dyn Fn(f64, f64) -> K + Sync)) {
    let a = (look.1 - eye.1).atan2(look.0 - eye.0); let h = deg(half);
    s.place(net(eye.0, eye.1, r0, r1, n.0, a - h, a + h, n.1, f, k), T::ONE);
    s.place(net(eye.0, eye.1, r0, r1, n.0 / 3, a + h, a + TAU - h, n.1 / 3, f, k), T::ONE);
}
/// Loose stones round a place, small ones many.
pub fn strew(s: &mut Scene, seed: u64, n: usize, at: V, r0: f64, r1: f64, big: f64, k: K, f: &dyn Fn(f64, f64) -> f64, ok: &dyn Fn(f64, f64) -> bool) {
    let st: Vec<usize> = (0..5).map(|i| s.mesh(stone(seed * 10 + i, k))).collect(); let mut q = R::new(seed, 77);
    for i in 0..n { let a = q.r(0., TAU); let d = r0 * (r1 / r0).powf(q.u()); let (x, y) = (at.0 + d * a.cos(), at.1 + d * a.sin()); let z = big * 0.12 * (1.0 / q.u().max(0.002)).powf(0.4); let m = M::rot(q.ball(), q.r(0., 6.)).scale(z); if ok(x, y) { s.put(st[i % 5], T::new(m, v(x, y, f(x, y) + z * 0.1)), i as u64) } }
}
