//! The engine's door: numbers go in by `room`, answers lie at `at(k)`, `size(k)` words of 32 bits long, until the next question.
use crate::{light::Tree, place::*, shape::*};
static mut IN: Vec<f64> = Vec::new(); static mut OUT: [Vec<u32>; 4] = [Vec::new(), Vec::new(), Vec::new(), Vec::new()];
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn room(n: usize) -> *mut f64 { unsafe { IN = vec![0.0; n]; IN.as_mut_ptr() } }
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn at(k: usize) -> *const u32 { unsafe { OUT[k].as_ptr() } }
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn size(k: usize) -> usize { unsafe { OUT[k].len() } }
/// In `room`: a ring's 22 numbers (place.rs, Kind), what is wanted, 11 (lib.rs, want_of). `steps` as in `swarm`. Out: 0 the pieces, 12 words each, with the number of its shape in place of its
/// class (0xffffffff: seen as a ball) and its own chance, 0 to 1, in place of its pile's; 1 the tree over them, 8 words a node; 2 the shapes of those seen as more than a ball, shape::WORDS each; 3 the ring's crowding in 24 even parts, floats.
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn place(t: f64, steps: usize) {
    let p = unsafe { IN.as_ptr() }; let k = Kind::read(p); let w = crate::want_of(unsafe { p.add(22) }); let mut b = swarm(&k, &w, t, steps);
    // Nobody can fly through ice: a piece that would cover the lens is moved aside, smoothly in time (light.rs, rings_render).
    for b in b.iter_mut() { let e = [b.p[0], b.p[1], b.p[2] - w.eye[2] as f32]; let d = (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]).sqrt().max(1e-3); let m = b.r + 0.9 + 0.25 * b.r; if d < m { for q in 0..3 { b.p[q] += e[q] / d * (m - d); } } }
    let tr = Tree::new(b); let (mut o, mut sh) = (Vec::with_capacity(tr.b.len() * 12), Vec::new()); let z = w.eye[2] as f32;
    for b in &tr.b { let e = [b.p[0], b.p[1], b.p[2] - z]; let d = (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]).sqrt(); let seen = b.r > 1.4 * w.pix as f32 * (d - b.r).max(1e-3); let n = if seen { let n = sh.len() / WORDS; Shape::new(&k, b.id, b.r).words(&mut sh); n as u32 } else { u32::MAX };
        for v in b.p { o.push(v.to_bits()); } o.push(b.r.to_bits()); for v in b.q { o.push(v.to_bits()); } o.extend_from_slice(&[b.id, (Rng(b.id as u64).u() as f32).to_bits(), n, b.main]); }
    let mut nd = Vec::with_capacity(tr.nodes.len() * 8); for n in &tr.nodes { for v in n.lo { nd.push(v.to_bits()); } nd.push(n.a); for v in n.hi { nd.push(v.to_bits()); } nd.push(n.n); }
    unsafe { OUT[0] = o; OUT[1] = nd; OUT[2] = sh.into_iter().map(f32::to_bits).collect(); OUT[3] = Vec::new(); }
}
/// Share of the ring's depth that is too small to be drawn, by distance: twenty steps to every tenfold from 1 m on (light.rs, `share`). In `room` as for `place`; floats in 3.
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn shares() {
    let p = unsafe { IN.as_ptr() }; let k = Kind::read(p); let w = crate::want_of(unsafe { p.add(22) }); let cls = k.classes(); unsafe { OUT[3] = (0..160).map(|i| { let d = 10f64.powf(i as f64 / 20.0); let mut a = 0.0; for q in &cls { for z in [0.12, 0.37, 0.62, 0.87] { a += q.tau * 0.25 * (1.0 - w.keep(k.radius(q.a, q.b, z), d)); } } ((a / k.tau) as f32).to_bits() }).collect(); }
}
/// Crowding of the ring's ropes over its mean, at `n` places (x and y after the ring's 22 numbers), at time t: floats in 3.
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn crowd(t: f64, n: usize) {
    let p = unsafe { IN.as_ptr() }; let mut o = vec![0f64; n]; crate::rings_crowd(p, t, unsafe { p.add(22) }, unsafe { p.add(22 + n) }, n as i64, o.as_mut_ptr()); unsafe { OUT[3] = o.into_iter().map(|v| (v as f32).to_bits()).collect(); }
}
