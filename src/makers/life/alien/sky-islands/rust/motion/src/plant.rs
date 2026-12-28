use crate::{m::*, wind::*};
/// First beat of a tree, Hz, from trunk width and height, m (line of Moore and Maguire 2004 as in `makers/built/made/living-ground/plants/sway.ts`, PRIOR).
pub fn sway_hz(d: f64, h: f64) -> f64 {
    0.095 + 3.44 * (100.0 * d) / (h * h)
}
pub fn limb_hz(trunk: f64, d: f64, h: f64, r: f64, l: f64) -> f64 {
    (trunk * (2.0 * r / d) * (h / l.max(0.2)).powi(2) * 0.32).clamp(1.35 * trunk, 9.0)
}
#[derive(Clone, Copy, Debug)]
pub struct Rod {
    pub a: V,
    pub b: V,
    pub r: f64,
    pub up: usize,
    pub order: usize,
}
#[derive(Clone, Copy, Debug)]
pub struct Mode {
    pub hz: f64,
    pub damp: f64,
    pub soft: f64,
    pub at: V,
    pub len: f64,
    pub first: usize,
}
#[derive(Clone, Debug)]
pub struct Tree {
    pub rods: Vec<Rod>,
    pub modes: Vec<Mode>,
    pub of: Vec<(usize, f64)>,
    pub hz: f64,
    pub leafy: f64,
}
impl Tree {
    pub fn new(rods: Vec<Rod>, leafy: f64) -> Tree {
        let h = rods.iter().map(|r| r.b.2).fold(0.0, f64::max);
        let d = rods.iter().map(|r| r.r).fold(0.0, f64::max) * 2.0;
        let hz = sway_hz(d, h) / (1.0 + 0.8 * leafy);
        let n = rods.len();
        let mut of = vec![(0usize, 0.0); n];
        let mut modes = vec![Mode { hz, damp: 0.08, soft: 0.0028 * leafy, at: O, len: h, first: 0 }];
        let mut out = vec![0.0f64; n];
        for i in (0..n).rev() {
            let l = (rods[i].b - rods[i].a).len();
            out[i] += l;
            let u = rods[i].up;
            if u != usize::MAX {
                let o = out[i];
                if out[u] < o {
                    out[u] = o;
                }
            }
        }
        for i in 0..n {
            let q = rods[i];
            let l = (q.b - q.a).len();
            let same = q.up != usize::MAX && rods[q.up].order == q.order;
            let m = if q.order == 0 {
                0
            } else if same {
                of[q.up].0
            } else {
                let len = out[i].max(0.1);
                let f = limb_hz(hz, d, h, q.r, len); // small limbs are damped by the air on their leaves, and pass their swing on (Spatz 2007, Theckes 2011: a tenth or more)
                modes.push(Mode {
                    hz: f,
                    damp: (0.10 + 0.05 * q.order as f64).min(0.24),
                    soft: 0.0030 * leafy * (len / 1.5).powf(0.3).min(1.5),
                    at: q.a,
                    len,
                    first: i,
                });
                modes.len() - 1
            };
            let share = l / modes[m].len;
            of[i] = (m, share);
        }
        Tree { rods, modes, of, hz, leafy }
    }
    pub fn pose(&self, w: &Wind, place: V, t: f64) -> Vec<(V, V, R)> {
        let mean = Wind::push(w.mean);
        let bent: Vec<V> = self
            .modes
            .iter()
            .map(|m| {
                let f = w.felt(place + m.at.flat(), t, m.hz, m.damp);
                let p = Wind::push(f);
                let p = if m.first == 0 { p } else { p - mean * 0.35 };
                V(-p.1, p.0, 0.0) * m.soft
            })
            .collect();
        let mut o: Vec<(V, V, R)> = Vec::with_capacity(self.rods.len());
        for (i, q) in self.rods.iter().enumerate() {
            let (a, r0) = if q.up == usize::MAX {
                (q.a, R::ONE)
            } else {
                let u = &o[q.up];
                (u.1 + u.2.of(q.a - self.rods[q.up].b), u.2)
            };
            let (m, s) = self.of[i];
            let b = bent[m];
            let mut k = b * s;
            if q.order > 0 {
                let g = &self.modes[m];
                let d = (q.b - q.a).unit();
                let nod = w.felt(place + g.at, t + 3.7, g.hz * 0.83, g.damp);
                k += d.cross(Z) * ((nod - w.mean).dot(d) * 0.030 * self.leafy * s);
            }
            let l = k.len();
            let r = if l > 1e-9 { R::about(k * (1.0 / l), l.min(0.6)).then(r0) } else { r0 };
            o.push((a, a + r.of(q.b - q.a), r));
        }
        o
    }
}
/// Flutter of one leaf: turns about its stalk and across it, rad. The beat hardly rises with the wind while the swing does (Tadrist 2018, SEARCH; 3 to 6 Hz). Each leaf comes and goes in its own time.
pub fn leaf(w: &Wind, place: V, t: f64, seed: u64) -> (f64, f64) {
    let hz = 3.0 + 3.0 * chance(seed, 1);
    let v = w.at(place, 8.0, t).len();
    let on = smooth(0.6, 3.2, v);
    let own = 0.35 + 0.65 * (0.5 + 0.5 * wander(t * 0.8, seed ^ 3));
    let a = on * own * (0.10 + 0.05 * v).min(0.55);
    let p = TAU * (hz * t + chance(seed, 2)) + 1.3 * wander(t * 1.1, seed ^ 4);
    (a * p.sin(), 0.6 * a * (p * 0.71 + 1.0).sin())
}
pub fn blade(w: &Wind, p: V, t: f64, h: f64, stiff: f64, seed: u64) -> V {
    let hz = (1.6 / h.max(0.05).powf(0.75) * stiff.sqrt()).clamp(0.8, 9.0);
    let f = w.felt(p, t, hz, 0.16);
    let q = Wind::push(f) * (0.010 * h.max(0.08).powf(0.35) / stiff);
    let s = q.len();
    let v = w.at(p, 1.0, t).len();
    let tr = 0.030 * smooth(0.8, 5.0, v) / stiff.sqrt();
    let r = TAU * hz * 1.9;
    let ph = TAU * chance(seed, 8);
    q * (0.93 * s.tanh() / s.max(1e-9)) + V((r * t + ph).sin(), (r * 0.87 * t + 2.0 * ph).sin(), 0.0) * tr
}

pub fn arc(lean: V, h: f64, s: f64) -> V {
    let l = lean.len().min(0.97);
    if l < 1e-6 {
        return Z * (s * h);
    }
    let a = 1.35 * l + 0.55 * l.powi(4);
    let th = a * s;
    let d = lean * (1.0 / lean.len());
    let k = h / a;
    d * (k * (1.0 - th.cos())) + Z * (k * th.sin())
}
#[derive(Clone, Copy, Debug)]
pub struct Surge {
    pub current: V,
    pub dir: V,
    pub speed: f64,
    pub period: f64,
    pub long: f64,
    pub seed: u64,
}
impl Surge {
    fn parts(&self) -> [(f64, f64, f64); 4] {
        let w = TAU / self.period;
        let k = TAU / self.long;
        [(1.0, w, 0.0), (0.55, w * 1.09, 1.0), (0.40, w * 0.88, 2.0), (0.22, w * 1.9, 3.0)]
            .map(|(a, w1, i)| (a * self.speed * 0.6, w1, k * (w1 / w).powi(2) * 1.0 + i * 1e-9))
    }
    pub fn at(&self, p: V, t: f64) -> V {
        let mut v = self.current;
        for (i, (a, w, k)) in self.parts().iter().enumerate() {
            v += self.dir * (a * (w * t - k * self.dir.dot(p) + TAU * chance(self.seed, i as u64)).cos());
        }
        v
    }
    pub fn swung(&self, p: V, t: f64) -> V {
        let mut v = O;
        for (i, (a, w, k)) in self.parts().iter().enumerate() {
            v += self.dir * (a / w * (w * t - k * self.dir.dot(p) + TAU * chance(self.seed, i as u64)).sin());
        }
        v
    }

    pub fn weed(&self, p: V, t: f64, h: f64, s: f64, float: f64) -> V {
        let late = 0.35 * s * h.sqrt();
        let mut v = self.current * (1.0 / float);
        for (i, (a, w, k)) in self.parts().iter().enumerate() {
            let g = 1.0 / (w * w + float * float).sqrt();
            let d = (w / float).atan();
            v += self.dir
                * (a * g
                    * (w * (t - late) - k * self.dir.dot(p) + TAU * chance(self.seed, i as u64) - d).cos());
        }
        let x = v * s.powf(1.4);
        let m = 0.92 * h * s;
        let l = x.len();
        if l < 1e-9 {
            O
        } else {
            x * (m * (l / m.max(1e-9)).tanh() / l)
        }
    }
}
pub fn hang_hz(l: f64, g: f64, m: usize) -> f64 {
    [2.404826, 5.520078, 8.653728][m] / (2.0 * TAU) * (g / l).sqrt()
}
fn j0(x: f64) -> f64 {
    let (mut s, mut t) = (1.0, 1.0);
    let q = -x * x / 4.0;
    for k in 1..30 {
        t *= q / (k * k) as f64;
        s += t;
    }
    s
}

pub fn hang(w: &Wind, p: V, t: f64, l: f64, g: f64, soft: f64, s: f64) -> V {
    let z = 1.0 - s;
    let mut x = O;
    let base = Wind::push(w.mean) * (soft * l * s);
    for m in 0..3 {
        let f = hang_hz(l, g, m);
        let q = w.felt(p, t, f, 0.07 + 0.05 * m as f64) - w.mean;
        let c = [1.6, -1.06, 0.85][m] / [1.0, 5.3, 13.0][m];
        x += q * (c * j0([2.404826, 5.520078, 8.653728][m] * z.max(0.0).sqrt()));
    }
    let x = base + x * (2.0 * soft * w.mean.len().max(0.5) * l * 0.6);
    let d = x.len();
    let top = 0.85 * l * s;
    let x = if d > 1e-9 { x * (top * (d / top.max(1e-9)).tanh() / d) } else { x };
    x - Z * ((l * s) * (l * s) - x.dot(x)).max(0.0).sqrt()
}
pub fn far(w: &Wind, p: V, t: f64, d: f64, h: f64) -> V {
    Wind::push(w.felt(p, t, sway_hz(d, h), 0.08)) * 0.0008
}
