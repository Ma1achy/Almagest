use super::{grow::*, life::*, mesh::*, plan::Sea, seas::Make};
use crate::core::*;
use planet_water::noise::{grad2, hash, unit as frac, Rand};
use std::f32::consts::{PI, TAU};
#[derive(Clone, Copy, Debug)]
pub struct Float {
    pub size: f32,
    pub sail: f32,
    pub set: f32,
    pub cells: u32,
    pub pads: u32,
    pub hang: f32,
    pub edge: f32,
}
impl Float {
    pub fn of(s: &Sea, kind: u32) -> Float {
        let f = |k: i32| frac(hash(kind as i32, k, 31, s.seed));
        let wind = f(1) < 0.62;
        Float {
            size: 0.16 + 0.60 * f(2).powi(2),
            sail: if wind { 0.35 + 0.85 * f(3) } else { 0.0 },
            set: 0.7 * if f(4) < 0.5 { 1.0 } else { -1.0 },
            cells: 5 + (12.0 * f(5)) as u32,
            pads: if wind { 0 } else { 5 + (9.0 * f(6)) as u32 },
            hang: 0.5 + 2.2 * f(7),
            edge: f(8),
        }
    }
}
pub fn afloat(k: &Float, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let sd = (q.u() * 1e6) as u32;
    let fine = e < 0.012;
    if k.pads == 0 {
        let n = k.cells;
        m.sheet(if fine { 40 } else { 12 }, if fine { 26 } else { 8 }, h.stem, true, &|u, v| {
            let a = v * TAU;
            let w = (PI * (0.03 + 0.94 * u)).sin().max(0.0).powf(0.55);
            let seg = 1.0 - 0.10 * (u * n as f32 * PI).cos().powi(8);
            let r = 0.17 * w * seg;
            ([u - 0.5, 1.25 * r * a.cos(), 0.62 * r * a.sin() + 0.035], 0.35, 0.0)
        });
    } else {
        for i in 0..k.pads {
            let a = TAU * i as f32 / k.pads as f32 + r(q, -0.2, 0.2);
            let l = r(q, 0.32, 0.55);
            let (c, s) = (a.cos(), a.sin());
            let w = r(q, 0.55, 0.9);
            let cup = r(q, 0.04, 0.22);
            for low in [false, true] {
                m.sheet(
                    if fine { 14 } else { 5 },
                    if fine { 15 } else { 6 },
                    if low { h.bulb } else { h.blade },
                    false,
                    &|u, v| {
                        let y = 2.0 * v - 1.0;
                        let wd = l
                            * 0.5
                            * w
                            * (PI * (0.06 + 0.90 * u)).sin().max(0.0).powf(0.55)
                            * (1.0 + 0.05 * (u * 19.0 + i as f32).sin());
                        let rib = 0.006 * (y * 12.0).cos() * (1.0 - u);
                        let z = 0.02 + cup * l * (u * u * 0.8 + 0.9 * y * y * u) + rib
                            - if low { 0.030 * (1.0 - u * u) * (1.0 - y * y) } else { 0.0 };
                        ([c * l * u - s * wd * y, s * l * u + c * wd * y, z], 0.85, 0.0)
                    },
                );
            }
        }
        for _ in 0..k.cells {
            let a = r(q, 0.0, TAU);
            let d = r(q, 0.0, 0.10);
            let b = r(q, 0.022, 0.05);
            m.ball([d * a.cos(), d * a.sin(), 0.01], [b, b, 0.8 * b], sides(b, e, 14), h.stem, 0.5);
        }
    }
    if k.sail > 0.0 {
        let (c, s) = (k.set.cos(), k.set.sin());
        let (nu, nv) = if fine { (44, 22) } else { (12, 7) };
        m.sheet(nu, nv, h.blade, false, &|u, v| {
            let x = 2.0 * u - 1.0;
            let top = k.sail
                * (1.0 - x.abs().powf(2.2)).max(0.0).powf(0.7)
                * (1.0 + 0.10 * k.edge * (u * 37.0).sin() + 0.06 * grad2(u * 7.0, 1.0, sd));
            let z = top * v;
            let belly = 0.10 * k.sail * (PI * v * 0.8).sin() * (1.0 - x * x);
            let pleat = 0.010 * (u * 60.0).sin() * (1.0 - v) + 0.03 * k.edge * v * v * (u * 21.0).sin();
            let along = 0.45 * x * (1.0 - 0.12 * v);
            let off = belly + pleat;
            ([c * along - s * off, s * along + c * off, 0.10 + z], 0.75 * smooth(0.05, 0.35, v), 0.0)
        });
    }
    let n = if fine { 26 } else { 10 };
    for i in 0..n {
        let a = TAU * i as f32 / n as f32;
        let o = [0.36 * a.cos() * r(q, 0.4, 1.0), 0.13 * a.sin(), -0.03];
        let l = k.hang * r(q, 0.25, 1.0);
        let p = wander(o, [0.0, 0.0, -1.0], l, 14, [0.15, 0.05, -0.6], 1.1, q);
        m.tube(&p, &|u| 0.0075 * (1.2 - u), sides(0.007, e, 5), h.tip, 1.0, 0.4, &|u, _| {
            1.0 + 0.5 * (u * 44.0).sin().powi(3)
        });
    }
    m
}
impl Make<'_> {
    pub(super) fn floaters(&mut self, sea: &Sea, reach: f32, h: &[Parts]) {
        let sd = sea.seed;
        let kinds: Vec<Float> = (0..3).map(|k| Float::of(sea, k)).collect();
        if std::env::var("WHO").is_ok() {
            println!("afloat: {kinds:?}");
        }
        let t = self.gone;
        self.sow(
            reach,
            0.62,
            171,
            &|x, y| {
                let row = (grad2((x * 0.35 + y * 0.94) / 3.2, (x * 0.94 - y * 0.35) / 40.0, sd) - 0.02)
                    .max(0.0)
                    * 3.2;
                row + 0.05
            },
            &mut |s, x, y, q| {
                let k = {
                    let z = grad2(x / 14.0, y / 14.0, sd ^ 5);
                    if z < -0.08 {
                        0
                    } else if z < 0.12 {
                        1
                    } else {
                        2
                    }
                };
                let k = if q.u() < 0.15 { (q.u() * 3.0) as usize } else { k };
                let f = kinds[k];
                let size = f.size * r(q, 0.45, 1.25);
                let p0 = [x + 0.05 * t, y + 0.02 * t, 0.0];
                if !s.clear_of_eye(p0, 0.9 + 1.2 * size) {
                    return;
                }
                let mut rd = s.s.waves.reader();
                let g = |x: f32, y: f32, rd: &mut _| s.s.waves.height(rd, x, y, 0.3 * size);
                let d = 0.4 * size;
                let (z, zx, zy) =
                    (g(p0[0], p0[1], &mut rd), g(p0[0] + d, p0[1], &mut rd), g(p0[0], p0[1] + d, &mut rd));
                let up = unit([-(zx - z) / d, -(zy - z) / d, 1.0]);
                let var = (q.u() * 6.0) as u32;
                let part = h[k % h.len()];
                let m = s.shape(690 + k as u32, var, p0, size, &|e, q| afloat(&f, part, e, q));
                let turn = 0.6 * q.n() as f32 + 0.9;
                s.life.put(
                    m,
                    Place::along([p0[0], p0[1], z], [turn.cos(), turn.sin(), 0.0], up, size),
                    var + (x * 31.0) as u32,
                );
            },
        );
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn floats_are_sound_and_stand_on_the_line() {
        for i in 0..12 {
            let f = |k: i32| frac(hash(i, k, 31, 4));
            let k = Float {
                size: 0.3,
                sail: if i % 2 == 0 { 0.8 } else { 0.0 },
                set: 0.7,
                cells: 7,
                pads: if i % 2 == 0 { 0 } else { 7 },
                hang: 0.5 + f(1),
                edge: f(2),
            };
            let m = afloat(&k, Parts::default(), 0.008, &mut Rand(i as u64));
            assert!(m.p.iter().all(|p| p.iter().all(|x| x.is_finite() && x.abs() < 5.0)));
            let hi = m.p.iter().fold(-9f32, |a, p| a.max(p[2]));
            let lo = m.p.iter().fold(9f32, |a, p| a.min(p[2]));
            assert!(hi > 0.04 && lo < -0.1, "{lo} {hi}");
        }
    }
}
