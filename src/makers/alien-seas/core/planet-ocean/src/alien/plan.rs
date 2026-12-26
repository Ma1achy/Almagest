//! The animals of one sea, asked of the shared generator (`makers/alien/old/life-core/sea.ts`): conditions go out, a line of numbers for each kind comes back.
use super::world::*; use crate::{core::*, dive::light::*}; use std::collections::HashMap;
/// What a place offers, worked out from the planet, its water and its floor. Nothing in it is chosen for a picture.
#[derive(Clone, Debug)] pub struct Sea { pub seed: u32, pub light: f32, pub best: f32, pub see: f32, pub depth: f32, pub clear: f32, pub bar: f32, pub warm: f32, pub oxygen: f32, pub lime: f32, pub grown: f32, pub spring: f32, pub shelter: f32, pub roof: bool }
impl Sea {
    /// `depth`, `clear`: m below the surface and above the floor; `shelter`: share of the ground in hiding places; `spring`: running vents near.
    pub fn new(w: &World, water: &Water, depth: f32, clear: f32, shelter: f32, spring: bool, warm: f32) -> Sea { let depth = depth.max(0.3);
        let b = &water.bands; let through = if w.ice > 0.0 { 0.05 } else { 1.0 }; let best = super::seas::best_light(w, water, depth); let i = ((best - b.lo) / (b.hi - b.lo) * N as f32).clamp(0.0, N as f32 - 1.0) as usize; let light = (w.flux() / 1361.0) * through * (-water.k[i] as f64 * depth as f64).exp().max(1e-30) as f32;
        // a black thing is lost at 4.8 over the beam loss (Zaneveld and Pegau 2003)
        let see = 4.8 / water.c.iter().fold(9f32, |a, b| a.min(*b)); let pa = w.p0 + w.density() * w.g * depth;
        // oxygen thins with warmth and is used up on the way down (PRIOR: half left at some 1000 m); shells dissolve where it is sour or deep
        let oxygen = if w.oxygen { (1.0 - 0.012 * (warm - 15.0)).clamp(0.5, 1.4) * (1.0 - 0.5 * smooth(200.0, 1000.0, depth)) } else { 0.004 };
        let lime = smooth(7.3, 8.1, w.ph) * (1.0 - 0.75 * smooth(500.0, 3500.0, depth)) + 0.6 * smooth(8.6, 10.0, w.ph);
        // made above: about .3 gC a square metre a day at .2 mg/m3 of pigment and Earth's light (PRIOR), saturating
        let grown = 0.3 * (w.bloom / 0.2).powf(0.55) * (w.flux() * through / 1361.0).min(1.5).sqrt();
        Sea { seed: w.seed.wrapping_mul(31).wrapping_add((depth.max(1.0).ln() * 6.0) as u32), light, best, see, depth, clear, bar: pa / 1e5, warm, oxygen, lime, grown, spring: if spring { (3.0 * w.heat / 0.087).min(6.0) } else { 0.0 }, shelter, roof: w.ice > 0.0 }
    }
    pub fn json(&self) -> String { let z = |x: f32| if x.is_finite() { x } else { 0.0 }; format!("{{\"seed\":{},\"light\":{:e},\"best\":{},\"see\":{},\"depth\":{},\"clear\":{},\"bar\":{},\"T\":{},\"oxygen\":{},\"lime\":{},\"grown\":{},\"spring\":{},\"shelter\":{},\"roof\":{}}}", self.seed, z(self.light), self.best, self.see, self.depth, self.clear, self.bar, self.warm, self.oxygen, self.lime, self.grown, self.spring, self.shelter, self.roof as u8) }
}
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Drive { Wave, Flap, Ripple, Row, Jet }
#[derive(Clone, Copy, Debug)] pub struct Fin { pub at: f32, pub base: f32, pub span: f32, pub sweep: f32, /** round the body, rad: 0 the left side, pi/2 the back */ pub round: f32, pub tip: f32, pub pair: bool, pub soft: f32, pub cut: f32 }
/// One kind: the record of `life-core`, body length 1.
#[derive(Clone, Debug)]
pub struct Plan { pub id: String, pub seed: u32, pub len: f32, pub mass: f32, /** under a square metre */ pub n: f32, pub group: f32, pub rung: f32, pub pace: f32, pub speed: f32, pub hunted: f32, pub girth: [f32; 5], pub deep: f32, pub arch: f32, pub snout: f32, pub eyes: u32, pub eye: f32, pub crest: f32, pub feelers: u32, pub plates: f32, pub pale: f32, pub gloss: f32, pub mark: f32, pub lamps: u32, pub lamp_at: u32, pub drive: Drive, pub waves: f32, pub swing: f32, pub level: bool, pub fins: Vec<Fin>, pub rows: u32, pub paddle: f32, pub blade: f32, pub arms: u32, pub arm: [f32; 2], pub arms_behind: bool, pub club: f32, pub tail: f32, pub fork: f32, pub gape: f32, pub sift: f32, pub clear: f32, pub silver: f32, pub shade: f32, pub coil: f32, pub chain: u32, pub helix: bool, pub gill: f32, pub bell: f32, pub lobes: u32, pub veils: u32, pub threads: u32, /** drift, crumbs, turf, meat */ pub eats: u32, pub back: Vec<[f32; 3]>, pub belly: Vec<[f32; 3]>, pub film: Vec<[f32; 3]>, pub marks: u32, pub marked: f32, pub note: String, pub prey: String }
impl Plan {
    pub fn read(line: &str) -> Option<Plan> {
        let m: HashMap<&str, &str> = line.split(' ').filter_map(|w| w.split_once(':')).collect(); let v = |k: &str| -> Vec<f32> { m.get(k).map_or(vec![], |s| s.split(',').filter_map(|x| x.parse().ok()).collect()) }; let g = |k: &str, i: usize| v(k).get(i).copied().unwrap_or(0.0); let dyes = |k: &str| v(k).chunks_exact(3).map(|c| [c[0], c[1], c[2]]).collect::<Vec<_>>(); let girth = v("girth"); if girth.len() != 5 { return None; }
        Some(Plan { id: m.get("id")?.to_string(), seed: m.get("seed")?.parse().ok()?, len: g("L", 0), mass: g("mass", 0), n: g("n", 0), group: g("group", 0), rung: g("rung", 0), pace: g("pace", 0), speed: g("speed", 0), hunted: g("hunted", 0), girth: [girth[0], girth[1], girth[2], girth[3], girth[4]], deep: g("deep", 0), arch: g("arch", 0), snout: g("head", 1), eyes: g("eyes", 0) as u32, eye: g("eyes", 1), crest: g("crest", 0), feelers: g("feelers", 0) as u32, plates: g("plates", 0), pale: g("skin", 0), gloss: g("skin", 1), mark: g("skin", 2), lamps: g("lamps", 0) as u32, lamp_at: g("lamps", 1) as u32, drive: [Drive::Wave, Drive::Flap, Drive::Ripple, Drive::Row, Drive::Jet][(g("drive", 0) as usize).min(4)], waves: g("drive", 1), swing: g("drive", 2), level: g("drive", 3) > 0.5,
            fins: v("fins").chunks_exact(9).map(|f| Fin { at: f[0], base: f[1], span: f[2], sweep: f[3], round: f[4] * 1.5708, tip: f[5], pair: f[6] > 0.5, soft: f[7], cut: f[8] }).collect(), rows: g("rows", 0) as u32, paddle: g("rows", 1), blade: g("rows", 2), arms: g("arms", 0) as u32, arm: [g("arms", 1), g("arms", 2)], arms_behind: g("arms", 3) > 0.5, club: g("arms", 4), tail: g("tail", 0), fork: g("tail", 1), gape: g("mouth", 0), sift: g("mouth", 1), clear: g("look", 0), silver: g("look", 1), shade: g("look", 2), coil: g("coil", 0), chain: g("chain", 0) as u32, helix: g("chain", 1) > 0.5, gill: g("gill", 0), bell: g("bell", 0), lobes: g("bell", 1) as u32, veils: g("bell", 2) as u32, threads: g("bell", 3) as u32, eats: g("eats", 0) as u32, back: dyes("back"), belly: dyes("belly"), film: dyes("film"), marks: g("marks", 0) as u32, marked: g("marks", 1), note: m.get("note")?.replace('_', " "), prey: m.get("prey")?.to_string() })
    }
    /// Half width of the body at u, 0 nose .. 1 tail: smooth through the five given widths, round at the nose, a stalk at the tail.
    pub fn wide(&self, u: f32) -> f32 { let at = [0.10f32, 0.34, 0.55, 0.77, 0.97]; let g = &self.girth; let u = u.clamp(0.0, 1.0); if u <= at[0] { let blunt = 0.62 / (0.6 + 0.7 * self.snout).clamp(0.6, 2.0); return g[0] * (u / at[0]).max(1e-5).powf(blunt); } let i = (0..3).find(|i| u < at[i + 1]).unwrap_or(3); let t = ((u - at[i]) / (at[i + 1] - at[i])).clamp(0.0, 1.0); let (a, b, c, d) = (g[i.max(1) - 1], g[i], g[i + 1], g[(i + 2).min(4)]); let w = 0.5 * (2.0 * b + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t + (3.0 * b - a - 3.0 * c + d) * t * t * t); w.max(0.006) * (1.0 - 0.80 * smooth(0.84, 1.0, u)) }
    pub fn deepest(&self) -> f32 { self.girth.iter().fold(0f32, |a, b| a.max(*b)) * self.deep }
}
thread_local! { static TOLD: std::cell::RefCell<Vec<Plan>> = const { std::cell::RefCell::new(vec![]) }; }
/// The generator's answer for the place that is filled next: whoever asks this core runs `makers/alien/old/life-core/sea.ts` itself.
pub fn tell(lines: &str) { let p = lines.lines().filter_map(Plan::read).collect(); TOLD.with(|t| *t.borrow_mut() = p); }
/// Who lives here, commonest first (by weight of numbers).
pub fn who(s: &Sea) -> Vec<Plan> { { let _ = s; TOLD.with(|t| t.borrow().clone()) } }
/// The first founding plan of seeds 1, 2, 3 ..: for the sheet that shows them all.
pub fn tries(s: &Sea, n: usize) -> Vec<Plan> { { let _ = (s, n); TOLD.with(|t| t.borrow().clone()) } }
