use motion::{math::*, walk};
#[derive(Clone, Debug)]
pub struct Sole {
    pub at: V,
    pub side: f64,
    pub pair: usize,
    pub share: f64,
    pub span: f64,
    pub long: f64,
}
#[derive(Clone, Debug)]
pub struct Gait {
    pub v: f64,
    pub hz: f64,
    pub stride: f64,
    pub duty: f64,
    pub run: f64,
    pub lag: Vec<f64>,
}
#[derive(Clone, Debug)]
pub struct Gaits {
    pub g: f64,
    pub hip: f64,
    pub all: Vec<Gait>,
    pub cost: Vec<(f64, f64)>,
}
#[derive(Clone, Debug, Default)]
pub struct Sway {
    pub mean: V,
    pub c: Vec<(V, V)>,
}
pub const WAVES: usize = 5;
const N: usize = 40;
impl Sway {
    pub fn at(&self, phase: f64) -> V {
        let mut o = O;
        for (k, (c, s)) in self.c.iter().enumerate() {
            let a = TAU * phase * (k + 1) as f64;
            o += *c * a.cos() + *s * a.sin();
        }
        o
    }
    fn waste(&self, hz: f64, run: f64, h: f64, g: f64) -> f64 {
        self.c
            .iter()
            .enumerate()
            .map(|(k, (c, s))| {
                let w2 = (TAU * hz * (k + 1) as f64).powi(2);
                let q = |a: f64, b: f64| a * a + b * b;
                let a = 1.0 + w2 * h / g;
                let turn = (g / (w2.sqrt() * 0.35 * h)).powi(2) * a * a * (q(c.0, s.0) * 0.45 + q(c.1, s.1));
                0.5 * w2 * (q(c.0, s.0) + q(c.1, s.1) + q(c.2, s.2) * (1.0 - 0.85 * run)) + 0.5 * run * turn
            })
            .sum()
    }
}
fn bears(s: &Sole, k: &Gait, lag: f64, p: f64) -> (f64, f64) {
    let u = frac(p - lag) / k.duty;
    if u >= 1.0 {
        return (0.0, 0.0);
    }
    (walk::push(u, k.run) * s.share / k.duty, s.at.0 + (0.5 - u) * k.duty * k.stride)
}
pub fn sway(f: &[Sole], k: &Gait, lag: &[f64], h: f64, g: f64) -> Sway {
    let mut q = [(0.0, 0.0, 0.0); N];
    let mut had = (0.0, 0.0);
    for (n, q) in q.iter_mut().enumerate() {
        let p = n as f64 / N as f64;
        let (mut l, mut x, mut y) = (0.0, 0.0, 0.0);
        for (s, lg) in f.iter().zip(lag) {
            let (b, at) = bears(s, k, *lg, p);
            l += b;
            x += b * at;
            y += b * s.at.1;
        }
        if l > 1e-6 {
            had = (x / l, y / l);
        }
        *q = (had.0, had.1, l);
    }
    let mean = q.iter().fold((0.0, 0.0, 0.0), |a, b| (a.0 + b.0 / N as f64, a.1 + b.1 / N as f64, a.2 + b.2 / N as f64));
    let mut o = Sway { mean: V(mean.0, mean.1, 0.0), c: vec![] };
    for w in 1..=WAVES {
        let (mut c, mut s) = (O, O);
        for (n, q) in q.iter().enumerate() {
            let a = TAU * (n * w) as f64 / N as f64;
            let v = V(q.0, q.1, q.2 / mean.2.max(1e-6)) * (2.0 / N as f64);
            c += v * a.cos();
            s += v * a.sin();
        }
        let w2 = (TAU * k.hz * w as f64).powi(2).max(1e-6);
        let (a, b) = (1.0 / (1.0 + w2 * h / g), -g / w2);
        let m = |v: V| V(v.0 * a, v.1 * a, v.2 * b);
        o.c.push((m(c), m(s)));
    }
    o
}
fn outside(p: &[(f64, f64)], c: (f64, f64)) -> f64 {
    let n = p.len();
    if n == 0 {
        return 0.5;
    }
    if n == 1 {
        return ((p[0].0 - c.0).powi(2) + (p[0].1 - c.1).powi(2)).sqrt();
    }
    let mut worst = f64::MIN;
    for i in 0..16 {
        let a = TAU * i as f64 / 16.0;
        let (x, y) = (a.cos(), a.sin());
        let m = p.iter().map(|q| q.0 * x + q.1 * y).fold(f64::MIN, f64::max);
        worst = worst.max(c.0 * x + c.1 * y - m);
    }
    worst.max(0.0)
}
pub fn cost(f: &[Sole], k: &Gait, lag: &[f64], h: f64, g: f64) -> f64 {
    let w = sway(f, k, lag, h, g);
    let mut c = w.waste(k.hz, k.run, h, g) / (g * h);
    let slow = 1.0 - k.run;
    let mut tip = 0.0;
    let mut tread = 0.0;
    const M: usize = 20;
    for n in 0..M {
        let p = n as f64 / M as f64;
        if slow > 0.0 {
            let down: Vec<(f64, f64)> = f
                .iter()
                .zip(lag)
                .filter(|(_, l)| frac(p - **l) < k.duty)
                .map(|(s, l)| (s.at.0 + (0.5 - frac(p - l) / k.duty) * k.duty * k.stride, s.at.1))
                .collect();
            let s = w.at(p) + w.mean;
            tip += (outside(&down, (s.0, s.1)) / h).powi(2) / M as f64;
        }
    }
    let x = |i: usize, p: f64| {
        let u = frac(p - lag[i]);
        let s = k.duty * k.stride;
        if u < k.duty {
            f[i].at.0 + (0.5 - u / k.duty) * s
        } else {
            f[i].at.0 + (smooth(k.duty, 1.0, u) - 0.5) * s
        }
    };
    for i in 0..f.len() {
        for j in 0..f.len() {
            if f[j].pair != f[i].pair + 1 || f[i].side != f[j].side {
                continue;
            }
            for n in 0..M {
                let p = n as f64 / M as f64;
                let need = 0.75 * (f[i].long + f[j].long) * 0.5 + 0.03 * h;
                let gap = x(j, p) - x(i, p);
                tread += (sat((need - gap) / h * 3.0)).powi(2) / M as f64;
            }
        }
    }
    c += slow * 0.9 * tip + 0.5 * tread;
    c
}

fn near(a: f64) -> f64 {
    a - (a + 0.5).floor()
}
impl Gaits {
    pub fn find(f: &[Sole], h: f64, g: f64, stout: f64, top: f64) -> Gaits {
        const S: usize = 8;
        let pairs = f.iter().map(|s| s.pair).max().unwrap_or(0) + 1;
        let span = f.iter().map(|s| s.span).fold(1e9, f64::min);
        let mut rows: Vec<f64> = (0..pairs)
            .map(|p| {
                let l: Vec<f64> = f.iter().filter(|s| s.pair == p).map(|s| s.at.0).collect();
                l.iter().sum::<f64>() / l.len().max(1) as f64
            })
            .collect();
        rows.sort_by(|a, b| a.total_cmp(b));
        let gap = rows.windows(2).map(|w| w[1] - w[0]).fold(1e9, f64::min);
        let wide = f.iter().map(|s| s.at.1.abs()).sum::<f64>() / f.len().max(1) as f64;
        let _ = wide;
        let one = f.len() == 1 || pairs == 1 && f.iter().all(|s| s.side == 0.0);
        let speeds: Vec<f64> = (0..S).map(|i| top * (0.10 + 0.90 * (i as f64 / (S - 1) as f64).powf(1.3))).collect();
        let base: Vec<Gait> = speeds
            .iter()
            .map(|&v| {
                let q = walk::gait(v, h, g, false);
                let mut k = Gait {
                    v,
                    hz: 0.0,
                    stride: q.stride,
                    duty: mix(q.duty, q.duty.max(0.56), stout),
                    run: q.run * (1.0 - stout),
                    lag: vec![],
                };
                if one {
                    k.run = 1.0;
                    k.duty = q.duty.min(0.42);
                }
                let most = (1.85 * span).min(if pairs > 2 { mix(1.25, 0.95, sat(pairs as f64 / 8.0)) * gap } else { 1e9 });
                let s = k.duty * k.stride;
                if s > most {
                    let c = most / s;
                    k.duty = (k.duty * c.powf(k.run * 0.7)).max(0.2);
                    k.stride = (most / k.duty).min(k.stride);
                }
                k.hz = v / k.stride;
                k
            })
            .collect();
        let middle = f.iter().any(|s| s.side == 0.0) && f.len() > 1;
        let mut ways: Vec<(f64, f64, f64)> = vec![];
        for d in 0..if pairs > 1 { 20 } else { 1 } {
            for s in [0.5, 0.0, 0.12] {
                for m in 0..if middle { 10 } else { 1 } {
                    ways.push((d as f64 / 20.0, s, m as f64 / 10.0));
                }
            }
        }
        let lags = |w: &(f64, f64, f64)| -> Vec<f64> {
            f.iter()
                .map(|s| {
                    frac(
                        s.pair as f64 * w.0
                            + if s.side < 0.0 {
                                w.1
                            } else if s.side == 0.0 {
                                w.2
                            } else {
                                0.0
                            },
                    )
                })
                .collect()
        };
        let all: Vec<Vec<f64>> = ways.iter().map(lags).collect();
        let c: Vec<Vec<f64>> = base.iter().map(|k| all.iter().map(|l| cost(f, k, l, h, g)).collect()).collect();
        let hop = |a: usize, b: usize| -> f64 {
            0.06 * all[a].iter().zip(&all[b]).map(|(x, y)| near(x - y).powi(2)).sum::<f64>() / f.len() as f64 * 4.0
        };
        let mut best = c[0].clone();
        let mut from: Vec<Vec<usize>> = vec![];
        for r in &c[1..] {
            let mut nb = vec![];
            let mut nf = vec![];
            for j in 0..ways.len() {
                let (i, x) = (0..ways.len())
                    .map(|i| (i, best[i] + hop(i, j)))
                    .min_by(|a, b| a.1.total_cmp(&b.1))
                    .expect("every gait includes the initial phase choice");
                nb.push(x + r[j]);
                nf.push(i);
            }
            best = nb;
            from.push(nf);
        }
        let mut j = (0..best.len()).min_by(|a, b| best[*a].total_cmp(&best[*b])).expect("each phase choice has one cost");
        let mut pick = vec![j];
        for r in from.iter().rev() {
            j = r[j];
            pick.push(j);
        }
        pick.reverse();
        let mut o: Vec<Gait> = vec![];
        let mut costs = vec![];
        for (i, k) in base.into_iter().enumerate() {
            let mut l = all[pick[i]].clone();
            if let Some(p) = o.last() {
                for (a, b) in l.iter_mut().zip(&p.lag) {
                    *a = b + near(*a - b);
                }
            }
            let law: Vec<f64> = f
                .iter()
                .map(|s| {
                    let q = walk::Gait { fr: 0.0, stride: k.stride, duty: k.duty, run: k.run, gallop: 0.0 };
                    frac(-walk::lag(s.pair, pairs, if s.side == 0.0 { 1.0 } else { s.side }, &q))
                })
                .collect();
            costs.push((c[i][pick[i]], cost(f, &k, &law, h, g)));
            o.push(Gait { lag: l, ..k });
        }
        Gaits { g, hip: h, all: o, cost: costs }
    }
    pub fn at(&self, v: f64) -> Gait {
        let a = &self.all;
        let i = a.iter().rposition(|k| k.v <= v).unwrap_or(0).min(a.len().max(2) - 2);
        let (p, q) = (&a[i], &a[i + 1]);
        let t = sat((v - p.v) / (q.v - p.v));
        let m = |x: f64, y: f64| mix(x, y, t);
        let stride = m(p.stride, q.stride);
        Gait {
            v,
            hz: if v < a[0].v { a[0].hz } else { v / stride },
            stride: if v < a[0].v { v / a[0].hz } else { stride },
            duty: m(p.duty, q.duty),
            run: m(p.run, q.run),
            lag: p.lag.iter().zip(&q.lag).map(|(x, y)| m(*x, *y)).collect(),
        }
    }
    pub fn name(&self, f: &[Sole], v: f64) -> String {
        let k = self.at(v);
        let l = |p: usize, s: f64| f.iter().position(|q| q.pair == p && q.side == s).map(|i| frac(k.lag[i]));
        let pairs = f.iter().map(|s| s.pair).max().unwrap_or(0) + 1;
        if f.is_empty() {
            return "no feet".into();
        }
        let half = |x: f64| near(x).abs() > 0.36;
        if f.len() == 1 {
            return "hop".into();
        }
        let (Some(a), Some(b)) = (l(0, 1.0), l(0, -1.0)) else {
            return "with a middle foot".into();
        };
        if pairs == 1 {
            return if half(a - b) {
                if k.duty > 0.5 {
                    "stride"
                } else {
                    "run"
                }
            } else {
                "hop"
            }
            .into();
        }
        if !half(a - b) {
            return "bound".into();
        }
        let d = frac(l(1, 1.0).unwrap_or(0.0) - a);
        if pairs == 2 {
            return (if near(d - 0.5).abs() < 0.13 {
                "trot"
            } else if near(d).abs() < 0.13 {
                "pace"
            } else if d < 0.5 {
                "walk, hind foot then fore foot of the same side"
            } else {
                "walk, hind foot then fore foot of the other side"
            })
            .into();
        }
        if near(d - 0.5).abs() < 0.1 {
            "every other foot at once (tripod)".into()
        } else {
            format!(
                "wave, next pair {:.2} of a stride {}",
                if d > 0.5 { 1.0 - d } else { d },
                if d > 0.5 { "earlier" } else { "later" }
            )
        }
    }
}
