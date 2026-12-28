use crate::{
    build::{Ground, WingPose},
    json::J,
    math::*,
};
use rosse_motion::walk::{lag, Gait};
use std::collections::HashMap;
pub fn drift(seed: f32, t: f32) -> V {
    let f = |k: f32| {
        let mut s = 0.0;
        for i in 0..4 {
            let w = 0.37 * 1.83f32.powi(i);
            let p = hash(seed, k, i as f32 + 0.3) * 6.2831853;
            s += (w * 6.2831853 * t * (0.85 + 0.3 * hash(seed, k, i as f32 + 9.0)) + p).sin() / (1.0 + i as f32);
        }
        s * 0.6
    };
    V(f(1.0), f(2.0), f(3.0))
}
use crate::look::hash;
pub struct Leg {
    pub key: String,
    pub side: f32,
    pub pair: usize,
    pub rest: V,
    pub reach: f32,
}
pub fn legs(rec: &J, joints: &HashMap<String, Vec<V>>, inv: &M) -> Vec<Leg> {
    let mut o: Vec<Leg> = vec![];
    for a in rec.l("axes") {
        if a.s("does") != "bear" {
            continue;
        }
        let id = a.s("id");
        for (k, p) in joints {
            if k.trim_end_matches(['+', '-']) == id || k.starts_with(&format!("{id}.")) {
                let f = inv.pt(*p.last().expect("a joint chain starts at its root"));
                let r = inv.pt(p[0]);
                o.push(Leg {
                    key: k.clone(),
                    side: if k.ends_with('+') { 1.0 } else { -1.0 },
                    pair: 0,
                    rest: f,
                    reach: (f - r).len(),
                });
            }
        }
    }
    let mut x: Vec<f32> = o.iter().filter(|l| l.side > 0.0).map(|l| l.rest.0).collect();
    x.sort_by(|a, b| a.total_cmp(b));
    for l in &mut o {
        l.pair = x
            .iter()
            .enumerate()
            .min_by(|a, b| (a.1 - l.rest.0).abs().total_cmp(&(b.1 - l.rest.0).abs()))
            .expect("every bearing pair includes a positive side")
            .0;
    }
    o.sort_by(|a, b| (a.pair, a.side as i32).cmp(&(b.pair, b.side as i32)));
    o
}
/// Stride mm and share of the time a foot is down, from speed (mm/s) and leg reach (mm). Longer strides and shorter stance when faster (Wilson 1966 in later papers, SEARCH; the sizes OURS).
pub fn stride(v: f32, reach: f32) -> (f32, f32) {
    let q = (v / (reach * 10.0)).min(3.0);
    (reach * (0.75 + 0.75 * q.powf(0.5)).min(1.7), (0.80 - 0.20 * q.powf(0.5)).max(0.5))
}
pub struct Walk {
    pub v: f32,
    pub legs: Vec<Leg>,
    pub stride: f32,
    pub duty: f32,
    pub pairs: usize,
}
pub struct Step {
    pub place: M,
    pub feet: HashMap<String, (V, V)>,
    pub down: Vec<bool>,
}
impl Walk {
    pub fn new(v: f32, legs: Vec<Leg>) -> Walk {
        let reach = legs.iter().map(|l| l.reach).sum::<f32>() / legs.len() as f32;
        let pairs = legs.iter().map(|l| l.pair).max().expect("the walking designs have bearing legs") + 1;
        let (mut stride, duty) = stride(v, reach);
        let gap = if pairs > 8 { 0.35 } else { 1.0 };
        stride *= gap;
        Walk { v, legs, stride, duty, pairs }
    }

    pub fn at(&self, t: f32, path: &dyn Fn(f32) -> (V, f32), ground: Ground, high: f32) -> Step {
        let floor = |p: V| ground(V(p.0, p.1, p.2 + 25.0), -Z).unwrap_or((p, Z));
        let frame = |s: f32| {
            let (p, yaw) = path(s);
            (p, M::turn(Z, yaw))
        };
        let period = self.stride / self.v;
        let g = Gait { fr: 0.1, stride: 1.0, duty: self.duty as f64, run: 0.0, gallop: 0.0 };
        let mut feet = HashMap::new();
        let mut down = vec![];
        let mut under = O;
        let mut n = O;
        let mut w = 0.0;
        for l in &self.legs {
            let lg = if self.pairs > 8 {
                // source: millipede metachronal gait (~12 pairs/wave)
                -(l.pair as f32) / 12.0
            } else {
                lag(l.pair, self.pairs, l.side as f64, &g) as f32
            };
            let ph = t / period - lg;
            let k = ph.floor();
            let u = ph - k;
            let mid = |k: f32| {
                let tm = (k + lg + 0.5 * self.duty) * period;
                let (p, r) = frame(tm * self.v);
                let q = p + r.dir(V(l.rest.0, l.rest.1, 0.0));
                floor(q)
            };
            let a = mid(k);
            let (p, nn, d) = if u < self.duty {
                (a.0, a.1, true)
            } else {
                let b = mid(k + 1.0);
                let s = (u - self.duty) / (1.0 - self.duty);
                let e = s * s * (3.0 - 2.0 * s);
                let up = 0.16 * self.stride.max(0.4 * l.reach) * (3.14159265 * s).sin();
                (mix(a.0, b.0, e) + Z * up, mix(a.1, b.1, e).unit(), false)
            };
            feet.insert(l.key.clone(), (p, nn));
            down.push(d);
            if d {
                under += a.0;
                n += a.1;
                w += 1.0;
            }
        }
        let (p, r) = frame(t * self.v);
        let l = self.legs.iter().map(|l| l.rest.0.abs()).fold(0.0, f32::max).max(1.0);
        let ax = r.dir(X);
        let ay = r.dir(Y);
        let h = |a: f32, b: f32| floor(p + ax * a + ay * b).0 .2;
        let (f, b) = ((h(l, 0.0) + h(0.6 * l, 0.0)) * 0.5, (h(-l, 0.0) + h(-0.6 * l, 0.0)) * 0.5);
        let _ = (under, n, w);
        let mid = (f + b + h(0.0, 0.0)) / 3.0;
        let beat = 2.0 * 6.2831853 * t / period;
        let place = M::at(V(p.0, p.1, mid + high + 0.02 * high * beat.sin()))
            .by(&r)
            .by(&M::turn(Y, -((f - b) / (1.6 * l)).atan()))
            .by(&M::turn(Z, 0.02 * (beat * 0.5).sin()));
        Step { place, feet, down }
    }
}

pub fn beat(a: f32, b: f32, n: usize, full: f32, middle: f32, sweep: f32, twist: f32) -> Vec<WingPose> {
    (0..n)
        .map(|i| {
            let ph = (a + (b - a) * (i as f32 + 0.5) / n as f32) * 6.2831853;
            WingPose { up: middle + 0.5 * full * ph.cos(), sweep, twist: twist * ph.sin() }
        })
        .collect()
}
/// source: bumblebee 150 Hz at 0.2 g (g, mm2 -> Hz)
pub fn beats(mass: f32, area: f32, span: f32, g: f32, air: f32) -> f32 {
    150.0 * ((mass / 0.2) * g / air).sqrt() / ((area / 105.0).sqrt() * (span / 25.0))
}
/// source: ESTIMATE, midge swarm ~0.2 m/s, constant density
pub fn midge(seed: u64, i: usize, n: usize, t: f32) -> V {
    let big = 170.0 * (n as f32 / 100.0).powf(1.0 / 3.0);
    let s = i as f32 + (seed % 977) as f32 * 1.37;
    let d = drift(s, t * 0.8);
    V(d.0 * big, d.1 * big, 1.5 * d.2 * big)
}

pub fn spiral(s: f32, turns: usize, radii: usize) -> (f32, f32, usize) {
    let k = s * (turns * radii) as f32;
    (k / radii as f32 * 6.2831853, 1.0 - s, k as usize)
}
