use crate::{globe::*, grid::*, math::*, terrain_noise::hash, plates::*};
pub enum Feature {
    Plain,
    Folds,
}
pub fn find(g: &Globe, what: Feature) -> D3 {
    let s = &g.s;
    let n = g.n;
    let w = &g.w;
    let rough = |i: usize| {
        let mut a = (9e9f32, -9e9f32);
        for q in g.net.nb[i] {
            if q != u32::MAX {
                let h = w.h[q as usize];
                a = (a.0.min(h), a.1.max(h))
            }
        }
        a.1 - a.0
    };
    let score = |i: usize| -> f32 {
        let d = g.dir[i];
        let h = w.h[i];
        let lat = d[2].abs();
        let r = |a: &Vec<f32>| s.rd(a, d);
        let rain = runoff(&s.rc, d);
        let a = w.a[i];
        let j = (hash(i as i32, 1, 1, 3) & 1023) as f32 * 1e-3;
        match what {
            Feature::Folds => {
                let x = r(&s.fold);
                if [0.0f32, 0.8, 1.6, 2.4, 3.1, 3.9, 4.7, 5.5].iter().any(|a| {
                    let e = east(d);
                    let k = 0.014;
                    w.h[cell_of(
                        n,
                        unit(mad(
                            mad(d, e, k * cos(*a as f64) as f32),
                            cross(d, e),
                            k * sin(*a as f64) as f32,
                        )),
                    )] <= 0.0
                }) {
                    return -9.0;
                }
                if h < 200.0 || h > 2500.0 || lat > 0.75 || !(-1.2e5..6e4).contains(&x) {
                    return -9.0;
                }
                (33.0 - a).min(0.0) * -0.10
                    + 2.0 * smooth(0.45, 0.1, rain)
                    + r(&s.cover) * 3e-4
                    + rough(i) * 6e-4
                    - r(&s.bared) * 2e-4
            }
            Feature::Plain => {
                if lat > 0.6 || w.laid.lava[i] < 1e8 {
                    return -9.0;
                }
                -rough(i) * 1e-3 + j * 0.3 + s.rd(&s.fresh, d) * 2.0
            }
        }
    };
    let mut b = (-1e9, 0);
    for i in 0..g.dir.len() {
        let v = score(i);
        if v > b.0 {
            b = (v, i)
        }
    }
    d3(g.dir[b.1])
}
