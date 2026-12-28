use crate::{alive, late::*, limb::*, math::*};
pub type Land<'a> = &'a (dyn Fn(f64, f64) -> f64 + Sync);
#[derive(Clone, Debug)]
pub struct Leg {
    pub hip: V,
    pub joints: Vec<V>,
    pub side: f64,
    pub pair: usize,
}

#[derive(Clone, Debug)]
pub struct Build {
    pub mass: f64,
    pub legs: Vec<Leg>,
    pub half: f64,
    pub belly: f64,
    pub wide: f64,
    pub com: f64,
    pub flex: f64,
    pub side_bend: f64,
    pub slide: f64,
    pub gallops: bool,
    pub neck_root: V,
    pub neck: Vec<V>,
    pub head: f64,
    pub face: f64,
    pub tail_root: V,
    pub tail: Vec<V>,
    pub tail_stiff: (f64, f64),
    pub flesh_hz: f64,
    pub order: Vec<f64>,
}
#[derive(Clone, Copy, Debug)]
pub struct Order {
    pub speed: f64,
    pub yaw: f64,
    pub hurry: f64,
    pub graze: f64,
    pub lie: bool,
    pub alert: f64,
    pub watch: Option<V>,
}
impl Default for Order {
    fn default() -> Order {
        Order { speed: 0.0, yaw: 0.0, hurry: 0.0, graze: 0.0, lie: false, alert: 0.0, watch: None }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Gait {
    pub fr: f64,
    pub stride: f64,
    pub duty: f64,
    pub run: f64,
    pub gallop: f64,
}
/// Stride over hip height 2.4 Fr^0.34 and duty 0.52 Fr^-0.14 at a walk: Alexander and Jayes 1983 (PRIOR, as used in animals.md; mean of fore and hind). Above the
/// change to a run the foot stays down for less than half the stride, and never longer than the leg can follow it.
pub fn gait(v: f64, h: f64, g: f64, gallops: bool) -> Gait {
    let fr = (v * v / (g * h)).max(1e-6);
    let run = smooth(0.38, 0.72, fr);
    let gallop = if gallops { smooth(2.0, 3.0, fr) } else { 0.0 };
    let stride = 2.4 * h * fr.powf(0.34).max(0.14) * (1.0 + 0.10 * gallop);
    let duty = mix((0.52 * fr.powf(-0.14)).min(0.78), 0.48 * fr.powf(-0.24), run);
    Gait { fr, stride, duty: duty.min(1.22 * h / stride).max(0.12), run, gallop }
}
/// Share of a stride by which each leg lags the last left leg. The wave runs from back to front and each leg waits for the one behind it: lag = 1 - duty
/// (Wilson 1966), which gives the ripple of a slow beetle and the tripod of a fast one. Two pairs walk at a quarter and trot at a half; a gallop pairs the hind and the fore feet.
pub fn lag(pair: usize, pairs: usize, side: f64, k: &Gait) -> f64 {
    let half = if side > 0.0 { 0.0 } else { 0.5 };
    if pairs == 1 {
        return half;
    }
    if pairs == 2 {
        let along = pair as f64 * mix(0.22, 0.5, k.run);
        let g = if pair == 0 {
            if side > 0.0 {
                0.0
            } else {
                0.10
            }
        } else if side > 0.0 {
            0.52
        } else {
            0.62
        };
        let w = -(along + half);
        return if k.gallop > 0.5 { -g } else { w };
    }
    let l = (1.0 - k.duty).clamp(0.12, 0.5);
    -(pair as f64 * l + half)
}
/// source: Alexander (ESTIMATE), Geyer et al. 2006 (s 0..1)
pub fn push(s: f64, run: f64) -> f64 {
    if s <= 0.0 || s >= 1.0 {
        return 0.0;
    }
    let q = mix(0.38, -0.06, run);
    ((PI * s).sin() + q * (3.0 * PI * s).sin()).max(0.0) / (2.0 / PI * (1.0 + q / 3.0))
}
#[derive(Clone, Copy, Debug)]
pub struct Foot {
    pub p: V,
    pub was: V,
    pub u: f64,
    from: V,
    pub to: V,
    high: f64,
    off: f64,
    last: i64,
    pub load: f64,
    pub load0: f64,
    easing: f64,
    late: f64,
    quick: f64,
    pub heel: f64,
    heel0: f64,
    adj: V,
    goal: V,
    sweep: f64,
}
#[derive(Clone, Copy, Debug, Default)]
struct Num {
    x: f64,
    v: f64,
    x0: f64,
    v0: f64,
}
impl Num {
    fn at(&self, s: f64) -> f64 {
        hermite1(self.x0, self.v0, self.x, self.v, DT, s)
    }
    fn keep(&mut self) {
        self.x0 = self.x;
        self.v0 = self.v;
    }
    fn to(&mut self, goal: f64, w: f64, z: f64) {
        spring(&mut self.x, &mut self.v, goal, w, z, DT);
    }
    fn set(x: f64) -> Num {
        Num { x, v: 0.0, x0: x, v0: 0.0 }
    }
    fn kick(&mut self, a: f64) {
        self.v += a * DT;
        self.x += 0.5 * a * DT * DT;
    }
}
pub struct Walker {
    pub b: Build,
    pub seed: u64,
    pub tick: i64,
    pub g: f64,
    pub hip: f64,
    pairs: usize,
    limbs: Vec<Limb>,
    neck_share: Vec<f64>,
    tight: f64,
    span: f64,
    share: Vec<f64>,
    x: Num,
    y: Num,
    pub yaw: f64,
    yaw0: f64,
    turn: f64,
    pub v: f64,
    acc: f64,
    pub phase: f64,
    on: bool,
    go: f64,
    z: Num,
    pitch: Num,
    roll: Num,
    surge: Num,
    sway: Num,
    arch: Num,
    bend: Num,
    down: [Num; 2],
    vault: [Num; 2],
    slope: Num,
    side: Num,
    floor: Num,
    pub mean: f64,
    neck_bend: Num,
    neck_turn: Num,
    nod: Num,
    look: Num,
    feed: Num,
    stare: Num,
    pub breaths: f64,
    breaths0: f64,
    work: f64,
    pub feet: Vec<Foot>,
    pub tail: Option<Chain>,
    pub soft: Soft,
    pub energy: (f64, f64),
    last_e: f64,
    pub order: Order,
}

#[derive(Clone, Copy, Debug)]
pub struct Mark {
    pub tick: i64,
    pub phase: f64,
    pub x: f64,
    pub y: f64,
    pub yaw: f64,
    pub v: f64,
}
#[derive(Clone, Debug)]
pub struct Frame {
    pub trunk: V,
    pub axes: R,
    pub arch: f64,
    pub bend: f64,
    pub half: f64,
    pub legs: Vec<Vec<V>>,
    pub feet: Vec<FootAt>,
    pub neck: Vec<V>,
    pub head: V,
    pub face: R,
    pub tail: Vec<V>,
    pub breath: f64,
    pub lid: f64,
    pub ears: [f64; 2],
    pub soft: V,
    pub short: f64,
}
#[derive(Clone, Copy, Debug)]
pub struct FootAt {
    pub p: V,
    pub down: bool,
    pub load: f64,
    pub heel: f64,
    pub air: f64,
}
impl Frame {
    pub fn back(&self, s: f64) -> (V, R) {
        girdle(self.trunk, self.axes, self.arch, self.bend, self.half, s)
    }
}
fn girdle(c: V, a: R, arch: f64, bend: f64, half: f64, s: f64) -> (V, R) {
    let k = s * 0.5;
    let r = a.then(R::euler(bend * k, -arch * k, 0.0));
    (c + a.of(V(s * half, bend * 0.25 * (s * s - 0.4) * half, -arch * 0.25 * (s * s - 0.4) * half)), r)
}
impl Walker {
    pub fn new(b: Build, seed: u64, g: f64, x: f64, y: f64, yaw: f64, land: Land) -> Walker {
        let hip = b.legs.iter().map(|l| -l.joints[l.joints.len() - 1].2 - l.hip.2).sum::<f64>() / b.legs.len().max(1) as f64;
        let pairs = b.legs.iter().map(|l| l.pair).max().unwrap_or(0) + 1;
        let limbs: Vec<Limb> = b.legs.iter().map(|l| Limb::new(&l.joints, V(1.0, 0.0, 0.0))).collect();
        let m = b.neck.len().max(2) as f64 - 1.0;
        let neck_share = (0..b.neck.len()).map(|i| 0.42 + 0.66 * (i as f64 / m).powf(0.7)).collect();
        let n = b.legs.len() as f64;
        let mx = b.legs.iter().map(|l| l.hip.0).sum::<f64>() / n;
        let s2 = b.legs.iter().map(|l| (l.hip.0 - mx).powi(2)).sum::<f64>().max(1e-9);
        let share = b.legs.iter().map(|l| (1.0 / n + (b.com - mx) * (l.hip.0 - mx) / s2).max(0.02)).collect();
        let r = R::euler(yaw, 0.0, 0.0);
        let mut feet = vec![];
        for l in &b.legs {
            let q = V(x, y, 0.0) + r.of((l.hip + l.joints[l.joints.len() - 1]).flat());
            let p = V(q.0, q.1, land(q.0, q.1));
            let i = feet.len() as u64;
            feet.push(Foot {
                p,
                was: p,
                u: -1.0,
                from: p,
                to: p,
                high: 0.0,
                off: 0.0,
                last: i64::MIN,
                load: 1.0,
                load0: 1.0,
                easing: 0.0,
                late: 0.0,
                quick: 0.9 + 0.2 * chance(seed, 40 + i),
                heel: 0.0,
                heel0: 0.0,
                adj: O,
                goal: O,
                sweep: 0.0,
            });
        }
        let floor = feet.iter().map(|f| f.p.2).sum::<f64>() / n;
        let tail = if b.tail.is_empty() {
            None
        } else {
            let l: Vec<f64> = b.tail.iter().map(|d| d.len()).collect();
            let full: f64 = l.iter().sum();
            let w = (g / full.max(1e-3)).sqrt();
            let k = l.len();
            let mut c = Chain::new(
                l,
                b.tail.iter().map(|d| d.unit()).collect(),
                (0..k).map(|i| w * mix(b.tail_stiff.0, b.tail_stiff.1, i as f64 / (k.max(2) - 1) as f64)).collect(),
                0.35,
                1.0,
                0.8,
            );
            c.lay(V(x, y, floor + hip) + r.of(b.tail_root), r);
            Some(c)
        };
        let limbs: Vec<Limb> = limbs;
        let span = b
            .legs
            .iter()
            .zip(&limbs)
            .map(|(l, m)| {
                let s = l.joints[l.joints.len() - 1];
                ((0.975 * m.full).powi(2) - s.2 * s.2 - s.1 * s.1).max(0.0).sqrt()
            })
            .fold(1e9, f64::min)
            .max(0.12 * hip)
            * 0.88;
        let mut rows = vec![(0.0, 0.0); pairs];
        for l in &b.legs {
            rows[l.pair].0 += l.hip.0;
            rows[l.pair].1 += 1.0;
        }
        let near = rows.windows(2).map(|q| (q[1].0 / q[1].1 - q[0].0 / q[0].1).abs()).fold(1e9, f64::min);
        let tight = if pairs > 2 { 1.0 - smooth(0.35, 0.75, near / hip) } else { 0.0 };
        let mut w = Walker {
            hip,
            pairs,
            tight,
            span,
            limbs,
            neck_share,
            share,
            x: Num::set(x),
            y: Num::set(y),
            yaw,
            yaw0: yaw,
            turn: 0.0,
            v: 0.0,
            acc: 0.0,
            phase: chance(seed, 1),
            on: false,
            go: 0.0,
            z: Num::set(hip),
            pitch: Num::default(),
            roll: Num::default(),
            surge: Num::default(),
            sway: Num::default(),
            arch: Num::default(),
            bend: Num::default(),
            down: [Num::default(); 2],
            vault: [Num::default(); 2],
            slope: Num::default(),
            side: Num::default(),
            floor: Num::set(floor),
            mean: 1.0,
            neck_bend: Num::default(),
            neck_turn: Num::default(),
            nod: Num::set(b.face),
            look: Num::default(),
            feed: Num::default(),
            stare: Num::default(),
            breaths: 10.0 * chance(seed, 2),
            breaths0: 0.0,
            work: 0.0,
            feet,
            tail,
            soft: Soft::default(),
            energy: (0.0, 0.0),
            last_e: 0.0,
            order: Order { yaw, ..Order::default() },
            b,
            seed,
            tick: 0,
            g,
        };
        for _ in 0..60 {
            w.step(Order { yaw, ..Order::default() }, land);
        }
        w.tick = 0;
        w.energy = (0.0, 0.0);
        w
    }
}
include!("alignment.rs");
include!("../marks.rs");
include!("stride.rs");
impl Walker {
    pub fn frame(&self, t: f64) -> Frame {
        let s = sat(t * HZ - (self.tick - 1) as f64);
        let yaw = mix(self.yaw0, self.yaw, s);
        let here = V(self.x.at(s), self.y.at(s), 0.0);
        let (c, ax) = self.trunk(here, yaw, Some(s));
        let (arch, bend) = (self.arch.at(s), self.bend.at(s));
        let mut short: f64 = 0.0;
        let mut legs = vec![];
        let mut feet = vec![];
        let hd = R::euler(yaw, 0.0, 0.0);
        for (i, q) in self.feet.iter().enumerate() {
            let p = mixv(q.was, q.p, s);
            let (h, r) = self.hip_at(i, c, ax, arch, bend, p);
            let m = self.b.legs[i].joints.len() - 2;
            let flick = if q.u >= 0.0 {
                let u = q.u;
                0.75 * (PI * u.powf(0.7)).sin().max(0.0).powi(2)
            } else {
                0.0
            };
            let more: Vec<f64> = (0..m)
                .map(
                    |j| if m > 1 && j + 1 == m { flick * mix(0.6, 1.2, sat(self.v * self.v / (self.g * self.hip))) } else { 0.0 },
                )
                .collect();
            let _ = r;
            let over = ((p - h).len() - 0.975 * self.limbs[i].full).max(0.0);
            let give = 0.045 * self.hip;
            let h = h + (p - h).unit() * (give * (over / give).tanh());
            let (j, e) = self.limbs[i].reach(h, p, hd, &more);
            if q.u < 0.0 && q.was == q.p {
                short = short.max(e);
            }
            feet.push(FootAt {
                p,
                down: q.u < 0.0 && q.was == q.p,
                load: mix(q.load0, q.load, s),
                heel: mix(q.heel0, q.heel, s),
                air: q.u.max(0.0),
            });
            legs.push(j);
        }
        let (fp, fr) = girdle(c, ax, arch, bend, self.b.half, 1.0);
        let root = fp + fr.of(self.b.neck_root - X * self.b.half);
        let neck: Vec<V> = self.neck_line(self.neck_bend.at(s), self.neck_turn.at(s)).iter().map(|p| root + hd.of(*p)).collect();
        let head = neck[neck.len() - 1];
        let face = hd.then(R::euler(self.look.at(s), self.nod.at(s), 0.15 * self.look.at(s)));
        let ears = [0, 1].map(|e| {
            sat(0.25 * (1.0 - self.stare.x)
                + 0.5 * smooth(0.8, 3.0, self.v * self.v / (self.g * self.hip))
                + 0.7 * alive::flick(t, 3.5, self.seed ^ (e + 7) as u64 * 131) * (1.0 - 0.6 * self.go))
        });
        Frame {
            trunk: c,
            axes: ax,
            arch,
            bend,
            half: self.b.half,
            legs,
            feet,
            neck,
            head,
            face,
            tail: self.tail.as_ref().map_or(vec![], |t| t.at(s)),
            breath: alive::breath(mix(self.breaths0, self.breaths, s), self.seed),
            lid: alive::blink(t, 4.5, self.seed),
            ears,
            soft: self.soft.at(s),
            short,
        }
    }

    pub fn bytes(&self) -> usize {
        4 * (8 + 2 * 20 + self.feet.len() * 12)
    }
}
