use super::super::{
    grow::Fire,
    math::*,
    measured::along,
    pad::{self, Birth},
    scenes::{load, parted},
    size::Burn,
};
use super::flight::*;
use std::cell::RefCell;

#[derive(Clone, Copy)]
pub struct Knot {
    pub t: f64,
    pub at: V,
    pub go: V,
    pub turned: [f64; 4],
}
pub struct Leg {
    pub bodies: Vec<usize>,
    pub knots: Vec<Knot>,
    pub down: bool,
}
// source: OURS, metres and turns by which the cubic between two knots may miss the sums: close to a parting, where the bodies are seen side by side, and later
const NEAR: (f64, f64, f64) = (0.005, 0.0005, 60.0);
const FAR: (f64, f64) = (0.5, 0.004);
// source: OURS, seconds; the speed of the origin of the craft is read over this short time, for its centre moves as the fuel goes
const SHORT: f64 = 0.01;

fn quaternion(m: &M) -> [f64; 4] {
    let (x, y, z) = (m.0, m.1, m.2);
    let four = [1.0 + x.0 - y.1 - z.2, 1.0 - x.0 + y.1 - z.2, 1.0 - x.0 - y.1 + z.2, 1.0 + x.0 + y.1 + z.2];
    let most = (0..4).fold(0, |a, b| if four[b] > four[a] { b } else { a });
    let s = 0.5 / four[most].sqrt();
    match most {
        0 => [four[0] * s, (x.1 + y.0) * s, (x.2 + z.0) * s, (y.2 - z.1) * s],
        1 => [(x.1 + y.0) * s, four[1] * s, (y.2 + z.1) * s, (z.0 - x.2) * s],
        2 => [(x.2 + z.0) * s, (y.2 + z.1) * s, four[2] * s, (x.1 - y.0) * s],
        _ => [(y.2 - z.1) * s, (z.0 - x.2) * s, (x.1 - y.0) * s, four[3] * s],
    }
}
fn between(a: &Knot, b: &Knot, t: f64) -> (V, [f64; 4]) {
    let long = b.t - a.t;
    let s = (t - a.t) / long;
    let (s2, s3) = (s * s, s * s * s);
    let at = a.at * (2.0 * s3 - 3.0 * s2 + 1.0) + a.go * ((s3 - 2.0 * s2 + s) * long) + b.at * (3.0 * s2 - 2.0 * s3) + b.go * ((s3 - s2) * long);
    let same = (0..4).map(|i| a.turned[i] * b.turned[i]).sum::<f64>().signum();
    let q = [0, 1, 2, 3].map(|i| a.turned[i] * (1.0 - s) + b.turned[i] * s * same);
    let l = q.iter().map(|x| x * x).sum::<f64>().sqrt();
    (at, q.map(|x| x / l))
}
fn apart(a: &[f64; 4], b: &[f64; 4]) -> f64 {
    2.0 * (1.0 - (0..4).map(|i| a[i] * b[i]).sum::<f64>().abs()).max(0.0).sqrt() * std::f64::consts::SQRT_2
}
struct Path<'a> {
    f: &'a Flight,
    rows: &'a [Group],
}
impl Path<'_> {
    fn group(&self, t: f64) -> Group {
        let i = self.rows.partition_point(|g| g.t <= t).max(1) - 1;
        self.f.carry(self.rows[i].clone(), t)
    }
    fn knot(&self, t: f64, ends: (f64, f64)) -> Knot {
        let place = |t: f64| self.f.place(&self.group(t));
        let (a, b) = ((t - SHORT).max(ends.0), (t + SHORT).min(ends.1));
        let here = place(t);
        let go = if a < t && b > t {
            (place(b).p - place(a).p) * (1.0 / (b - a))
        } else {
            let way = if b > t { SHORT } else { -SHORT };
            let (one, two) = (place(t + way).p, place(t + 2.0 * way).p);
            (one * 4.0 - two - here.p * 3.0) * (0.5 / way)
        };
        Knot { t, at: here.p, go, turned: quaternion(&here.m) }
    }
    fn fill(&self, a: Knot, b: Knot, ends: (f64, f64), out: &mut Vec<Knot>) {
        let off = if a.t - ends.0 < NEAR.2 { (NEAR.0, NEAR.1) } else { FAR };
        let holds = [0.25, 0.5, 0.75].iter().all(|s| {
            let t = mix(a.t, b.t, *s);
            let (at, turned) = between(&a, &b, t);
            let real = self.f.place(&self.group(t));
            (at - real.p).len() < off.0 && apart(&turned, &quaternion(&real.m)) < off.1
        });
        // source: OURS, the shortest leg between knots is some steps of the sums
        if holds && b.t - a.t < 200.0 || b.t - a.t < 0.2 {
            out.push(b);
            return;
        }
        let middle = self.knot(0.5 * (a.t + b.t), ends);
        self.fill(a, middle, ends, out);
        self.fill(middle, b, ends, out)
    }
}
impl Flight {
    pub fn legs(&self, until: f64) -> Vec<Leg> {
        let mut legs = vec![];
        let mut open = vec![self.start()];
        while let Some(first) = open.pop() {
            let parting = self.parts.iter().find(|p| p.at > first.t && p.at <= until && p.leaves.iter().any(|l| l.bodies.iter().all(|b| first.bodies.contains(b))));
            let end = parting.map_or(until, |p| p.at);
            let mut rows = vec![first.clone()];
            let mut last = first.clone();
            while last.t < end && last.down.is_none() {
                last = self.carry(last.clone(), (last.t + 0.25).min(end));
                rows.push(last.clone())
            }
            let ends = (first.t, last.t);
            let path = Path { f: self, rows: &rows };
            let from = path.knot(ends.0, ends);
            let mut knots = vec![from];
            if ends.1 > ends.0 {
                path.fill(from, path.knot(ends.1, ends), ends, &mut knots)
            }
            legs.push(Leg { bodies: first.bodies.clone(), knots, down: last.down.is_some() });
            if let (Some(p), None) = (parting, last.down) {
                open.extend(self.part(&last, p))
            }
        }
        legs
    }
}
struct Smokers {
    id: String,
    turn: f64,
    pad: Vec<Laid>,
    levels: Vec<Vec<Laid>>,
}
#[derive(Clone, Copy)]
pub struct Laid {
    pub engine: usize,
    pub born: Birth,
    pub long: f64,
    pub until: f64,
    pub burnt: f64,
}
thread_local! {
    static SMOKERS: RefCell<Option<Smokers>> = const { RefCell::new(None) };
}
// source: OURS, so many births stand for one that they are no nearer than six half widths of a young puff, for it is drawn out to touch the next and grows thirtyfold
const NEAREST: f64 = 6.0;
// source: MEASURED in two photographs of NASA. STS-121, KSC-06pp1467, by the 56.4 m of its stack: the smoke and flame behind both boosters is 28, 40 and 49 m across at 60, 93 and 135 m behind the nozzles, some 8 s after lift-off. STS-100, KSC01pp0824, by the hydrogen sphere of the pad, 18.3 m for its 3218 m3: 41, 74, 84, 95 and 128 m across at 92, 280, 400, 640 and 800 m, some 21 s after lift-off.
// source: fitted to these in the mean: how much faster than over a pad it widens, and behind a slow craft less, for there the gas still runs on, ESTIMATE, at 300 m/s; held within a tenth by design-trail.test.ts; the single ones scatter, for the lumps differ in size. That a wider craft follows the root of its stream is an ESTIMATE, not measured
const STREAM: (f64, f64, f64, f64) = (48.0, 1.7, 0.6, 300.0);
// source: en.wikipedia.org, Space Shuttle Solid Rocket Booster: 16 % of the propellant is aluminium, so 30 % of what a booster burns leaves as alumina; grains of 2 to 3 um behind a small motor, extract, page re.public.polimi.it/bitstream/11311/1180489 in a web search, and 3970 kg/m3, ESTIMATE, from memory: each kilogram burnt covers 90 m2
const SOLID_M2_KG: f64 = 90.0;
// source: ESTIMATE from an extract, page elib.dlr.de/220272 in a web search: engines on kerosene and oxygen send out 0.2 to 0.4 % of soot, in grains of some 1 um; at 1800 kg/m3, from memory, each kilogram burnt covers 5 m2. Nothing of the F-1 itself was found
const KERO_M2_KG: f64 = 5.0;
// source: OURS, how much of what a puff shows was burnt, the rest is water; above nought it is alumina, below it soot
const ALUMINA: f64 = 1.0;
const SOOT: f64 = -1.0;
// source: ESTIMATE, a fifth of what the cloud of the pad of a booster shows, and for kerosene less by what its soot covers: 300 000 gallons of water fall there, extract of a web search for the sound suppression of the Shuttle, and how much of it flies as drops is not known
const PAD_BURNT: f64 = 0.2;
// source: ESTIMATE, what lies round the pad first is the steam of the hydrogen engines and of the water; the boosters burn from nought on and have filled the trench after so many seconds
const PAD_BURNS_S: f64 = 4.0;
// source: OURS, seconds after which two neighbours of a trail become one with the mass of both, and each doubling of that age again, as long as the one is shorter than it is wide; the end of the last is only a bound on their number, for puffs.wgsl lets each go when it is too thin to be seen
const MERGES_S: f64 = 6.0;
const LEVELS: usize = 8;
const LASTS_S: f64 = 768.0;
fn whole_of(a: &Laid, b: &Laid, until: f64) -> Laid {
    let (x, y) = (a.born, b.born);
    let half = |p: f64, q: f64| 0.5 * (p + q);
    let born = Birth { t: half(x.t, y.t), p: (x.p + y.p) * 0.5, off: (x.off + y.off) * std::f64::consts::FRAC_1_SQRT_2, grow: half(x.grow, y.grow), wide: half(x.wide, y.wide), stuff: x.stuff + y.stuff };
    Laid { engine: a.engine, born, long: a.long + b.long, until, burnt: a.burnt }
}
fn merged(below: &[Laid], until: f64) -> Vec<Laid> {
    let mut out = vec![];
    let mut i = 0;
    while i < below.len() {
        let a = &below[i];
        let wide = a.born.wide * (1.0 + a.born.grow * (0.5 * until).sqrt());
        match below.get(i + 1) {
            Some(b) if b.engine == a.engine && a.long + b.long < 0.8 * wide => {
                out.push(whole_of(a, b, until));
                i += 2
            }
            _ => {
                out.push(Laid { until, ..*a });
                i += 1
            }
        }
    }
    out
}
fn smokers_of(id: &str) -> Option<Smokers> {
    let (j, _) = load(id, &[]);
    let f = Flight::read(&j, World::of(&j))?;
    let c = parted(id, &[]).ok()?;
    let mut burnt = SOOT;
    let (mut all, mut push, mut across): (Vec<Laid>, f64, f64) = (vec![], 0.0, 0.0);
    for (n, e) in f.engines.iter().enumerate() {
        let pieces = &f.bodies[e.on].pieces;
        let fires: Vec<Fire> = c.fires.iter().filter(|x| x.stage == e.stage && !x.small && pieces.contains(&c.pieces[x.piece].name)).copied().collect();
        let (Some(first), Some(from), Some(to)) = (fires.first(), e.share.first(), e.share.last()) else { continue };
        // source: OURS, only solid fuel and kerosene leave a trail that one sees
        if !matches!(first.burn, Burn::Solid | Burn::Kero) {
            continue;
        }
        let mouths: Vec<V> = fires.iter().map(|x| c.pieces[x.piece].at.ap(x.p)).collect();
        let centre = mouths.iter().fold(V::default(), |a, p| a + *p) / mouths.len() as f64;
        let wide = mouths.iter().map(|p| (*p - centre).len()).fold(0.0, f64::max) + first.re;
        let dir = c.pieces[first.piece].at.m.ap(first.dir).norm();
        let mut rows = vec![f.start()];
        while rows[rows.len() - 1].t < to.0 {
            let last = rows[rows.len() - 1].clone();
            let t = (last.t + 0.25).min(to.0);
            let parted = f.parts.iter().any(|p| p.at > last.t && p.at <= t);
            let next = if parted { f.all(t).into_iter().find(|g| g.bodies.contains(&e.on))? } else { f.carry(last, t) };
            rows.push(next)
        }
        let flown = Path { f: &f, rows: &rows };
        let path = |t: f64| {
            let (at, back) = (f.place(&flown.group(t)), M::rot(v(0.0, 1.0, 0.0), -f.air.turn / f.air.r * t));
            (back.ap(at.ap(centre)), back.ap(at.m.ap(dir)))
        };
        if from.0 <= 0.0 {
            push += e.sea;
            if first.burn == Burn::Solid {
                burnt = ALUMINA
            }
            across = across.max(centre.1.hypot(centre.0) + wide)
        }
        let (mut i, count) = (0, ((to.0 - from.0) / pad::BIRTH_S).floor() as usize);
        while i < count {
            let mut b = pad::birth(i, first.burn, &path, wide, 7 + n as u64, from.0);
            let goes = (path((b.t + pad::BIRTH_S).min(to.0)).0 - path(b.t).0).len().max(1e-6);
            let many = ((NEAREST * b.wide / goes).max(1.0) as usize).min(64);
            // source: OURS, smoke in flight begins at the mean of the places of pad.rs `birth`, so that a fast trail has no gaps
            let (mouth, way) = path(b.t);
            b.p = mouth + way * (wide * 20.0);
            // source: MEASURED by eye in NASA KSC01pp0824, the lumps of a trail differ by three to one in size
            b.grow *= 3f64.powf(R::new(hash2(7 + n as u64, 79), i as u64).u() - 0.5);
            let speed = goes / pad::BIRTH_S;
            b.grow *= STREAM.0 * (STREAM.1 / b.wide).powf(STREAM.2) * (speed / (speed + STREAM.3)).sqrt();
            let covers = if first.burn == Burn::Solid { SOLID_M2_KG } else { KERO_M2_KG };
            b.stuff = covers * e.thrust / (e.isp * super::super::size::G0) * along(&e.share, b.t) * pad::BIRTH_S * many as f64;
            if b.p.len() > f.air.r {
                all.push(Laid { engine: n, born: b, long: goes * many as f64, until: -MERGES_S, burnt: if first.burn == Burn::Solid { ALUMINA } else { SOOT } })
            }
            i += many
        }
    }
    let pad = if push > 0.0 {
        let up = f.place(&f.start()).p.norm();
        let east = v(0.0, 1.0, 0.0).cross(up).norm();
        let start = (up * f.air.r, up, east, up.cross(east));
        let births = (0..pad::PAD_BIRTHS).map(|i| pad::pad_birth(i, push, across, 7, f.lit, start));
        births.map(|born| Laid { engine: f.engines.len(), born, long: born.wide, until: -LASTS_S, burnt: if burnt > 0.0 { ALUMINA * PAD_BURNT * (born.t / PAD_BURNS_S).clamp(0.0, 1.0) } else { SOOT * PAD_BURNT * KERO_M2_KG / SOLID_M2_KG } }).collect()
    } else {
        vec![]
    };
    let mut levels = vec![all];
    for level in 1..LEVELS {
        let next = merged(&levels[level - 1], MERGES_S * f64::from(1u32 << level));
        levels.push(next)
    }
    Some(Smokers { id: id.to_string(), turn: f.air.turn / f.air.r, pad, levels })
}
impl Smokers {
    fn born(&self, t: f64, from: f64, to: f64) -> Vec<Laid> {
        let turn = M::rot(v(0.0, 1.0, 0.0), self.turn * t);
        let on = |l: &Laid| Laid { born: Birth { p: turn.ap(l.born.p), off: turn.ap(l.born.off), ..l.born }, ..*l };
        let seen = |l: &&Laid| {
            let oldest = l.until.abs() * 1.2;
            let youngest = l.until.max(0.0) * 0.5;
            l.born.t >= from.max(t - oldest) && l.born.t <= to && (youngest == 0.0 || l.born.t <= to - youngest)
        };
        self.pad.iter().chain(self.levels.iter().flatten()).filter(seen).map(on).collect()
    }
}
// source: pad.rs `birth`, the puffs born between two moments that are seen at a third or soon after it, where the turning world has them then
pub fn births_of(id: &str, t: f64, from: f64, to: f64) -> Option<Vec<Laid>> {
    SMOKERS.with_borrow_mut(|held| {
        if held.as_ref().is_none_or(|s| s.id != id) {
            *held = smokers_of(id)
        }
        held.as_ref().map(|s| s.born(t, from, to))
    })
}
pub fn legs_of(id: &str, until: f64) -> Option<(Flight, Vec<Leg>)> {
    let (j, _) = load(id, &[]);
    let f = Flight::read(&j, World::of(&j))?;
    let legs = f.legs(until);
    Some((f, legs))
}
