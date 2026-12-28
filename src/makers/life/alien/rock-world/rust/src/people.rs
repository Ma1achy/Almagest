use crate::land::Land;
use crate::vector::*;
use crate::places::dress;
use crate::scene::*;
use crate::stone::*;

fn ease(t: f32) -> f32 {
    smooth(0.0, 1.0, t)
}

pub struct Now {
    pub up: M,
    pub tips: Vec<(V, f32)>,
    pub grip: f32,
    pub miss: f32,
}

#[derive(Clone)]
pub struct Walk {
    pub at: V,
    pub yaw: f32,
    pub go: V,
    pub stir: f32,
    pub first: f32,
    pub steps: usize,
    pub beat: f32,
    pub air: f32,
    pub gain: f32,
    pub sole: Vec<f32>,
}

impl Walk {
    fn order(&self, k: usize, n: usize) -> usize {
        let j = if n % 3 == 0 { n / 2 + 1 } else { 3 };
        (k * j + if n % 3 == 0 { k / n } else { 0 }) % n
    }
    fn gone(&self, t: f32) -> f32 {
        let (len, ramp) = (self.steps as f32 * self.beat, 0.9);
        let v = self.gain / self.beat;
        let u = (t - self.first).clamp(0.0, len);
        let a = u.min(ramp);
        let c = (u - (len - ramp)).max(0.0);
        v * (0.5 * a * a / ramp + (u - ramp).max(0.0) - 0.5 * c * c / ramp)
    }
    fn home(&self, b: &Block, i: usize, gone: f32, l: &Land) -> V {
        let a = b.plan.arms[i].a + self.yaw;
        let r = b.plan.r * 1.10;
        let p = self.at + self.go * gone + V(a.cos() * r, a.sin() * r, 0.0);
        V(p.0, p.1, l.height(p.0, p.1, 0.08) + self.sole.get(i).copied().unwrap_or(0.0))
    }
    pub fn shod(mut self, b: &Block, l: &Land) -> Walk {
        self.sole = vec![0.0; b.plan.arms.len()];
        for _ in 0..2 {
            let n = self.at(b, self.first - 0.05, l);
            let d = soles(b, &n.up, &n.tips, n.grip, l);
            for (a, d) in self.sole.iter_mut().zip(d) {
                *a += d;
            }
        }
        self
    }
    pub fn falls(&self, b: &Block, l: &Land) -> Vec<(f32, V)> {
        let n = b.plan.arms.len();
        let mut v: Vec<(f32, V)> = (0..n)
            .map(|i| (self.stir + 0.16 * self.rank(i, n) as f32 + 1.0, self.home(b, i, 0.0, l)))
            .collect();
        for k in 0..self.steps {
            let t = self.first + k as f32 * self.beat;
            v.push((t + self.air, self.foot(b, self.order(k, n), t + self.air + 1e-3, l)));
        }
        v
    }
    fn rank(&self, i: usize, n: usize) -> usize {
        (0..n).find(|k| self.order(*k, n) == i).unwrap_or(i)
    }
    fn foot(&self, b: &Block, i: usize, t: f32, l: &Land) -> V {
        let n = b.plan.arms.len();
        let mut p = self.home(b, i, 0.0, l);
        for k in 0..self.steps {
            if self.order(k, n) != i {
                continue;
            }
            let t0 = self.first + k as f32 * self.beat;
            if t < t0 {
                break;
            }
            let ahead = 0.5 * n as f32 * self.gain;
            let to = self.home(b, i, (self.gone(t0 + self.air) + ahead).min(self.gone(1e6)), l);
            let u = ((t - t0) / self.air).min(1.0);
            let lift = if u >= 1.0 {
                0.0
            } else {
                0.17 * b.plan.h * (u * std::f32::consts::PI).sin().max(0.0).powf(0.8) * (1.0 - 0.25 * u)
            };
            p = mix(p, to, ease((u * 1.12 - 0.12).max(0.0))) + V(0.0, 0.0, lift);
        }
        p
    }
    pub fn at(&self, b: &Block, t: f32, l: &Land) -> Now {
        let n = b.plan.arms.len();
        let g0 = self.at.2;
        let s = self.gone(t);
        let c = self.at + self.go * s;
        let out: Vec<f32> =
            (0..n).map(|i| ease((t - self.stir - 0.16 * self.rank(i, n) as f32) / 1.0)).collect();
        let ready = self.stir + 0.16 * n as f32 + 0.5;
        let rise = ease((t - ready) / 1.5)
            + 0.03 * (-(t - ready - 1.55).max(0.0) * 3.5).exp() * (7.0 * (t - ready - 1.55).max(0.0)).sin();
        let feet: Vec<V> = (0..n).map(|i| self.foot(b, i, t, l)).collect();
        let base =
            feet.iter().enumerate().map(|(i, f)| f.2 - self.sole.get(i).copied().unwrap_or(0.0)).sum::<f32>()
                / n as f32;
        let z = g0 + rise * (base.max(g0 - 0.05) - g0 + 0.15 * b.plan.h);
        let mut lean = V::default();
        for k in 0..self.steps {
            let t0 = self.first + k as f32 * self.beat;
            let u = (t - t0 + 0.18) / (self.air + 0.36);
            if u > 0.0 && u < 1.0 {
                let a = b.plan.arms[self.order(k, n)].a + self.yaw;
                lean += V(a.cos(), a.sin(), 0.0) * -(0.020 * (u * std::f32::consts::PI).sin().powi(2));
            }
        }
        let turn = turn_about(V(0.0, 0.0, 1.0), V::default(), self.yaw);
        let ll = lean.len();
        let tilt = if ll > 1e-5 {
            turn_about(V(-lean.1, lean.0, 0.0) * (1.0 / ll), V::default(), ll)
        } else {
            turn_about(V(1.0, 0.0, 0.0), V::default(), 0.0)
        };
        let mut up = mul(&tilt, &turn);
        let q = V(c.0 + lean.0 * b.plan.r, c.1 + lean.1 * b.plan.r, z);
        up.0[3] = q.0;
        up.0[7] = q.1;
        up.0[11] = q.2;
        let inv = up.inv();
        let mut miss = 0f32;
        let tips = (0..n)
            .map(|i| {
                let p = inv.pt(feet[i]);
                if out[i] >= 1.0 && rise > 0.99 {
                    miss = miss.max(b.bend(i, p).3.abs());
                }
                (p, out[i])
            })
            .collect();
        Now { up, tips, grip: 0.4, miss }
    }
}

pub fn soles(b: &Block, up: &M, tips: &[(V, f32)], grip: f32, l: &Land) -> Vec<f32> {
    let pose = b.pose(tips, grip);
    let mut low = vec![1e9f32; tips.len()];
    for (w, m) in &pose.parts {
        if let Part::Claw(i, _) = w {
            let q = mul(up, m);
            for p in b.mesh(Some(*w), 0.05 * b.plan.r).p {
                let p = q.pt(p);
                low[*i] = low[*i].min(p.2 - l.height(p.0, p.1, 0.08));
            }
        }
    }
    low.iter().map(|d| (-0.015 - d).clamp(-0.4, 0.4)).collect()
}
pub fn stand(
    s: &mut Scene,
    l: &Land,
    b: Block,
    at: V,
    yaw: f32,
    high: f32,
    hands: &[(usize, V)],
    cell: f32,
    dust: f32,
) -> f32 {
    let n = b.plan.arms.len();
    let mut up = turn_about(V(0.0, 0.0, 1.0), V::default(), yaw);
    let feet: Vec<V> = (0..n)
        .map(|i| {
            let a = b.plan.arms[i].a + yaw;
            let r = b.plan.r * (1.06 + 0.12 * ((i * 7 + 3) % 5) as f32 / 5.0);
            let (x, y) = (at.0 + a.cos() * r, at.1 + a.sin() * r);
            V(x, y, l.height(x, y, 0.08))
        })
        .collect();
    let base = feet.iter().map(|f| f.2).sum::<f32>() / n as f32;
    up.0[3] = at.0;
    up.0[7] = at.1;
    up.0[11] = base + high * b.plan.h;
    let inv = up.inv();
    let mut miss = 0f32;
    let mut raise = vec![0f32; n];
    let mut tips: Vec<(V, f32)> = vec![];
    for turn in 0..3 {
        tips = (0..n)
            .map(|i| {
                (
                    inv.pt(hands.iter().find(|h| h.0 == i).map_or(feet[i] + V(0.0, 0.0, raise[i]), |h| h.1)),
                    1.0,
                )
            })
            .collect();
        if turn < 2 {
            for (r, d) in raise.iter_mut().zip(soles(&b, &up, &tips, 0.5, l)) {
                *r += d;
            }
        }
    }
    for (i, t) in tips.iter().enumerate() {
        miss = miss.max(b.bend(i, t.0).3.abs());
    }
    let pose = b.pose(&tips, 0.5);
    dress(s, b, &pose, up, cell, dust);
    miss
}

#[cfg(test)]
mod tests {
    use super::*;
    fn body() -> Block {
        Block::new(Plan {
            seed: 5,
            r: 0.6,
            h: 0.7,
            shoulder: 0.64,
            hollow: 0.36,
            inner: 0.62,
            odd: 0.2,
            faces: 14,
            worn: 0.5,
            layer: 0.01,
            scars: 2,
            stone: 0,
            open: 1.0,
            age: 900.0,
            arms: (0..8).map(|i| Arm { a: i as f32 * 0.785, w: 0.2, s: 0.9 }).collect(),
        })
    }
    fn walk() -> Walk {
        Walk {
            at: V::default(),
            yaw: 0.3,
            go: V(1.0, 0.0, 0.0),
            stir: 1.0,
            first: 5.0,
            steps: 16,
            beat: 0.45,
            air: 0.4,
            gain: 0.032,
            sole: vec![],
        }
    }
    #[test]
    fn planted_feet_do_not_slide() {
        let (b, w, l) = (body(), walk(), Land { swell: (0.0, 30.0), bare: -9.0, ..Default::default() });
        let mut still = 0;
        for i in 0..8 {
            for k in 0..400 {
                let t = 4.9 + k as f32 * 0.02;
                let (p, q) = (w.foot(&b, i, t, &l), w.foot(&b, i, t + 0.02, &l));
                let air = (0..w.steps).any(|k| {
                    w.order(k, 8) == i && {
                        let t0 = w.first + k as f32 * w.beat;
                        t + 0.02 > t0 && t < t0 + w.air + 1e-3
                    }
                });
                if !air {
                    still += 1;
                    assert!((p - q).len() < 1e-6, "limb {i} at {t}: {:?} {:?}", p, q);
                }
            }
        }
        assert!(still > 1500);
    }
    #[test]
    fn joints_reach_every_foot() {
        let (b, w, l) = (body(), walk(), Land { swell: (0.0, 30.0), bare: -9.0, ..Default::default() });
        let mut worst = 0f32;
        for k in 0..200 {
            worst = worst.max(w.at(&b, 4.6 + k as f32 * 0.05, &l).miss);
        }
        assert!(worst < 0.02, "{worst} m short");
    }
    #[test]
    fn how_far_can_it_reach() {
        let b = body();
        let j = b.joints(0);
        let d = |a: (f32, f32), c: (f32, f32)| ((a.0 - c.0).powi(2) + (a.1 - c.1).powi(2)).sqrt();
        println!(
            "hip {:?} knee {:?} tip {:?} thigh {} shin {}",
            j[0],
            j[1],
            j[2],
            d(j[0], j[1]),
            d(j[1], j[2])
        );
        for u in [0.6f32, 0.8, 1.0, 1.2, 1.4] {
            println!(
                "out {u}: {:?}",
                (0..6)
                    .map(|k| {
                        let m = b.bend(0, V(u * 0.6, 0.0, -(k as f32) * 0.08 * 0.7));
                        format!("{:.3}", m.3)
                    })
                    .collect::<Vec<_>>()
            );
        }
    }
    #[test]
    fn claws_touch_the_ground() {
        let (b, l) = (body(), Land { swell: (0.0, 30.0), bare: -9.0, ..Default::default() });
        let w = walk().shod(&b, &l);
        let n = w.at(&b, w.first - 0.05, &l);
        let d = soles(&b, &n.up, &n.tips, n.grip, &l);
        assert!(d.iter().all(|x| x.abs() < 0.012), "{d:?}");
        assert!(n.miss < 0.03, "{}", n.miss);
    }
    #[test]
    fn asleep_it_is_a_closed_block() {
        let (b, w, l) = (body(), walk(), Land { swell: (0.0, 30.0), bare: -9.0, ..Default::default() });
        let n = w.at(&b, 0.5, &l);
        assert!(n.tips.iter().all(|t| t.1 == 0.0));
        assert!((n.up.0[11]).abs() < 1e-3);
    }
}
