use super::*;

pub fn shell(h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let gape = r(q, 0.05, 0.22);
    let long = r(q, 0.42, 0.62);
    let n = if e < 0.02 { 12 } else { 5 };
    for s in [-1.0f32, 1.0] {
        m.sheet(n, n + 2, h.stem, false, &|u, v| {
            let a = (v - 0.5) * PI;
            let w = long * (PI * (0.04 + 0.92 * u).powf(0.8)).sin().max(0.0).powf(0.6);
            let d = 0.20
                * (PI * u.powf(0.7)).sin()
                * a.cos().max(0.0).powf(0.7)
                * (1.0 + 0.05 * (u * 40.0).sin());
            ([s * (d + gape * u * 0.5), 0.5 * w * a.sin(), u], 0.0, 0.0)
        });
    }
    m
}
pub fn lampstalk(h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let p = wander(
        [0.0, 0.0, -0.03],
        [0.1 * q.n() as f32, 0.1 * q.n() as f32, 1.0],
        1.0,
        9,
        [0.0, 0.0, 0.9],
        0.35,
        q,
    );
    m.tube(
        &p,
        &|u| 0.05 * (1.0 - 0.62 * u) + 0.05 * (-(u * 9.0)).exp(),
        sides(0.05, e, 9),
        h.stem,
        1.0,
        0.0,
        &|_, _| 1.0,
    );
    let n = 5 + (q.u() * 7.0) as usize;
    let l = r(q, 0.10, 0.30);
    let t = p[8];
    for i in 0..n {
        let a = TAU * i as f32 / n as f32;
        blade(&mut m, t, [a.cos(), a.sin(), 0.7], [0.0; 3], l, l * 0.35, 0.1, -0.4, h.blade, e, q);
    }
    m
}
