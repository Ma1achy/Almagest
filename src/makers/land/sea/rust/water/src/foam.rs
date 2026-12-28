use crate::{noise::*, pattern::Pattern};
pub const N: usize = 1024;

pub const SIDE: f32 = 7.3;
pub const FINE: f32 = 0.83;
pub const WIDE: f32 = 31.0;
const NF: usize = 27;
const NL: usize = 33;
pub struct Lace {
    pattern: Pattern,
    level: Vec<f32>,
}
impl Lace {
    pub fn new(seed: u32) -> Lace {
        let pattern = Pattern::sea(seed);
        let mut l = Lace { pattern, level: vec![] };
        let mut t = vec![0.0; NF * NL];
        for f in 0..NF {
            let fp = 2f32.powf(-8.0 + 0.5 * f as f32);
            let mut r = Rand(77);
            let v: Vec<[f32; 2]> = (0..5000)
                .map(|_| {
                    let sample = l.pattern.sample((r.u() * 900.0) as f32, (r.u() * 900.0) as f32, fp);
                    [sample.value, sample.width]
                })
                .collect();
            for i in 0..NL {
                let want = share(i as f32 / (NL - 1) as f32);
                let (mut a, mut b) = (-2.0f32, 3.0f32);
                for _ in 0..20 {
                    let m = 0.5 * (a + b);
                    let c = v.iter().map(|x| ((m - x[0]) / x[1] + 0.5).clamp(0.0, 1.0)).sum::<f32>()
                        / v.len() as f32;
                    if c < want {
                        a = m
                    } else {
                        b = m
                    }
                }
                t[f * NL + i] = 0.5 * (a + b);
            }
        }
        l.level = t;
        l
    }
    pub fn cover(&self, x: f32, y: f32, life: f32, fp: f32) -> (f32, f32) {
        if life <= 2e-4 {
            return (0.0, 0.0);
        }
        let sample = self.pattern.sample(x, y, fp);
        let life = {
            let m = 0.6 * grad2(x / 9.7, y / 9.7, 91)
                + 0.6 * grad2(x / 3.9, y / 3.9, 92)
                + 0.4 * grad2(x / 1.7, y / 1.7, 95);
            (life + 2.8 * life * (1.0 - life) * m).clamp(0.0, 1.0)
        };
        let f = (2.0 * (fp.max(1e-4).log2() + 8.0)).clamp(0.0, NF as f32 - 1.001);
        let i = f as usize;
        let f = f - i as f32;
        let t = place(life) * (NL - 1) as f32;
        let j = (t as usize).min(NL - 2);
        let t = t - j as f32;
        let q = |i: usize| self.level[i * NL + j] * (1.0 - t) + self.level[i * NL + j + 1] * t;
        let l = q(i) * (1.0 - f) + q(i + 1) * f;
        sample.cover(l)
    }
}
impl Lace {
    pub fn made_of(&self) -> (&[[f32; 3]], &[f32]) {
        (self.pattern.full(), &self.level)
    }
}

fn share(t: f32) -> f32 {
    t * t * (3.0 - 2.0 * t)
}
fn place(s: f32) -> f32 {
    let s = s.clamp(0.0, 1.0);
    0.5 - ((1.0 - 2.0 * s).asin() / 3.0).sin()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn share_equals_life_near_and_far() {
        let l = Lace::new(3);
        for life in [0.004f32, 0.05, 0.3, 0.6, 0.9] {
            for fp in [0.01, 0.2, 1.0, 8.0] {
                let n = 160;
                let mut s = 0.0;
                for j in 0..n {
                    for i in 0..n {
                        s += l.cover(i as f32 * 0.337, j as f32 * 0.337, life, fp).0;
                    }
                }
                s /= (n * n) as f32;
                println!("life {life} fp {fp}: {s:.5}");
                assert!(
                    (s - life).abs() < 0.03 && s < 1.5 * life && s > 0.5 * life,
                    "life {life} fp {fp}: {s}"
                );
            }
        }
    }
}
