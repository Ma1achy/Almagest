fn spores(
    me: &mut Mesh,
    rec: &Rec,
    ma: Mats,
    cap: &Cap,
    sr: f32,
    f: f32,
    sd: f32,
    g: &mut Rng,
    h: f32,
    ax: &(dyn Fn(f32) -> V + Sync),
    age: f32,
    girth: &(dyn Fn(f32) -> f32 + Sync),
) {
    let l = cap.l;
    let old = cap.old;
    match rec.under {
        Under::Gills { full, gap, thick, deep, down, free } => {
            let n = full;
            let own = g.n();
            let rr = 0.92 * rec.r;
            let tiers = ((TAU * rr / (gap * n as f32)).log2().ceil() as i32).clamp(0, 5);
            let u_in = ((if down > 0.0 { girth(1.0) * 0.97 } else { sr * 0.86 } + free) / l).min(0.8);
            let mut list: Vec<(f32, f32, i32, usize)> = vec![];
            let a0 = g.r(0.0, 1.0);
            let tot = n << tiers;
            for i in 0..tot {
                let mut g = Rng::new(own, i as u64);
                let low = (i as u32 | 1 << tiers).trailing_zeros() as i32;
                let tier = tiers - low;
                let phi = TAU * (i as f32 + a0 + 0.22 * g.g().clamp(-1.6, 1.6)) / tot as f32;
                let start = if tier <= 0 {
                    u_in
                } else {
                    let w = 1.55 * gap;
                    let need = (n << (tier - 1)) as f32 * w / TAU;
                    let u = (need / rec.r).min(1.0);
                    (u * g.r(0.80, 1.16)).max(u_in + 0.05)
                };
                if start < 0.95 {
                    list.push((phi, start, tier.max(0), i as usize))
                }
            }
            let young = smooth(0.0, 0.45, age);
            let deep = deep * (0.35 + 0.65 * young) * (l / rec.r);
            let nd = 6usize;
            for (phi, s, tier, gi) in list.iter() {
                let gi = *gi;
                let mut g = Rng::new(own, 7777 + gi as u64);
                let (phi, s) = (*phi, *s);
                let len = (1.0 - s) * l;
                let nr = ((len / (f * 1.6)) as usize).clamp(8, 220);
                let sdg = gi as f32 * 3.7 + sd;
                let dd =
                    deep * if *tier > 1 {
                        0.62
                    } else if *tier == 1 {
                        0.85
                    } else {
                        1.0
                    } * g.r(0.93, 1.07);
                let th = thick * g.r(0.85, 1.15) * (l / rec.r).sqrt();
                let nv = nd * 2 + 1;
                let t0 = me.t.len();
                let brown = g.u();
                let decur = if *tier == 0 && down > 0.0 { down } else { 0.0 };
                let extra = if decur > 0.0 { ((decur / (f * 2.0)) as usize).clamp(4, 60) } else { 0 };
                let o0 = me.grid(nr + extra, nv + 1, false, true, ma.gill, |i, j| {
                    let (u, on) = if i < extra {
                        (s, 1.0 - i as f32 / extra as f32)
                    } else {
                        (s + (1.0 - s) * (i - extra) as f32 / (nr - 1) as f32, 0.0)
                    };
                    let k = (u - s) / (1.0 - s);
                    let foot = if *tier > 0 {
                        smooth(0.0, 0.10 + 0.8 / len.max(1.0), k)
                    } else if free > 0.0 {
                        smooth(-0.02, 0.16, k).powf(0.7)
                    } else {
                        1.0
                    };
                    let dep = dd
                        * foot
                        * (1.0 - u.powi(5)).max(0.0).sqrt()
                        * (0.55 + 0.45 * smooth(0.0, 0.5, 1.0 - u))
                        * (1.0 - on).powf(0.8)
                        + 0.02;
                    let q = if j <= nd { j as f32 / nd as f32 } else { (nv - j) as f32 / nd as f32 };
                    let side = if j <= nd { 1.0 } else { -1.0 };
                    let t = 0.5
                        * th
                        * mix(1.0, 0.45, q)
                        * if j == nd || j == nd + 1 { 0.75 } else { 1.0 }
                        * smooth(1.02, 0.96, u).max(0.25)
                        * (1.0 + 0.15 * noise(V(u * l * 0.6, q * 3.0, sdg)));
                    let edge = q * q * (0.07 * noise(V(u * l * 2.1, sdg, 0.0)) + 0.10 * noise(V(u * l * 0.7, sdg, 4.0)));
                    let y = q * dep + edge;
                    let sway = q
                        * (0.22 * noise(V(u * l * 0.22, phi * 8.0, 2.0)) + 0.30 * noise(V(u * l * 0.09, phi * 3.0, sd)))
                        * dep.min(4.0)
                        * (0.4 + old)
                        + 0.10 * noise(V(u * l * 0.5, sdg, 7.0));
                    let root = -cap.thick(u) + 0.35 * cap.thick(u).min(2.0) * (1.0 - q);
                    let rad = cap.tab[((u * (N - 1) as f32) as usize).min(N - 1)][0].max(0.8);
                    let p = cap.p(u, phi + (side * t + sway) / rad, root - y);
                    let p = if on > 0.0 {
                        let t = (1.0 - on * decur / h).max(0.0);
                        let a = phi + (side * th * 0.5 * mix(1.0, 0.5, q) + sway) / girth(t).max(0.8);
                        let d = cap.m.d(V(a.cos(), a.sin(), 0.0));
                        ax(t) + d * (girth(t) * 0.96 + y * (1.0 - on).powf(0.6))
                    } else {
                        p
                    };
                    let a = [
                        0.02 + 0.05 * brown + 0.05 * q + if down > 10.0 { rec.skin[0] * 0.55 } else { 0.0 },
                        old * 0.5 * smooth(0.2, 1.0, noise(V(u * l * 0.3, sdg, 1.0)) + 0.4) + rec.dirt * 0.04,
                        0.10 * q + if *tier == 0 { 0.03 } else { 0.0 },
                        0.0,
                    ];
                    let mut a = a;
                    if rec.melts {
                        a[1] += 6.0 * smooth(0.35, 1.0, u + (age - 0.6) * 1.5) * smooth(0.45, 0.75, age)
                    }
                    (p, a)
                });
                me.lids(o0, nr + extra, nv + 1, ma.gill);
                me.outward(t0)
            }
        }
        Under::Teeth { gap, long } => {
            let r = l;
            let n = (PI * r * r / (gap * gap)) as usize;
            for _ in 0..n {
                let u = (g.u() * 0.97 + 0.01).sqrt();
                if u * l < sr * 0.9 && rec.fan < 0.5 {
                    continue;
                }
                let phi = g.r(-PI, PI);
                let c = cap.p(u, phi, -cap.thick(u) + 0.3);
                let n = (cap.p(u, phi, -1.0) - cap.p(u, phi, 0.0)).unit();
                let len = long * g.r(0.6, 1.15) * smooth(1.0, 0.80, u).max(0.2);
                let thread = long > 8.0 * gap;
                let b = (n * 0.35 - UP * 0.8 + V(g.g(), g.g(), 0.0) * 0.10).unit();
                let w = if thread { long * 0.0045 } else { gap } * g.r(0.30, 0.42);
                let kn = if thread { 0.04 } else { 0.4 };
                let sw = V(g.g(), g.g(), 0.0) * if thread { 0.10 * len } else { 0.0 };
                let b = if thread { -UP } else { b };
                tube(
                    me,
                    if thread { 16 } else { 7 },
                    8,
                    ma.gill,
                    |t| c + n * (kn * len * t) + b * ((1.0 - kn) * len * t) + sw * (t * t),
                    |t, _| w * (1.0 - t.powi(3) * 0.8),
                    |t, _, _| [0.05 + 0.12 * t, old * 0.4, 0.12 + 0.25 * t, 0.0],
                )
            }
        }
        _ => {}
    }
}
