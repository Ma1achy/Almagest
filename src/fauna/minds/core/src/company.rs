//! Reaction: a company of at most 64 that keeps its places in the plan, keeps off each other, keeps up with its neighbours and shies from what the plan sends by.
//! Everyone reads step n and writes step n + 1, in order of address. What it does at a step depends only on the last step, the plan and hash(address, step).
use rosse_motion::m::*;

pub const H: f64 = 1.0 / 30.0;
pub const MOST: usize = 64;

/// Where the plan would have a member at one step, with no reaction: its plain pose.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Plain { pub p: V, pub v: V, /** False before its birth and after its death: it then stands nowhere and nobody heeds it. */ pub here: bool }
impl Default for Plain { fn default() -> Plain { Plain { p: O, v: O, here: true } } }
/// Where the absent are kept, each in a place of its own out of everyone's reach.
pub fn nowhere(i: usize) -> Plain { Plain { p: V(1e7 + 1e4 * i as f64, 1e7, 0.0), v: O, here: false } }
/// What reacts: place, speed, and the push of the muscles, which lags.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct One { pub p: V, pub v: V, pub a: V }
/// Something to shy from. A formula of the plan, never another company's reaction.
#[derive(Clone, Copy, Debug)]
pub struct Threat { pub p: V, pub v: V, pub fear: f64 }

#[derive(Clone, Copy, Debug)]
pub struct Law {
    /// Room each wants, m, middle to middle.
    pub gap: f64,
    /// Usual and top speed, m/s.
    pub speed: f64, pub fast: f64,
    /// Pull back to the plan, rad/s, damped just enough not to swing. This is what makes the start wear off.
    pub pull: f64,
    /// Share by which it heeds neighbours' speeds, 1/s, and how hard it keeps off, m/s^2.
    pub with: f64, pub off: f64,
    /// Own whims, m/s^2.
    pub whim: f64,
    /// Lag of the muscles, s.
    pub lag: f64,
    /// True on the ground: no up or down of its own.
    pub ground: bool,
}
/// Falls smoothly to exactly 0 at x = 1, so a neighbour that comes or goes never makes a jump. (The seven nearest do: when two swap rank the push jumps, and a jump is where memory comes from.)
fn near(x: f64) -> f64 { if x >= 1.0 { 0.0 } else { let k = 1.0 - x * x; k * k } }

impl Law {
    /// Furthest anyone may be from its plan, m.
    pub fn leash(&self) -> f64 { 4.0 * self.gap.max(1.0) }
    /// Push on member i. `t` seconds is only read by the whims and must be a formula of the step's number.
    pub fn push(&self, i: usize, old: &[One], plan: &Plain, whim: V, fear: &[Threat], slope: V) -> (V, f64) {
        let me = &old[i];
        let (mut off, mut with, mut n) = (O, O, 0.0);
        for (j, q) in old.iter().enumerate() {
            if j == i { continue; }
            let d = me.p - q.p;
            let l2 = d.dot(d);
            let r = 2.6 * self.gap;
            if l2 >= r * r { continue; }
            let l = l2.sqrt();
            let w = near(l / r);
            with += (q.v - me.v) * w;
            n += w;
            // softened so that it has no edge at touching
            let k = near(l / (1.15 * self.gap));
            off += d * (k / (l2 + 0.04 * self.gap * self.gap).sqrt());
        }
        let mut alarm = 0.0f64;
        let mut flee = O;
        for h in fear {
            let d = me.p - h.p;
            let l = d.len();
            let s = near((l / h.fear).min(1.0));
            if s <= 0.0 { continue; }
            let way = h.v.unit();
            let side = d.off(way);
            // aside from its line; dead ahead the side is chosen by the plan's own side
            let side = (side + (plan.p - h.p).off(way) * 0.5) * (1.0 / (side.len() + 0.15 * h.fear));
            flee += (side + d * (0.5 / (l + 0.1 * h.fear))) * s;
            alarm = alarm.max(s);
        }
        let w = self.pull;
        let mut a = (plan.p - me.p) * (w * w) + (plan.v - me.v) * (2.0 * w) + off * self.off + with * (self.with / (1.0 + n)) + whim * self.whim + flee * (2.2 * self.fast) + slope;
        if self.ground { a.2 = 0.0; }
        let most = mix(3.0 + 2.0 * self.speed, 1.6 * self.fast, alarm);
        let l = a.len();
        // tops out smoothly
        (a * (most / (most * most + l * l).sqrt()), alarm)
    }
    /// All read `old`, all write `new`.
    pub fn step(&self, old: &[One], new: &mut Vec<One>, plan: &dyn Fn(usize) -> Plain, whim: &dyn Fn(usize) -> V, fear: &[Threat], slope: &dyn Fn(V) -> V) {
        new.clear();
        for i in 0..old.len() {
            let (me, pl) = (old[i], plan(i));
            if !pl.here || me.p.0 > 5e6 { new.push(One { p: pl.p, v: pl.v, a: O }); continue; }
            let (want, alarm) = self.push(i, old, &pl, whim(i), fear, slope(me.p));
            let a = me.a + (want - me.a) * (H / (self.lag + H));
            let v = me.v + a * H;
            let top = mix(1.6 * self.speed.max(pl.v.len()), self.fast, alarm).max(1.15 * pl.v.len());
            let s = v.len();
            // untouched below 0.85 of the top, then rounded off
            let c = 0.85 * top;
            let v = if s > c { v * ((c + (top - c) * ((s - c) / (top - c)).dtanh()) / s) } else { v };
            new.push(One { p: me.p + (me.v + v) * (0.5 * H), v, a });
        }
    }
}
/// Between two steps, by a cubic.
pub fn between(a: &One, b: &One, s: f64) -> (V, V) {
    let v = { let k = 1.0 - s; (a.p - b.p) * (-6.0 * s * k / H) + a.v * (k * (1.0 - 3.0 * s)) + b.v * (s * (3.0 * s - 2.0)) };
    (hermite(a.p, a.v, b.p, b.v, H, s), v)
}
