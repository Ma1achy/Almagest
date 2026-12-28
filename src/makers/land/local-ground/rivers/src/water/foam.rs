use planet_water::{pattern::Pattern, noise::grad2};
pub struct Lace(Pattern);
impl Lace {
    pub fn new(seed: u32) -> Lace {
        Lace(Pattern::river(seed))
    }
    pub fn full(&self) -> &[[f32; 3]] {
        self.0.full()
    }
    pub fn cover(&self, x: f32, y: f32, life: f32, fp: f32) -> (f32, f32) {
        if life <= 0.002 {
            return (0.0, 0.0);
        }
        let sample = self.0.sample(x, y, fp);
        let (x, y, k) = (sample.x, sample.y, sample.blend);
        let life = if fp > 0.1 {
            let m = 0.55 * grad2(x / 9.7, y / 9.7, 91) + 0.45 * grad2(x / 3.9, y / 3.9, 92);
            (life + 0.9 * life * (1.0 - life) * m).clamp(0.0, 1.0)
        } else {
            life
        };
        let l = if k > 0.0 && life < 0.5 * k {
            (2.0 * k * life).sqrt() - 0.5 * k
        } else if k > 0.0 && life > 1.0 - 0.5 * k {
            1.0 + 0.5 * k - (2.0 * k * (1.0 - life).max(0.0)).sqrt()
        } else {
            life
        };
        sample.cover(l)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn share_equals_life_near_and_far() {
        let l = Lace::new(3);
        for life in [0.05, 0.3, 0.6, 0.9] {
            for fp in [0.01, 0.2, 1.0, 8.0] {
                let n = 160;
                let mut s = 0.0;
                for j in 0..n {
                    for i in 0..n {
                        s += l.cover(i as f32 * 0.337, j as f32 * 0.337, life, fp).0;
                    }
                }
                s /= (n * n) as f32;
                assert!((s - life).abs() < 0.045, "life {life} fp {fp}: {s}");
            }
        }
    }
}
