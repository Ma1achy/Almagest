use crate::{core::*, spectrum::*, tiles::*, wind::Winds};
use planet_water::noise::grad2;
pub const RATE: f32 = 0.080;
pub const WINDOW: f32 = 11.0;
const NW: usize = 32;
pub struct Foam {
    pub lv: Vec<Page<2>>,
    stat: Page<2>,
    level: Vec<Vec<f32>>,
    pub sg: f32,
    pub dir: f32,
    pub u: f32,
    pub rows: f32,
    far: Vec<f32>,
    pub t: f32,
}
const RECENT_S: f32 = 3.0;
const OLDER_STEP: f32 = 3.0;
pub fn valid_step(step_s: f32) -> bool {
    step_s.is_finite() && RECENT_S + step_s > RECENT_S && WINDOW + OLDER_STEP * step_s > WINDOW
}
pub fn ages(fine: f32) -> Vec<f32> {
    let mut a = vec![];
    let mut t = 0.0;
    while t < WINDOW {
        a.push(t);
        t += if t < RECENT_S { fine } else { OLDER_STEP * fine };
    }
    a.reverse();
    a
}
#[derive(Clone, Copy, Default)]
pub struct Froth {
    pub life: f32,
    pub fresh: f32,
    pub plume: f32,
    pub drawn: f32,
    pub old: f32,
    pub at: [f32; 2],
}
impl Foam {
    pub fn new(u: f32, dir: f32, halves: &[f32], ahead: [f32; 2], n: usize) -> Foam {
        Foam {
            lv: halves.iter().map(|h| Page::new(n, ahead[0] * h * 0.8, ahead[1] * h * 0.8, *h)).collect(),
            stat: Page::new(if n >= 512 { 320 } else { 224 }, 0.0, 0.0, 2500.0),
            level: vec![],
            sg: 0.1,
            dir,
            u,
            rows: smooth(5.0, 9.0, u),
            t: 0.0,
            far: {
                let mut v: Vec<f32> = (0..40000)
                    .map(|i| Self::spot((i % 200) as f32 * 2.13, (i / 200) as f32 * 1.71, 0.3))
                    .collect();
                v.sort_unstable_by(|a, b| b.total_cmp(a));
                (0..NW)
                    .map(|i| {
                        let (mut a, mut b) = (-3.0f32, 3.0f32);
                        for _ in 0..24 {
                            let m = 0.5 * (a + b);
                            let t: f32 =
                                v.iter().take_while(|x| **x > m).map(|x| Self::far_white(x - m)).sum();
                            if t / v.len() as f32 > Self::share(i) {
                                a = m
                            } else {
                                b = m
                            }
                        }
                        0.5 * (a + b)
                    })
                    .collect()
            },
        }
    }
    pub fn on(&self) -> bool {
        !self.lv.is_empty() && self.u > 3.5
    }
    pub fn step(&mut self, sea: &Sea, w: &Winds, dt: f32, first: bool) {
        let mut v = 0.0;
        for b in &sea.bands {
            v += b.up + b.cross;
        }
        self.sg = v.sqrt().max(1e-4);
        let sg = self.sg;
        for l in self.lv.iter_mut().chain([&mut self.stat]) {
            let n = l.n;
            let q = Page::<2> { n, cx: l.cx, cy: l.cy, half: l.half, d: vec![] };
            let fp = if l.half == 2500.0 { 0.5 } else { l.texel().max(0.5) };
            par(&mut l.d, n, |j, row| {
                let mut r = Reader::new(sea, w);
                for (i, o) in row.iter_mut().enumerate() {
                    let (x, y) = q.place(i, j);
                    let s = r.read(x, y, fp, true);
                    let f = -s.fold();
                    let old = if first { -9.0 } else { o[0] - dt * RATE * sg };
                    if f > old {
                        *o = [f, 0.0];
                    } else {
                        *o = [old, o[1] + dt];
                    }
                }
            });
        }
    }
    /// Life left where the fold passed the level by z (rms folds) and broke `age` seconds ago: whole at the hard front, then opening
    /// over some 7 s (measured whitecaps decay in 0.2 to 10 s, on average 1.4 to 4.8; Callaghan et al. 2012, ABSTRACT).
    #[inline]
    fn life(z: f32, age: f32) -> f32 {
        sat(z / 0.10) * 0.96 * (1.0 - age / 7.0).max(0.0).powf(1.25)
    }
    fn share(i: usize) -> f32 {
        10f32.powf(-4.5 + 4.4 * i as f32 / (NW - 1) as f32)
    }
    pub fn rank(&mut self) {
        let sg = self.sg;
        let find = |mut s: Vec<[f32; 2]>| -> Vec<f32> {
            s.sort_unstable_by(|a, b| b[0].total_cmp(&a[0]));
            let n = s.len() as f32;
            (0..NW)
                .map(|i| {
                    let want = Self::share(i);
                    let (mut a, mut b) = (s[s.len() - 1][0] - 0.2 * sg, s[0][0] + 0.2 * sg);
                    for _ in 0..24 {
                        let m = 0.5 * (a + b);
                        let mut t = 0.0;
                        for x in &s {
                            if x[0] < m {
                                break;
                            }
                            t += Self::life((x[0] - m) / sg, x[1]);
                        }
                        if t / n > want {
                            a = m
                        } else {
                            b = m
                        }
                    }
                    0.5 * (a + b)
                })
                .collect()
        };
        let wide = find(
            (0..self.stat.d.len())
                .map(|k| {
                    let (x, y) = self.stat.place(k % self.stat.n, k / self.stat.n);
                    let g = self.stat.d[k];
                    [self.score(x, y, g, 0.3), g[1]]
                })
                .collect(),
        );
        self.level = self
            .lv
            .iter()
            .map(|l| {
                if l.texel() < 0.6 {
                    wide.clone()
                } else {
                    find(
                        (0..l.n * l.n / 5)
                            .map(|q| {
                                let k = q * 5 + q % 3;
                                let (x, y) = l.place(k % l.n, (k / l.n).min(l.n - 1));
                                let (x, y) = (x + 0.3 * l.texel(), y - 0.2 * l.texel());
                                let g = l.soft(x, y);
                                [self.score(x, y, g, l.texel()), g[1]]
                            })
                            .collect(),
                    )
                }
            })
            .collect();
    }
    fn spot(x: f32, y: f32, t: f32) -> f32 {
        use planet_water::noise::grad3;
        grad3(x, y, t, 101)
            + 0.55 * grad3(x * 2.3, y * 2.3, t * 1.6, 102)
            + 0.30 * grad3(x * 5.1, y * 5.1, t * 2.0, 103)
    }
    fn beyond(&self, x: f32, y: f32, w: f32, fp: f32) -> f32 {
        let l = (0.055 * self.u * self.u / 9.81 * 6.28).clamp(3.0, 34.0);
        let k = smooth(1.8, 0.35, fp / l);
        if k <= 0.0 || w >= 0.5 {
            return w;
        }
        let (s, c) = self.dir.sin_cos();
        let (a, b) = (c * x + s * y, -s * x + c * y);
        let v = Self::spot((a - 0.35 * self.u * self.t) / (0.8 * l), b / (1.5 * l), self.t / 5.0);
        let u = ((w.max(3.3e-5).log10() + 4.5) / 4.4 * (NW - 1) as f32).clamp(0.0, NW as f32 - 1.001);
        let i = u as usize;
        let q = self.far[i] + (self.far[i + 1] - self.far[i]) * (u - i as f32);
        mix(w, Self::far_white(v - q), k)
    }
    fn far_white(z: f32) -> f32 {
        0.8 * smooth(0.0, 0.10, z)
    }
    fn lev(&self, q: usize, w: f32) -> f32 {
        let u = ((w.max(3.3e-5).log10() + 4.5) / 4.4 * (NW - 1) as f32).clamp(0.0, NW as f32 - 1.001);
        let i = u as usize;
        let t = &self.level[q];
        t[i] + (t[i + 1] - t[i]) * (u - i as f32)
    }

    pub fn row(&self, x: f32, y: f32, fp: f32) -> f32 {
        let (s, c) = self.dir.sin_cos();
        let (a, b) = (c * x + s * y, -s * x + c * y);
        let f = |l: f32, q: u32| {
            let k = smooth(1.0, 0.3, fp / l);
            if k <= 0.0 {
                return 0.0;
            }
            let n = grad2(a / (11.0 * l), b / l + 0.55 * grad2(a / (5.0 * l), b / (2.7 * l), q + 1), q);
            k * (1.0 - 3.4 * n.abs()).max(-0.9)
        };
        0.6 * f(34.0, 41) + 0.45 * f(11.0, 43) + 0.3 * f(4.0, 45)
    }
    fn torn(&self, x: f32, y: f32, fp: f32) -> f32 {
        let (s, c) = self.dir.sin_cos();
        let (a, b) = (c * x + s * y, -s * x + c * y);
        let f = |l: f32, q: u32| {
            let k = smooth(1.0, 0.4, fp / l);
            if k <= 0.0 {
                0.0
            } else {
                k * grad2(
                    a / (2.2 * l) + 0.5 * grad2(a / (3.0 * l), b / (2.0 * l), q + 7),
                    b / l + 0.4 * grad2(a / (1.7 * l), b / (1.3 * l), q + 8),
                    q,
                )
            }
        };
        0.17 * f(5.5, 21) + 0.15 * f(2.0, 22) + 0.13 * f(0.7, 23) + 0.09 * f(0.25, 24)
    }
    fn score(&self, x: f32, y: f32, g: [f32; 2], fp: f32) -> f32 {
        let row = if self.rows > 0.0 { 0.10 * self.rows * self.row(x, y, fp) } else { 0.0 };
        g[0] + self.sg * (RATE * g[1] + row + self.torn(x, y, fp) * (0.35 + 0.65 * smooth(0.0, 0.8, g[1])))
    }
    pub fn read(&self, x: f32, y: f32, u: f32, fp: f32) -> Froth {
        let mut o = Froth::default();
        let w = whitecaps(u);
        let st = streaks(u);
        if w + st <= 2e-4 {
            return o;
        }
        if !self.on() {
            o.life = w + (1.0 - w) * 0.5 * st;
            o.fresh = 0.3;
            o.plume = o.life;
            return o;
        }
        let row = if self.rows > 0.0 { self.rows * self.row(x, y, fp) } else { 0.0 };
        let sg = self.sg;
        let torn = self.torn(x, y, fp);
        let mut left = 1.0;
        let last = self.lv.len() - 1;
        for (q, l) in self.lv.iter().enumerate() {
            let tx = l.texel();
            let e = l.edge(x, y);
            if e > 0.985 || (fp > 3.0 * tx && q < last) {
                continue;
            }
            let k = left * smooth(0.98, 0.8, e) * if q < last { smooth(3.0, 1.5, fp / tx) } else { 1.0 };
            if k <= 0.0 {
                continue;
            }
            left -= k;
            let g = if fp < tx * 0.6 { l.soft(x, y) } else { l.read(x, y) };
            let v = self.lev(q, w);
            let z =
                (g[0] - v) / sg + RATE * g[1] + 0.10 * row + torn * (0.35 + 0.65 * smooth(0.0, 0.8, g[1]));
            let life = Self::life(z, g[1]);
            let hard = sat(z / 0.10);
            let blur = smooth(3.5, 9.0, tx);
            o.life += k * mix(life, if blur > 0.0 { self.beyond(x, y, w, fp) } else { 0.0 }, blur);
            o.fresh += k * mix(hard * smooth(1.8, 0.1, g[1]), 0.3, blur);
            o.plume += k * mix(sat(0.3 + z / 0.3) * (-g[1] / 5.0).exp(), w, blur);
        }
        if left > 1e-3 {
            o.life += left * self.beyond(x, y, w, fp);
            o.fresh += left * 0.3;
            o.plume += left * w;
        }
        if st > 0.0 {
            let (s, c) = self.dir.sin_cos();
            let (a, b) = (c * x + s * y, -s * x + c * y);
            let f = |l: f32, q: u32| {
                let k = smooth(1.0, 0.35, fp / l);
                if k <= 0.0 {
                    return 0.0;
                }
                k * grad2(
                    a / (13.0 * l) + 0.4 * grad2(a / (9.0 * l), b / (3.0 * l), q + 9),
                    b / l + 0.7 * grad2(a / (6.0 * l), b / (2.4 * l), q + 1),
                    q,
                )
            };
            let v = 0.5 * f(13.0, 61) + 0.55 * f(4.1, 63) + 0.5 * f(1.3, 65) + 0.4 * f(0.42, 67);
            let l = sat(st * 0.95 + 0.90 * st.sqrt() * v);
            o.life = o.life.max(l);
            o.plume = o.plume.max(0.6 * l);
        }
        o.drawn = smooth(12.0, 24.0, u) * (1.0 - 0.8 * o.fresh);
        o
    }
}
impl Foam {
    pub fn made_of(&self) -> (&[Vec<f32>], &[f32]) {
        (&self.level, &self.far)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use planet_water::SEA;
    #[test]
    fn cover_follows_the_law() {
        for u in [9.0f32, 16.0] {
            let seas = 2;
            let mut r = [0f32; 2];
            for seed in 0..seas {
                let s = Sea::new(
                    State { liquid: SEA, gas: AIR, g: 9.81, u, fetch: 3e5, hours: 24.0, depth: 1e9 },
                    0.3,
                    8 + seed,
                    vec![],
                    &Plan { n: 256, ..Default::default() },
                );
                let w = Winds::even(u, 0.3);
                let mut l = s.long(0.8);
                let mut f = Foam::new(u, 0.3, &[95.0, 1200.0], [0.0, 0.0], 448);
                f.rows = 0.0;
                let a = ages(0.4);
                for (i, g) in a.iter().enumerate() {
                    l.fill(30.0 - *g as f64);
                    f.step(&l, &w, if i > 0 { a[i - 1] - g } else { 0.0 }, i == 0);
                }
                f.rank();
                let n = 300;
                for (q, d, fp) in [(0, 0.6, 0.3), (1, 7.2, 1.0)] {
                    let mut m = 0.0;
                    for j in 0..n {
                        for i in 0..n {
                            m += f.read((i as f32 - 150.0) * d, (j as f32 - 150.0) * d, u, fp).life;
                        }
                    }
                    r[q] += m / (n * n) as f32 / whitecaps(u) / seas as f32;
                }
            }
            println!("wind {u}: near {:.2}, wide {:.2}", r[0], r[1]);
            assert!(r[0] > 0.6 && r[0] < 1.5 && r[1] > 0.8 && r[1] < 1.3, "wind {u}: {r:?}");
        }
    }
}
