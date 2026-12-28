#[derive(Clone, Copy, PartialEq)]
pub enum Leaf {
    Birch,
    Beech,
    Oak,
}
pub fn leaf(kind: Leaf, g: &mut Rng, nv: usize, mat: u16) -> Mesh {
    let (long, wide, side) = match kind {
        Leaf::Birch => (g.r(34.0, 58.0), 0.38, 6.0),
        Leaf::Beech => (g.r(50.0, 88.0), 0.31, 8.0),
        Leaf::Oak => (g.r(65.0, 115.0), 0.30, 6.0),
    };
    let sd = g.r(0.0, 900.0);
    let nu = (nv as f32 * 0.62) as usize | 1;
    let mut m = Mesh::default();
    let half = move |v: f32| -> f32 {
        let v = v.clamp(0.0, 1.0);
        let b = match kind {
            Leaf::Birch => (v / 0.30).min(1.0).powf(0.55) * (1.0 - ((v - 0.30) / 0.70).max(0.0)).powf(0.95) * 1.06,
            Leaf::Beech => (PI * v.powf(0.82)).sin().max(0.0).powf(0.72),
            Leaf::Oak => (0.10 + 1.25 * (PI * v.powf(1.45)).sin().max(0.0).powf(0.8)) * (1.0 - v.powi(9)),
        };
        b * wide * long
    };
    let edge = move |v: f32, s: f32| -> f32 {
        let h = half(v);
        match kind {
            Leaf::Birch => {
                let q = (v * 22.0 + s * 0.3).fract();
                let big = (v * 7.0).fract();
                h * (1.0 - 0.10 * q - 0.10 * big)
            }
            Leaf::Beech => h * (1.0 + 0.035 * (v * side * TAU).sin()),
            Leaf::Oak => {
                let q = v * 4.6 + 0.12 * s + 0.35 * noise(V(v * 2.0, s, sd));
                h * (0.62 + 0.42 * (0.5 - 0.5 * (q * TAU).cos()).powf(0.7))
            }
        }
    };
    let (cc, cl, tw) = (g.r(-1.3, 1.6) + 0.3, g.r(-0.7, 1.4), g.r(-0.6, 0.6));
    let (wa, col) = (g.r(1.0, 3.2), g.r(0.0, 1.0));
    let dark = g.u().powi(2);
    let yell = if g.u() < 0.35 { g.r(0.3, 0.9) } else { 0.05 };
    let rots = g.r(0.0, 1.0);
    let holes = if g.u() < 0.45 { g.r(0.30, 0.6) } else { 2.0 };
    let mut gone = vec![];
    m.grid(nv, nu, false, false, mat, |i, j| {
        let v = i as f32 / (nv - 1) as f32;
        let u = j as f32 / (nu - 1) as f32 * 2.0 - 1.0;
        let s = u.signum();
        let w = edge(v, s);
        let (x, y) = (u * w, (v - 0.5) * long);
        let a = u.abs();
        let q = (v - 0.36 * a * (w / long) * 1.6 + if s > 0.0 { 0.03 } else { 0.0 }) * side * 1.25;
        let fr = q.fract();
        let vein = (1.0 - (fr - 0.5).abs() * 2.0).max(0.0);
        let on = smooth(0.10, 0.0, vein) * smooth(1.0, 0.75, a);
        let mid = smooth(1.2, 0.2, x.abs());
        let net = noise(V(x * 0.9, y * 0.9, sd));
        let mut z = 0.55 * (vein * (1.0 - vein) * 2.0) * (1.0 - a * 0.3) - 0.5 * mid
            + 0.10 * net
            + wa * (noise(V(x * 0.05, y * 0.05, sd)) * 2.0 + a * a * 1.5 * noise(V(y * 0.09, s * 3.0, sd)));
        let k = cc / long;
        let (sx, cx) = ((x * k * 1.6).sin(), (x * k * 1.6).cos());
        let kk = k * 1.6;
        let xx = if kk.abs() > 1e-5 { sx / kk } else { x };
        z += if kk.abs() > 1e-5 { (1.0 - cx) / kk } else { 0.0 };
        let kl = cl / long;
        let (sy, cy) = ((y * kl).sin(), (y * kl).cos());
        let yy = if kl.abs() > 1e-5 { sy / kl } else { y };
        z += if kl.abs() > 1e-5 { (1.0 - cy) / kl } else { 0.0 };
        z += tw * xx * yy / long;
        let blot = fbm(V(x * 0.06, y * 0.06, sd + 50.0), 4);
        let spot = smooth(0.32, 0.45, noise(V(x * 0.42, y * 0.42, sd)) * 0.7 + 0.5 * blot);
        gone.push(fbm(V(x * 0.10, y * 0.10, sd + 9.0), 3) + 0.06 * net > holes && mid < 0.1 && on < 0.5);
        (
            V(xx, yy, z),
            [
                (0.35 + 0.8 * dark + 0.35 * col + 0.9 * blot) * (1.0 - 0.45 * on.max(mid)) + 0.25 * smooth(0.7, 1.0, a),
                0.35 * rots * smooth(-0.1, 0.4, blot) + 0.9 * spot * rots + 0.10 * dark,
                yell * (1.0 - 0.6 * blot),
                0.0,
            ],
        )
    });
    let keep: Vec<bool> = m.t.iter().map(|t| !t.iter().any(|i| gone[*i as usize])).collect();
    let mut k = 0;
    m.t.retain(|_| {
        k += 1;
        keep[k - 1]
    });
    m.m.truncate(m.t.len());
    let st = long * g.r(0.18, 0.32);
    let b = g.r(-0.3, 0.3);
    let y0 = -0.5 * long;
    let kl = cl / long;
    let z0 = 0.5 * kl * y0 * y0;
    tube(
        &mut m,
        9,
        6,
        mat,
        |t| V(b * st * t * t, y0 * 0.97 - st * t + 1.5, z0 - 0.4 + st * t * t * 0.25 - kl * y0.abs() * st * t * -0.4),
        |t, _| 0.45 + 0.3 * t,
        |_, _, _| [1.3, 0.2, 0.0, 0.0],
    );
    m
}
