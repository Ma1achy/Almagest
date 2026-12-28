use crate::gait::*;
use crate::body::{
    body::Body,
    bones::{Bones, Fr},
};
use motion::math::*;
pub type F = crate::body::vector::V;
use crate::locomotion::*;
pub type Land<'a> = &'a (dyn Fn(f64, f64) -> f64 + Sync);
pub fn up(p: F) -> V {
    V(p.0 as f64, p.1 as f64, p.2 as f64)
}
pub fn dn(p: V) -> F {
    crate::body::vector::V(p.0 as f32, p.1 as f32, p.2 as f32)
}
#[derive(Clone, Copy, Debug)]
pub struct Act {
    pub t: f64,
    pub speed: f64,
    pub yaw: f64,
    pub over: f64,
    pub bow: f64,
}
pub struct Way {
    pub acts: Vec<Act>,
    pub start: V,
    rows: Vec<[f64; 5]>,
    reach: f64,
    gaits: Gaits,
    falls: Vec<Vec<Fall>>,
}
#[derive(Clone, Copy, Debug)]
pub struct Fall {
    pub n: i64,
    pub p: V,
    pub down: f64,
    pub leave: f64,
    pub over: f64,
}
const HZ: f64 = 240.0;
impl Way {
    pub fn new(acts: Vec<Act>, start: V, gaits: Gaits, seconds: f64, reach: f64) -> Way {
        let mut w = Way { reach, acts, start, rows: vec![], gaits, falls: vec![] };
        let (mut x, mut y, mut p) = (start.0, start.1, 0.0);
        let n = ((seconds + 6.0) * HZ) as usize;
        for i in 0..=n {
            let t = i as f64 / HZ;
            let (v, a, _) = w.wish(t);
            w.rows.push([x, y, p, v, a]);
            let (v2, a2, r2) = w.wish(t + 0.5 / HZ);
            x += v2 * a2.cos() / HZ;
            y += v2 * a2.sin() / HZ;
            p += w.rate(v2, r2) / HZ;
        }
        w
    }
    fn wish(&self, t: f64) -> (f64, f64, f64) {
        let a = &self.acts;
        let (mut v, mut y) = (a[0].speed, a[0].yaw);
        let mut r = 0.0;
        for k in &a[1..] {
            if t <= k.t {
                break;
            }
            let u = (t - k.t) / k.over;
            let (dv, dy) = (k.speed - v, k.yaw - y);
            if u < 1.0 {
                r = dy * 30.0 * (u * (1.0 - u)).powi(2) / k.over;
            }
            v += dv * ease(u);
            y += dy * ease(u);
        }
        (v, y, r)
    }
    fn bow(&self, t: f64) -> f64 {
        let mut b = self.acts[0].bow;
        for k in &self.acts[1..] {
            if t <= k.t {
                break;
            }
            b += (k.bow - b) * ease((t - k.t) / k.over);
        }
        b
    }
    fn rate(&self, v: f64, turn: f64) -> f64 {
        let out = v + 1.2 * turn.abs() * self.reach;
        let k = self.gaits.at(v);
        k.hz * smooth(0.0, 0.25 * self.gaits.all[0].v, out)
            * (out / v.max(0.5 * k.stride * k.hz).max(self.gaits.all[0].v)).max(1.0).min(2.5)
    }
    fn row(&self, t: f64) -> [f64; 5] {
        if t <= 0.0 {
            let r = self.rows[0];
            let v = r[3];
            return [r[0] + v * r[4].cos() * t, r[1] + v * r[4].sin() * t, r[2] + self.rate(v, 0.0) * t, v, r[4]];
        }
        let x = (t * HZ).min(self.rows.len() as f64 - 1.001);
        let i = x as usize;
        let f = x - i as f64;
        let (a, b) = (&self.rows[i], &self.rows[i + 1]);
        [0, 1, 2, 3, 4].map(|k| mix(a[k], b[k], f))
    }
    pub fn place(&self, t: f64) -> (V, f64) {
        let r = self.row(t);
        (V(r[0], r[1], 0.0), r[4])
    }
    pub fn speed(&self, t: f64) -> f64 {
        self.row(t)[3]
    }
    pub fn phase(&self, t: f64) -> f64 {
        self.row(t)[2]
    }
    pub fn turning(&self, t: f64) -> f64 {
        self.wish(t).2
    }
    fn when(&self, p: f64) -> Option<f64> {
        let r0 = self.rows[0][2];
        if p <= r0 {
            let f = self.rate(self.rows[0][3], 0.0);
            return if f > 1e-9 { Some((p - r0) / f) } else { None };
        }
        let n = self.rows.partition_point(|r| r[2] < p);
        if n >= self.rows.len() {
            return None;
        }
        let (a, b) = (self.rows[n - 1][2], self.rows[n][2]);
        Some((n as f64 - 1.0 + (p - a) / (b - a).max(1e-12)) / HZ)
    }
}
#[derive(Clone, Debug)]
pub struct Limb {
    pub name: String,
    pub ids: Vec<usize>,
    pub rest: Vec<V>,
    pub n: usize,
    len: Vec<f64>,
    d0: V,
    turn: Vec<(V, f64, f64, f64)>,
    pub side: f64,
    pub pair: usize,
    pub most: f64,
    pub least: f64,
    pub heel: f64,
}
impl Limb {
    fn new(b: &Bones, name: &str, ids: Vec<usize>, tip: V, side: f64) -> Limb {
        let rest: Vec<V> = {
            let mut p: Vec<V> = ids.iter().map(|&i| up(b.b[i].rest.p)).collect();
            p.push(tip);
            p
        };
        let m = ids.len();
        let flat = {
            let e = rest[m] - rest[m - 1];
            (e.2 / e.len()).abs()
        };
        let all: f64 = rest.windows(2).map(|w| (w[1] - w[0]).len()).sum();
        let n = if m >= 3 && ((rest[m] - rest[m - 1]).len() < 0.2 * all || flat < 0.5) { m - 1 } else { m };
        let d: Vec<V> = (0..n).map(|i| (rest[i + 1] - rest[i]).unit()).collect();
        let mut turn = vec![];
        let mut f = R::ONE;
        for i in 1..n {
            let k = d[i - 1].cross(d[i]);
            let s = k.len();
            let front = up(b.b[ids[i]].rest.f);
            let r = b.b[ids[i]].range[0];
            let (ax, a) = if s < 0.05 {
                let q = d[i - 1].cross(front);
                (if q.len() > 1e-6 { q.unit() } else { Y }, 0.0)
            } else {
                (k * (1.0 / s), s.atan2(d[i - 1].dot(d[i])))
            };
            let toward = ax.cross(d[i]).dot(front) > 0.0;
            let (lo, hi) = (r[0] as f64 * PI / 180.0, r[1] as f64 * PI / 180.0);
            let (mut un, mut fo) = if toward { (-lo, hi) } else { (hi, -lo) };
            let mut ax2 = ax;
            if a == 0.0 && un > fo {
                ax2 = -ax;
                std::mem::swap(&mut un, &mut fo);
            }
            un = un.max(0.0).min(a);
            fo = fo.max(0.0).min(2.7 - a);
            turn.push((f.back(ax2), a, un, fo));
            if a > 0.0 {
                f = R::about(ax, a).then(f);
            }
        }
        let len = (0..n).map(|i| (rest[i + 1] - rest[i]).len()).collect();
        let mut l = Limb {
            name: name.into(),
            ids,
            n,
            len,
            d0: d[0],
            turn,
            side,
            pair: 0,
            most: 0.0,
            least: 0.0,
            heel: if n < m { 1.0 } else { 0.0 },
            rest,
        };
        l.most = l.fold(-1.0).last().expect("fold starts at the root joint").len();
        l.least = l.fold(1.0).last().expect("fold starts at the root joint").len();
        l
    }
    fn fold(&self, s: f64) -> Vec<V> {
        let mut o = vec![O, self.d0 * self.len[0]];
        let mut f = R::ONE;
        let mut d = self.d0;
        for (i, (ax, a, un, fo)) in self.turn.iter().enumerate() {
            let r = R::about(f.of(*ax), a + if s < 0.0 { s * un } else { s * fo });
            d = r.of(d);
            f = r.then(f);
            let p = o[i + 1] + d * self.len[i + 1];
            o.push(p);
        }
        o
    }
    fn turns(&self, s: f64) -> Vec<R> {
        let mut o = vec![R::ONE];
        let mut f = R::ONE;
        for (ax, a, un, fo) in &self.turn {
            f = R::about(f.of(*ax), a + if s < 0.0 { s * un } else { s * fo }).then(f);
            o.push(f);
        }
        o
    }
    pub fn reach(&self, root: V, end: V, axes: R) -> (Vec<V>, f64, Vec<R>) {
        let to = axes.back(end - root);
        let want = to.len();
        let (mut lo, mut hi) = (-1.0, 1.0);
        if want >= self.most {
            hi = -1.0;
        } else if want <= self.least {
            lo = 1.0;
        } else {
            for _ in 0..32 {
                let m = 0.5 * (lo + hi);
                if self.fold(m).last().expect("fold starts at the root joint").len() > want {
                    lo = m
                } else {
                    hi = m
                }
            }
        }
        let c = self.fold(0.5 * (lo + hi));
        let e = c[c.len() - 1];
        let r = R::arc(e, to);
        let s = 0.5 * (lo + hi);
        let was = self.turns(0.0);
        let own = self
            .turns(s)
            .into_iter()
            .zip(was)
            .map(|(n, w)| {
                let i = R(V(w.0 .0, w.1 .0, w.2 .0), V(w.0 .1, w.1 .1, w.2 .1), V(w.0 .2, w.1 .2, w.2 .2));
                axes.then(r).then(n).then(i)
            })
            .collect();
        (c.iter().map(|p| root + axes.of(r.of(*p))).collect(), (want - e.len()).abs(), own)
    }
}
#[derive(Clone, Debug)]
pub struct Trail {
    pub ids: Vec<usize>,
    pub links: Vec<V>,
    pub root: V,
}
pub struct Rig {
    pub mode: Mode,
    pub limbs: Vec<Limb>,
    pub soles: Vec<Sole>,
    pub gaits: Gaits,
    pub com: V,
    pub mass: f64,
    pub g: f64,
    pub hip: f64,
    pub neck: Option<Trail>,
    pub tail: Option<Trail>,
    pub free: Vec<Trail>,
    pub flex: f64,
    rows: Vec<f64>,
    pub seed: u64,
    pub top: f64,
    pub sprawl: f64,
    pub stout: f64,
    long: f64,
    pub low: f64,
}
#[derive(Clone, Copy, Debug)]
pub struct Print {
    pub n: i64,
    pub p: V,
    pub down: bool,
    pub u: f64,
    pub from: V,
    pub to: V,
    pub load: f64,
}
pub struct Pose {
    pub fr: Vec<Fr>,
    pub feet: Vec<Print>,
    pub soles: Vec<V>,
    pub com: V,
    pub short: f64,
    pub speed: f64,
}
fn named(n: &str, l: &[&str]) -> bool {
    l.iter().any(|x| n.starts_with(x))
}
impl Rig {
    pub fn new(b: &Body, com: V, mass: f64, g: f64, seed: u64) -> Rig {
        let mode = Mode::read(b, com, mass, g);
        if mode.hangs() {
            let mut r = Rig::of(b, &flipped(&b.bones), flip(com), mass, g, seed);
            r.mode = mode;
            return r;
        }
        let mut r = Rig::of(b, &b.bones, com, mass, g, seed);
        if r.limbs.is_empty() || mode.flies() {
            r.gaits = mode.clock(g);
            r.top = mode.speed() * 2.0;
        }
        r.mode = mode;
        r
    }
    fn of(b: &Body, bn: &Bones, com: V, mass: f64, g: f64, seed: u64) -> Rig {
        let bs = &bn.b;
        let rest: Vec<Fr> = bn.rest();
        let end = |i: usize| up(rest[i].at(bs[i].len, 0.0, 0.0));
        let climb = |mut i: usize| {
            let mut c = vec![i];
            while let Some(k) = bs[i].up {
                if bs[k].side == 0.0 && !bs[k].name.starts_with("limb") {
                    break;
                }
                c.push(k);
                i = k;
            }
            c.reverse();
            c
        };
        let mut limbs: Vec<Limb> = b
            .marks
            .iter()
            .filter(|m| m.name.starts_with("foot"))
            .map(|m| {
                let i = m.at.b;
                let tip = up(m.at.at(bn, &rest));
                let side = bs[i].side as f64;
                Limb::new(bn, &m.name, climb(i), V(tip.0, tip.1, tip.2), side)
            })
            .collect();
        let mut xs: Vec<(f64, String)> =
            limbs.iter().map(|l| (l.rest[0].0, l.name.trim_end_matches(".l").trim_end_matches(".r").to_string())).collect();
        xs.sort_by(|a, b| a.0.total_cmp(&b.0));
        xs.dedup_by(|a, b| a.1 == b.1);
        for l in &mut limbs {
            l.pair = xs
                .iter()
                .position(|x| l.name.starts_with(&x.1) && l.name.trim_end_matches(".l").trim_end_matches(".r") == x.1)
                .expect("the pair list is built from the same limb names");
        }
        limbs.sort_by(|a, b| (a.pair, a.side < 0.0).cmp(&(b.pair, b.side < 0.0)));
        let hip = limbs.iter().map(|l| l.rest[0].2).sum::<f64>() / limbs.len().max(1) as f64;
        let n = limbs.len() as f64;
        let foot = |l: &Limb| *l.rest.last().expect("every limb has a root joint");
        let mx = limbs.iter().map(|l| foot(l).0).sum::<f64>() / n.max(1.0);
        let s2 = limbs.iter().map(|l| (foot(l).0 - mx).powi(2)).sum::<f64>().max(1e-6);
        let stout = smooth(400.0, 4000.0, mass * g / 9.81);
        let low = limbs
            .iter()
            .map(|l| {
                let a = l.rest[l.n];
                let h = l.rest[0].2 - a.2;
                let y = (a - l.rest[0]).1;
                let want = 0.30 * h;
                h - ((0.97 * l.most).powi(2) - want * want - y * y).max(0.0).sqrt()
            })
            .fold(0.0, f64::max)
            .min(0.13 * hip);
        let soles: Vec<Sole> = limbs
            .iter()
            .map(|l| {
                let f = foot(l);
                let a = l.rest[l.n];
                let h = l.rest[0].2 - a.2;
                let far = (a - l.rest[0]).flat();
                let r = ((0.97 * l.most).powi(2) - h * h - far.1 * far.1).max(0.0).sqrt();
                let h = h - low;
                let r = ((0.97 * l.most).powi(2) - h * h - far.1 * far.1).max(r * r).sqrt();
                let hipmax = 0.60 * (h * h + far.1 * far.1).sqrt();
                Sole {
                    at: V(f.0 - com.0, f.1, 0.0),
                    side: l.side,
                    pair: l.pair,
                    share: (1.0 / n + (com.0 - mx) * (f.0 - mx) / s2).max(0.03),
                    span: (r - far.0.abs() * 0.5).max(0.10 * h).min(hipmax),
                    long: (f - l.rest[l.rest.len() - 2]).flat().len().max(0.05 * hip),
                }
            })
            .collect();
        let sprawl = if limbs.is_empty() {
            0.0
        } else {
            sat(limbs.iter().map(|l| (foot(l).1 - l.rest[0].1).abs() / l.rest[0].2.max(1e-6)).sum::<f64>() / n / 1.2)
        };
        let top = (if limbs.len() == 1 { 2.2 } else { mix(1.6, 0.55, sprawl.max(stout)) } * g * hip.max(0.01)).sqrt();
        let gaits = if limbs.is_empty() {
            Gaits { g, hip: 0.0, all: vec![], cost: vec![] }
        } else {
            Gaits::find(&soles, hip.max(0.01), g, stout, top)
        };
        let line = |p: &[&str]| -> Option<Trail> {
            let ids: Vec<usize> = (0..bs.len()).filter(|&i| bs[i].side == 0.0 && named(&bs[i].name, p)).collect();
            if ids.is_empty() {
                None
            } else {
                let mut c = vec![ids[0]];
                for &i in &ids[1..] {
                    if bs[i].up == c.last().copied() {
                        c.push(i);
                    }
                }
                Some(Trail { links: c.iter().map(|&i| end(i) - up(rest[i].p)).collect(), root: up(rest[c[0]].p), ids: c })
            }
        };
        let mine: Vec<usize> = limbs.iter().flat_map(|l| l.ids.clone()).collect();
        let free = b
            .marks
            .iter()
            .filter(|m| m.name.starts_with("hand"))
            .filter_map(|m| {
                let c = climb(m.at.b);
                if c.iter().any(|i| mine.contains(i)) {
                    None
                } else {
                    Some(c)
                }
            })
            .map(|c| Trail { links: c.iter().map(|&i| end(i) - up(rest[i].p)).collect(), root: up(rest[c[0]].p), ids: c })
            .collect();
        let flex = sat(bs
            .iter()
            .filter(|x| x.side == 0.0 && !named(&x.name, &["neck", "head", "tail", "jaw", "limb"]))
            .map(|x| x.range[1][1] as f64)
            .sum::<f64>()
            / 60.0);
        let mut rows: Vec<f64> = vec![0.0; xs.len()];
        for (i, r) in rows.iter_mut().enumerate() {
            let l: Vec<f64> = limbs.iter().filter(|l| l.pair == i).map(|l| l.rest[0].0 - com.0).collect();
            *r = l.iter().sum::<f64>() / l.len() as f64;
        }
        let long = rows.last().copied().unwrap_or(0.0) - rows.first().copied().unwrap_or(0.0);
        Rig {
            mode: Mode::Walk,
            limbs,
            soles,
            gaits,
            com,
            mass,
            g,
            hip,
            neck: line(&["neck", "head"]),
            tail: line(&["tail"]),
            free,
            flex,
            rows,
            seed,
            top,
            sprawl,
            stout,
            long,
            low,
        }
    }
}
include!("route.rs");
include!("posture.rs");
include!("walk.rs");
struct Trunk {
    p: V,
    z: f64,
    yaw: f64,
    slope: f64,
    zs: Vec<f64>,
    gr: Vec<f64>,
    gy: Vec<f64>,
    curl: f64,
    lean: f64,
    feet: Vec<Print>,
    go: f64,
    mz: f64,
    mr: f64,
    k: Gait,
}
fn part(a: R, b: R, s: f64) -> R {
    R::look(mixv(a.0, b.0, s), mixv(a.2, b.2, s))
}
fn q_d(g: &Gaits, v: f64) -> f64 {
    g.at(v).duty
}
pub fn middle(p: &[F], t: &[[u32; 3]]) -> (V, f64) {
    let mut c = O;
    let mut w = 0.0;
    for t in t {
        let (a, b, d) = (up(p[t[0] as usize]), up(p[t[1] as usize]), up(p[t[2] as usize]));
        let v = a.dot(b.cross(d)) / 6.0;
        c += (a + b + d) * (0.25 * v);
        w += v;
    }
    (c * (1.0 / w), w)
}
