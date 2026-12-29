//! Where every animal of the region is by plan, and how its company bends that. The day is cut into twelve windows of two hours; a window names the place where a group will be, the way there is
//! found on the coarse map, and each member has its own place, its own delay and its own mouthfuls. All of it is read from the window's number: nobody has to have been watching.
use crate::{block::*, body::Track, chase::*, company::*, ground::*, places, plan::*, time::*};
use rosse_motion::{m::*, walk::Order};
use std::cell::{OnceCell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;

/// Seconds and group steps in a window; windows in a day.
pub const WIN: i64 = 7200;
pub const WINS: i64 = WIN * GROUP_HZ;
pub const PARTS: i64 = 12;
/// Seconds from one mouthful's place to the next, and the time after which a group has surely arrived.
const BOUT: f64 = 16.0;
const THERE: f64 = 2400.0;
/// Metres a second a grazing group creeps on.
const CREEP: f64 = 0.045;

pub type Group = (Kind, u16);
/// An encounter as it plays out. Worked out when first asked for, from its own start.
pub struct Encounter { pub first: i64, pub plan: Planned, pub group: Group, pub hunt: Hunt, run: OnceCell<Rc<Run>> }
impl Encounter { pub fn last(&self) -> i64 { self.first + LONG } }
/// One window of one group.
struct Stay { from: V, to: V, way: Route, v: f64, creep: V, hunt: Option<Rc<Encounter>>, /** Seats of all members in the window before and in this one. */ seats: Vec<(V, V)> }

pub struct Region { pub seed: u64, pub ground: Ground, pub books: Books, stays: RefCell<HashMap<(Group, i64), Rc<Stay>>>, blocks: RefCell<HashMap<(Group, i64), Rc<Block>>>, meets: RefCell<HashMap<(i64, usize), Rc<Encounter>>>, /** Steps of members worked out so far, for the costs. */ pub work: std::cell::Cell<u64> }
impl Region {
    pub fn new(seed: u64) -> Region { Region { seed, ground: Ground::new(seed), books: Books::new(seed), stays: Default::default(), blocks: Default::default(), meets: Default::default(), work: Default::default() } }
    /// Drops everything kept. Nothing may change by it.
    pub fn forget(&self) { self.stays.borrow_mut().clear(); self.blocks.borrow_mut().clear(); self.meets.borrow_mut().clear(); }
    fn key(&self, g: Group, n: i64, u: u64) -> u64 { key(hash(self.seed ^ 0x9E6, (g.0 as u64) << 16 | g.1 as u64), n, u) }

    // ---- where a group is bound
    pub fn home(&self, g: Group) -> (V, f64) {
        let (c, r) = match g.0 { Kind::Deer => (V([-1.0, 1.0, -1.0, 1.0][g.1 as usize] * 1900.0, [-1.0, -1.0, 1.0, 1.0][g.1 as usize] * 1900.0, 0.0), 650.0), Kind::Boar => (V([0.0, -2600.0, 2500.0][g.1 as usize], [0.0, 300.0, -200.0][g.1 as usize], 0.0), 420.0), Kind::Hunter => (V([-1500.0, 1500.0][g.1 as usize], 0.0, 0.0), 1800.0), Kind::Bird => (O, 1200.0) };
        (c, r)
    }
    fn open_round(&self, p: V, r: f64) -> bool { self.ground.open(p) && (0..8).all(|k| { let a = TAU * k as f64 / 8.0; let d = V(a.dcos(), a.dsin(), 0.0); self.ground.open(p + d * r) && self.ground.open(p + d * (0.5 * r)) }) }
    /// An open place in the group's country for a numbered purpose; `room` m of open ground round it if there is any such place.
    fn pick(&self, g: Group, n: i64, room: f64) -> V {
        let (c, r) = self.home(g);
        for want in [room, 40.0, 0.0] { for t in 0..48u64 { let k = self.key(g, n, 100 + t); let a = TAU * chance(k, 1); let p = c + V(a.dcos(), a.dsin(), 0.0) * (r * chance(k, 2).sqrt()); if self.open_round(p, want) { return p; } } }
        // a country under water: the nearest dry cell, lower numbers first
        let mut best = (f64::MAX, O); for q in 0..N * N { let p = Ground::middle(q); let d = (p - c).len(); if d < best.0 && self.ground.open(p) { best = (d, p); } } best.1
    }
    /// The hunt that falls into a window for a herd or a hunter.
    fn meeting(&self, g: Group, w: i64) -> Option<Rc<Encounter>> {
        if g.0 != Kind::Deer && g.0 != Kind::Hunter { return None; }
        let part = w.rem_euclid(PARTS); if part != 3 && part != 8 { return None; }
        let y = (w * WIN).div_euclid(YEAR); let b = self.books.year(y);
        let n = b.hunts.iter().position(|h| h.at.div_euclid(WIN) == w && (if g.0 == Kind::Deer { h.prey.group } else { h.hunter.group }) == g.1)?;
        if let Some(e) = self.meets.borrow().get(&(y, n)) { return Some(e.clone()); }
        let plan = b.hunts[n]; let group = (Kind::Deer, plan.prey.group);
        let a = self.pick(group, w, 170.0);
        // where it will gather again: open ground a hundred metres and more away
        let mut to = a; for t in 0..40u64 { let k = hash(plan.seed, 50 + t); let q = TAU * chance(k, 1); let p = a + V(q.dcos(), q.dsin(), 0.0) * (110.0 + 40.0 * chance(k, 2)); if self.open_round(p, if t < 24 { 40.0 } else { 0.0 }) { to = p; break; } }
        let e = Rc::new(Encounter { first: plan.at * GROUP_HZ, plan, group, hunt: Hunt { seed: plan.seed, target: plan.prey.slot as usize, caught: plan.caught, way: Way::Told, a, b: to }, run: OnceCell::new() });
        self.meets.borrow_mut().insert((y, n), e.clone()); Some(e)
    }
    pub fn run(&self, e: &Encounter) -> Rc<Run> { e.run.get_or_init(|| { let r = e.hunt.solve(&Herd { r: self, g: e.group }, e.first); self.work.set(self.work.get() + r.steps * r.n as u64); Rc::new(r) }).clone() }
    /// Where the group means to be at the end of window w if nothing happens in it.
    fn anchor(&self, g: Group, w: i64) -> V {
        let (day, part) = (w.div_euclid(PARTS), w.rem_euclid(PARTS));
        if g.0 == Kind::Hunter {
            if let Some(e) = self.meeting(g, w) { return self.run(&e).one(e.hunt_n(self), 0).p; }
            // on its way to a hunt it is already near; after a kill it stays by it for ten hours
            if let Some(e) = self.meeting(g, w + 1) { let a = e.hunt.a; let k = plan_side(e.plan.seed); for t in 0..16 { let p = a + turn(X, Z, k + 0.7 * t as f64) * 620.0; if self.ground.open(p) { return p; } } return a; }
            for back in 1..=5 { if let Some(e) = self.meeting(g, w - back) { if e.plan.caught { return self.after(&e, true); } } }
        }
        // nights and noons are spent where the group lies down; the same number, the same place
        let n = match part { 0 | 1 => day * PARTS, 10 | 11 => (day + 1) * PARTS, 5 | 6 => day * PARTS + 4, p => day * PARTS + p };
        if n.rem_euclid(PARTS) == part || part >= 10 || part < 2 || part == 5 || part == 6 { let h = self.meeting(g, n); if let Some(e) = h { return e.hunt.a; } }
        self.pick(g, n, 0.0)
    }
    /// Where a group, or the hunter, is once an encounter is over.
    fn after(&self, e: &Encounter, hunter: bool) -> V { if hunter { let r = self.run(e); r.one(r.n, LONG).p } else { e.hunt.b } }
    fn end(&self, g: Group, w: i64) -> V { match self.meeting(g, w) { Some(e) => self.after(&e, g.0 == Kind::Hunter), None => self.anchor(g, w) } }
    fn stay(&self, g: Group, w: i64) -> Rc<Stay> {
        if let Some(s) = self.stays.borrow().get(&(g, w)) { return s.clone(); }
        let hunt = self.meeting(g, w);
        let (from, to) = (self.end(g, w - 1), self.anchor(g, w));
        let k = self.key(g, w, 3); let a = TAU * chance(k, 1);
        let part = w.rem_euclid(PARTS);
        let creep = if grazes(g.0, part) && hunt.is_none() { V(a.dcos(), a.dsin(), 0.0) * CREEP } else { O };
        let creep = if creep.len() > 0.0 && !self.open_round(to - creep * 2400.0, 150.0) { O } else { creep };
        let way = Route::new(&self.ground, from, to - creep * (WIN as f64 - THERE));
        let v = f64::max(match g.0 { Kind::Hunter => 1.7, _ => 1.25 }, way.len / (THERE - 200.0));
        let s = Rc::new(Stay { from, to, way, v, creep, hunt, seats: (0..g.0.slots() as usize).map(|i| (self.seat(g, i, w - 1), self.seat(g, i, w))).collect() });
        let mut m = self.stays.borrow_mut(); if m.len() > 400 { m.clear(); } m.insert((g, w), s.clone()); s
    }

    // ---- where a member is within it
    /// Its own place round the middle: a calf's is beside its mother's until the next spring.
    fn seat(&self, g: Group, slot: usize, w: i64) -> V {
        if g.0.slots() == 1 { return O; }
        let y = (w * WIN).div_euclid(YEAR); let b = self.books.year(y); let id = b.holder(g.0, g.1, slot as u16);
        let own = |s: usize| { let q = places::on_ground(s, 3.6); turn(q, Z, TAU * chance(self.key(g, 0, 8), 1)) };
        if id.born == y { if let Some(q) = b.births.iter().find(|q| q.id == id) { if let Some(m) = q.mother { let s = if slot % 2 == 0 { 1.0 } else { -1.0 }; let alive = b.deaths.iter().find(|d| d.id == m).is_none_or(|d| d.at > w * WIN + WIN); if alive { return own(m.slot as usize) + V(-0.45, 1.15 * s, 0.0); } } } }
        own(slot)
    }
    /// Mouthful j of a member: where it stands for it, from the end place of the window. None of them asks what was eaten before: a bite is chosen by the food there, and the herd creeps on, so no place is eaten twice in a stay.
    fn bite(&self, g: Group, slot: usize, w: i64, s: &Stay, j: i64, lag: f64) -> V {
        // some bouts it stands and looks up instead of stepping on: then it is still where the bout before had it
        let c = self.key(g, w, 7000 + slot as u64);
        let j = if chance(c, 2 * j as u64) < 0.28 { j - 1 } else { j };
        let t = j as f64 * BOUT + lag;
        let quiet = s.hunt.as_ref().is_some_and(|e| { let e = e.first as f64 / GROUP_HZ as f64 - (w * WIN) as f64; t + 3.0 * BOUT > e && t < e + 90.0 + BOUT });
        let last = WIN as f64 - 130.0;
        if t < THERE || t > last || quiet { return if t < THERE { s.creep * -(WIN as f64 - THERE) } else if t > last { O } else { O }; }
        let base = s.creep * (t - WIN as f64);
        let mut best = (-1.0, O);
        for q in 0..3u64 { let k = hash(c ^ 0xB17E, (j * 4) as u64 + q); let a = TAU * chance(k, 1); let d = V(a.dcos(), a.dsin(), 0.0) * (0.75 * chance(k, 2).sqrt()); let p = s.to + base + d; let f = self.ground.food(p.0, p.1); if f > best.0 { best = (f, d); } }
        base + best.1
    }
    /// The plain place of a member, seconds t into window w, and what it is doing.
    fn place(&self, g: Group, slot: usize, w: i64, s: &Stay, seats: (V, V), t: f64) -> V {
        let c = self.key(g, w, 9000 + slot as u64);
        let lag = 14.0 * chance(c, 1);
        let bout = BOUT * chance(c, 2);
        if let Some(e) = &s.hunt {
            let e0 = e.first as f64 / GROUP_HZ as f64 - (w * WIN) as f64;
            if t >= e0 + (CALM + 300) as f64 * H { return if g.0 == Kind::Hunter { self.after(e, true) } else { e.hunt.b + seats.1 }; }
            if t >= e0 - 0.5 { return s.to + seats.1; }
        }
        let far = s.way.len;
        let (p0, p1) = (s.from + seats.0, s.way.read(far).0 + seats.1);
        if far < 25.0 {
            // the same place, or nearly: straight across to where it will stand
            let d = (p1 - p0).len(); if d > 1e-6 { let u = gone(t - lag, d, 0.9) / d; if u < 1.0 { return mixv(p0, p1, u); } }
        } else {
            let u = gone(t - lag, far, s.v); if u < far { let (p, _) = s.way.read(u); let x = u / far; let e = ease(x); return p + mixv(seats.0, seats.1, e) * (1.0 - 0.35 * smooth(0.0, 0.2, x) * smooth(1.0, 0.8, x)) + V(0.0, 0.0, 0.0); }
        }
        if s.creep.len() == 0.0 && !grazes(g.0, w.rem_euclid(PARTS)) || t < THERE { return p1; }
        let x = (t - bout) / BOUT; let j = x.floor() as i64; let v = (x - x.floor()) * BOUT;
        let (a, b) = (self.bite(g, slot, w, s, j - 1, bout), self.bite(g, slot, w, s, j, bout));
        let d = (b - a).len(); let e = if d > 1e-9 { gone(v, d, 0.75) / d } else { 1.0 };
        s.to + seats.1 + mixv(a, b, e)
    }
    /// Whether the holder of a slot stands in the company at a group step. The dead leave it at the step they die, or when the encounter that killed them is over.
    pub fn here(&self, g: Group, slot: usize, step: i64) -> bool {
        let sec = step.div_euclid(GROUP_HZ);
        let (b, d, hunted) = self.books.year(sec.div_euclid(YEAR)).span(g.0, g.1, slot as u16);
        sec >= b && if hunted { step < d * GROUP_HZ + LONG } else { sec < d }
    }
    pub fn holder(&self, g: Group, slot: usize, step: i64) -> Id { self.books.year(step.div_euclid(GROUP_HZ * YEAR)).holder(g.0, g.1, slot as u16) }
    pub fn plain(&self, g: Group, slot: usize, step: i64) -> Plain {
        if !self.here(g, slot, step) { return nowhere(slot); }
        let w = step.div_euclid(WINS); let s = self.stay(g, w); let t = step.rem_euclid(WINS) as f64 * H; let q = s.seats[slot];
        let h = 0.01; let at = |t: f64| self.place(g, slot, w, &s, q, t.clamp(0.0, WIN as f64));
        let (a, b) = (at(t - h), at(t + h));
        let p = at(t); let v = (b - a) * (0.5 / h);
        Plain { p, v: if v.len() > 9.0 { O } else { v }, here: true }
    }

    // ---- company and encounter together
    pub fn block(&self, g: Group, k: i64) -> Rc<Block> {
        if let Some(b) = self.blocks.borrow().get(&(g, k)) { return b.clone(); }
        let b = Rc::new(Block::new(&Herd { r: self, g }, k)); self.work.set(self.work.get() + b.steps as u64 * b.n as u64);
        let mut m = self.blocks.borrow_mut(); if m.len() > 64 { m.clear(); } m.insert((g, k), b.clone()); b
    }
    /// The encounter that a group is in at a step, if any.
    pub fn at_encounter(&self, g: Group, step: i64) -> Option<Rc<Encounter>> { self.meeting(g, step.div_euclid(WINS)).filter(|e| step >= e.first && step <= e.last()) }
    /// Place of a member at a step: plan, company and encounter, over every join.
    pub fn one(&self, g: Group, slot: usize, step: i64) -> One {
        let calm = || one_at(&|k| self.block(g, k), slot, step);
        let Some(e) = self.at_encounter(g, step) else { return calm(); };
        let r = self.run(&e); let i = if g.0 == Kind::Hunter { r.n } else { slot }; let st = step - e.first; let o = r.one(i, st);
        let dead = r.catch.is_some() && i == e.hunt.target; // it lies where it fell and joins nothing any more
        let edge = if dead { st } else { st.min(LONG - st) }; if edge >= JOIN { return o; }
        if o.p.0 > 5e6 { return o; }
        let c = calm(); if c.p.0 > 5e6 { return o; }
        let w = ease(edge as f64 / JOIN as f64); One { p: mixv(c.p, o.p, w), v: mixv(c.v, o.v, w), a: mixv(c.a, o.a, w) }
    }
}
fn plan_side(seed: u64) -> f64 { TAU * chance(seed, 77) }
fn grazes(k: Kind, part: i64) -> bool { matches!(k, Kind::Deer | Kind::Boar) && matches!(part, 2 | 3 | 4 | 7 | 8 | 9) }
impl Encounter { fn hunt_n(&self, _r: &Region) -> usize { self.group.0.slots() as usize } }

/// A group as a company sees it.
pub struct Herd<'a> { pub r: &'a Region, pub g: Group }
impl Script for Herd<'_> {
    fn count(&self) -> usize { self.g.0.slots() as usize }
    fn law(&self) -> Law { Law { gap: 2.6, speed: 1.4, fast: 12.0, pull: 1.8, with: 0.8, off: 1.6, whim: 0.55, lag: 0.2, ground: true } }
    fn plain(&self, i: usize, step: i64) -> Plain { self.r.plain(self.g, i, step) }
    fn whim(&self, i: usize, step: i64) -> V {
        // whims and shared errands only on the move: an animal that stands, stands
        let v = self.r.plain(self.g, i, step).v.len(); let on = smooth(0.35, 1.0, v); if on == 0.0 { return O; }
        let s = self.r.key(self.g, 0, 60 + i as u64); let t = (step.rem_euclid(1 << 24)) as f64 / 60.0;
        (V(wander(t, s), wander(t, s ^ 0x55), 0.0) + places::errand(places::on_ground(i, 2.6), 2.6, 2.0 * t, self.r.seed) * 2.0) * on
    }
    fn threats(&self, _: i64) -> Vec<Threat> { vec![] }
    fn frights(&self, _: i64, _: i64) -> Vec<(i64, i64)> { vec![] }
    fn slope(&self, p: V) -> V { if p.0 > 5e6 { O } else { self.r.ground.slope(p) * 0.25 } }
    fn open(&self, p: V) -> bool { self.r.ground.open(p) }
}
/// One animal as its body sees it.
pub struct Member<'a> { pub r: &'a Region, pub g: Group, pub slot: usize }
impl Track for Member<'_> {
    fn one(&self, step: i64) -> One { self.r.one(self.g, self.slot, step) }
    fn face(&self, step: i64) -> V {
        let (r, g) = (self.r, self.g);
        if let Some(e) = r.at_encounter(g, step) { let run = r.run(&e); if g.0 == Kind::Hunter { return (run.one(e.hunt.target, step - e.first).p - run.one(run.n, step - e.first).p).flat().unit(); } }
        let w = step.div_euclid(WINS); let s = r.stay(g, w); let t = step.rem_euclid(WINS) as f64 * H;
        let c = r.key(g, w, 9000 + self.slot as u64); let lag = 14.0 * chance(c, 1);
        let own = |w: i64| { let a = TAU * chance(r.key(g, w, 9500 + self.slot as u64), 1); V(a.dcos(), a.dsin(), 0.0) };
        // the way it came for as long as it stands where it came to; the way of its last step while it feeds
        let came = |s: &Stay, w: i64| if s.way.len >= 25.0 { let d = s.way.read(s.way.len).1; turn(d, Z, 1.2 * (chance(r.key(g, w, 9600 + self.slot as u64), 1) - 0.5)) } else { own(w) };
        if t < lag { let p = r.stay(g, w - 1); return if p.creep.len() > 0.0 { p.creep.unit() } else { came(&p, w - 1) }; }
        if s.creep.len() == 0.0 || t < THERE { return came(&s, w); }
        let seat = V(0.0, 0.0, 0.0); let _ = seat; let bout = BOUT * chance(c, 2); let x = (t - bout) / BOUT; let j = x.floor() as i64;
        for q in 0..3 { let d = r.bite(g, self.slot, w, &s, j - q, bout) - r.bite(g, self.slot, w, &s, j - q - 1, bout); if d.len() > 0.05 { return (d.unit() + s.creep.unit() * 0.5).unit(); } }
        s.creep.unit()
    }
    fn mood(&self, step: i64) -> Order {
        let (r, g) = (self.r, self.g); let mut o = Order::default();
        if let Some(e) = r.at_encounter(g, step) { let run = r.run(&e); let st = step - e.first; let hot = if st >= run.burst { smooth(420.0, 200.0, (st - run.over) as f64) } else { 0.0 }; o.hurry = hot; o.alert = if st > run.burst + 8 { 1.0 } else { 0.0 };
            if g.0 == Kind::Hunter { o.alert = 0.0; if run.catch.is_some() && st > run.over + 60 { o.graze = 1.0; } }
            else if run.catch.is_some_and(|c| st > c.0 + 20) && self.slot == e.hunt.target { o.lie = true; o.alert = 0.0; } else if st < run.burst - 60 { o.graze = 1.0; }
            return o; }
        let sec = step.div_euclid(GROUP_HZ); let w = sec.div_euclid(WIN); let part = w.rem_euclid(PARTS); let t = step.rem_euclid(WINS) as f64 * H; let c = r.key(g, w, 9000 + self.slot as u64);
        let still = r.one(g, self.slot, step).v.len() < 0.08;
        if !grazes(g.0, part) { let s = r.stay(g, w); let there = takes(s.way.len, s.v) + 60.0 + 260.0 * chance(c, 3); let up = WIN as f64 - 100.0 + 70.0 * chance(c, 4); let next = grazes(g.0, (part + 1).rem_euclid(PARTS)); o.lie = still && t > there && (!next || t < up) && chance(r.key(g, w, 9900 + self.slot as u64), 1) < 0.85; }
        else if still { let bout = BOUT * chance(c, 2); let j = ((t - bout) / BOUT).floor() as i64; let k = r.key(g, w, 7000 + self.slot as u64); let look = chance(k, 2 * j as u64) < 0.28; let u = (t - bout) - j as f64 * BOUT; if look { o.alert = smooth(0.5, 1.5, u) * smooth(15.5, 14.0, u); } else { o.graze = 1.0; } }
        o
    }
}
