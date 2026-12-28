#[derive(Clone, Debug)]
pub struct Family {
    pub seed: u64,
    pub world: World,
    pub pairs: usize,
    pub fused: Option<usize>,
    pub warm: bool,
    pub shell: f64,
    pub pieces: usize,
    pub fold: f64,
    pub mirror: bool,
    pub sprawl: f64,
    pub toes: usize,
    pub face: Face,
    pub eyes: usize,
    pub eye_up: f64,
    pub ear: f64,
    pub idea: Idea,
    pub bow: f64,
    pub droop: f64,
    pub square: f64,
    pub cloth: Cloth,
    pub tail: f64,
    pub tilt: f64,
    pub waist: f64,
    pub whole: f64,
    pub skull: [f64; 6],
    pub cause: &'static str,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Hide {
    Bare,
    Fur,
    Scales,
    Plates,
    Down,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mark {
    Plain,
    Bars,
    Spots,
    Net,
    Saddle,
    Bands,
}
#[derive(Clone, Copy, Debug)]
pub struct Cloth {
    pub hide: Hide,
    pub mark: Mark,
    pub dark: [f64; 3],
    pub warm: [f64; 3],
    pub pale: [f64; 3],
    pub sign: [f64; 3],
    pub shine: f64,
    pub glow: f64,
}
impl Family {
    pub fn new(w: &World, k: u64) -> Family {
        let l = Lot(hash(w.seed, 0xFA0 + k));
        let heavy = (w.g / 9.81).clamp(0.4, 1.8);
        let pairs = 1 + l.pick(1, &[0.10, 1.0, 1.15 * heavy, 0.55 * heavy, 0.25 * heavy]);
        let shell = if l.yes(2, 0.30) { l.r(3, 0.55, 1.0) } else { 0.0 };
        let warm = w.o2 > 0.13 && l.yes(4, 0.7);
        let wind = 0.5 * w.air * w.wind.powi(3);
        let dim = sat(1.0 - w.flux / 800.0) + if w.star < 3900.0 { 0.4 } else { 0.0 };
        let ideas = [
            (
                Idea::Sail,
                0.7 + 1.2 * sat((w.t - 14.0) / 14.0) + 0.6 * sat(-(w.t - 6.0) / 12.0),
                "a radiator, turned to the sun or edge on to it",
            ),
            (Idea::Horns, 0.9, "carried for fights over mates"),
            (Idea::Comb, 0.15 + 1.6 * sat(wind / 900.0), "combs that take food from the wind"),
            (Idea::Pouch, 0.6 + 0.5 * w.cover * sat(w.tall / 20.0), "a sounding bag, heard through trees"),
            (Idea::Hump, 0.4 + 1.0 * sat(0.7 - w.rain), "stores for the dry season"),
            (Idea::Plates, 0.8, "plates that make it hard to bite"),
            (Idea::TailFan, 0.8, "a flag for its own kind"),
            (Idea::Frill, 0.5 + 1.0 * sat((0.19 - w.o2) * 12.0), "gills in air: more skin to breathe through"),
            (Idea::Crest, 0.9, "raised to show temper"),
            (Idea::Whips, 0.4 + 1.0 * dim, "feelers for a dim world"),
            (Idea::Spines, 0.6, "spines against what hunts it"),
        ];
        let i = l.pick(5, &ideas.iter().map(|x| x.1).collect::<Vec<_>>());
        let face =
            [Face::Muzzle, Face::Beak, Face::Tube, Face::Tongs, Face::Hammer][l.pick(6, &[1.3, 0.9, 0.6, 0.5 + shell, 0.35])];
        let fused = if pairs >= 2 && l.yes(7, 0.17) { Some(0) } else { None };
        Family {
            seed: l.0,
            world: w.clone(),
            pairs,
            fused,
            warm,
            shell,
            pieces: if shell > 0.0 { 3 + l.pick(8, &[1.0, 1.0]) } else { 3 + l.pick(8, &[0.25, 1.0]) },
            fold: l.r(9, 0.65, 1.35),
            mirror: l.yes(10, 0.65),
            sprawl: if shell > 0.0 && l.yes(11, 0.6) {
                l.r(12, 0.6, 1.0)
            } else if l.yes(11, 0.16) {
                l.r(12, 0.4, 0.8)
            } else {
                0.0
            },
            toes: 1 + l.pick(13, &[1.0, 0.7, 1.0, 0.8]),
            face,
            eyes: 1 + l.pick(14, &[1.0, 0.45, 0.12]),
            eye_up: l.r(15, 0.15, 0.62),
            ear: if l.yes(16, 0.35) { l.r(17, 0.4, 1.0) * sat(w.air * 1.5) } else { 0.0 },
            idea: ideas[i].0,
            cause: ideas[i].2,
            bow: l.r(18, -10.0, 16.0),
            droop: l.r(19, -0.05, 0.38),
            square: l.r(20, 0.0, 1.0),
            cloth: cloth(w, &l.sub(9), warm, shell),
            tail: l.r(21, 0.25, 1.35),
            tilt: 0.16 * l.n(22),
            waist: if l.yes(23, 0.15 + 0.4 * shell) { l.r(24, 0.4, 1.0) } else { 0.0 },
            whole: if l.yes(25, 0.22) { l.r(26, 0.6, 1.0) } else { 0.0 },
            skull: {
                let k = l.pick(50, &[1.0, 1.0, 1.0, 1.0, 0.45, 0.8]);
                let j = |i: u64| 1.0 + 0.10 * l.n(51 + i);
                let v = [
                    [0.72, 0.85, 0.72, 1.0, 0.0, 0.0],
                    [1.55, 0.62, 1.05, 1.35, 0.25, 0.0],
                    [0.70, 1.55, 0.95, 1.5, -0.1, 0.0],
                    [1.40, 1.25, 1.35, 0.75, 0.45, 0.0],
                    [1.05, 0.85, 1.0, 1.0, 0.1, 1.0],
                    [1.15, 1.15, 0.85, 1.75, 0.0, 0.0],
                ][k];
                [v[0] * j(0), v[1] * j(1), v[2], v[3] * j(3), v[4], v[5]]
            },
        }
    }
}
