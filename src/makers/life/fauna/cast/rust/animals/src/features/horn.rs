pub fn horn(pl: &Plan, hm: &M, side: usize, mt: &Mats, g: &mut Geo, seed: u64) {
    let sg = if side == 0 { 1.0 } else { -1.0 };
    let mut r = Dice(seed + 5);
    let H = pl.b.horn;
    let P = |u: f32, y: f32, v: f32| {
        pl.head_at(0.052, 0.021 * sg, 0.050) + (pl.head_at(u, y * sg, v) - pl.head_at(0.0, 0.0, 0.0)) * (H / pl.head)
    };
    let mut limb = |pts: &[V], r0: f32, r1: f32, rough: f32, col: V| {
        let n = 40;
        let m = 14;
        let base = g.p.len() as u32;
        let k = pts.len() - 1;
        let at = |t: f32| {
            let x = t * k as f32;
            let i = (x as usize).min(k - 1);
            let f = x - i as f32;
            let q = |j: i32| pts[j.max(0).min(k as i32) as usize];
            let (a, b, c, d) = (q(i as i32 - 1), q(i as i32), q(i as i32 + 1), q(i as i32 + 2));
            (b * 2.0 + (c - a) * f + (a * 2.0 - b * 5.0 + c * 4.0 - d) * (f * f) + (b * 3.0 - a - c * 3.0 + d) * (f * f * f))
                * 0.5
        };
        let mut x = basis((at(0.05) - at(0.0)).unit()).0;
        for i in 0..=n {
            let t = i as f32 / n as f32;
            let d = (at((t + 0.02).min(1.0)) - at((t - 0.02).max(0.0))).unit();
            x = (x - d * x.dot(d)).unit();
            let y = d.cross(x);
            for j in 0..m {
                let a = 6.2831853 * j as f32 / m as f32;
                let w = x * a.cos() + y * a.sin();
                let ring = if rough > 0.5 {
                    0.07 * (t * 95.0).sin() * (1.0 - t)
                } else {
                    0.10 * noise(V(a.cos() * 2.0, a.sin() * 2.0, t * 14.0)) * (1.0 - t)
                };
                let rr = (r0 + (r1 - r0) * t.powf(0.8)) * (1.0 + ring) * if i == n { 0.2 } else { 1.0 };
                let c = mix(col, V(0.50, 0.44, 0.34), if rough > 0.5 { 0.0 } else { smooth(0.75, 1.0, t) * 0.7 })
                    * (0.85 + 0.3 * (ring * 6.0).max(-0.8).min(0.8));
                g.vert(hm.pt(at(t) + w * rr), hm.dir(w), [0.0; 2], c);
            }
        }
        for i in 0..n as u32 {
            for j in 0..m as u32 {
                let (a, b) = (base + i * m as u32 + j, base + i * m as u32 + (j + 1) % m as u32);
                g.tri(a, b, b + m as u32, mt.skin);
                g.tri(a, b + m as u32, a + m as u32, mt.skin);
            }
        }
    };
    if pl.b.horn_kind == 1 {
        limb(
            &[P(0.0, 0.0, 0.0), P(-0.10, 0.10, 0.22), P(-0.32, 0.20, 0.42), P(-0.60, 0.22, 0.62), P(-0.78, 0.10, 0.92)],
            0.055 * H,
            0.008 * H,
            1.0,
            V(0.055, 0.045, 0.038),
        );
        return;
    }
    let bone = V(0.24, 0.175, 0.115);
    let mut w = || 0.06 * (r.u() - 0.5);
    let beam = [
        P(0.0, 0.0, 0.0),
        P(-0.10 + w(), 0.16, 0.22),
        P(-0.26, 0.36 + w(), 0.48),
        P(-0.18, 0.46, 0.76 + w()),
        P(0.02 + w(), 0.36, 1.0),
    ];
    limb(&beam, 0.034 * H, 0.010 * H, 0.0, bone);
    let tine = |a: V, b: V, c: V| [a, b, c];
    let t1 = tine(mix(beam[0], beam[1], 0.25), P(0.12, 0.10 + w(), 0.14), P(0.22 + w(), 0.09, 0.34));
    let t2 = tine(mix(beam[1], beam[2], 0.9), P(-0.10, 0.42, 0.60 + w()), P(0.05 + w(), 0.44, 0.72));
    let t3 = tine(beam[3], P(-0.24, 0.52 + w(), 0.90), P(-0.26, 0.50, 1.06 + w()));
    for t in [t1, t2, t3] {
        limb(&t, 0.021 * H, 0.004 * H, 0.0, bone);
    }
}
