//! A loop of life: some seconds of standing, feeding and walking, every bone at even moments. It ends as it begins, so the clock alone says where in it an animal is.
use crate::{body::{bones::Fr, m::V as F, Body}, form::{joint, middle}, go::{m::{V, PI}, rig::{Act, Rig}}, stream::stream};
pub struct Clip { /** Frame by frame, bone by bone: turn as four halves, place. */ pub words: Vec<u32>, pub frames: usize, pub bones: usize, /** Farthest that the middle of the animal goes from the origin, m. */ pub reach: f32 }
pub const WORDS: usize = 5;
/// Seconds of the loop, and of the end that is let run into the beginning while it stands.
pub const SECONDS: f64 = 52.0; const OVER: f64 = 1.5;
/// `g`: pull of the ground, m/s2; `day`: another number, another way of spending the time.
/// A body `size` times as large moves as its record does where the ground pulls that much less: so its stride takes its own true time.
pub fn rig(b: &Body, g: f64) -> Rig { let s = b.skin_split(8.0, 0); let (c, v) = middle(&s.m.p, &s.m.t); Rig::new(b, V(c.0 as f64, c.1 as f64, c.2 as f64), v * 1000.0, g / b.size as f64, b.who.seed) }
/// The half of the loop, which is then done again the other way round: whatever way the first half goes, the second brings it back.
fn acts(v: f64, day: u64) -> Vec<Act> { let c = |k: i32| stream(day, "animal.round", k) as f64 / 4294967296.0; let side = if c(1) < 0.5 { 1.0 } else { -1.0 }; let mut o = vec![Act { t: 0.0, speed: 0.0, yaw: 0.0, over: 1.0, bow: 0.0 }]; let half = 0.5 * SECONDS;
    for h in 0..2 { let (t, y) = (h as f64 * half, h as f64 * PI * side); let a = |s: f64, speed: f64, yaw: f64, over: f64, bow: f64| Act { t: t + s, speed, yaw: y + yaw * side, over, bow }; let k = c(2); // looks about, feeds, walks on with its head low, feeds again, looks up
        o.extend([a(2.0 + k, 0.0, 0.0, 1.8, 1.0), a(8.0 + 2.0 * k, 0.75 * v, 0.0, 1.2, 0.55), a(9.5 + 2.0 * k, 0.75 * v, PI, 6.0, 0.7), a(15.8 + 2.0 * k, 0.0, PI, 1.2, 1.0), a(22.0 + k, 0.0, PI, 1.5, 0.0)]); } o }
pub fn graze(b: &Body, g: f64, day: u64, hz: f64) -> Clip {
    let r = rig(b, g); let flat = |_: f64, _: f64| 0.0; let w = r.way(acts(r.stroll(), day), 0.0, 0.0, SECONDS + OVER + 1.0, &flat); let rest = b.bones.rest(); let n = (SECONDS * hz).round() as usize; let at = |t: f64| r.pose(b, &w, t, &flat).fr;
    let mut all: Vec<Vec<Fr>> = (0..n).map(|i| at(i as f64 / hz)).collect(); let over = (OVER * hz) as usize;
    // the last moments run into the first: both stand in the same place, the feet a few cm apart
    for i in 0..over { let u = (i as f64 + 0.5) / over as f64; let u = (u * u * (3.0 - 2.0 * u)) as f32; let k = n - over + i; let to = at((k as f64 - n as f64) / hz); for (a, z) in all[k].iter_mut().zip(&to) { *a = between(a, z, u); } }
    let c = F(rest[0].p.0, rest[0].p.1, 0.0); let mids: Vec<F> = all.iter().map(|f| { let (q, t) = joint(&rest[0], &f[0]); spin(q, c) + t }).collect(); let (mut lo, mut hi) = (F::all(1e9), F::all(-1e9)); for m in &mids { lo = lo.min(*m); hi = hi.max(*m); } let mid = F(0.5 * (lo.0 + hi.0), 0.5 * (lo.1 + hi.1), 0.0); let reach = mids.iter().map(|m| { let d = *m - mid; d.0.hypot(d.1) }).fold(0.0, f32::max);
    let mut words = Vec::with_capacity(n * rest.len() * WORDS); for (i, f) in all.iter().enumerate() { let t = i as f64 / hz; for (k, z) in f.iter().enumerate() { let z = flick(b, k, z, t, day); let (q, p) = joint(&rest[k], &z); let h = |a: f32, b: f32| { let w = |v: f32| (v * 32767.0).round() as i32 as u32 & 0xffff; w(b) << 16 | w(a) }; let p = (p - mid) * b.size; words.extend([h(q[0], q[1]), h(q[2], q[3]), p.0.to_bits(), p.1.to_bits(), p.2.to_bits()]); } }
    Clip { words, frames: n, bones: rest.len(), reach: reach * b.size }
}
pub fn spin(q: [f32; 4], v: F) -> F { let u = F(q[0], q[1], q[2]); let t = u.cross(v) * 2.0; v + t * q[3] + u.cross(t) }
fn between(a: &Fr, b: &Fr, u: f32) -> Fr { let m = |x: F, y: F| x * (1.0 - u) + y * u; let x = m(a.a, b.a).unit(); let f = m(a.f, b.f); let f = (f - x * f.dot(x)).unit(); let o = x.cross(f); Fr { p: m(a.p, b.p), a: x, f, o: if o.dot(a.o) < 0.0 { -o } else { o } } }
/// An ear turns now and then, each for itself. Whole numbers of windows to the loop, so that it closes.
fn flick(b: &Body, k: usize, f: &Fr, t: f64, day: u64) -> Fr { let x = &b.bones.b[k]; if !x.name.starts_with("ear") { return *f; } let n = (SECONDS / 2.6).round(); let u = t / SECONDS * n; let i = u.floor(); let c = |s: i32| stream(day, "animal.ears", (i as i32 % n as i32) * 1024 + s * 256 + k as i32) as f64 / 4294967296.0; if c(0) > 0.45 { return *f; } let s = u - i; let a = (PI * (s / 0.45).min(1.0)).sin().powi(2) * (25.0 + 35.0 * c(1)) * if c(2) < 0.5 { 1.0 } else { -1.0 }; let e = |v: F| crate::body::bones::turn(v, f.a, a as f32); Fr { p: f.p, a: f.a, f: e(f.f), o: e(f.o) } }
