use super::{face::*, math as w, mesh::Tri, paint::P};
use crate::body::{
    bones::Fr,
    flesh::{smin, Field, Kind},
    vector::{noise, smooth, V},
    mesh as net, Body, Who,
};
fn smax(a: f32, b: f32, k: f32) -> f32 {
    -smin(-a, -b, k)
}
fn hyp(a: f32, b: f32) -> f32 {
    (a * a + b * b).sqrt()
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Hair {
    Bald,
    Tuft,
    Bowl,
    Crew,
    Side,
    Curls,
    Bun,
    Tail,
    Rim,
    Crest,
    Bunches,
    Mop,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Dress {
    Bare,
    Overall,
    Suit,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Hat {
    None,
    Bowl,
    Hard,
    Colander,
}
#[derive(Clone, Debug)]
pub struct Person {
    pub seed: u64,
    pub name: String,
    pub male: f32,
    pub old: f32,
    pub age: f32,
    pub cond: f32,
    pub courage: f32,
    pub fool: f32,
    pub skin: P,
    pub hair: Hair,
    pub shade: P,
    pub eye: f32,
    pub apart: f32,
    pub eye_up: f32,
    pub mouth_up: f32,
    pub brows: f32,
    pub lash: bool,
    pub tache: u8,
    pub glasses: bool,
    pub freckles: bool,
    pub gap_tooth: bool,
    pub cloth: P,
    pub trim: P,
    pub patches: usize,
    pub tall: f32,
}
impl Person {
    pub fn of(seed: u64) -> Person {
        let mut r = w::R::new(seed, 71);
        let male = if r.u() < 0.5 { 1.0 } else { 0.0 };
        let old = if r.u() < 0.22 { r.r(0.6, 1.0) } else { 0.0 };
        let age = if old == 0.0 && r.u() < 0.16 { r.r(0.25, 0.6) } else { 1.0 };
        let cond = (r.n() * 0.55).clamp(-1.0, 1.0);
        use Hair::*;
        let hair = if old > 0.0 && male > 0.5 {
            [Rim, Bald, Tuft, Side][r.i(4)]
        } else if male > 0.5 {
            [Tuft, Bowl, Crew, Side, Curls, Bald, Crest, Mop][r.i(8)]
        } else {
            [Bun, Tail, Bowl, Curls, Bunches, Side, Tuft, Mop][r.i(8)]
        };
        let shade = if old > 0.0 {
            [P::HGREY, P::HWHITE][r.i(2)]
        } else {
            [P::HDARK, P::HDARK, P::HBROWN, P::HBROWN, P::HFAIR, P::HRUST][r.i(6)]
        };
        Person {
            seed,
            name: name(seed),
            male: male as f32,
            old: old as f32,
            age: age as f32,
            cond: cond as f32,
            courage: r.u() as f32,
            fool: r.u() as f32,
            skin: [P::PEA0, P::PEA1, P::PEA2, P::PEA3][r.i(4)],
            hair,
            shade,
            eye: r.r(0.0590, 0.0670) as f32,
            apart: r.r(0.079, 0.087) as f32,
            eye_up: r.r(0.560, 0.605) as f32,
            mouth_up: r.r(0.215, 0.255) as f32,
            brows: if old > 0.0 {
                1.0
            } else if r.u() < 0.4 {
                0.6
            } else {
                0.0
            },
            lash: male < 0.5 && r.u() < 0.6,
            tache: if male > 0.5 && age == 1.0 && r.u() < 0.35 { 1 + r.i(3) as u8 } else { 0 },
            glasses: r.u() < 0.17,
            freckles: r.u() < 0.3,
            gap_tooth: r.u() < 0.35,
            cloth: [P::CREAMC, P::CREAMC, P::OCHRE, P::BLUEC, P::BRICKC][r.i(5)],
            trim: [P::BRICKC, P::OCHRE, P::TEALC][r.i(3)],
            patches: 1 + r.i(4),
            tall: 1.0,
        }
    }
    pub fn who(&self) -> Who {
        Who { seed: self.seed, male: self.male, age: self.age, old: self.old, cond: self.cond, ..Who::default() }
    }
}
pub fn name(seed: u64) -> String {
    let a = [
        "Bram", "Wen", "Dib", "Tam", "Ol", "Mip", "Hap", "Nub", "Fen", "Lum", "Pod", "Quill", "Ruddy", "Moss", "Brim", "Clop",
        "Wick", "Dab", "Ottie", "Prue",
    ];
    let b = ["by", "dle", "kin", "wick", "per", "low", "nock", "bit", "mer", "set", ""];
    let c = [
        "of the Ladder",
        "from the Shed",
        "the Younger",
        "the Sooner",
        "of Row Two",
        "from Downwind",
        "with the Hat",
        "next door",
        "",
        "",
        "",
        "",
    ];
    let mut r = w::R::new(seed, 9);
    format!("{}{} {}", a[r.i(a.len())], b[r.i(b.len())], c[r.i(c.len())]).trim().into()
}

#[derive(Clone)]
pub struct Look {
    pub face: Face,
    pub pose: String,
    pub dress: Dress,
    pub hat: Hat,
    pub pack: bool,
    pub fine: f32,
    pub only_head: bool,
    pub grey: bool,
}
impl Default for Look {
    fn default() -> Look {
        Look {
            face: CALM,
            pose: String::new(),
            dress: Dress::Overall,
            hat: Hat::None,
            pack: false,
            fine: 1.0,
            only_head: false,
            grey: false,
        }
    }
}
pub struct Figure {
    pub mesh: super::mesh::Mesh,
    pub head: w::T,
    pub grip: [w::V; 2],
    pub hips: w::V,
    pub low: f64,
}
pub struct Skin {
    p: Vec<V>,
    t: Vec<([u32; 3], P)>,
}
include!("figure/figure_skin.rs");
fn up(p: V) -> w::V {
    w::v(p.0 as f64, p.1 as f64, p.2 as f64)
}
struct Skull<'a> {
    f: &'a Field,
    fr: Fr,
    len: f32,
}
impl<'a> Skull<'a> {
    fn loc(&self, p: V) -> V {
        self.fr.local(p - self.fr.p)
    }

    fn at(&self, p: V) -> (f32, f32, f32) {
        let q = self.loc(p);
        (q.2.atan2(q.1 + 0.02) * 0.160, q.0 / self.len, self.f.at(p))
    }
    fn front(&self, y: f32, h: f32) -> f32 {
        let mut x = 0.30;
        for _ in 0..40 {
            let d = self.f.at(self.fr.at(h * self.len, x, y));
            if d < 2e-4 {
                break;
            }
            x -= d * 0.8;
        }
        x
    }
}
fn lowest(b: &Body, fr: &[Fr]) -> f32 {
    let mut z = 9.0f32;
    for (i, p) in b.parts.iter().enumerate() {
        if p.kind == Kind::Bone || p.name == "skull" {
            continue;
        }
        let t = p.tube(&b.bones, fr, i, 0.0, &[]);
        if let Some(b) = &t.ball {
            z = z.min(b.0 .2 - b.4[0]);
        }
        for s in &t.sec {
            let (u, d) = ((s.u.2 * s.up).abs().max((s.u.2 * s.dn).abs()), (s.s.2 * s.w).abs());
            z = z.min(s.c.2 - hyp(u, d) - 0.010);
        }
    }
    z
}
pub fn reach(who: &Person, pose: &str, left: bool, goal: w::V) -> String {
    let b = Body::grow(include_str!("../../../records/green/engineer.body"), &|_| String::new(), who.who());
    let base = b.pose_text(pose).expect("the engineer poses use the joints of the embedded engineer skeleton");
    let g = V(goal.0 as f32, goal.1 as f32, goal.2 as f32);
    let tag = if left { "l" } else { "r" };
    let (iu, il) = (b.bones.get(&format!("upper.{tag}")), b.bones.get(&format!("lower.{tag}")));
    let mark = format!("grip.{tag}");
    let fr0 = b.bones.pose(&base);
    let drop = if pose.contains("root") { 0.0 } else { lowest(&b, &fr0) };
    let cost = |x: &[f32; 4]| {
        let mut p = base.clone();
        p.turn[iu] += V(x[0], x[1], x[2]);
        p.turn[il] += V(x[3], 0.0, 0.0);
        let fr = b.bones.pose(&p);
        let q = b.mark(&mark, &fr).expect("the hand constraint uses a grip mark from the bundled skeleton").0 - V(0.0, 0.0, drop);
        (q - g).len()
            + 1e-4 * (x[2].abs() * 0.3 + (x[3] - 40.0).abs() * 0.05)
            + if x[3] < -5.0 || x[3] > 140.0 { 1.0 } else { 0.0 }
    };
    let mut best = ([0.0f32; 4], f32::MAX);
    for s in [[30.0, 20.0, 0.0, 40.0], [80.0, 0.0, 0.0, 60.0], [120.0, 60.0, 0.0, 20.0], [0.0, 60.0, 0.0, 30.0]] {
        let mut x = s;
        let mut c = cost(&x);
        let mut h = 32.0f32;
        while h > 0.05 {
            let mut moved = false;
            for i in 0..4 {
                for d in [-h, h] {
                    let mut y = x;
                    y[i] += d;
                    let e = cost(&y);
                    if e < c {
                        c = e;
                        x = y;
                        moved = true;
                    }
                }
            }
            if !moved {
                h *= 0.5;
            }
        }
        if c < best.1 {
            best = (x, c);
        }
    }
    if best.1 > 0.02 {
        eprintln!("{}: the {tag} mitten misses by {:.3} m", who.name, best.1);
    }
    let x = best.0;
    format!("{pose}; upper.{tag} {} {} {}; lower.{tag} {}", x[0], x[1], x[2], x[3])
}
pub fn figure(who: &Person, look: &Look) -> Figure {
    let text = include_str!("../../../records/green/engineer.body");
    let b = Body::grow(text, &|_| String::new(), who.who());
    let rest = b.bones.rest();
    let pose = b.pose_text(&look.pose).expect("the engineer poses use the joints of the embedded engineer skeleton");
    let mut fr = b.bones.pose(&pose);
    let field = |fr: &[Fr], want: &dyn Fn(&str) -> bool| {
        let t = b
            .parts
            .iter()
            .enumerate()
            .filter(|(_, p)| p.kind != Kind::Bone && want(&p.name))
            .map(|(i, p)| p.tube(&b.bones, fr, i, 0.0, &[]))
            .collect();
        Field::new(t, vec![], vec![], 0.0, b.unit)
    };
    let mut m = super::mesh::Mesh::new();
    let hb = b.bones.get("head");
    let len = b.bones.b[hb].len;
    let sk = field(&rest, &|n| n == "skull");
    let s = Skull { f: &sk, fr: rest[hb], len };
    if !look.pose.contains("root") {
        let z = lowest(&b, &fr);
        for f in &mut fr {
            f.p.2 -= z;
        }
    }
    let flesh = field(&fr, &|n| n != "skull");
    let to_head = {
        let (r, n) = (rest[hb], fr[hb]);
        move |p: V| {
            let q = r.local(p - r.p);
            up(n.p + n.dir(q))
        }
    };
    let headt = w::T::new(w::M(up(fr[hb].f), up(fr[hb].o), up(fr[hb].a)), up(fr[hb].p));
    head(&mut m, who, look, &s, &to_head);
    if !look.only_head {
        cloth(&mut m, who, look, &b, &fr, &flesh);
        if look.dress == Dress::Suit {
            super::gear::collar(&mut m, &b, &fr, who, look);
        }
        if look.pack {
            super::gear::pack(&mut m, &b, &fr, who);
        }
    }
    let nk = &fr[b.bones.get("neck")];
    super::gear::hat(&mut m, look.hat, &headt, &w::T::new(w::M(up(nk.f), up(nk.o), up(nk.a)), up(nk.p)), len as f64);
    if look.grey {
        for t in &mut m.t {
            if ![P::WHITE_EYE, P::PUPIL, P::TOOTH, P::MOUTH, P::TONGUE, P::JAR, P::GREY].map(super::paint::id).contains(&t.mat) {
                t.mat = super::paint::id(P::GREY);
            }
        }
    }
    let grip =
        ["grip.l", "grip.r"].map(|n| up(b.mark(n, &fr).expect("the bundled skeleton defines left and right grip marks").0));
    let low = m.t.iter().flat_map(|t| t.p.iter().map(|p| p[2])).fold(9.0f32, f32::min) as f64;
    Figure { mesh: m, head: headt, grip, hips: up(fr[b.bones.get("hips")].p), low }
}
include!("figure/head.rs");
include!("figure/hair.rs");
include!("figure/clothing.rs");
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_seed_is_one_person() {
        let (a, b) = (format!("{:?}", Person::of(5)), format!("{:?}", Person::of(5)));
        assert_eq!(a, b);
        let mut all: Vec<String> = (1..=24)
            .map(|s| {
                let p = Person::of(s);
                format!("{:?}{:?}{:?}{:.2}{:?}", p.hair, p.shade, p.skin, p.cond, p.cloth)
            })
            .collect();
        all.sort();
        all.dedup();
        assert_eq!(all.len(), 24);
        let mut n: Vec<String> = (1..=24).map(name).collect();
        n.sort();
        n.dedup();
        assert_eq!(n.len(), 24);
    }
    #[test]
    fn no_name_of_theirs() {
        for s in 1..4000 {
            let n = name(s);
            let first = n.split(' ').next().unwrap();
            assert!(
                !["Bob", "Bill", "Jeb", "Jebediah", "Valentina", "Val", "Gene", "Wernher", "Mortimer", "Gus", "Linus", "Walt"]
                    .contains(&first)
                    && !n.contains("Kerman"),
                "{n}"
            );
        }
    }
    #[test]
    fn dials() {
        let timid = felt(0.0, 0.0, 1.0);
        assert!(timid.open.1 > 0.06);
        let brave_fool = felt(1.0, 1.0, 1.0);
        assert!(brave_fool.lift > 0.02 && brave_fool.teeth > 0.9);
        let slow = felt(0.0, 1.0, 0.4);
        assert!(slow.open.1 < 0.01);
        assert!((felt(1.0, 0.0, 0.0).open.1).abs() < 1e-6);
    }
    #[test]
    fn head_and_body() {
        for s in [1u64, 6, 24, 26, 37, 40, 55] {
            let who = Person::of(s);
            let b = Body::grow(include_str!("../../../records/green/engineer.body"), &|_| String::new(), who.who());
            let skin = b.skin(3.6);
            let mut e: std::collections::HashMap<(u32, u32), i32> = Default::default();
            for t in &skin.m.t {
                for k in 0..3 {
                    let (a, b) = (t[k], t[(k + 1) % 3]);
                    *e.entry((a.min(b), a.max(b))).or_default() += 1;
                }
            }
            assert_eq!(e.values().filter(|&&n| n == 1).count(), 0, "seed {s}: a hole");
            let pinched = e.values().filter(|&&n| n > 2).count();
            let (mut lo, mut hi) = (9.0f32, -9.0f32);
            for p in &skin.m.p {
                lo = lo.min(p.2);
                hi = hi.max(p.2);
            }
            let tall = hi - lo;
            let head = b.bones.b[b.bones.get("head")].len / tall;
            eprintln!("seed {s} age {:.1} cond {:.1}: {tall:.3} m, head {head:.3}, {pinched} pinched", who.age, who.cond);
            assert!((0.30..=0.46).contains(&head), "seed {s}: head {head:.2} of {tall:.2} m");
            assert!((0.7..=1.15).contains(&tall), "seed {s}: {tall:.2} m");
        }
    }
    #[test]
    fn mitten_finds_its_place() {
        let who = Person::of(20);
        let p = reach(&who, "upper.l 0", true, w::v(0.22, 0.10, 0.45));
        let f = Body::grow(include_str!("../../../records/green/engineer.body"), &|_| String::new(), who.who());
        let mut fr = f.bones.pose(&f.pose_text(&p).expect("the engineer poses use the joints of the embedded engineer skeleton"));
        let z = lowest(&f, &fr);
        for q in &mut fr {
            q.p.2 -= z;
        }
        let g = f.mark("grip.l", &fr).unwrap().0;
        assert!((g - V(0.22, 0.10, 0.45)).len() < 0.01);
    }
}
