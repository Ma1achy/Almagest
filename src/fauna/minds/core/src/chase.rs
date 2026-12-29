//! An encounter: a hunter, a herd and one animal it is after, in a single block from its own start (8 s of calm, then at most 60 s). Nothing joins in the middle.
//! The plan says who is after whom and whether it gets away. Where and when it ends is found by rehearsal: the same start is played with other approaches, burst times and
//! dodges until one ends as planned, and the plan then reads the place and the moment from that one. Nobody is ever pushed towards an end.
use crate::{block::Script, company::*, time::pick};
use rosse_motion::m::*;

/// What a body can do. Speeds m/s, pushes m/s^2.
#[derive(Clone, Copy, Debug)]
pub struct Body { pub top: f64, pub go: f64, pub brake: f64, /** Sideways grip: tight turns are what saves the lighter animal. */ pub grip: f64, /** s at top speed before it tires. */ pub wind: f64 }
/// A roe or small red deer and a wolf-sized sprinter (OURS, within what is published for impala and cheetah and scaled down; PRIOR).
pub const PREY: Body = Body { top: 14.0, go: 7.0, brake: 8.0, grip: 9.5, wind: 22.0 };
pub const HUNTER: Body = Body { top: 15.4, go: 8.0, brake: 7.0, grip: 6.8, wind: 7.5 };

impl Body {
    /// The push it can really give for the one it wants. `fresh` 1 .. 0.
    fn gives(&self, v: V, a: V, fresh: f64) -> V {
        let s = v.len();
        if s < 0.3 { return a * (self.go / (self.go * self.go + a.dot(a)).sqrt()); }
        let f = v * (1.0 / s);
        let along = a.dot(f);
        let side = (a - f * along).flat();
        let top = self.top * mix(0.62, 1.0, fresh);
        let along = if along > 0.0 { let m = self.go * (1.0 - s / top).max(0.0) * mix(0.6, 1.0, fresh) + 1e-6; m * (along / m).dtanh() } else { self.brake * (along / self.brake).dtanh() };
        let l = side.len();
        // slow animals cannot use their whole grip: a turn is at most about 5 rad/s
        let m = self.grip.min(5.0 * s) + 1e-6;
        let along = if s > top { along - 3.0 * (s - top) } else { along };
        f * along + side * (m * (l / m).dtanh() / l.max(1e-9))
    }
}
/// Ways of meeting the plan, kept so that they can be compared (`examples/ends.rs`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Way {
    /// No plan at all: the first rehearsal as it falls out.
    Free,
    /// Pushed all along by a field solved backwards from a planned place and moment.
    Field(V, f64),
    /// The rehearsal that ends nearest a planned place and moment; what is still missing is spread over the chase as a slow bend.
    Nearest(V, f64),
    /// The first rehearsal with the right outcome; the plan takes place and moment from it. This is the one we use.
    Told,
}
#[derive(Clone, Debug)]
pub struct Hunt { pub seed: u64, /** Which member it is after. */ pub target: usize, pub caught: bool, pub way: Way, /** Middle of the herd before, and where it gathers again. */ pub a: V, pub b: V }
/// Steps: calm run-up, whole length.
pub const CALM: i64 = 240;
pub const LONG: i64 = 240 + 1800;
pub const TRIES: u32 = 96;
#[derive(Clone, Debug, PartialEq)]
pub struct Run { pub n: usize, /** Herd, then the hunter, at every step from the start of the run-up. */ pub at: Vec<One>, /** Step and place of the catch. */ pub catch: Option<(i64, V)>, /** Step at which it gave up or caught. */ pub over: i64, pub burst: i64, pub tried: u32, /** Which rehearsal. */ pub take: u32, /** Steps worked out in all, over every rehearsal. */ pub steps: u64, /** Whether the outcome is the planned one. */ pub right: bool }
impl Run { pub fn one(&self, i: usize, step: i64) -> One { self.at[step as usize * (self.n + 1) + i] } }

impl Hunt {
    /// From which side, at what distance and when: read from the rehearsal's number alone.
    fn begin(&self, take: u32) -> (V, f64) {
        let c = |u: u64| pick(self.seed, take as i64, u);
        // it comes from beyond the herd, seen from where the herd will end; the first tries keep closest to that line
        let away = (self.a - self.b).flat().unit();
        let turned = turn(away, Z, (c(1) - 0.5) * 2.4);
        (self.a + turned * (34.0 + 14.0 * c(2)), 3.0 + 5.0 * c(3))
    }
    /// What is caught was slower that day: young, old, lame or slow to notice. The plan knows that it dies, so it may know why. The longer no rehearsal ends as planned, the lamer.
    pub fn weak(&self, take: u32) -> f64 { if !self.caught || self.way == Way::Free { 1.0 } else { 0.94 - 0.0035 * take as f64 } }
    pub fn solve(&self, s: &dyn Script, first: i64) -> Run {
        let (mut steps, mut seen) = (0, 0);
        let mut best: Option<(f64, Run)> = None;
        let tries = match self.way { Way::Free | Way::Field(..) => 1, _ => TRIES };
        for take in 0..tries {
            // it cannot lie in wait in a lake
            let (den, _) = self.begin(take);
            if !matches!(self.way, Way::Free | Way::Field(..)) && !(0..5).all(|k| s.open(mixv(den, self.a, k as f64 / 5.0))) && take + 1 < tries { continue; }
            let mut r = self.play(s, first, take, true);
            steps += r.over as u64; seen += 1;
            let ok = r.catch.is_some() == self.caught || matches!(self.way, Way::Free | Way::Field(..));
            let cost = match self.way { Way::Nearest(e, t) => { let p = r.one(self.target, r.over).p; (p - e).flat().len() + 4.0 * ((r.over - CALM) as f64 * H - t).abs() } _ => { // the herd should already be about where it will gather
                let (mut m, mut k, mut wet) = (O, 0.0, 0);
                for i in 0..r.n { let p = r.one(i, r.over).p; if p.0 < 5e6 { m += p; k += 1.0; for st in (r.burst..=r.over).step_by(15) { if !s.open(r.one(i, st).p) { wet += 1; } } } }
                ((m * (1.0 / f64::max(k, 1.0)) - self.b).flat().len() - 120.0).max(0.0) + 100.0 * wet as f64 } };
            let cost = if ok { cost } else { cost + 1e6 };
            if best.as_ref().map_or(true, |b| cost < b.0) { r.take = take; r.right = ok; best = Some((cost, r)); }
            if matches!(self.way, Way::Told) && best.as_ref().unwrap().0 <= 0.0 { break; }
            // enough is enough: after a third of the tries any right ending will do
            if matches!(self.way, Way::Told) && take > TRIES / 3 && best.as_ref().unwrap().0 < 1e6 { break; }
        }
        let take = best.unwrap().1.take;
        let mut r = self.play(s, first, take, false);
        r.steps = steps + LONG as u64; r.take = take; r.tried = seen;
        r.right = r.catch.is_some() == self.caught;
        if let Way::Nearest(e, t) = self.way { self.bend(&mut r, e, t); }
        r
    }
    /// Spreads what is missing in place over the way from the burst to the end. (The moment is left as it is and reported.)
    fn bend(&self, r: &mut Run, e: V, _t: f64) {
        let miss = (e - r.one(self.target, r.over).p).flat();
        for st in 0..r.at.len() / (r.n + 1) { let x = (st as f64 - r.burst as f64) / (r.over - r.burst) as f64; let w = ease(x); let xs = sat(x); let dw = 30.0 * xs * xs * (1.0 - xs) * (1.0 - xs) / ((r.over - r.burst) as f64 * H);
            // the rest of the herd lets go of it again while it gathers
            let back = 1.0 - ease((st as f64 - r.over as f64) / 450.0);
            for i in 0..=r.n { let o = &mut r.at[st * (r.n + 1) + i]; let k = if i == self.target && r.catch.is_some() || i == r.n { 1.0 } else { back }; o.p += miss * (w * k); o.v += miss * (dw * k); } }
    }
    /// One rehearsal. `short` stops when the chase is decided.
    fn play(&self, s: &dyn Script, first: i64, take: u32, short: bool) -> Run {
        let (n, law) = (s.count(), s.law());
        let (den, wait) = self.begin(take);
        let mut wait = wait;
        if let Way::Field(e, t) = self.way { wait = (t - (e - self.a).flat().len() / 10.5).max(1.0); }
        let burst = CALM + (wait * 30.0) as i64;
        let weak = self.weak(take);
        let c = |i: usize, u: u64| pick(self.seed ^ 0xC4A5E, take as i64 * 64 + i as i64, u);
        let mut old: Vec<One> = (0..n).map(|i| { let q = s.plain(i, first); One { p: q.p, v: q.v, a: O } }).collect();
        old.push(One { p: den, v: O, a: O });
        let mut new: Vec<One> = Vec::with_capacity(n + 1);
        let mut at = Vec::with_capacity(LONG as usize * (n + 1));
        let mut catch: Option<(i64, V)> = None;
        let mut over = i64::MAX;
        let calm = Law { pull: law.pull, ..law };
        let end = match self.way { Way::Field(e, t) => Some((e, CALM + (t * 30.0) as i64)), _ => None };
        let mut last = LONG;
        // when each takes fright: those near it first, then as a wave through the herd
        let mut fright = vec![i64::MAX; n];
        for st in 0..=LONG {
            at.extend_from_slice(&old);
            if st == last { break; }
            let h = old[n];
            let since = (st - burst) as f64 * H;
            if st == burst { for i in 0..n { fright[i] = burst + ((0.10 + (old[i].p - h.p).len() / 70.0 + 0.25 * c(i, 1)) * 30.0) as i64; } }
            // decided?
            let d = old[self.target].p - h.p;
            if over == i64::MAX && since > 0.0 {
                let met = d.len() < 1.15;
                let planned = end.map(|(_, e)| st >= e);
                if planned.unwrap_or(met) && (end.is_none() || self.caught) { catch = Some((st, old[self.target].p)); over = st; }
                else if planned == Some(true) || (end.is_none() && ((since > 10.0 && d.len() > 9.0) || since > 17.0)) { over = st; }
                if over == st && short { last = st + 1; }
            }
            let done = st >= over;
            let plan: Vec<Plain> = (0..n).map(|i| s.plain(i, first + st + 1)).collect();
            // from flight to gathering: only after the hunter has stopped
            let calms = if done { smooth(30.0, 170.0, (st - over) as f64) } else { 0.0 };
            new.clear();
            for i in 0..n {
                let me = old[i];
                if !plan[i].here { new.push(One { p: plan[i].p, v: O, a: O }); continue; }
                let (gone, own) = (i == self.target && catch.is_some(), i == self.target);
                let mut a;
                if gone {
                    // down within its own length or two
                    a = me.v * -4.5;
                } else if st < fright[i] {
                    a = calm.push(i, &old[..n], &plan[i], s.whim(i, first + st), &[], s.slope(me.p)).0;
                } else {
                    let loose = Law { pull: 0.0, off: 9.0, with: 1.6, gap: law.gap, whim: 0.0, speed: PREY.top * 0.6, fast: PREY.top, ..law };
                    let room = loose.push(i, &old[..n], &plan[i], O, &[], s.slope(me.p)).0;
                    let from = (me.p - h.p).flat();
                    let l = from.len();
                    let mut way = from.unit();
                    let ran = (st - fright[i]) as f64 * H;
                    if own {
                        // it runs, and when the hunter is upon it, it throws itself aside; which side is chance of the dodge's number
                        let k = ((since * 0.75) + c(63, 5)).floor() as i64;
                        let side = if pick(self.seed ^ 0xD0D6E, take as i64 * 128 + k, 1) < 0.5 { -1.0 } else { 1.0 };
                        let hot = smooth(8.0, 3.0, l);
                        let f = me.v.unit();
                        // between dodges it does not run straight either
                        let weave = 0.42 * wander(since * 0.55, self.seed ^ (take as u64) << 8 ^ 0x3EA) * (1.0 - hot);
                        way = turn(mixv(f, way, mix(0.75, 0.35, hot)).unit(), Z, side * 1.25 * hot + weave);
                    } else {
                        // the others run with the herd and out of its line; once it has passed they swing round
                        let d = (h.p - old[self.target].p).len().max(1.0);
                        let passed = smooth(-2.0, 10.0, -(from.dot(h.v.unit())));
                        way = (way + me.v.unit() * 0.8 + from.off(h.v.unit()).unit() * (0.5 + 0.4 * passed) * (12.0 / (d + 6.0)).min(1.0)).unit();
                        // each picks its own way over the ground
                        way = turn(way, Z, 0.55 * wander(since * 0.7, self.seed ^ (i as u64 * 131 + 7)));
                    }
                    let pace = if own { PREY.top * weak } else { PREY.top * (0.80 + 0.12 * c(i, 2)) * mix(1.0, 0.7, smooth(25.0, 70.0, l)) };
                    a = (way * pace - me.v) * 2.2 + room;
                    let body = if own { Body { top: PREY.top * weak, ..PREY } } else { PREY };
                    a = body.gives(me.v, a, 1.0 - 0.5 * smooth(PREY.wind * 0.6, PREY.wind, ran));
                    // the field may ask for more than the body has: the plan must hold
                    if let (Some((e, te)), true, false) = (end, own, done) { a = a * smooth(0.3, 3.0, (te - st) as f64 * H); let q = to_go(me, e, te - st); a += q * (40.0 / (1600.0 + q.dot(q)).sqrt()); }
                    if calms > 0.0 {
                        // back to its place at a trot, then a walk, then the ordinary law
                        let q = &plan[i];
                        let need = q.p - me.p; let l = need.len();
                        let left = ((LONG - 240 - st) as f64 * H).max(1.0);
                        let v = q.v + need * ((l * 0.7).min((1.25 * l / left).max(1.1)).min(9.0) / l.max(1e-6));
                        let home = (v - me.v) * 1.8 + loose_off(&law, i, &old[..n]);
                        let rest = calm.push(i, &old[..n], q, s.whim(i, first + st), &[], s.slope(me.p)).0;
                        a = mixv(a, mixv(rest, home, smooth(1.5, 4.0, l)), calms);
                    }
                }
                a.2 = 0.0;
                let a = me.a + (a - me.a) * (H / (law.lag * 0.5 + H));
                let v = me.v + a * H;
                new.push(One { p: me.p + (me.v + v) * (0.5 * H), v, a });
            }
            // the hunter: creeps, bursts, cuts the corner, gives up or feeds
            let q = old[self.target];
            let a = if st < burst {
                let creep = mix(0.55, 1.1, smooth(20.0, 45.0, d.len())) * if d.len() < 14.0 { 0.2 } else { 1.0 };
                (d.flat().unit() * (creep * smooth(0.0, 60.0, st as f64)) - h.v) * 1.5
            } else if !done {
                let l = d.flat().len();
                let ahead = (l / 12.0).min(0.9);
                let aim = (d + q.v * ahead).flat().unit();
                let fresh = 1.0 - smooth(HUNTER.wind, HUNTER.wind + 8.0, since);
                let lunge = 1.0 + 0.10 * smooth(5.0, 2.0, l);
                let mut a = (aim * (HUNTER.top * lunge) - h.v) * 3.0;
                if end.is_some() && !self.caught { a = a * 0.8; }
                let a = Body { top: HUNTER.top * lunge, ..HUNTER }.gives(h.v, a, fresh);
                if let (Some((e, te)), true) = (end, self.caught) { let q = to_go(h, e, te - st); a * smooth(0.3, 3.0, (te - st) as f64 * H) + q * (40.0 / (1600.0 + q.dot(q)).sqrt()) } else { a }
            } else if let Some((_, _)) = catch {
                let l = d.flat().len();
                (d.flat().unit() * (2.0 * (l - 0.55)).clamp(-1.0, 6.0) + q.v * 0.9 - h.v) * 6.0
            } else {
                // it pulls up, stands blown, then walks off the way it came
                let walk = smooth(5.0, 9.0, (st - over) as f64 * H);
                ((den - h.p).flat().unit() * (1.0 * walk) - h.v) * mix(0.9, 1.4, walk)
            };
            let a = h.a + (a - h.a) * (H / (0.08 + H));
            let v = (h.v + a * H).flat();
            new.push(One { p: h.p + (h.v + v) * (0.5 * H), v, a });
            std::mem::swap(&mut old, &mut new);
        }
        if over == i64::MAX { over = at.len() as i64 / (n as i64 + 1) - 1; }
        Run { n, at, catch, over, burst, tried: 0, take, steps: 0, right: false }
    }
}
/// The push that brings a body to a place at a moment with the least effort: three times what it would miss by, over the square of the time left. The backwards solution in closed form.
fn to_go(me: One, e: V, steps: i64) -> V { let t = (steps as f64 * H).max(0.12); (e - me.p - me.v * t).flat() * (3.0 / (t * t)) }
fn loose_off(law: &Law, i: usize, old: &[One]) -> V { Law { pull: 0.0, whim: 0.0, ..*law }.push(i, old, &Plain::default(), O, &[], O).0 }
