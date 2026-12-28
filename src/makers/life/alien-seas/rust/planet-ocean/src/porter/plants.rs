use crate::{
    alien::{grow::*, mesh::*},
    core::*,
};
use planet_water::noise::{grad2, grad3, Rand};
use std::f32::consts::{PI, TAU};
pub fn stormkite(line: f32, belly: f32, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let s = (q.u() * 1e6) as u32;
    let n = if e < 0.02 { 34 } else { 12 };
    let sail = |u: f32, v: f32| {
        let y = (v - 0.5) * 2.0;
        let w = 0.30 * (PI * (0.04 + 0.94 * u).powf(0.62)).sin().max(0.0).powf(0.8);
        let deep = belly * 0.34 * (1.0 - y * y) * (PI * u).sin().max(0.0).powf(0.7);
        let flap = 0.018 * grad2(u * 7.0, y * 3.0, s) * 2.0 + 0.012 * (u * 30.0).sin() * y.abs().powi(3);
        [0.55 * u * u + deep + flap, y * w, 0.10 + u * (1.0 - 0.06 * y * y)]
    };
    m.sheet(n, n, h.blade, false, &|u, v| (sail(u, v), 1.0, 0.0));
    for v in [0.0f32, 1.0, 0.5, 0.26, 0.74] {
        let edge = v == 0.0 || v == 1.0;
        let p: Vec<V3> = (0..=20).map(|i| sail(i as f32 / 20.0, v)).collect();
        m.tube(
            &p,
            &|u| if edge { 0.030 * (1.0 - 0.6 * u) } else { 0.013 * (1.0 - 0.7 * u) },
            sides(0.03, e, 10),
            if edge { h.bulb } else { h.stem },
            1.0,
            0.2,
            &|u, _| 1.0 + if edge { 0.25 * (u * 40.0).sin().max(0.0) } else { 0.0 },
        );
    }
    for i in 0..7 {
        let a = TAU * i as f32 / 7.0;
        let l = 0.17;
        m.ball([l * a.cos(), l * a.sin(), 0.0], [0.085, 0.085, 0.075], 12, h.bulb, 0.4);
        m.round(&[[0.0, 0.0, 0.08], [l * a.cos(), l * a.sin(), 0.02]], 0.022, 0.03, 6, h.stem);
    }
    m.round(&[[0.0, 0.0, -0.05], [0.0, 0.0, 0.14]], 0.03, 0.03, 8, h.stem);
    let path = wander([0.0, 0.0, -0.05], [-0.25, 0.0, -1.0], line, 40, [-0.10, 0.0, -0.6], 0.15, q);
    m.round(&path, 0.012, 0.008, 6, h.stem);
    let end = *path.last().expect("the path starts at its base");
    let d = unit(add(end, path[path.len() - 3], -1.0));
    m.lathe(end, d, 10, 26, h.tip, 0.8, &|u, a| {
        (0.75 * (u * 1.5).sin() * (1.0 + 0.10 * (a * 8.0).cos()), 1.1 * u)
    });
    m
}
pub fn tile(h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let s = (q.u() * 1e6) as u32;
    let n = if e < 0.02 { 72 } else { 24 };
    m.sheet(if e < 0.02 { 14 } else { 5 }, n, h.blade, true, &|u, v| {
        let a = v * TAU;
        let hex = 1.0 - 0.09 * u * (0.5 + 0.5 * (a * 6.0).cos());
        let r = u * hex;
        (
            [
                r * a.cos(),
                r * a.sin(),
                0.035
                    + 0.10 * smooth(0.90, 1.0, u)
                    + 0.02 * grad3(r * a.cos() * 3.0, r * a.sin() * 3.0, 0.0, s)
                    + 0.012 * (a * 24.0).cos().abs() * u,
            ],
            0.55,
            0.0,
        )
    });
    m.lathe([0.0, 0.0, 0.03], [0.0, 0.0, -1.0], 6, 24, h.stem, 0.0, &|u, a| {
        (0.9 * (1.0 - u * 0.8) * (1.0 + 0.05 * (a * 24.0).cos()), 0.16 * u)
    });
    for i in 0..14 {
        let a = TAU * i as f32 / 14.0;
        let o = [0.55 * a.cos(), 0.55 * a.sin(), -0.1];
        let p = wander(o, [0.0, 0.0, -1.0], r(q, 0.8, 2.6), 10, [0.15, 0.0, -0.3], 0.6, q);
        m.round(&p, 0.014, 0.004, 4, h.stem);
    }
    m
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sound() {
        let h = Parts::default();
        for e in [0.005, 0.05] {
            for m in [stormkite(20.0, 1.0, h, e, &mut Rand(1)), tile(h, e, &mut Rand(2))] {
                assert!(m.p.iter().all(|p| p.iter().all(|x| x.is_finite() && x.abs() < 40.0)));
            }
        }
    }
}
