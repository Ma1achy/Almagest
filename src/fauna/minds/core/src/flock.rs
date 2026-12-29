//! A flock through the day: it flies from site to site in windows of twenty minutes, feeds between, and sleeps at its roost. Now and then a hawk stoops through it; that too is a numbered piece.
use crate::{block::*, company::*, ground::*, herd::Region, places, plan::*, time::*};
use rosse_motion::m::*;
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

pub const SPAN: i64 = 1200;
pub const SPANS: i64 = SPAN * GROUP_HZ;
const SPEED: f64 = 10.0;
pub struct Flock<'a> { pub r: &'a Region, pub seed: u64, pub n: usize, open: Vec<V>, sites: RefCell<HashMap<i64, V>>, blocks: RefCell<HashMap<i64, Rc<Block>>>, pub steps: std::cell::Cell<u64> }
impl<'a> Flock<'a> {
    pub fn new(r: &'a Region) -> Flock<'a> { let n = Kind::Bird.slots() as usize; Flock { r, seed: hash(r.seed, 0xB12D), n, open: places::in_the_open(n, 1.25, 0.45), sites: Default::default(), blocks: Default::default(), steps: Default::default() } }
    pub fn forget(&self) { self.sites.borrow_mut().clear(); self.blocks.borrow_mut().clear(); }
    /// Where it is at the end of window w. From dusk to dawn that is the roost, which is kept for a year.
    fn site(&self, w: i64) -> V {
        if let Some(p) = self.sites.borrow().get(&w) { return *p; }
        let day = 86_400 / SPAN; let part = w.rem_euclid(day); let night = part < 17 || part >= 55;
        let k = if night { key(self.seed, (w + 36).div_euclid(day * DAYS), 1) } else { key(self.seed, w, 2) };
        let mut p = O; for t in 0..60u64 { let (a, d) = (TAU * chance(k, 2 * t), if night { 900.0 } else { 250.0 + 1100.0 * chance(k, 2 * t + 1) }); p = V(a.dcos() * d, a.dsin() * d, 0.0); if self.r.ground.open(p) { break; } }
        let mut m = self.sites.borrow_mut(); if m.len() > 500 { m.clear(); } m.insert(w, p); p
    }
    /// Seconds into window w at which a hawk comes by, if one does: always in the middle of a flight.
    fn hawk(&self, w: i64) -> Option<f64> { let l = (self.site(w) - self.site(w - 1)).len(); if l > 250.0 && chance(key(self.seed, w, 5), 1) < 0.4 { Some(0.5 * l / SPEED + 2.0) } else { None } }
    /// The middle of the flock on its way: along the line between two sites, out to one side, up over the trees and down.
    fn middle(&self, w: i64, t: f64) -> (V, f64) {
        let (a, b) = (self.site(w - 1), self.site(w)); let d = b - a; let l = d.len(); if l < 1.0 { return (V(b.0, b.1, self.r.ground.at(b.0, b.1)), 0.0); }
        let k = key(self.seed, w, 3); let u = gone(t, l, SPEED) / l; let hump = 16.0 * (u * (1.0 - u)).dpowi(2);
        let side = V(-d.1, d.0, 0.0) * (0.35 * (chance(k, 1) - 0.5) * hump);
        let p = a + d * u + side; let (za, zb) = (self.r.ground.at(a.0, a.1), self.r.ground.at(b.0, b.1));
        (V(p.0, p.1, mix(za, zb, ease(u)) + (22.0 + 25.0 * chance(k, 2)).min(0.055 * l) * smooth(0.0, 0.18, u) * smooth(1.0, 0.8, u)), u)
    }
    fn at(&self, i: usize, w: i64, t: f64) -> V {
        let c = key(self.seed, w, 40 + i as u64); let lag = 2.2 * chance(c, 1);
        let (m, u) = self.middle(w, t - lag);
        let up = smooth(0.0, 0.1, u) * smooth(1.0, 0.92, u);
        let foot = |w: i64| { let q = turn(places::on_ground(i, 0.75), Z, TAU * chance(hash(Ground::cell(self.site(w)) as u64, self.seed), 1)); q }; // the same places for as long as they stay
        let q = mixv(foot(w - 1), foot(w), ease(u));
        // they fly in their places, which lean the way the flock goes; time rather than distance keeps the order
        let e = places::errand(self.open[i], 1.25, t, self.seed ^ w as u64) * 1.1;
        let mut p = m + mixv(q, self.open[i] * 1.15 + e, up);
        if up < 1.0 { let g = self.r.ground.at(p.0, p.1); p.2 = mix(g, p.2, up); }
        p
    }
    pub fn here(&self, i: usize, step: i64) -> bool { self.r.here((Kind::Bird, 0), i, step) }
    pub fn block(&self, k: i64) -> Rc<Block> { if let Some(b) = self.blocks.borrow().get(&k) { return b.clone(); } let b = Rc::new(Block::new(self, k)); self.steps.set(self.steps.get() + b.steps as u64 * b.n as u64); let mut m = self.blocks.borrow_mut(); if m.len() > 32 { m.clear(); } m.insert(k, b.clone()); b }
    pub fn all(&self, step: i64) -> Vec<One> { at_step(&|k| self.block(k), step) }
}
impl Script for Flock<'_> {
    fn count(&self) -> usize { self.n }
    fn law(&self) -> Law { Law { gap: 1.2, speed: 9.0, fast: 16.0, pull: 1.8, with: 0.8, off: 5.0, whim: 3.0, lag: 0.08, ground: false } }
    fn plain(&self, i: usize, step: i64) -> Plain {
        if !self.here(i, step) { return nowhere(i); }
        let w = step.div_euclid(SPANS); let t = step.rem_euclid(SPANS) as f64 * H; let h = 0.01;
        let (a, b) = (self.at(i, w, (t - h).max(0.0)), self.at(i, w, t + h));
        Plain { p: self.at(i, w, t), v: (b - a) * (0.5 / h), here: true }
    }
    fn whim(&self, i: usize, step: i64) -> V { let on = smooth(2.0, 6.0, self.plain(i, step).v.len()); if on == 0.0 { return O; } let t = step.rem_euclid(1 << 24) as f64 / 60.0; let s = self.seed ^ (i as u64 * 7 + 1); V(wander(t, s), wander(t, s ^ 0x55), 0.5 * wander(t, s ^ 0xAA)) * on }
    fn threats(&self, step: i64) -> Vec<Threat> {
        let w = step.div_euclid(SPANS); let Some(at) = self.hawk(w) else { return vec![] }; let t = step.rem_euclid(SPANS) as f64 * H - at; if t.abs() > 3.0 { return vec![]; }
        let (m, _) = self.middle(w, at - 1.1); let (n, _) = self.middle(w, at - 1.0); let f = (n - m).unit(); let a = f.1.datan2(f.0) + 1.2 + chance(key(self.seed, w, 7), 1); let v = V(a.dcos(), a.dsin(), -0.25).unit() * 15.0;
        vec![Threat { p: m + v * t, v, fear: 6.5 * smooth(3.0, 2.0, t.abs()) }]
    }
    fn frights(&self, from: i64, to: i64) -> Vec<(i64, i64)> { (from.div_euclid(SPANS)..=to.div_euclid(SPANS)).filter_map(|w| self.hawk(w).map(|t| { let c = w * SPANS + (t * GROUP_HZ as f64) as i64; (c - 91, c + 91) })).filter(|(b, e)| *e >= from && *b <= to).collect() }
    fn slope(&self, _: V) -> V { O }
}
