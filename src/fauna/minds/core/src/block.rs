//! Blocks: the bound on the past. Time is cut into blocks of 8 s; each is worked out on its own, from the plan's plain pose some way before it begins.
//! Whoever asks for a moment gets it from the block that holds it, so waiting, jumping and going backwards read the same numbers.
use crate::company::*;
use rosse_motion::m::*;

/// Steps in a block, in its run-up, and in the join at its end.
pub const BLOCK: i64 = 240;
pub const LEAD: i64 = 240;
pub const JOIN: i64 = 30;

/// What the plan says about one company. Every answer is a function of the step's number alone.
pub trait Script {
    fn count(&self) -> usize;
    fn law(&self) -> Law;
    fn plain(&self, i: usize, step: i64) -> Plain;
    /// Its whims now, length about 1.
    fn whim(&self, i: usize, step: i64) -> V;
    fn threats(&self, step: i64) -> Vec<Threat>;
    /// First and last step of every fright that touches these steps. Frights of one company are at most 8 s long and at least 30 s apart.
    fn frights(&self, from: i64, to: i64) -> Vec<(i64, i64)>;
    /// Push of the ground, m/s^2.
    fn slope(&self, p: V) -> V;
    /// Whether a body can stand there: dry and not too steep.
    fn open(&self, _p: V) -> bool { true }
}
/// Where the run-up of block k begins: 8 s early, or 8 s before a fright that would otherwise fall into the run-up. A start in the middle of a fright is what groups forget worst. Never more than 24 s.
pub fn begins(s: &dyn Script, k: i64) -> i64 {
    let at = k * BLOCK - LEAD;
    let mut from = at;
    for (b, e) in s.frights(at, at + LEAD) { if e >= at && b < at + LEAD { from = from.min(b - LEAD); } }
    from.max(at - 2 * LEAD)
}
/// States of a company at every step of one block, with the second before it (the join) and the step after its end.
#[derive(Clone, Debug, PartialEq)]
pub struct Block { pub k: i64, pub n: usize, pub at: Vec<One>, pub steps: i64 }
impl Block {
    pub fn new(s: &dyn Script, k: i64) -> Block { Block::from(s, k, begins(s, k)) }
    pub fn from(s: &dyn Script, k: i64, from: i64) -> Block {
        let (n, law) = (s.count(), s.law());
        let start = |i| { let q: Plain = s.plain(i, from); One { p: q.p, v: q.v, a: O } };
        let mut a: Vec<One> = (0..n).map(start).collect();
        let mut b = Vec::with_capacity(n);
        let mut at = Vec::with_capacity(n * (BLOCK + JOIN + 2) as usize);
        for step in from..=(k + 1) * BLOCK + 1 {
            if step >= k * BLOCK - JOIN { at.extend_from_slice(&a); }
            let plan: Vec<Plain> = (0..n).map(|i| s.plain(i, step + 1)).collect();
            law.step(&a, &mut b, &|i| plan[i], &|i| s.whim(i, step), &s.threats(step), &|p| s.slope(p));
            std::mem::swap(&mut a, &mut b);
        }
        Block { k, n, at, steps: (k + 1) * BLOCK + 2 - from }
    }
    pub fn one(&self, i: usize, step: i64) -> One { self.at[(step - self.k * BLOCK + JOIN) as usize * self.n + i] }
}
/// The company at one step, over the join. `get` hands out blocks; whether it keeps them or makes them afresh changes nothing.
pub fn at_step(get: &dyn Fn(i64) -> std::rc::Rc<Block>, step: i64) -> Vec<One> {
    let n = get(step.div_euclid(BLOCK)).n;
    (0..n).map(|i| one_at(get, i, step)).collect()
}
/// The same for one member, without troubling the others.
pub fn one_at(get: &dyn Fn(i64) -> std::rc::Rc<Block>, i: usize, step: i64) -> One {
    let k = step.div_euclid(BLOCK);
    let left = (k + 1) * BLOCK - step;
    let p = get(k).one(i, step);
    if left > JOIN { return p; }
    let q = get(k + 1).one(i, step);
    let x = 1.0 - left as f64 / JOIN as f64;
    let w = ease(x);
    let dw = 30.0 * x * x * (1.0 - x) * (1.0 - x) / (JOIN as f64 * H);
    One { p: mixv(p.p, q.p, w), v: mixv(p.v, q.v, w) + (q.p - p.p) * dw, a: mixv(p.a, q.a, w) }
}
