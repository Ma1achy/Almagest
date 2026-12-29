//! Fingerprints of states, bit by bit, for the tests; and the door for WebAssembly, so that the same Rust answers on the web.
use crate::{body::*, flock::*, herd::*, leaves::*, plan::*, season::*, time::*};
use rosse_motion::{m::*, sample::deer, walk::{Frame, Walker}};

#[derive(Clone, Copy)] pub struct Mark(pub u64);
impl Mark {
    pub fn new() -> Mark { Mark(0x51AB) }
    pub fn f(&mut self, x: f64) { self.0 = hash(self.0, x.to_bits()); }
    pub fn v(&mut self, v: V) { self.f(v.0); self.f(v.1); self.f(v.2); }
    pub fn n(&mut self, n: u64) { self.0 = hash(self.0, n); }
    pub fn frame(&mut self, f: &Frame) { self.v(f.trunk); self.v(f.axes.0); self.v(f.axes.2); for l in &f.legs { for p in l { self.v(*p); } } for q in &f.feet { self.v(q.p); self.n(q.down as u64); self.f(q.load); } for p in &f.neck { self.v(*p); } self.v(f.head); self.v(f.face.0); for p in &f.tail { self.v(*p); } self.f(f.breath); self.f(f.lid); self.f(f.ears[0]); self.v(f.soft); }
}
/// The body a member walks in.
pub fn walker(id: Id, age: f64, land: rosse_motion::walk::Land) -> Walker {
    let h = id.kind.size(age); let mass = 55.0 * (h / 0.92).dpowi(3);
    let mut b = deer(h, mass);
    if id.kind == Kind::Hunter { // head carried low and forward, a long tail
        b.neck = b.neck.iter().map(|l| V(0.115 * h, 0.0, 0.035 * h + 0.2 * l.2)).collect(); b.head = 0.27 * h; b.face = -0.12; b.tail = (0..6).map(|i| V(-0.085 * h, 0.0, (-0.075 + 0.012 * i as f64) * h)).collect(); }
    Walker::new(b, hash(id.born as u64, (id.kind as u64) << 32 | (id.group as u64) << 16 | id.slot as u64), 9.81, 0.0, 0.0, 0.0, land)
}
/// Age in years at a step, by whole days, so that a body does not grow in the middle of a stride.
pub fn age(id: Id, step: i64) -> f64 { (step.div_euclid(GROUP_HZ * DAY) - id.born * DAYS - 42) as f64 / DAYS as f64 }

/// What is asked for in the tests: a herd at rest or on its way, a hunt, a flock, a tree, the wind.
pub const KINDS: [&str; 5] = ["herd", "hunt", "flock", "leaves", "gust"];
/// Things held between two questions. Holding them, or not, may never show.
pub struct World { pub r: Region, pub air: Weather }
impl World { pub fn new(seed: u64) -> World { World { r: Region::new(seed), air: Weather::new(seed) } } }
/// Moments worth asking for: a morning's walk of herd 0, the middle of a chase, the flock under a hawk, a leaf's fall on a windy autumn day.
pub fn moment(w: &World, kind: usize, year: i64) -> T {
    match kind {
        0 => T::secs(year * YEAR + 100 * DAY + 3 * WIN + 75),
        1 => { let b = w.r.books.year(year); let h = b.hunts.iter().find(|h| h.caught).unwrap(); T::secs(h.at + 20) }
        2 => { let f = Flock::new(&w.r); let s0 = (year * YEAR + 120 * DAY) * GROUP_HZ; let k = s0.div_euclid(SPANS); for q in k + 20..k + 50 { if let Some((b, _)) = crate::block::Script::frights(&f, q * SPANS, (q + 1) * SPANS - 1).first() { return T((b + 95) as i128 * SECOND / 30); } } T::secs(s0 / 30) }
        3 => { let gr = &w.r.ground; let land = |x: f64, y: f64| gr.at(x, y); let o = oak(w, &land); let mut s = 0; let mut n = 0; for q in 0..400 { let h = o.hour(q, year); if h.rem_euclid(24) >= 1 && h.rem_euclid(24) < 22 && h > 235 * 24 { n += 1; s = q; if n > 3 { break; } } } o.fall(s, year).go.add_milli(900) }
        _ => T::secs(year * YEAR + 60 * DAY + 5 * 3600 - 200),
    }
}
pub fn oak<'a>(w: &'a World, land: &'a dyn Fn(f64, f64) -> f64) -> Oak<'a> { Oak::new(77, V(40.0, -30.0, 0.0), 11.0, 1500, Sky::home(), &w.air, land) }
/// Shows one moment after another, as a film would, and gives the fingerprint of the last. Bodies are kept between pictures as the engine keeps them.
pub fn show(w: &World, kind: usize, times: &[T], bodies: usize) -> u64 {
    let gr = &w.r.ground; let land = |x: f64, y: f64| gr.at(x, y);
    let mut m = Mark::new();
    match kind {
        0 | 1 => {
            let (g, h) = if kind == 0 { ((Kind::Deer, 0u16), None) } else { let sec = times[0].step(1).0; let b = w.r.books.year(sec.div_euclid(YEAR)); let h = *b.hunts.iter().min_by_key(|h| (h.at - sec).abs()).unwrap(); ((Kind::Deer, h.prey.group), Some(h)) };
            let st = times[0].step(GROUP_HZ).0; let mut who: Vec<(Group, usize)> = (0..32).filter(|i| w.r.here(g, *i, st)).map(|i| (g, i)).collect();
            if let Some(h) = h { who.retain(|q| q.1 != h.prey.slot as usize); who.insert(0, (g, h.prey.slot as usize)); who.insert(1, ((Kind::Hunter, h.hunter.group), 0)); }
            let mem: Vec<Member> = who.iter().map(|(g, i)| Member { r: &w.r, g: *g, slot: *i }).collect();
            let fresh: Vec<_> = who.iter().map(|(g, i)| { let id = w.r.holder(*g, *i, st); let a = age(id, st); let land = &land; move || walker(id, a, land) }).collect();
            let posers: Vec<Poser> = mem.iter().zip(&fresh).enumerate().take(bodies).map(|(k, (q, f))| Poser::new(q, k as u64 * 77 + g.1 as u64, f, &land)).collect();
            for (n, t) in times.iter().enumerate() { m = Mark::new(); let (a, s) = t.step(GROUP_HZ);
                for (g, i) in &who { if !(n + 1 == times.len()) { continue; } let (p, q) = (w.r.one(*g, *i, a), w.r.one(*g, *i, a + 1)); let (x, v) = crate::company::between(&p, &q, s); m.v(x); m.v(v); }
                for p in &posers { m.frame(&p.at(*t)); } }
        }
        2 => { let f = Flock::new(&w.r); for t in times { m = Mark::new(); let (a, s) = t.step(GROUP_HZ); let (p, q) = (f.all(a), f.all(a + 1)); for (p, q) in p.iter().zip(&q) { let (x, v) = crate::company::between(p, q, s); m.v(x); m.v(v); } } }
        3 => { let o = oak(w, &land); for t in times { m = Mark::new(); for n in o.count(*t) { m.n(n as u64); } for (f, p) in o.flying(*t, 1) { m.n(f.slot as u64); m.v(p.p); m.v(p.axes.0); m.v(f.at); } let b = o.bent(*t); for q in b.iter().step_by(9) { m.v(q.1); } let (x, y) = o.flutter(o.at, 5, *t); m.f(x); m.f(y); for (t, l, p, _) in o.heard(t.add_milli(-300), *t) { m.n(t.0 as u64); m.f(l); m.v(p); } } }
        _ => { for t in times { m = Mark::new(); for i in 0..40 { let p = V(i as f64 * 7.0, (i * i % 23) as f64, 0.0); m.v(w.air.at(p, 0.3 + i as f64 * 0.4, *t)); let [(a, s, _), _] = w.air.now(*t); m.v(rosse_motion::plant::blade(&a, p, s, 0.4, 1.0, i as u64)); } } }
    }
    m.0
}
#[cfg(target_arch = "wasm32")]
mod door {
    use super::*;
    /// kind, year, seed, and how the moment is reached: 0 jump, 1 waiting at 60, 2 backwards. Gives the fingerprint.
    #[no_mangle] pub extern "C" fn fingerprint(kind: u32, year: i64, seed: u64, how: u32) -> u64 {
        let w = World::new(seed); let t = moment(&w, kind as usize, year);
        let times: Vec<T> = match how { 0 => vec![t], 1 => (0..=120).map(|i| T(t.0 - (120 - i) as i128 * SECOND / 60)).collect(), _ => (0..=120).map(|i| T(t.0 + (120 - i) as i128 * SECOND / 60)).collect() };
        show(&w, kind as usize, &times, 6)
    }
}
