//! The growth law of all that coats a surface. Nothing is stored and nothing is run: a place, a moment and a seed give the answer.
//!
//! Colonies found themselves in numbered windows of time on a lattice, spread outward at the rate of their kind, and stop where they meet: a spot belongs to the one that got there first,
//! unless a much stronger one came later and grew over it. The mean of all this over ground of one sort has a closed form (Johnson, Mehl, Avrami and Kolmogorov, first for crystals in cooling metal), and that is the far view: `mean`.
//! Exact: what is said about who holds a spot, and the mean where conditions do not change across the ground. Approximate: the wants of the kinds, which are PRIOR.
use crate::g::{par, V};
use rules::m::{exp, ln, mix, smooth};
use std::collections::HashMap;
/// The one clock (docs/clock.md): whole steps of 2^-32 s.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)] pub struct Time(pub i128);
pub const SECOND: i128 = 1 << 32;
pub const YEAR: i128 = 31_557_600 * SECOND;
impl Time {
    pub fn years(y: f64) -> Time { Time((y * 31_557_600.0 * 16.0) as i128 * (SECOND / 16)) }
    /// Years from `a` to here, good to a second over ten thousand years.
    pub fn since(self, a: Time) -> f64 { ((self.0 - a.0) / (SECOND / 16)) as f64 / (31_557_600.0 * 16.0) }
    /// Number of the window of this length that holds the moment, and how far into it.
    pub fn window(self, long: i128) -> (i64, f32) { let n = self.0.div_euclid(long); (n as i64, (self.0.rem_euclid(long) >> 20) as f32 / (long >> 20) as f32) }
    /// Phase 0..1 of something that beats every `long`.
    pub fn phase(self, long: i128) -> f32 { self.window(long).1 }
}
/// How a coat is built and drawn.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)] pub enum Form { Cushion, Carpet, Frond, Turf, Thallus, Map, Crust, Gold, Rosette, Tripe, Cups, Tar, Tufts, Wrack, Sheet, Pink, Hair, Film, Soilcrust, Scales }
#[derive(Clone, Debug)] pub struct Kind { pub name: String, pub form: Form, pub seed: f32, pub lag: f32, pub rate: f32, pub rmax: f32, pub span: f32, pub strong: f32, pub wet: Bell, pub light: Bell, pub ph: Bell, pub food: Bell, pub salt: (f32, f32), pub drown: (f32, f32), pub blow: f32, pub wall: f32, pub cold: f32, pub soil: f32, pub high: f32, pub tau: f32 }
type Bell = Option<(f32, f32)>;
/// What one spot of a surface offers.
#[derive(Clone, Copy, Debug)] pub struct Here { /** share of the hours with water on it */ pub wet: f32, pub light: f32, pub ph: f32, pub food: f32, pub salt: f32, /** share of the time under water */ pub drown: f32, /** scouring by water, sand or ice, 0..1 */ pub blow: f32, /** 0 level, 1 upright, over 1 leaning out */ pub wall: f32, /** coldest month, C */ pub cold: f32, /** 0 rock, 1 loose soil */ pub soil: f32, /** when this face was laid bare */ pub bare: Time }
impl Here {
    /// From the shared place record of ../niches, for ground without finer knowledge of its own.
    pub fn from(p: &rules::place::Place, bare: Time) -> Here { Here { wet: (0.10 * (p.f - 1.0) * (0.5 + 0.5 * p.hum)).max(0.9 * p.seep).max(0.8 * p.spray).clamp(0.0, 1.0), light: p.light, ph: p.ph, food: ((p.n - 1.0) / 8.0).clamp(0.0, 1.0), salt: p.s / 9.0, drown: if p.pond > 0.05 { 1.0 } else { 0.0 }, blow: 0.25 * (p.wind - 0.6).max(0.0), wall: p.slope / (1.0 + p.slope) * 1.25, cold: p.cold, soil: 1.0 - p.rock, bare } }
}
fn bell(b: Bell, x: f32) -> f32 { b.map_or(1.0, |(m, t)| { let d = (x - m) / t; exp(-0.5 * d * d) }) }
fn within(r: (f32, f32), x: f32, e: f32) -> f32 { (if r.0 <= 0.0 { 1.0 } else { smooth(r.0 - e, r.0 + e, x) }) * if r.1 >= 1.0 { 1.0 } else { smooth(r.1 + e, r.1 - e, x) } }
impl Kind {
    /// How well the kind does here, 0..1.
    pub fn fit(&self, h: &Here) -> f32 {
        let hard = smooth(0.008, 0.04, h.light) * smooth(0.01, 0.05, h.wet) * within(self.salt, h.salt, 0.04) * within(self.drown, h.drown, 0.03) * smooth(self.blow + 0.12, self.blow - 0.08, h.blow) * smooth(self.wall + 0.25, self.wall, h.wall) * smooth(self.cold - 3.0, self.cold, h.cold);
        let base = if self.soil <= 0.0 { smooth(0.35, 0.1, h.soil) } else if self.soil >= 1.0 { smooth(0.55, 0.9, h.soil) } else { exp(-5.0 * (h.soil - self.soil) * (h.soil - self.soil)) };
        if hard * base < 0.004 { return 0.0 } let f = hard * base * bell(self.wet, h.wet) * bell(self.light, h.light) * bell(self.ph, h.ph) * bell(self.food, h.food); if f < 0.03 { 0.0 } else { f }
    }
    /// Outward speed here, mm a year.
    pub fn speed(&self, fit: f32) -> f32 { self.rate * mix(0.25, 1.0, fit) }
    /// Radius after y years of spreading: near even at first, dying away toward rmax.
    pub fn radius(&self, fit: f32, y: f32) -> f32 { if y <= 0.0 { 0.0 } else { self.rmax * (1.0 - exp(-self.speed(fit) * y / self.rmax)) } }
    /// Years of spreading to get d mm out.
    fn reach(&self, fit: f32, d: f32) -> f32 { let q = d / self.rmax; if q >= 0.995 { 1e9 } else { -ln(1.0 - q) * self.rmax / self.speed(fit) } }
}
pub fn kinds(t: &str) -> Vec<Kind> { t.lines().filter(|l| !l.starts_with('#') && !l.is_empty()).map(|l| {
    let c: Vec<&str> = l.split('\t').collect(); assert_eq!(c.len(), 20, "{l}"); let n = |i: usize| c[i].parse::<f32>().unwrap(); let p = |i: usize| { let (a, b) = c[i].split_once(':').unwrap(); (a.parse::<f32>().unwrap(), b.parse::<f32>().unwrap()) }; let b = |i: usize| if c[i] == "-" { None } else { Some(p(i)) };
    let form = match c[1] { "cushion" => Form::Cushion, "carpet" => Form::Carpet, "frond" => Form::Frond, "turf" => Form::Turf, "thallus" => Form::Thallus, "map" => Form::Map, "crust" => Form::Crust, "gold" => Form::Gold, "rosette" => Form::Rosette, "tripe" => Form::Tripe, "cups" => Form::Cups, "tar" => Form::Tar, "tufts" => Form::Tufts, "wrack" => Form::Wrack, "sheet" => Form::Sheet, "pink" => Form::Pink, "hair" => Form::Hair, "film" => Form::Film, "soilcrust" => Form::Soilcrust, "scales" => Form::Scales, x => panic!("form {x}") };
    Kind { name: c[0].into(), form, seed: n(2), lag: n(3), rate: n(4), rmax: n(5), span: n(6), strong: n(7), wet: b(8), light: b(9), ph: b(10), food: b(11), salt: p(12), drown: p(13), blow: n(14), wall: n(15), cold: n(16), soil: n(17), high: n(18), tau: n(19) } }).collect() }
pub fn earth() -> Vec<Kind> { kinds(include_str!("../kinds.tsv")) }
#[derive(Clone, Copy, Debug)] pub struct Colony { pub at: V, pub kind: u16, pub id: u32, pub born: Time, pub fit: f32, /** radius now, mm */ pub r: f32 }
/// What holds one spot.
#[derive(Clone, Copy, Debug)] pub struct Hold { pub kind: u16, pub id: u32, /** years since it got here */ pub age: f32, /** mm from its founding place */ pub d: f32, /** its radius now */ pub r: f32, /** mm to its own free edge or to the line where another stands, whichever is nearer */ pub edge: f32, /** mm to the line where another stands */ pub foe: f32, /** from its founding place to here */ pub way: V, /** mm it stands high */ pub high: f32, pub fit: f32 }
const CELL: f32 = 60.0; const SLOTS: i32 = 3; const WINDOW: f64 = 5.0;
pub fn chance(a: i32, b: i32, d: i32, c: i64, s: u32, k: u32) -> u32 { let mut h = (a as u32).wrapping_mul(0x8da6b343) ^ (b as u32).wrapping_mul(0xd8163841) ^ (d as u32).wrapping_mul(0xf1a2c3b5) ^ (c as u32).wrapping_mul(0xcb1ab31f) ^ ((c >> 32) as u32).wrapping_mul(0x165667b1) ^ s.wrapping_mul(0x9e3779b1) ^ k.wrapping_mul(0x85ebca6b); h ^= h >> 15; h = h.wrapping_mul(0x2c1b3c6d); h ^= h >> 12; h = h.wrapping_mul(0x297a2d39); h ^ (h >> 15) }
pub fn unit(h: u32) -> f32 { (h >> 8) as f32 / 16777216.0 }
fn cell(p: V, s: f32) -> (i32, i32, i32) { ((p.0 / s).floor() as i32, (p.1 / s).floor() as i32, (p.2 / s).floor() as i32) }
/// A solid as the distance to its skin, mm; below 0 inside. It may err toward too small a distance.
pub type Solid<'a> = &'a (dyn Fn(V) -> f32 + Sync);
pub fn facing(f: Solid, p: V, e: f32) -> V { let (a, b, c, d) = (V(1.0, -1.0, -1.0), V(-1.0, -1.0, 1.0), V(-1.0, 1.0, -1.0), V(1.0, 1.0, 1.0)); (a * f(p + a * e) + b * f(p + b * e) + c * f(p + c * e) + d * f(p + d * e)).unit() }
/// The point of the skin nearest to p, about.
pub fn land(f: Solid, mut p: V) -> V { for _ in 0..4 { let d = f(p); if d.abs() < 0.02 { break } p = p - facing(f, p, 0.5) * d } p }
/// A piece of surface with its colonies found, so that spots can be asked for fast. Its answers do not depend on where the piece was cut.
/// Foundings fall in a shell one cell thick about the skin and are then laid on it, so a square metre gets the same number whichever way it faces.
pub struct Patch { pub kinds: Vec<Kind>, pub now: Time, pub col: Vec<Colony>, bins: HashMap<(i32, i32, i32), Vec<u32>> }
impl Patch {
    pub fn new(kinds: &[Kind], seed: u32, lo: V, hi: V, now: Time, solid: Solid, here: &(dyn Fn(V, V) -> Here + Sync)) -> Patch {
        let far = kinds.iter().map(|k| k.rmax).fold(0.0, f32::max); let (a, b) = (cell(lo - V::all(far), CELL), cell(hi + V::all(far), CELL)); let long = Time::years(WINDOW).0; let most: f32 = kinds.iter().map(|k| k.seed).sum(); let per = CELL * CELL * 1e-6 * WINDOW as f32 / SLOTS as f32;
        let rows = par((a.2..=b.2).flat_map(|k| (a.1..=b.1).map(move |j| (j, k))).collect(), |(j, k)| { let mut col: Vec<Colony> = vec![]; let mut skin = vec![]; for i in a.0..=b.0 {
            let mid = V(i as f32 + 0.5, j as f32 + 0.5, k as f32 + 0.5) * CELL; if solid(mid).abs() > CELL * 1.37 { continue } if solid(mid).abs() <= CELL { skin.push((i, j, k)) } let ground = land(solid, mid); let old = now.since(here(ground, facing(solid, ground, 1.0)).bare).min(1500.0) + 30.0; let (w1, _) = now.window(long); let w0 = Time(now.0 - Time::years(old).0).window(long).0 - 1;
            for w in w0..=w1 { for s in 0..SLOTS {
                let h = |n: u32| unit(chance(i, j, k, w, seed, n + 16 * s as u32)); let q = h(3) / per; if q > most { continue } let born = Time(w as i128 * long + ((h(2) * 65536.0) as i128) * (long >> 16)); if born >= now { continue }
                let p = V(i as f32 + h(0), j as f32 + h(1), k as f32 + h(4)) * CELL; let d = solid(p); if d.abs() > CELL * 0.5 { continue } let p = land(solid, p);
                // the slot's one founding goes to a kind by its share; empty if the sum is under one
                let at = here(p, facing(solid, p, 1.0)); if born < at.bare { continue } let mut sum = 0.0; let mut pick = None; for (n, k) in kinds.iter().enumerate() { let f = k.fit(&at); sum += k.seed * f; if q < sum { pick = Some((n, f)); break } }
                let Some((n, f)) = pick else { continue }; let kd = &kinds[n]; let y = now.since(born) as f32 - kd.lag; let r = kd.radius(f, y).min(kd.rmax * 0.995); if r <= 0.0 { continue } if kd.span > 0.0 && y - kd.reach(f, kd.rmax * 0.994) > kd.span * 1.31 { continue /* all of it has gone */ }
                let out = |v: f32, a: f32, b: f32| (a - v).max(v - b).max(0.0); let (x, y, z) = (out(p.0, lo.0, hi.0), out(p.1, lo.1, hi.1), out(p.2, lo.2, hi.2)); if x * x + y * y + z * z > r * r { continue }
                col.push(Colony { at: p, kind: n as u16, id: chance(i, j, k, w, seed, 900 + s as u32), born, fit: f, r })
            } }
        } (col, skin) }); let mut col: Vec<Colony> = vec![]; let mut colm: HashMap<(i32, i32), Vec<i32>> = HashMap::new(); for (c, s) in rows { col.extend(c); for (i, j, k) in s { colm.entry((i, j)).or_default().push(k) } } col.sort_by_key(|c| (c.born, c.id)); let mut bins: HashMap<(i32, i32, i32), (Vec<u32>, Vec<(f32, f32)>)> = HashMap::new(); let half = V::all(CELL * 0.5);
        for (q, c) in col.iter().enumerate() { let (a, b) = (cell(V(c.at.0.max(lo.0 + c.r) - c.r, c.at.1.max(lo.1 + c.r) - c.r, c.at.2.max(lo.2 + c.r) - c.r), CELL), cell(V(c.at.0.min(hi.0 - c.r) + c.r, c.at.1.min(hi.1 - c.r) + c.r, c.at.2.min(hi.2 - c.r) + c.r), CELL));
            let kd = &kinds[c.kind as usize]; let age = now.since(c.born) as f32 - kd.lag; for j in a.1..=b.1 { for i in a.0..=b.0 { let Some(ks) = colm.get(&(i, j)) else { continue }; for &k in ks { if k < a.2 || k > b.2 { continue }
                let m = V(i as f32, j as f32, k as f32) * CELL + half; let w = m - c.at; let w = V(w.0.abs(), w.1.abs(), w.2.abs()); let near = V((w.0 - half.0).max(0.0), (w.1 - half.1).max(0.0), (w.2 - half.2).max(0.0)).len(); if near > c.r { continue } let far = (w + half).len();
                // a cell wholly held before this one could reach it needs no word of it, unless it is strong enough to grow over the holder
                let e = bins.entry((i, j, k)).or_default(); let first = age - kd.reach(c.fit, near); if e.1.iter().any(|(t, s)| *t > first + 30.0 && kd.strong <= 1.25 * s) { continue } e.0.push(q as u32); if kd.span <= 0.0 && far < c.r { e.1.push((age - kd.reach(c.fit, far), kd.strong)) } } } } }
        let bins = bins.into_iter().map(|(k, v)| (k, v.0)).collect();
        Patch { kinds: kinds.to_vec(), now, col, bins }
    }
    /// Who holds this spot of the skin, if anyone.
    pub fn at(&self, p: V) -> Option<Hold> {
        // arrivals in order; ties go by number of the colony
        let mut a: Vec<(f32, u32, f32)> = vec![]; for &q in self.bins.get(&cell(p, CELL))? { let c = &self.col[q as usize]; let k = &self.kinds[c.kind as usize]; let w = p - c.at; let d2 = w.dot(w); if d2 >= c.r * c.r { continue } let d = d2.sqrt(); let been = self.now.since(c.born) as f32 - k.lag - k.reach(c.fit, d); if been > 0.0 && !(k.span > 0.0 && been > k.span * (0.7 + 0.6 * unit(c.id))) { a.push((been, q, d)) } }
        a.sort_unstable_by(|p, q| q.0.total_cmp(&p.0).then(self.col[p.1 as usize].id.cmp(&self.col[q.1 as usize].id)));
        let kind = |n: usize| &self.kinds[self.col[a[n].1 as usize].kind as usize]; let mut top = 0; for n in 1..a.len() { if kind(n).strong > 1.25 * kind(top).strong { top = n } }
        let (been, q, d) = *a.get(top)?; let c = &self.col[q as usize]; let k = kind(top); let v = k.speed(c.fit) * (1.0 - d / k.rmax).max(0.02);
        // a rival that came `gap` years later meets us about gap / (1/v + 1/v') mm away, head on
        let mut foe = f32::MAX; for (n, x) in a.iter().enumerate() { let ko = kind(n); if n == top || k.strong > 1.25 * ko.strong || ko.strong > 1.25 * k.strong { continue } let vo = ko.speed(self.col[x.1 as usize].fit) * (1.0 - x.2 / ko.rmax).max(0.02); foe = foe.min((been - x.0).abs() / (1.0 / v + 1.0 / vo)) }
        let e = (c.r - d).min(foe); let full = 1.0 - exp(-been / k.tau); let high = match k.form { Form::Cushion => { let b = c.r; (1.0 - (d / b) * (d / b)).max(0.0).sqrt() * b.min(k.high * 1.2) * 0.8 * smooth(0.0, 2.0, foe) } Form::Carpet | Form::Frond | Form::Turf => k.high * full * smooth(-0.1, 1.0, e / (k.high * 1.5)), _ => k.high * full };
        Some(Hold { kind: c.kind, id: c.id, age: been, d, r: c.r, edge: e, foe, way: p - c.at, high, fit: c.fit })
    }
}
/// The far view: share of even ground under each kind (last: bare), with no colony asked for. Strong kinds take theirs from the weaker; among equals shares go as each one's own reach.
pub fn mean(kinds: &[Kind], h: &Here, now: Time) -> Vec<f32> {
    let old = now.since(h.bare).clamp(0.0, 1500.0) as f32; let n = 48; let mut reach = vec![0f32; kinds.len()]; // foundings times area still alive
    for (q, k) in kinds.iter().enumerate() { let f = k.fit(h); if f <= 0.0 || old <= k.lag { continue } let ds = (old - k.lag) / n as f32; for i in 0..n { let s = (i as f32 + 0.5) * ds; let r = k.radius(f, s); let hole = if k.span > 0.0 { k.radius(f, s - k.span) } else { 0.0 }; reach[q] += k.seed * f * 1e-6 * ds * std::f32::consts::PI * (r * r - hole * hole) } }
    let mut ord: Vec<usize> = (0..kinds.len()).filter(|q| reach[*q] > 0.0).collect(); ord.sort_by(|a, b| kinds[*b].strong.total_cmp(&kinds[*a].strong)); let mut o = vec![0f32; kinds.len() + 1]; let mut left = 1.0;
    let mut i = 0; while i < ord.len() { let mut j = i; while j < ord.len() && kinds[ord[j]].strong * 1.25 >= kinds[ord[i]].strong { j += 1 } for lasting in [true, false] { /* those that end get what those that stay leave: of two alive at a spot the older holds it */ let own = |q: &&usize| (kinds[**q].span <= 0.0 || kinds[**q].span > old) == lasting; let s: f32 = ord[i..j].iter().filter(own).map(|q| reach[*q]).sum(); if s <= 0.0 { continue } let c = 1.0 - exp(-s); for q in ord[i..j].iter().filter(own) { o[*q] = left * c * reach[*q] / s } left *= 1.0 - c } i = j } o[kinds.len()] = left; o
}
/// Dry or open: how wet the coat itself is (0 crisp, 1 full), hours after the last rain, from what a coat holds and what the air takes. The rain is asked of the weather.
pub fn soaked(hours: f32, holds_mm: f32, takes_mm_h: f32) -> f32 { let t = hours * takes_mm_h / holds_mm.max(0.05); if t <= 0.6 { 1.0 - 0.35 * t / 0.6 } else { 0.65 * exp(-(t - 0.6) * 3.2) } }
/// Tide and splash: share of the time a height z (m over mean sea) is under water for a tide of half range a (m), and share it is wet by waves of height w (m).
pub fn tide(z: f32, a: f32, w: f32) -> (f32, f32) { let q = (z / a.max(0.05)).clamp(-1.0, 1.0); /* arc cosine by its own series, 1e-3 good */ let ac = { let x = q.abs(); let r = (((-0.0187293 * x + 0.0742610) * x - 0.2121144) * x + 1.5707288) * (1.0 - x).max(0.0).sqrt(); if q < 0.0 { std::f32::consts::PI - r } else { r } }; let under = ac / std::f32::consts::PI; let over = (z - 0.8 * a).max(0.0) / (0.35 + 0.9 * w); (under, (under + (1.0 - under) * exp(-over * 1.3)).min(1.0)) }
