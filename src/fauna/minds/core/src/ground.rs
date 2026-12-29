//! The processor's ground: a small country of 8 km by 8 km for these tests, and the coarse map that paths are found on. Nothing here is read back from a card.
use rosse_motion::m::*;
use std::cmp::Reverse;
use std::collections::BinaryHeap;

pub const SIDE: f64 = 8192.0;
/// Cells of 32 m, 256 to a side.
pub const CELL: f64 = 32.0;
pub const N: i64 = 256;
/// Most cells a search may open. Counted, never timed.
pub const NODES: usize = 20_000;

/// Smooth hills from whole-number corners.
fn hill(x: f64, y: f64, seed: u64) -> f64 {
    let (i, j) = (x.floor(), y.floor());
    let g = |a: f64, b: f64| chance(hash(seed, a as i64 as u64), b as i64 as u64) * 2.0 - 1.0;
    let (u, v) = (ease(x - i), ease(y - j));
    mix(mix(g(i, j), g(i + 1.0, j), u), mix(g(i, j + 1.0), g(i + 1.0, j + 1.0), u), v)
}
#[derive(Clone)]
pub struct Ground { pub seed: u64, cost: Vec<u16> }
impl Ground {
    pub fn new(seed: u64) -> Ground {
        let mut g = Ground { seed, cost: vec![] };
        g.cost = (0..N * N).map(|c| {
            let p = Ground::middle(c);
            if g.wet(p.0, p.1) { return 0; }
            let e = 8.0;
            let s = ((g.at(p.0 + e, p.1) - g.at(p.0 - e, p.1)).powi_(2) + (g.at(p.0, p.1 + e) - g.at(p.0, p.1 - e)).powi_(2)).sqrt() / (2.0 * e);
            if s > 0.55 { 0 } else { 10 + (s * 60.0) as u16 }
        }).collect();
        g
    }
    pub fn at(&self, x: f64, y: f64) -> f64 {
        62.0 * hill(x / 1700.0, y / 1700.0, self.seed) + 17.0 * hill(x / 420.0, y / 420.0, self.seed ^ 1) + 2.4 * hill(x / 75.0, y / 75.0, self.seed ^ 2) + 0.22 * hill(x / 9.0, y / 9.0, self.seed ^ 3) + 0.04 * hill(x / 1.7, y / 1.7, self.seed ^ 4)
    }
    pub fn level(&self) -> f64 { -24.0 }
    pub fn wet(&self, x: f64, y: f64) -> bool { self.at(x, y) < self.level() }
    pub fn cell(p: V) -> i64 { let f = |x: f64| ((x + 0.5 * SIDE) / CELL).floor().clamp(0.0, N as f64 - 1.0) as i64; f(p.1) * N + f(p.0) }
    pub fn middle(c: i64) -> V { V((c.rem_euclid(N) as f64 + 0.5) * CELL - 0.5 * SIDE, (c.div_euclid(N) as f64 + 0.5) * CELL - 0.5 * SIDE, 0.0) }
    pub fn open(&self, p: V) -> bool { p.0.abs() < 0.5 * SIDE - 100.0 && p.1.abs() < 0.5 * SIDE - 100.0 && self.cost[Ground::cell(p) as usize] > 0 && !self.wet(p.0, p.1) }
    /// Push down the slope at the size a hoof feels, m/s^2.
    pub fn slope(&self, p: V) -> V { let e = 0.5; V(self.at(p.0 - e, p.1) - self.at(p.0 + e, p.1), self.at(p.0, p.1 - e) - self.at(p.0, p.1 + e), 0.0) * (3.0 / (2.0 * e)) }
    /// How good the grazing is, 0..1.
    pub fn food(&self, x: f64, y: f64) -> f64 { 0.5 + 0.5 * hill(x / 1.3, y / 1.3, self.seed ^ 7) }
    /// Cells from one place to another over whole-number costs. Ties go to the lower cell number. Out of cells to open: the way to the best one reached.
    pub fn path(&self, a: V, b: V) -> (Vec<i64>, usize) {
        let (s, e) = (Ground::cell(a), Ground::cell(b));
        let guess = |c: i64| { let (dx, dy) = ((c % N - e % N).abs(), (c / N - e / N).abs()); (10 * (dx.max(dy)) + 4 * dx.min(dy)) as u32 * 10 };
        let mut best = vec![u32::MAX; (N * N) as usize];
        let mut from = vec![-1i64; (N * N) as usize];
        let mut h = BinaryHeap::new();
        best[s as usize] = 0;
        h.push(Reverse((guess(s), s)));
        let (mut near, mut opened) = ((guess(s), s), 0);
        while let Some(Reverse((f, c))) = h.pop() {
            let g = best[c as usize];
            if f > g + guess(c) { continue; }
            opened += 1;
            if (guess(c), c) < near { near = (guess(c), c); }
            if c == e || opened >= NODES { break; }
            let (x, y) = (c % N, c / N);
            for (dx, dy, l) in [(0, -1, 10u32), (-1, 0, 10), (1, 0, 10), (0, 1, 10), (-1, -1, 14), (1, -1, 14), (-1, 1, 14), (1, 1, 14)] {
                let (u, v) = (x + dx, y + dy);
                if u < 0 || v < 0 || u >= N || v >= N { continue; }
                let d = v * N + u;
                let k = self.cost[d as usize] as u32;
                if k == 0 || (dx != 0 && dy != 0 && (self.cost[(y * N + u) as usize] == 0 || self.cost[(v * N + x) as usize] == 0)) { continue; }
                let q = g + l * k;
                if q < best[d as usize] || (q == best[d as usize] && c < from[d as usize]) { best[d as usize] = q; from[d as usize] = c; h.push(Reverse((q + guess(d), d))); }
            }
        }
        let mut p = vec![near.1];
        while from[p[p.len() - 1] as usize] >= 0 { p.push(from[p[p.len() - 1] as usize]); }
        p.reverse();
        (p, opened)
    }
}
trait Sq { fn powi_(self, n: i32) -> f64; }
impl Sq for f64 { fn powi_(self, n: i32) -> f64 { self.dpowi(n) } }

/// A way laid smoothly over the cells of a path, read by the distance gone.
#[derive(Clone, Debug)]
pub struct Route { p: Vec<V>, at: Vec<f64>, pub len: f64 }
const CUT: usize = 6;
impl Route {
    pub fn new(g: &Ground, a: V, b: V) -> Route {
        let (c, _) = g.path(a, b);
        let mut k: Vec<V> = vec![a];
        if c.len() > 2 { k.extend(c[1..c.len() - 1].iter().map(|c| Ground::middle(*c))); }
        k.push(b);
        Route::through(&k)
    }
    /// Runs near the points and through both ends (a cubic B-spline).
    pub fn through(k: &[V]) -> Route {
        // twice softened first: cells make stairs
        let mut k = k.to_vec();
        for _ in 0..2 { let o = k.clone(); for i in 1..k.len().max(1) - 1 { k[i] = (o[i - 1] + o[i] * 2.0 + o[i + 1]) * 0.25; } }
        let n = k.len();
        let q = |i: i64| if i < 0 { k[0] * 2.0 - k[(-i) as usize % n] } else if i as usize >= n { k[n - 1] * 2.0 - k[(2 * n - 2 - i as usize) % n] } else { k[i as usize] };
        let mut p = vec![];
        for i in 0..n as i64 - 1 { for j in 0..CUT { let t = j as f64 / CUT as f64; let (t2, t3) = (t * t, t * t * t);
            p.push((q(i - 1) * (1.0 - 3.0 * t + 3.0 * t2 - t3) + q(i) * (4.0 - 6.0 * t2 + 3.0 * t3) + q(i + 1) * (1.0 + 3.0 * t + 3.0 * t2 - 3.0 * t3) + q(i + 2) * t3) * (1.0 / 6.0)); } }
        p.push(k[n - 1]);
        let mut at = vec![0.0];
        for i in 1..p.len() { at.push(at[i - 1] + (p[i] - p[i - 1]).len()); }
        let len = at[at.len() - 1];
        Route { p, at, len }
    }
    /// Place and direction after s metres.
    pub fn read(&self, s: f64) -> (V, V) {
        let s = s.clamp(0.0, self.len);
        let i = self.at.partition_point(|a| *a <= s).clamp(1, self.at.len() - 1);
        let (a, b) = (self.p[i - 1], self.p[i]);
        let l = (self.at[i] - self.at[i - 1]).max(1e-9);
        // direction turns evenly along each piece, so there is no kink where pieces meet
        let d = |j: usize| (self.p[(j + 1).min(self.p.len() - 1)] - self.p[j.max(1) - 1]).unit();
        let u = (s - self.at[i - 1]) / l;
        (hermite(a, d(i - 1), b, d(i), l, u), mixv(d(i - 1), d(i), u).unit())
    }
}
/// Distance gone at time t on a walk of length len at speed v, with an even start and stop of r seconds.
pub fn gone(t: f64, len: f64, v: f64) -> f64 {
    let r = 2.5f64.min(len / v);
    let whole = len / v + r;
    if t <= 0.0 { 0.0 } else if t >= whole { len } else {
        // speed rises along a smooth curve; its sum is x^3 - x^4/2 of the unit ramp
        let up = |x: f64| { let x = sat(x); x * x * x - 0.5 * x * x * x * x };
        v * (r * up(t / r) + (t - r).max(0.0)) - v * (((t - (whole - r)).max(0.0)) - r * up((t - (whole - r)) / r))
    }
}
pub fn takes(len: f64, v: f64) -> f64 { len / v + 2.5f64.min(len / v) }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_walk_ends_where_it_should() {
        for len in [0.5, 2.0, 40.0, 900.0] { let t = takes(len, 1.25); assert!((gone(t - 1e-9, len, 1.25) - len).abs() < 1e-6); let mut last = 0.0; for i in 0..=1000 { let s = gone(t * i as f64 / 1000.0, len, 1.25); assert!(s >= last - 1e-12 && s - last < 1.3 * t / 1000.0 + 1e-9, "{len} {i} {s} {last}"); last = s; } }
    }
    #[test]
    fn ways_keep_dry() {
        let g = Ground::new(11);
        let wet = (0..N * N).filter(|c| g.cost[*c as usize] == 0).count();
        println!("{:.1} % closed", wet as f64 * 100.0 / (N * N) as f64);
        let mut n = 0;
        for i in 0..40u64 { let p = |k| V((chance(i, k) - 0.5) * 6000.0, (chance(i, k + 9) - 0.5) * 6000.0, 0.0); let (a, b) = (p(1), p(2)); if !g.open(a) || !g.open(b) { continue; } let (c, o) = g.path(a, b); assert!(o <= NODES); if *c.last().unwrap() != Ground::cell(b) { continue; } n += 1; let w = Route::new(&g, a, b); assert!((w.read(0.0).0 - a).len() < 1e-6 && (w.read(w.len).0 - b).len() < 1e-6); }
        assert!(n > 10);
    }
}
