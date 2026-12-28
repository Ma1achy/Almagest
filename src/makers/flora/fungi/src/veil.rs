fn veil(
    me: &mut Mesh,
    rec: &Rec,
    ma: Mats,
    cap: &Cap,
    sz: f32,
    f: f32,
    g: &mut Rng,
    relief: &dyn Fn(f32, f32) -> f32,
    age: f32,
    kl: f32,
) {
    let _ = (age, kl);
    let l = cap.l;
    if rec.warts.0 == 0 {
        return;
    }
    let n = (rec.warts.0 as f32 * g.r(0.8, 1.2)) as usize;
    let mut at: Vec<(f32, f32, f32)> = vec![];
    let mut tries = 0;
    while at.len() < n && tries < n * 40 {
        tries += 1;
        let u = g.u().powf(0.62) * 0.98;
        let a = g.r(-PI, PI);
        let (x, y) = (u * a.cos(), u * a.sin());
        let s = rec.warts.1
            * sz
            * mix(1.35, 1.0, smooth(0.10, 0.35, age))
            * (0.42 * g.g()).exp().clamp(0.35, 2.0)
            * mix(1.1, 0.45, u.powf(1.5));
        if at.iter().all(|(p, q, t)| {
            let d = ((p - x).powi(2) + (q - y).powi(2)).sqrt() * l;
            d > (t + s) * 0.80 * l / (rec.r * sz)
        }) {
            at.push((x, y, s))
        }
    }
    let own = g.n();
    for (wi, (x, y, s)) in at.into_iter().enumerate() {
        let mut g = Rng::new(own, wi as u64);
        if g.u() < 0.06 || cap.bite((x * x + y * y).sqrt(), y.atan2(x)) > 0.2 {
            continue;
        }
        let hh = rec.warts.2 * sz * g.r(0.45, 1.2) * (s / rec.warts.1 / sz).powf(0.6).min(1.3);
        let corners = 5 + (g.n() % 3) as usize;
        let ph = g.r(0.0, TAU);
        let k: Vec<f32> = (0..corners).map(|_| g.r(0.78, 1.18)).collect();
        let sq = g.r(0.65, 1.0);
        let sa = g.r(0.0, PI);
        let sd = g.r(0.0, 500.0);
        let (tx, ty) = (g.r(-0.25, 0.25), g.r(-0.25, 0.25));
        let np = ((TAU * s / (f * 0.7)) as usize).clamp(20, 120);
        let nr = ((s / (f * 0.6)) as usize).clamp(8, 40);
        let u0 = (x * x + y * y).sqrt();
        let k0 = cap.tab[((u0 * (N - 1) as f32) as usize).min(N - 1)][0];
        let squeeze = if u0 > 0.02 { (u0 * l / k0.max(1e-3)).clamp(1.0, 3.0) } else { 1.0 };
        let (rx, ry) = if u0 > 1e-4 { (x / u0, y / u0) } else { (1.0, 0.0) };
        let t0 = me.t.len();
        me.grid(nr + 6, np, false, true, ma.veil, |i, j| {
            let a = TAU * j as f32 / np as f32;
            let sect = (a + ph).rem_euclid(TAU) / TAU * corners as f32;
            let (c0, c1) = (sect.floor() as usize % corners, (sect.floor() as usize + 1) % corners);
            let fr = sect.fract();
            let rp = k[c0] * k[c1] / (k[c0] * fr + k[c1] * (1.0 - fr)).max(0.2)
                * (1.0 / ((fr - 0.5).abs() * 0.55 + 0.80)).recip().max(0.8);
            let edge = s
                * rp
                * (1.0 + 0.16 * noise(V(a.cos() * 3.0, a.sin() * 3.0, sd)) + 0.10 * noise(V(a.cos() * 9.0, a.sin() * 9.0, sd)));
            let top = i < nr;
            let q = if top { i as f32 / (nr - 1) as f32 } else { 1.0 - (i - nr) as f32 / 5.0 };
            let ov = if top { 1.0 } else { 0.90 };
            let rr = edge * q * ov;
            let (px, py) = (rr * (a - sa).cos(), rr * (a - sa).sin() * sq);
            let (px, py) = (px * sa.cos() - py * sa.sin(), px * sa.sin() + py * sa.cos());
            let rad = px * rx + py * ry;
            let tan = (-px * ry + py * rx) * squeeze;
            let (X, Y) = (x + (rad * rx - tan * ry) / l, y + (rad * ry + tan * rx) / l);
            let b = relief((X * X + Y * Y).sqrt().min(1.0), Y.atan2(X));
            let z = if top {
                let d = ((q * a.cos() - tx).powi(2) + (q * a.sin() - ty).powi(2)).sqrt();
                let peak = (1.0 - d / 1.25).max(0.0);
                let step = peak + 0.10 * ((peak * 5.0 + 0.8 * noise(V(px * 0.5, py * 0.5, sd))) * TAU).sin() / TAU * 1.6;
                let crumb = 0.20 * fbm(V(px, py, sd) * 1.1, 4) + 0.16 * noise(V(px, py, sd) * 3.5);
                hh * ((0.32 + 0.80 * step + crumb) * smooth(1.0, 0.90, q).max(0.16)) + 0.05
            } else {
                0.05 + 0.14 * hh * q * noise(V(a.cos() * 2.0, a.sin() * 2.0, sd)).max(-0.3) - 0.35 * (1.0 - q).min(0.5)
            };
            let r2 = (X * X + Y * Y).sqrt();
            let p = cap.flat(X * (1.0f32).min(0.995 / r2.max(1e-6)), Y * (1.0f32).min(0.995 / r2.max(1e-6)), b + z);
            let tone = 0.04 + 0.16 * sat(0.5 + fbm(V(px, py, sd) * 0.7, 3) * 1.4) * (1.0 - 0.6 * q);
            (p, [0.0, tone * 0.5 * rec.dirt, tone + 0.05 * (1.0 - z / hh.max(0.1)).max(0.0), 0.0])
        });
        me.outward(t0)
    }
}
fn hairs(
    me: &mut Mesh,
    ma: Mats,
    cap: &Cap,
    rec: &Rec,
    g: &mut Rng,
    sz: f32,
    relief: &dyn Fn(f32, f32) -> f32,
    zon: &dyn Fn(f32, f32) -> [f32; 3],
) {
    let l = cap.l;
    let n = ((l * l * 5.0) as usize).min(60_000);
    for _ in 0..n {
        let u = g.u().sqrt() * 0.93;
        let phi = g.r(-0.30, PI + 0.30);
        let z = zon(u, phi);
        if g.u() > 0.15 + 0.85 * z[2] {
            continue;
        }
        let z = z[0];
        let b = relief(u, phi);
        let c = cap.p(u, phi, b - 0.03);
        let nn = (cap.p(u, phi, b + 1.0) - c).unit();
        let out = (cap.p(u + 0.01, phi, b) - cap.p(u, phi, b)).unit();
        let len = rec.fuzz * sz * g.r(0.5, 1.4);
        let d = (nn * 0.6 + out * g.r(0.4, 1.1) + V(g.g(), g.g(), g.g()) * 0.25).unit();
        let w = 0.022;
        let s = nn.cross(d).unit();
        let o = me.v.len() as u32;
        let a = [0.15 + 0.8 * g.u() * z, 0.0, 0.15, 0.0];
        let q = d.cross(s);
        for (t, k) in [(0.0, 1.0), (1.0, 0.25)] {
            for m in 0..3 {
                let an = TAU * m as f32 / 3.0;
                me.v.push(Vert {
                    p: c + d * (len * t) + UP * (-0.12 * len * t * t) + (s * an.cos() + q * an.sin()) * (w * k),
                    n: V::default(),
                    a,
                })
            }
        }
        for m in 0..3u32 {
            let k = (m + 1) % 3;
            me.t.push([o + m, o + k, o + 3 + k]);
            me.t.push([o + m, o + 3 + k, o + 3 + m]);
            me.m.push(ma.veil);
            me.m.push(ma.veil)
        }
        me.t.push([o + 3, o + 4, o + 5]);
        me.m.push(ma.veil);
        me.t.push([o, o + 2, o + 1]);
        me.m.push(ma.veil)
    }
}
