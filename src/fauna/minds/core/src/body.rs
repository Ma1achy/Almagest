//! Pose: a walker on the track that plan and company give it, in blocks of 4 s with 3 s before. The stride's clock is pinned every 4 s, so it has no past beyond that.
use crate::{company::One, time::*};
use rosse_motion::{m::*, walk::*};
use std::rc::Rc;

/// Where a member is at a group step: plan and reaction together, after every join. Must be a function of (member, step).
pub trait Track {
    fn one(&self, step: i64) -> One;
    /// Which way it would rather face when it stands, flat and of length 1.
    fn face(&self, step: i64) -> V;
    /// Head and mood at a step: feeding, watching, lying, haste. Speed and heading are not read.
    fn mood(&self, step: i64) -> Order;
}
/// Group steps between two pins of the stride's clock, which is also a body block; and the run-up of a body block.
pub const PIN: i64 = 120;
pub const RUNUP: i64 = 120;
/// Group steps over which one body block hands over to the next.
pub const HAND: i64 = 15;
/// Body steps in one group step.
const FINE: i64 = BODY_HZ / GROUP_HZ;
/// Body clocks start again every 2^24 s (194 days), so that breath and blinks stay sharp however far T is.
const ROUND: i64 = (1 << 24) * GROUP_HZ;

/// Heading at a group step from the way it goes, over 0.3 s to each side, and from where it would rather face when it hardly moves. No memory: "the way I was turned" is where a hidden past creeps in.
fn heading(t: &dyn Track, s: i64) -> V {
    let mut u = O;
    for (k, w) in [(-9i64, 0.06), (-6, 0.12), (-3, 0.20), (0, 0.24), (3, 0.20), (6, 0.12), (9, 0.06)] { u += t.one(s + k).v.flat() * w; }
    let l = u.len();
    u + t.face(s) * (0.22 * (1.0 - smooth(0.05, 0.9, l)) + 1e-3)
}
/// The rail over one pin interval, at every group step from its first to its last.
pub struct Rails { pub first: i64, pub at: Vec<Rail> }
impl Rails {
    /// `gait` gives strides a second at a speed.
    pub fn new(t: &dyn Track, seed: u64, first: i64, rate: &dyn Fn(f64) -> f64) -> Rails {
        let n = PIN as usize;
        let mut at = Vec::with_capacity(n + 1);
        let h: Vec<V> = (-1..=PIN + 1).map(|k| heading(t, first + k)).collect();
        let mut yaw = h[1].1.datan2(h[1].0);
        for k in 0..=n {
            let (a, b, c) = (h[k], h[k + 1], h[k + 2]);
            let d = |p: V, q: V| (p.0 * q.1 - p.1 * q.0).datan2(p.dot(q));
            if k > 0 { yaw += d(a, b); }
            let one = t.one(first + k as i64);
            let f = b.unit();
            let v = one.v.dot(f).max(0.0);
            at.push(Rail { x: one.p.0, y: one.p.1, yaw, turn: 0.5 * (d(a, b) + d(b, c)) * GROUP_HZ as f64, v, acc: one.a.dot(f), phase: 0.0, rate: rate(v) });
        }
        // strides gone between the pins, then a small share more or less so that the clock stands where the next pin has it
        // every interval counts its strides from a round number of its own, so that no stride's number comes twice
        let pin = |k: i64| chance(seed ^ 0x57A1D, k as u64);
        let k = first.div_euclid(PIN);
        let base = (k.rem_euclid(1 << 20) * 256) as f64;
        let mut gone = 0.0;
        let mut g = vec![0.0; n + 1];
        for i in 1..=n { gone += 0.5 * (at[i - 1].rate + at[i].rate) / GROUP_HZ as f64; g[i] = gone; }
        let miss = wrap((pin(k) + gone - pin(k + 1)) * TAU) / TAU;
        // where the slowest moment is a standstill the clock may be set there at no cost: no foot is in the air
        let (slow, low) = at.iter().enumerate().fold((0, 1e9), |m, (i, r)| if r.v < m.1 { (i, r.v) } else { m });
        let whole = (base + pin(k), if low < 0.03 { None } else { Some(1.0 - miss / gone.max(1e-9)) });
        for i in 0..=n {
            match whole.1 {
                Some(s) => { at[i].phase = whole.0 + g[i] * s; at[i].rate *= s; }
                None => { at[i].phase = whole.0 + g[i] - if i >= slow { miss } else { 0.0 }; }
            }
        }
        Rails { first, at }
    }
    /// Rail and strides at body step m of group step k (from `first`).
    fn fine(&self, k: usize, m: i64) -> Rail {
        let (a, b) = (&self.at[k], &self.at[k + 1]);
        let s = m as f64 / FINE as f64; let h = 1.0 / GROUP_HZ as f64;
        let l = |x: f64, y: f64| mix(x, y, s);
        let (va, vb) = (V(a.yaw.dcos(), a.yaw.dsin(), 0.0) * a.v, V(b.yaw.dcos(), b.yaw.dsin(), 0.0) * b.v);
        let p = hermite(V(a.x, a.y, 0.0), va, V(b.x, b.y, 0.0), vb, h, s);
        let set = (b.phase - a.phase - 0.5 * (a.rate + b.rate) * h).abs() > 0.02; // the clock was set anew here
        Rail { x: p.0, y: p.1, yaw: l(a.yaw, b.yaw), turn: l(a.turn, b.turn), v: l(a.v, b.v), acc: l(a.acc, b.acc), phase: if set { if m == FINE { b.phase } else { a.phase + s * h * a.rate } } else { l(a.phase, b.phase) }, rate: l(a.rate, b.rate) }
    }
}
/// A walker kept or made afresh for one body block.
pub struct Ride { w: Walker, block: i64, /** Body steps done since the start of the run-up. */ done: i64, /** The walker as it was every half second, so that time can run backwards without beginning the block again at every picture. */ marks: Vec<(i64, Walker)> }
/// Everything a member's pose needs. Holds only copies of what can be worked out again.
pub struct Poser<'a> { pub track: &'a dyn Track, pub seed: u64, pub fresh: &'a dyn Fn() -> Walker, pub land: Land<'a>, rails: std::cell::RefCell<Vec<(i64, Rc<Rails>)>>, rides: std::cell::RefCell<Vec<Ride>>, rate: Walker }
impl<'a> Poser<'a> {
    pub fn new(track: &'a dyn Track, seed: u64, fresh: &'a dyn Fn() -> Walker, land: Land<'a>) -> Poser<'a> { Poser { track, seed, fresh, land, rails: Default::default(), rides: Default::default(), rate: fresh() } }
    fn rails(&self, k: i64) -> Rc<Rails> {
        if let Some(r) = self.rails.borrow().iter().find(|r| r.0 == k) { return r.1.clone(); }
        let least = 0.13 * (self.rate.g * self.rate.hip).sqrt();
        let r = Rc::new(Rails::new(self.track, self.seed, k * PIN, &|v| if v < 0.02 { 0.0 } else { v.max(least) / self.rate.gait(v.max(least)).stride }));
        let mut c = self.rails.borrow_mut(); c.push((k, r.clone())); if c.len() > 4 { c.remove(0); }
        r
    }
    /// Rail at a body step counted from a group step.
    fn rail(&self, group: i64, m: i64) -> Rail {
        let g = group + m.div_euclid(FINE); let k = g.div_euclid(PIN);
        let r = self.rails(k); r.fine(g.rem_euclid(PIN) as usize, m.rem_euclid(FINE))
    }
    /// Frame of body block k at body step n (from the block's group step 0), and share s towards the next.
    fn block(&self, k: i64, n: i64, s: f64) -> Frame {
        let from = k * PIN - RUNUP;
        let want = n + RUNUP * FINE + 1; // the step that ends the interval
        let mut rides = self.rides.borrow_mut();
        let i = match rides.iter().position(|r| r.block == k) { Some(i) => i, None => {
            rides.retain(|r| (r.block - k).abs() < 2 && r.block != k);
            let mut w = (self.fresh)();
            w.board(from.rem_euclid(ROUND) * FINE, &self.rail(from, 0), self.land);
            rides.push(Ride { w, block: k, done: 0, marks: vec![] }); rides.len() - 1 } };
        let q = &mut rides[i];
        if q.done > want { let m = q.marks.iter().rev().find(|m| m.0 <= want).unwrap(); q.done = m.0; q.w = m.1.clone(); }
        while q.done < want {
            if q.done % 60 == 0 && q.marks.last().is_none_or(|m| m.0 < q.done) { q.marks.push((q.done, q.w.clone())); }
            let r = self.rail(from, q.done + 1);
            let mood = self.track.mood(from + q.done.div_euclid(FINE));
            q.w.ride(r, mood, self.land); q.done += 1;
        }
        let t = q.w.tick; q.w.frame((t - 1) as f64 * DT + s * DT)
    }
    /// The body at a moment, and which feet are down.
    pub fn at(&self, t: T) -> Frame {
        let (n, s) = t.step(BODY_HZ);
        let g = n.div_euclid(FINE); let k = g.div_euclid(PIN); let m = n - k * PIN * FINE;
        let a = self.block(k, m, s);
        let left = PIN * FINE - m;
        if left > HAND * FINE { return a; }
        let b = self.block(k + 1, m - PIN * FINE, s);
        let w = ease(1.0 - (left as f64 - s) / (HAND * FINE) as f64);
        blend(&a, &b, w)
    }
    /// The two blocks where they meet, unblended, for measuring.
    pub fn both(&self, k: i64) -> (Frame, Frame) { (self.block(k, PIN * FINE - HAND * FINE / 2, 0.0), self.block(k + 1, -HAND * FINE / 2, 0.0)) }
}
/// Joint by joint; the two are within millimetres of each other.
pub fn blend(a: &Frame, b: &Frame, w: f64) -> Frame {
    let l = |x: f64, y: f64| mix(x, y, w);
    let vs = |x: &Vec<V>, y: &Vec<V>| x.iter().zip(y).map(|(p, q)| mixv(*p, *q, w)).collect::<Vec<_>>();
    let r = |x: R, y: R| R::look(mixv(x.0, y.0, w), mixv(x.2, y.2, w));
    Frame { trunk: mixv(a.trunk, b.trunk, w), axes: r(a.axes, b.axes), arch: l(a.arch, b.arch), bend: l(a.bend, b.bend), half: a.half, legs: a.legs.iter().zip(&b.legs).map(|(x, y)| vs(x, y)).collect(), feet: a.feet.iter().zip(&b.feet).map(|(x, y)| FootAt { p: mixv(x.p, y.p, w), down: x.down && y.down, load: l(x.load, y.load), heel: l(x.heel, y.heel), air: l(x.air, y.air) }).collect(), neck: vs(&a.neck, &b.neck), head: mixv(a.head, b.head, w), face: r(a.face, b.face), tail: vs(&a.tail, &b.tail), breath: l(a.breath, b.breath), lid: l(a.lid, b.lid), ears: [l(a.ears[0], b.ears[0]), l(a.ears[1], b.ears[1])], soft: mixv(a.soft, b.soft, w), short: a.short.max(b.short) }
}
impl Poser<'_> {
    /// Both blocks at one body step, for looking into a difference.
    pub fn pair(&self, k: i64, m: i64) -> (Frame, Frame, Rail) { (self.block(k, m, 0.0), self.block(k + 1, m - PIN * FINE, 0.0), self.rail(k * PIN, m + 1)) }
}
