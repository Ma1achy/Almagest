//! One bird as numbers. Everything that is drawn follows from this record and a seed; a kind is a region of the space, and kinds that share a founder differ in few numbers.
use crate::bird::{m::*, pigment::*};
macro_rules! traits { ($($(#[$d:meta])* $n:ident $s:literal),* $(,)?) => {
    /// Plain numbers of the genome, in metres and kilograms or as ratios. The second list holds each trait's own spread inside a kind (share of its value, one standard deviation).
    #[derive(Clone, Copy, Debug, PartialEq)] pub struct Traits { $($(#[$d])* pub $n: f32),* }
    pub const NAMES: &[&str] = &[$(stringify!($n)),*]; pub const SPREAD: &[f32] = &[$($s),*]; pub const N: usize = NAMES.len();
    impl Traits { pub fn list(&self) -> [f32; N] { [$(self.$n),*] } pub fn of(a: &[f32; N]) -> Traits { let mut i = 0; $(let $n = a[i]; i += 1;)* let _ = i; Traits { $($n),* } } }
} }
traits! {
    /// kg
    mass 0.09,
    /// Trunk in its feathers: width and depth over length, where it is thickest (0 tail .. 1 breast), depth of the breast keel, share of the volume that is air among the feathers.
    wide 0.03, deep 0.03, front 0.02, keel 0.05, fluff 0.05,
    /// Neck length over trunk length; thickness at the middle over the head's; how it widens into the breast.
    neck 0.03, throat 0.04, slope 0.04,
    /// Head: half height in m; length over height; height of the crown, steepness of the forehead, fullness of the cheek and nape.
    head 0.025, long 0.02, crown 0.04, brow 0.08, cheek 0.05, nape 0.08,
    /// Bill: length, depth and width at the root in m; width near the tip over the root's; downward bend over its length in rad (up when negative) and where it starts; hook, nail, open gap at rest, bag under it, casque, knob, saw edge, flatness of the profile, sheath along the tip.
    bill 0.045, bdeep 0.04, bwide 0.04, btip 0.04, bend 0.06, bstart 0.03, hook 0.05, nail 0.0, gap 0.0, bag 0.06, casque 0.10, knob 0.15, saw 0.0, flat 0.04,
    /// Eye: radius in m, place along the head (0 back .. 1 bill root), height, how far both look ahead, bare ring.
    eye 0.03, eye_x 0.01, eye_z 0.02, ahead 0.0, ring 0.05,
    /// Wing: span in m, span squared over area, pointed (1) or round (0) tip, how deep the slots at the tip are, share of the wing beyond the wrist, number of arm feathers, how far the folded tip passes the arm feathers (share of hand).
    span 0.02, aspect 0.02, point 0.03, slots 0.05, hand 0.01, arm_n 0.0, pass 0.05,
    /// Tail: length in m, outer against middle feathers (+ forked, - wedge), streamers of the outer pair, of the middle pair, feather width, held angle, number, spread at rest.
    tail 0.04, fork 0.05, outer 0.08, middle 0.08, twide 0.04, cock 0.0, tail_n 0.0, fan 0.1,
    /// Leg: bare shank in m, bare share above the ankle joint, thickness against the law for its weight, place of the hip (0 tail .. 1 breast), feathered shank.
    shank 0.03, bare 0.05, stout 0.05, hip 0.01, sock 0.0,
    /// Foot: middle toe over the scaled length, web between the toes (0..1), web to the hind toe, lobes, hind toe, claw, two toes back.
    toe 0.03, web 0.0, hindweb 0.0, lobe 0.0, hind 0.05, claw 0.05, yoke 0.0,
    /// Plumes: crest length in m, its place (0 brow .. 1 nape), number, stiffness; long back plumes; neck ruff; train.
    crest 0.12, crest_at 0.0, crest_n 0.0, crest_up 0.05, aigrette 0.12, ruff 0.12, train 0.10, disc 0.0,
    /// Standing: trunk pitch in rad, how high the neck is held 0..1, crouch of the legs; swimming pitch.
    pitch 0.03, carry 0.05, crouch 0.05, trim 0.05,
    /// Habits: share of flight spent gliding, bounding, depth it dives to in m, by foot 0 or wing 1, runs to take off, density under water of the plucked bird, wariness, body warmth C.
    glide 0.05, bound 0.05, dive 0.1, winged 0.0, runs 0.0, dense 0.005, wary 0.2, warm 0.002,
    /// How unlike the sexes are; gloss of the coat; softness of the feather edges.
    dimorph 0.0, sheen 0.05, soft 0.05,
}
/// Where on the body, in the body's own map: s runs 0 rump .. 1 breast .. 2 head joint .. 3 bill root; t runs 0 belly .. 1 back.
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Where { All, /** s from, s to, t from, t to, softness */ Patch(f32, f32, f32, f32, f32), /** A blob on the head: forward, sideways, up from the eye in eye radii; half axes; softness. */ Spot([f32; 3], [f32; 3], f32), /** Tail and vent. */ Tail, /** Rows of the wing by number: 0 lesser, 1 middle, 2 greater coverts, 3 arm feathers, 4 innermost long ones, 5 hand feathers, 6 hand coverts, 7 lining. */ Wing(u8), /** Shoulder feathers. */ Scapular, /** Flank feathers over the wing's edge. */ Flank, Crest, Train, Ruff, Plume }
/// How a pattern sits on one feather. Each is a closed form of what an activator and inhibitor leave along the growing vane (Prum and Williamson 2002, SEARCH): bars are waves in growth time, streaks stand in place across the vane.
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Pat { Plain, /** Border of the second colour, width as share of the feather. */ Edge(f32), /** Number of bars, share dark, bow. */ Bars(f32, f32, f32), /** Fine wandering lines: number, share. */ Fine(f32, f32), /** Streak along the shaft: width. */ Streak(f32), /** Crescent inside the edge: place, width. */ Scale(f32, f32), /** Tip beyond v in the second colour. */ Tip(f32), /** Round spots: rows, size. */ Spots(f32, f32), /** Rings round a point near the tip: a eye. */ Eye(f32), /** Second colour on the middle, third as a bar before a white tip. */ Mirror(f32), /** Dark half: outer vane */ Half(f32) }
#[derive(Clone, Copy, Debug, PartialEq)] pub struct Look { pub a: Pig, pub b: Pig, pub c: Pig, pub pat: Pat }
pub const fn plain(a: Pig) -> Look { Look { a, b: a, c: a, pat: Pat::Plain } }
pub const fn two(a: Pig, b: Pig, pat: Pat) -> Look { Look { a, b, c: a, pat } }
pub const fn three(a: Pig, b: Pig, c: Pig, pat: Pat) -> Look { Look { a, b, c, pat } }
impl Look { pub fn dose(&self, k: f32) -> Look { Look { a: self.a.dose(k), b: self.b.dose(k), c: self.c.dose(k), pat: self.pat } } }
/// Later coats lie over earlier ones.
pub type Coat = Vec<(Where, Look)>;
/// Horn and skin without feathers: bill root, bill tip, where one gives way to the other, stripe along the ridge; legs; iris; bare face (how far back from the bill, in head heights) and its colour.
#[derive(Clone, Copy, Debug, PartialEq)] pub struct Bare { pub bill: Pig, pub tip: Pig, pub at: f32, pub ridge: f32, pub leg: Pig, pub iris: Pig, pub ring: Pig, pub face: Pig, pub naked: f32, /** All bare from here up (s). */ pub bald: f32 }
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Food { Plants, Seeds, Small, Fish, Meat, Carrion, Nectar }
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Nest { Ground, Reeds, Cliff, Hole, Tree, Burrow, Raft }
/// What it needs from a place. No kind names a place, no place lists kinds.
#[derive(Clone, Copy, Debug, PartialEq)] pub struct Needs { pub food: Food, pub nest: Nest, /** Warmth of the month, C: best and tolerance. */ pub warm: (f32, f32), /** Water depth it feeds in, m; (-1,-1) dry ground. */ pub deep: (f32, f32), /** Salt water share it takes: 0 fresh only .. 1 sea only, .5 both. */ pub salt: f32, /** Cover by trees or shrubs: best, tolerance. */ pub cover: (f32, f32), /** Reeds or tall herbs. */ pub reeds: (f32, f32), /** Usual party, and space it keeps, in body lengths. */ pub party: f32, pub space: f32, /** Share of the year it stays. */ pub stays: f32, pub night: f32 }
#[derive(Clone, Debug, PartialEq)] pub struct Genome { pub name: &'static str, /** The founder it branches from. */ pub kin: &'static str, /** False: never lived; drawn only when asked for. */ pub real: bool, pub t: Traits, pub coat: Coat, pub hen: Coat, pub bare: Bare, pub needs: Needs, pub seed: u64 }
fn gauss(r: &mut Rng) -> f32 { ((-2.0 * (1.0 - r.u()).max(1e-6).ln()).sqrt() * (6.2831853 * r.u()).cos()).max(-2.6).min(2.6) }
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Sex { Cock, Hen, Young }
impl Genome {
    /// Volume of the whole bird in its feathers, m3: flesh plus the air its plumage holds.
    pub fn volume(&self) -> f32 { self.t.mass / (self.t.dense * 1000.0) * (1.0 + self.t.fluff) }
    /// Trunk length in feathers, m: the length at which trunk, neck and head together fill the volume. The trunk fills 0.545 of its box, the neck is a rod that flares into the breast (both COUNTED on our own shape).
    pub fn trunk(&self) -> f32 { let t = &self.t; let v = self.volume(); let head = 4.19 * t.head.powi(3) * t.long * 0.80; let rm = t.head * t.throat; let fill = |l: f32| 0.545 * t.wide * t.deep * l.powi(3) + 3.14 * t.neck * l * (rm * rm + 0.16 * (0.43 * t.deep * l).powi(2)) + head; let (mut a, mut b) = (0.0, 4.0 * v.powf(1.0 / 3.0)); for _ in 0..30 { let m = 0.5 * (a + b); if fill(m) < v { a = m; } else { b = m; } } a.max(0.8 * v.powf(1.0 / 3.0)) }
    pub fn area(&self) -> f32 { self.t.span * self.t.span / self.t.aspect }
    /// Stroke angle in degrees, 67 b^-0.24, and beats a second from a Strouhal number of 0.21 (Nudds, Taylor and Thomas 2004, SEARCH: abstract).
    pub fn stroke(&self) -> f32 { (67.0 * self.t.span.powf(-0.24)).min(130.0) }
    pub fn beat(&self, grav: f32, air: f32) -> f32 { let s = if self.t.bound > 0.3 { 0.25 } else { 0.21 }; s * self.cruise(grav, air) / (self.t.span * (0.5 * self.stroke().to_radians()).sin()) }
    /// Cruising speed in m/s: 4.3 (wing loading)^0.31 as measured by radar on 138 kinds (Alerstam and others 2007, SEARCH), carried to other air and weight as the square root of weight over density.
    pub fn cruise(&self, grav: f32, air: f32) -> f32 { let q = self.t.mass * 9.81 / self.area(); 4.3 * q.powf(0.31) * (grav / 9.81 * 1.225 / air).sqrt() }
    /// One animal of the kind. Size moves together, ratios a little apart; pigment doses vary more than bones do.
    pub fn one(&self, seed: u64, sex: Sex) -> Genome {
        let mut r = Rng::new(seed, 0x51ED); let mut o = self.clone(); o.seed = seed; let mut a = self.t.list(); let size = 1.0 + 0.022 * gauss(&mut r); let len = |n: &str| ["head", "bill", "bdeep", "bwide", "eye", "span", "tail", "shank", "crest", "aigrette", "train", "ruff", "outer", "middle"].contains(&n);
        for i in 0..N { let k = 1.0 + (gauss(&mut r) * SPREAD[i]).max(-0.4).min(0.5); a[i] *= k; if len(NAMES[i]) { a[i] *= size; } } a[0] *= size.powi(3); o.t = Traits::of(&a);
        let d = (0.13 * gauss(&mut r)).exp(); let warm = (0.12 * gauss(&mut r)).exp(); let tint = |l: &Look, r: &mut Rng| { let k = d * (0.06 * gauss(r)).exp(); let f = |q: Pig| Pig { eu: q.eu * k, ph: q.ph * k * warm, ye: q.ye * warm, re: q.re * warm, ..q }; Look { a: f(l.a), b: f(l.b), c: f(l.c), pat: l.pat } };
        let src = if sex != Sex::Cock && !self.hen.is_empty() { &self.hen } else { &self.coat }; o.coat = src.iter().map(|(w, l)| (*w, tint(l, &mut r))).collect();
        if sex == Sex::Hen && self.t.dimorph > 0.0 { let k = 1.0 - 0.10 * self.t.dimorph; o.t.mass *= k * k * k; for x in [&mut o.t.crest, &mut o.t.train, &mut o.t.ruff, &mut o.t.casque, &mut o.t.knob, &mut o.t.outer, &mut o.t.middle, &mut o.t.aigrette] { *x *= 1.0 - 0.85 * self.t.dimorph; } o.t.tail *= 1.0 - 0.35 * self.t.dimorph * (self.t.tail / 0.3).min(1.0); }
        o }
    /// Newly hatched: a small body in down, a large head and eye, short bill and wings. `age` 0 hatched .. 1 grown.
    pub fn chick(&self, age: f32, seed: u64) -> Genome { let mut o = self.one(seed, Sex::Young); let k = 0.30 + 0.70 * age; let m = (self.t.mass * 0.045).max(self.t.mass * age.powi(2)); let l = (m / self.t.mass).powf(1.0 / 3.0); o.t.mass = m; o.t.fluff = 0.9 - 0.4 * age; o.t.head = self.t.head * l.powf(0.62); o.t.eye = self.t.eye * l.powf(0.55); let s = l.powf(0.95); o.t.bill *= s * (0.62 + 0.38 * age); o.t.bdeep *= l.powf(0.75); o.t.bwide *= l.powf(0.75); o.t.shank *= l.powf(0.85); o.t.span *= l * k * 0.6; o.t.tail *= l * 0.35; o.t.neck *= 0.45 + 0.55 * age; o.t.throat = (self.t.throat * 1.25).min(1.05); o.t.wide *= 1.08; o.t.crest = 0.0; o.t.train = 0.0; o.t.knob = 0.0; o.t.middle = 0.0; o.t.outer = 0.0; o.t.aigrette = 0.0; o.t.soft = 1.0;
        let dark = p(4.5, 2.2); let pale = c(0.02, 0.35, 0.55, 0.0); let grey = p(0.45, 0.10); let swan = self.t.mass > 6.0; let (d, q) = if swan { (grey, p(0.10, 0.05)) } else { (dark, pale) }; o.coat = vec![(Where::All, plain(q)), (Where::Patch(-0.1, 1.05, 0.42, 1.1, 0.10), plain(d)), (Where::Patch(1.0, 2.9, 0.72, 1.1, 0.06), plain(d)), (Where::Spot([0.4, 0.0, 0.05], [3.4, 3.0, 0.45], 0.2), plain(d)), (Where::Wing(0), plain(d)), (Where::Tail, plain(d))]; if swan { o.coat = vec![(Where::All, plain(p(0.30, 0.08))), (Where::Patch(-0.2, 1.4, 0.0, 0.4, 0.2), plain(p(0.06, 0.02)))]; } o.bare.bill = p(5.0, 0.8); o.bare.tip = p(3.0, 0.8); o }
    /// A point between two kinds: numbers on a straight line (mass on a logarithmic one), coat from one or the other by region.
    pub fn between(a: &Genome, b: &Genome, k: f32, seed: u64) -> Genome { let (x, y) = (a.t.list(), b.t.list()); let mut z = [0.0; N]; for i in 0..N { z[i] = if x[i] > 0.0 && y[i] > 0.0 { (x[i].ln() * (1.0 - k) + y[i].ln() * k).exp() } else { x[i] + (y[i] - x[i]) * k }; } let mut o = if k < 0.5 { a.clone() } else { b.clone() }; let other = if k < 0.5 { b } else { a }; o.t = Traits::of(&z); let mut r = Rng::new(seed, 77); for (w, l) in &other.coat { if !matches!(w, Where::All) && r.u() < 0.35 { o.coat.push((*w, *l)); } } o.seed = seed; o }
}
