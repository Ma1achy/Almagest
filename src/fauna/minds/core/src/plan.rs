//! The plan of births and deaths. Every slot of a herd is always taken by one life after another, cut into windows of years; a window is drawn whole from its address, so any year is read
//! in the same few steps, and every death is one birth in the next spring. The book of a year adds what ties lives together: mothers, hunts, days and hours.
use rosse_motion::m::*;
use std::rc::Rc;

pub const DAY: i64 = 86_400;
/// This world's year in its own days; it begins at the northern spring.
pub const DAYS: i64 = 365;
pub const YEAR: i64 = DAY * DAYS;
/// Nobody dies before this day, so that all who are there in spring can be mothers.
pub const SAFE: i64 = 62;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Kind { Deer, Boar, Hunter, Bird }
/// Who it is: address and the year it was born in. The same individual has the same one for ever.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Id { pub kind: Kind, pub group: u16, pub slot: u16, pub born: i64 }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cause { Hunted, Winter, Sickness, Age }
impl Kind {
    pub const ALL: [Kind; 4] = [Kind::Deer, Kind::Boar, Kind::Hunter, Kind::Bird];
    pub fn groups(self) -> u16 { match self { Kind::Deer => 4, Kind::Boar => 3, Kind::Hunter => 2, Kind::Bird => 1 } }
    pub fn slots(self) -> u16 { match self { Kind::Deer => 32, Kind::Bird => 40, _ => 1 } }
    /// Chance to die in the year of this age (0 the first). OURS, shaped like published life tables of deer; the last is always 1.
    fn risk(self, age: usize) -> f64 {
        let t: &[f64] = match self {
            Kind::Deer => &[0.30, 0.12, 0.07, 0.07, 0.07, 0.07, 0.08, 0.10, 0.13, 0.17, 0.22, 0.30, 0.40, 0.55, 0.75, 1.0],
            Kind::Boar => &[0.25, 0.15, 0.10, 0.10, 0.12, 0.16, 0.22, 0.30, 0.45, 0.60, 0.80, 1.0],
            Kind::Hunter => &[0.10, 0.08, 0.08, 0.08, 0.08, 0.10, 0.12, 0.16, 0.22, 0.30, 0.42, 0.56, 0.75, 1.0],
            Kind::Bird => &[0.45, 0.30, 0.30, 0.30, 0.35, 0.45, 0.65, 1.0],
        };
        t[age.min(t.len() - 1)]
    }
    /// Years in a window: many times the longest life. A window as short as one life has too many short lives in it (we tried: 41 % died in their first year where the table says 30 %).
    pub fn window(self) -> i64 { match self { Kind::Deer => 128, Kind::Boar => 96, Kind::Hunter => 112, Kind::Bird => 48 } }
    pub fn grown(self) -> i64 { match self { Kind::Bird => 1, _ => 2 } }
    /// Height at the shoulder, m, by age in years.
    pub fn size(self, age: f64) -> f64 { let (new, full, t) = match self { Kind::Deer => (0.46, 0.92, 1.1), Kind::Boar => (0.28, 0.80, 1.2), Kind::Hunter => (0.42, 0.74, 0.5), Kind::Bird => (0.10, 0.12, 0.05) }; full - (full - new) * (-(age.max(0.0)) / t).dexp() }
}
/// Years of birth and death of the lives in one window. A draw is kept only if its last life ends by itself in the last year, so nobody is cut short to fit; the ages at death are then those of the table.
fn window(seed: u64, k: Kind, group: u16, slot: u16, win: i64) -> Vec<(i64, i64)> {
    let w = k.window();
    let a = hash(hash(hash(seed, k as u64 + 1), (group as u64) << 16 | slot as u64), win as u64);
    let first = win * w - shift(seed, k, group, slot);
    for draw in 0..64u64 {
        let s = hash(a, draw);
        let (mut out, mut born, mut over) = (vec![], 0i64, false);
        for y in 0..w {
            over = chance(s, y as u64) < k.risk((y - born) as usize);
            if over { out.push((first + born, first + y)); born = y + 1; }
        }
        if over { return out; }
        if draw == 63 { out.push((first + born, first + w - 1)); return out; } // about once in a million windows
    }
    unreachable!()
}
fn shift(seed: u64, k: Kind, group: u16, slot: u16) -> i64 { (hash(hash(seed ^ 0x5417, k as u64), (group as u64) << 16 | slot as u64) % k.window() as u64) as i64 }
/// The life that holds a slot in a year (from that spring until it dies; after that the slot is empty until the next spring).
pub fn life(seed: u64, k: Kind, group: u16, slot: u16, year: i64) -> (Id, i64) {
    let win = (year + shift(seed, k, group, slot)).div_euclid(k.window());
    let l = window(seed, k, group, slot, win);
    let (b, d) = *l.iter().find(|(b, d)| *b <= year && year <= *d).unwrap();
    (Id { kind: k, group, slot, born: b }, d)
}
pub fn female(seed: u64, id: Id) -> bool { chance(hash(seed ^ 0xF3, id.born as u64), (id.kind as u64) << 32 | (id.group as u64) << 16 | id.slot as u64) < 0.62 }

#[derive(Clone, Copy, Debug)]
pub struct Birth { pub id: Id, pub at: i64, /** None: it came in from beyond the edge. */ pub mother: Option<Id> }
#[derive(Clone, Copy, Debug)]
pub struct Death { pub id: Id, pub at: i64, pub cause: Cause, /** Number of the hunt in this book. */ pub hunt: Option<usize> }
/// One hunt as planned: who, whom, when, and whether it is caught. How it goes is the encounter's own affair.
#[derive(Clone, Copy, Debug)]
pub struct Planned { pub at: i64, pub hunter: Id, pub prey: Id, pub caught: bool, pub seed: u64 }
/// All that is dated in one year, in seconds since T = 0. Made from the address of the year alone.
#[derive(Debug)]
pub struct Book { pub year: i64, pub births: Vec<Birth>, pub deaths: Vec<Death>, pub hunts: Vec<Planned>, /** Who holds each slot this year, and the year it dies. */ pub lives: Vec<(Id, i64)>, /** From when to when each is about in this year, seconds, and whether a hunt ends it. */ pub spans: Vec<(i64, i64, bool)> }
impl Book {
    pub fn new(seed: u64, year: i64) -> Book {
        let mut lives = vec![];
        for k in Kind::ALL { for g in 0..k.groups() { for s in 0..k.slots() { lives.push(life(seed, k, g, s, year)); } } }
        let y0 = year * YEAR;
        let h = |id: Id, u: u64| hash(hash(hash(seed ^ u, id.kind as u64), (id.group as u64) << 16 | id.slot as u64), id.born as u64);
        let c = |id: Id, u: u64| chance(h(id, u), 1);
        // births: in the small hours of a day in the second month, when the herd lies
        let born_at = |id: Id| y0 + (30 + (24.0 * 0.5 * (c(id, 1) + c(id, 2))) as i64) * DAY + 1800 + (3000.0 * c(id, 3)) as i64;
        let mut births = vec![];
        for (k, g) in Kind::ALL.iter().flat_map(|k| (0..k.groups()).map(move |g| (*k, g))) {
            let of = |f: &dyn Fn(&Id) -> bool| { let mut v: Vec<Id> = lives.iter().map(|l| l.0).filter(|i| i.kind == k && i.group == g && f(i)).collect(); v.sort_by_key(|i| (h(*i, 0x40 ^ year as u64), i.slot)); v };
            let new = of(&|i| i.born == year);
            let dams = of(&|i| i.born <= year - k.grown() && female(seed, *i));
            for (n, id) in new.iter().enumerate() { births.push(Birth { id: *id, at: born_at(*id), mother: if dams.is_empty() { None } else { dams.get(n % dams.len()).copied() } /* more calves than mothers: twins */ }); }
        }
        // deaths: first of what, then when. The hunted take turns, days apart, so one hunter is never in two places
        let mut deaths = vec![]; let mut prey = vec![];
        for (id, d) in &lives {
            if *d != year { continue; }
            let age = year - id.born;
            let hunted = id.kind == Kind::Deer && c(*id, 5) < if age < 2 || age > 9 { 0.62 } else { 0.45 };
            if hunted { prey.push(*id); continue; }
            deaths.push(natural(*id, year, c(*id, 6), c(*id, 7), c(*id, 8)));
        }
        prey.sort_by_key(|i| (h(*i, 0x77), i.slot));
        let hunters: Vec<Id> = lives.iter().map(|l| l.0).filter(|i| i.kind == Kind::Hunter && i.born < year).collect();
        let gone = |id: Id, at: i64, deaths: &Vec<Death>| deaths.iter().any(|d| d.id == id && d.at < at + 3 * DAY);
        let n = prey.len().max(1) as i64;
        let turn = (DAYS - SAFE - 2) as f64 / n as f64;
        let day_at = |day: f64, s: u64| { let part = if chance(s, 1) < 0.5 { 3 } else { 8 }; y0 + (day as i64) * DAY + part * 7200 + 3600 + (2400.0 * chance(s, 2)) as i64 };
        let mut hunts: Vec<Planned> = vec![];
        // kills first: a miss must know who is still alive
        for (kills, q) in (0..n).map(|q| (true, q)).chain((0..n).map(|q| (false, q))) {
            let s = hash(hash(seed ^ 0x4117, year as u64), q as u64);
            let start = SAFE as f64 + 1.0 + q as f64 * turn;
            let kill = prey.get(q as usize).copied();
            for (u, f) in [(0u64, 0.12), (1, 0.45), (2, 0.80)] {
                if kills != (u == 2) { continue; }
                if turn < 6.0 && u == 1 { continue; } // busy years leave less room for misses
                let sq = hash(s, u);
                let at = day_at(start + f * turn, sq);
                let who = { let mut w: Vec<Id> = hunters.iter().copied().filter(|i| !gone(*i, at, &deaths)).collect(); w.sort_by_key(|i| (hash(sq, i.group as u64), i.group)); w.first().copied() };
                if u == 2 {
                    let Some(id) = kill else { continue };
                    if let Some(hunter) = who { deaths.push(Death { id, at, cause: Cause::Hunted, hunt: Some(hunts.len()) }); hunts.push(Planned { at, hunter, prey: id, caught: true, seed: sq }); }
                    else { deaths.push(natural(id, year, c(id, 6), c(id, 7), c(id, 8))); } // no hunter lives this year
                } else if let Some(hunter) = who {
                    // it tries for one that will not die for some days yet
                    let deer = Kind::Deer.groups() as u64 * Kind::Deer.slots() as u64;
                    for t in 0..12u64 { let j = (hash(sq, 9 + t) % deer) as usize; let (id, _) = lives[j]; let falls = deaths.iter().any(|d| d.id == id && d.at < at + 3 * DAY); if !falls { hunts.push(Planned { at, hunter, prey: id, caught: false, seed: sq }); break; } }
                }
            }
        }
        let spans = lives.iter().map(|l| { let b = births.iter().find(|b| b.id == l.0).map_or(i64::MIN, |b| b.at); let d = deaths.iter().find(|d| d.id == l.0); (b, d.map_or(i64::MAX, |d| d.at), d.is_some_and(|d| d.hunt.is_some())) }).collect();
        Book { year, births, deaths, hunts, lives, spans }
    }
    pub fn holder(&self, k: Kind, group: u16, slot: u16) -> Id { self.lives[Book::index(k, group, slot)].0 }
    pub fn span(&self, k: Kind, group: u16, slot: u16) -> (i64, i64, bool) { self.spans[Book::index(k, group, slot)] }
    fn index(k: Kind, group: u16, slot: u16) -> usize { let mut n = 0; for q in Kind::ALL { if q == k { break; } n += q.groups() as usize * q.slots() as usize; } n + group as usize * k.slots() as usize + slot as usize }
}
fn natural(id: Id, year: i64, a: f64, b: f64, e: f64) -> Death {
    let age = year - id.born;
    let cause = if age >= 9 && a < 0.6 { Cause::Age } else if a < 0.75 { Cause::Winter } else { Cause::Sickness };
    let day = match cause { Cause::Winter => 275 + (85.0 * b) as i64, _ => SAFE + 8 + (285.0 * b) as i64 };
    Death { id, at: year * YEAR + day * DAY + 1200 + (3600.0 * e) as i64, cause, hunt: None }
}
/// Everything about one life.
#[derive(Clone, Copy, Debug)]
pub struct Fate { pub id: Id, pub female: bool, pub born: i64, pub mother: Option<Id>, pub died: i64, pub cause: Cause, pub hunter: Option<Id> }

pub struct Books { pub seed: u64, kept: std::cell::RefCell<Vec<Rc<Book>>> }
impl Books {
    pub fn new(seed: u64) -> Books { Books { seed, kept: Default::default() } }
    pub fn year(&self, y: i64) -> Rc<Book> {
        if let Some(b) = self.kept.borrow().iter().rev().find(|b| b.year == y) { return b.clone(); }
        let b = Rc::new(Book::new(self.seed, y));
        let mut k = self.kept.borrow_mut(); k.push(b.clone()); if k.len() > 24 { k.remove(0); } b
    }
    pub fn fate(&self, id: Id) -> Fate {
        let b = self.year(id.born); let birth = b.births.iter().find(|q| q.id == id).unwrap();
        let (_, d) = life(self.seed, id.kind, id.group, id.slot, id.born);
        let e = self.year(d); let death = e.deaths.iter().find(|q| q.id == id).unwrap();
        Fate { id, female: female(self.seed, id), born: birth.at, mother: birth.mother, died: death.at, cause: death.cause, hunter: death.hunt.map(|h| e.hunts[h].hunter) }
    }
}
