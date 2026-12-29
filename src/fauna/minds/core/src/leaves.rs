//! One tree and all its leaves, exactly. A leaf is (tree, slot, year). It grows, lets go, lands and rots at four moments read from that address, so that at any moment
//! on the twig + in the air + on the ground + rotted = grown, whoever asks and in whatever order.
use crate::{plan::*, season::*, time::*};
use rosse_motion::{loose::Leaf, m::*, plant::{self, Rod, Tree}};
use std::cell::RefCell;
use std::rc::Rc;

/// Years a leaf may still lie after the one it grew in.
pub const PAST: i64 = 2;
#[derive(Clone, Copy, Debug, PartialEq, Eq)] pub enum Where { Bud, Twig, Air, Ground, Rotted }
#[derive(Clone, Debug)] pub struct Fall { pub slot: u32, /** When it lets go and when it touches. */ pub go: T, pub down: T, /** Place on the twig as it lets go, and the wind it falls in. */ pub from: V, pub piece: i64, /** Where it comes to lie. */ pub at: V }
pub struct Oak<'a> { pub seed: u64, pub at: V, pub tree: Tree, pub leaves: u32, pub leaf: Leaf, pub sky: Sky, pub air: &'a Weather, pub land: &'a dyn Fn(f64, f64) -> f64, /** Days on which buds open and leaves turn; None where there are no seasons. */ open: Option<f64>, turn: Option<f64>, days: RefCell<Vec<(i64, Rc<Vec<(u32, i64)>>)>>, falls: RefCell<Vec<((u32, i64), Rc<Fall>)>>, /** Waves of wind summed, for the costs. */ pub work: std::cell::Cell<u64> }

/// A tree of rods, grown by a plain rule from its seed. (The forms of real trees come from `plant-kinds`; this stands in for one.)
pub fn grow(seed: u64, high: f64) -> Vec<Rod> {
    let mut rods: Vec<Rod> = vec![];
    fn limb(rods: &mut Vec<Rod>, seed: u64, a: V, d: V, l: f64, r: f64, up: usize, order: usize) {
        let n = if order == 0 { 6 } else { 4 }; let (mut a, mut d, mut up) = (a, d, up);
        for i in 0..n {
            let s = hash(seed, i as u64); let j = V(chance(s, 1) - 0.5, chance(s, 2) - 0.5, chance(s, 3) - 0.35) * if order == 0 { 0.14 } else { 0.45 };
            d = (d + j).unit(); let b = a + d * (l / n as f64); let q = r * (1.0 - 0.75 * i as f64 / n as f64);
            rods.push(Rod { a, b, r: q, up, order }); up = rods.len() - 1; a = b;
            if order < 2 && (order > 0 || i >= 2) { let m = 3; for k in 0..m { let s = hash(s, 9 + k); let t = TAU * (k as f64 / m as f64 + 0.6 * chance(s, 1)) + i as f64 * 2.4; let x = if d.2.abs() < 0.9 { d.cross(Z).unit() } else { X }; let y = d.cross(x); let o = (x * t.dcos() + y * t.dsin()) * 0.85 + d * 0.55; limb(rods, s, a, o.unit(), l * if order == 0 { 0.52 } else { 0.55 } * (0.8 + 0.4 * chance(s, 2)), q * 0.5, up, order + 1); } }
        }
    }
    limb(&mut rods, seed, O, Z, high * 0.8, high * 0.022, usize::MAX, 0); rods
}
impl<'a> Oak<'a> {
    pub fn new(seed: u64, at: V, high: f64, leaves: u32, sky: Sky, air: &'a Weather, land: &'a dyn Fn(f64, f64) -> f64) -> Oak<'a> {
        Oak { seed, at: V(at.0, at.1, land(at.0, at.1)), tree: Tree::new(grow(seed, high), 1.0), leaves, leaf: Leaf { len: 0.075, thick: 0.07 }, sky, air, land, open: sky.crossing(0.50, false), turn: sky.crossing(0.46, true), days: Default::default(), falls: Default::default(), work: Default::default() }
    }
    fn c(&self, slot: u32, year: i64, u: u64) -> f64 { pick(hash(self.seed, slot as u64), year, u) }
    /// Day (with its share) on which it opens. The whole tree within a week or two.
    fn opens(&self, slot: u32, year: i64) -> f64 { self.open.map_or(0.0, |d| d + 8.0 * (self.c(slot, year, 1) + self.c(slot, year, 2)) + 6.0 * chance(self.seed, 3)) }
    /// Hour of the year in which it lets go. Most within three weeks after the light has gone; a few hang on, a few drop early.
    pub fn hour(&self, slot: u32, year: i64) -> i64 {
        let q = self.c(slot, year, 4); let u = 0.002 + 0.996 * self.c(slot, year, 3);
        let day = match self.turn { None => self.opens(slot, year) + 1.0 + (DAYS as f64 - 40.0) * u, _ if q < 0.03 => self.opens(slot, year) + 30.0 + 110.0 * u,
            // a logistic spread: what falls each day rises and dies away evenly
            Some(d) => d + 14.0 + 10.0 * chance(self.seed, 4) + 5.0 * (u / (1.0 - u)).dln() };
        ((day * 24.0) as i64).clamp(0, DAYS * 24 - 30)
    }
    /// Leaves of a year's growth that let go on a day of it, with their hours. One pass over the slots, kept for the day.
    fn on_day(&self, year: i64, day: i64) -> Rc<Vec<(u32, i64)>> {
        let k = year * DAYS + day; if let Some(d) = self.days.borrow().iter().find(|d| d.0 == k) { return d.1.clone(); }
        let l: Rc<Vec<_>> = Rc::new((0..self.leaves).map(|s| (s, self.hour(s, year))).filter(|(_, h)| h.div_euclid(24) == day).collect());
        let mut m = self.days.borrow_mut(); m.push((k, l.clone())); if m.len() > 4 { m.remove(0); } l
    }
    /// The twig that holds a slot, how far along it, and the way the leaf stands off.
    fn twig(&self, slot: u32) -> (usize, f64, V) { let s = hash(self.seed ^ 0x1EAF, slot as u64); let n = self.tree.rods.len(); let mut i = (hash(s, 1) % n as u64) as usize; for k in 0..8 { if self.tree.rods[i].order >= 2 { break; } i = (hash(s, 2 + k) % n as u64) as usize; } (i, chance(s, 11), V(chance(s, 12) - 0.5, chance(s, 13) - 0.5, chance(s, 14) - 0.7).unit() * 0.09) }
    /// Rods now, bent by whatever blows.
    pub fn bent(&self, t: T) -> Vec<(V, V, R)> {
        let mut o: Option<Vec<(V, V, R)>> = None;
        for (w, s, k) in self.air.now(t) { if k == 0.0 { continue; } self.work.set(self.work.get() + self.tree.modes.len() as u64 * 52); let p = self.tree.pose(&w, self.at, s); o = Some(match o { None => p, Some(q) => q.iter().zip(&p).map(|(a, b)| (mixv(a.0, b.0, k), mixv(a.1, b.1, k), R::look(mixv(a.2 .0, b.2 .0, k), mixv(a.2 .2, b.2 .2, k)))).collect() }); }
        o.unwrap()
    }
    /// Where a leaf hangs on the rods as they are bent.
    pub fn hang(&self, bent: &[(V, V, R)], slot: u32) -> V { let (i, s, off) = self.twig(slot); let b = &bent[i]; self.at + mixv(b.0, b.1, s) + b.2.of(off) }
    /// One leaf's fall: the moment is the strongest gust among eight drawn within its hour, so leaves come down in the gusts that shake the tree.
    pub fn fall(&self, slot: u32, year: i64) -> Rc<Fall> {
        if let Some(f) = self.falls.borrow().iter().find(|f| f.0 == (slot, year)) { return f.1.clone(); }
        let h = T::secs(year * YEAR + self.hour(slot, year) * 3600);
        let mut best = (-1.0, h);
        for k in 0..8u64 { let t = h.add_milli((3_600_000.0 * self.c(slot, year, 20 + k)) as i64); let v = self.air.at(self.at, 8.0, t).len(); if v > best.0 { best = (v, t); } }
        self.work.set(self.work.get() + 8 * 26);
        let go = best.1; let from = self.hang(&self.bent(go), slot);
        let (piece, s0) = go.window(HOLD, 0); let w = self.air.piece(piece); let s = hash(hash(self.seed, slot as u64), year as u64);
        // moment of landing: found by halves over whole thousandths of a second
        let over = |ms: i64| !self.leaf.at(from, s0, s0 + ms as f64 * 1e-3, &w, self.land, 9.81, 1.2, s).down;
        let (mut a, mut b) = (0i64, 64i64); while over(b) && b < 1 << 20 { a = b; b *= 2; } while b - a > 1 { let m = (a + b) / 2; if over(m) { a = m } else { b = m } }
        self.work.set(self.work.get() + 26 * 60 * 20);
        let rest = self.leaf.at(from, s0, s0 + b as f64 * 1e-3 + 1.0, &w, self.land, 9.81, 1.2, s);
        let f = Rc::new(Fall { slot, go, down: go.add_milli(b), from, piece, at: rest.p });
        let mut m = self.falls.borrow_mut(); m.push(((slot, year), f.clone())); if m.len() > 4096 { m.drain(..2048); } f
    }
    /// Piece of a falling or fallen leaf at a moment.
    pub fn drift(&self, f: &Fall, year: i64, t: T) -> rosse_motion::loose::Piece { let w = self.air.piece(f.piece); let s0 = f.go.since(T::secs(f.piece * HOLD)); self.leaf.at(f.from, s0, s0 + t.since(f.go).min(120.0), &w, self.land, 9.81, 1.2, hash(hash(self.seed, f.slot as u64), year as u64)) }
    /// Seconds from landing until nothing is left of it: a third of a year to nearly two.
    fn lies(&self, slot: u32, year: i64) -> i64 { ((0.33 + 1.4 * self.c(slot, year, 6)) * YEAR as f64) as i64 }
    /// Where the leaf of one year is. Its hour settles it except within that hour and the minutes after, and only then is its fall worked out.
    pub fn state(&self, slot: u32, year: i64, t: T) -> Where {
        let sec = t.step(1).0 - year * YEAR;
        if (sec as f64) < self.opens(slot, year) * DAY as f64 { return Where::Bud; }
        let h = self.hour(slot, year) * 3600;
        if sec < h { return Where::Twig; }
        if sec > h + 3600 + 1200 { return if sec >= h + self.lies(slot, year) { Where::Rotted } else { Where::Ground }; }
        let f = self.fall(slot, year); if t < f.go { Where::Twig } else if t < f.down { Where::Air } else { Where::Ground }
    }
    /// Counts over all slots and the years whose leaves can still be about: grown, on the twig, in the air, on the ground, rotted.
    pub fn count(&self, t: T) -> [u32; 5] { let (y, _) = day_of(t); let mut n = [0; 5]; for year in y - PAST..=y { for s in 0..self.leaves { let k = match self.state(s, year, t) { Where::Bud => continue, Where::Twig => 1, Where::Air => 2, Where::Ground => 3, Where::Rotted => 4 }; n[k] += 1; n[0] += 1; } } n }
    /// Leaves in the air now, by a look at the day's list only. `every` 1 takes all; from afar only every so many slots are asked, and those are the same leaves.
    pub fn flying(&self, t: T, every: u32) -> Vec<(Rc<Fall>, rosse_motion::loose::Piece)> {
        let (y, day) = day_of(t); let sec = t.step(1).0 - y * YEAR; let mut o = vec![];
        for d in [day as i64 - 1, day as i64] { if d < 0 || (d < day as i64 && sec.rem_euclid(DAY) > 4800) { continue; }
            for (s, h) in self.on_day(y, d).iter() { if s % every != 0 || sec < h * 3600 || sec > h * 3600 + 4800 { continue; } let f = self.fall(*s, y); if t >= f.go && t < f.down { let p = self.drift(&f, y, t); o.push((f, p)); } } }
        o
    }
    /// Shares of a year's leaves on the twig and lying, from the same rule as the single leaves, for a wood too far to count: a sample of slots, or all of them.
    pub fn shares(&self, t: T, every: u32) -> (f64, f64) { let (y, _) = day_of(t); let (mut a, mut b, mut n) = (0.0, 0.0, 0.0); for s in (0..self.leaves).step_by(every as usize) { n += 1.0; if self.state(s, y, t) == Where::Twig { a += 1.0; } for q in y - PAST..=y { if self.state(s, q, t) == Where::Ground { b += 1.0; } } } (a / n, b / n) }
    /// Turns of one leaf in the gusts that bend its branch.
    pub fn flutter(&self, p: V, slot: u32, t: T) -> (f64, f64) { let [(w, s, k), (v, r, e)] = self.air.now(t); let a = plant::leaf(&w, p, s, hash(self.seed, slot as u64)); if e == 0.0 { return a; } let b = plant::leaf(&v, p, r, hash(self.seed, slot as u64)); (a.0 * k + b.0 * e, a.1 * k + b.1 * e) }
    /// When it is to be heard, between two moments: rustles, eight chances a second for each of six parts of the crown, louder with the gust there; and the tap of each leaf that lands. (moment, loudness 0..1, place, 0 rustle 1 tap)
    pub fn heard(&self, a: T, b: T) -> Vec<(T, f64, V, u8)> {
        let mut o = vec![]; let (n0, n1) = (a.step(8).0, b.step(8).0); let leafy = { let (x, _) = self.shares(a, 37); x };
        for n in n0..=n1 { for part in 0..6u64 { let k = key(self.seed ^ 0x50D, n, part); let t = T((n as i128 * SECOND + (chance(k, 1) * SECOND as f64) as i128) / 8); if t < a || t >= b { continue; }
            let an = TAU * part as f64 / 6.0; let p = self.at + V(an.dcos() * 2.5, an.dsin() * 2.5, 6.0); let v = self.air.at(p, 8.0, t).len(); let l = sat((v - 1.2) / 9.0).dpowf(1.5) * leafy; if chance(k, 2) < (v - 0.8) * 0.25 && l > 0.0 { o.push((t, l * (0.6 + 0.4 * chance(k, 3)), p, 0)); } } }
        let (y, _) = day_of(a); let s0 = a.step(1).0 - y * YEAR; let s1 = b.step(1).0 - y * YEAR;
        for d in (s0 - 4800).div_euclid(DAY)..=s1.div_euclid(DAY) { if d < 0 { continue; } for (s, h) in self.on_day(y, d).iter() { if h * 3600 > s1 || h * 3600 + 4800 < s0 { continue; } let f = self.fall(*s, y); if f.down >= a && f.down < b { o.push((f.down, 0.02 + 0.03 * self.c(*s, y, 7), f.at, 1)); } } }
        o.sort_by_key(|q| (q.0, q.3)); o
    }
}
