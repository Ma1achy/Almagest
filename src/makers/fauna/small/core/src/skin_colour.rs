pub fn dress(s: &Skin, a: &At, wings: &[crate::wing::Paint], band: Band) -> Lit {
    let (kd, kt) = (s.kd.v(band) * a.c, s.kt.v(band) * a.c);
    let mut l =
        Lit { n: a.n, kd, kt, r1: s.r1, f0: s.f0, film: s.film, r2: s.r2, pass: s.pass.v(band), mfp: s.mfp, glass: s.glass };
    let (x, y) = (a.uv[2], a.uv[3]);
    let (du, dv) = (a.du, a.dv);
    match s.pat {
        Pat::None => {}
        Pat::Shell { pit, deep, bow, grain, dust, warm } => {
            let near = smooth(0.5, 0.12, a.px / pit.max(1e-4));
            let mut hole = 0.0;
            if pit > 0.0 && deep > 0.0 {
                let h = |x: f32, y: f32| {
                    let (d, _, id, ox, oy) = cells(x / pit, y / pit, 0.8);
                    let big = 0.20 + 0.12 * hash(id.0, id.1, 5.0);
                    let on = if hash(id.0, id.1, 6.0) < 0.86 { 1.0 } else { 0.0 };
                    let _ = oy;
                    let r = d / big;
                    let cup = smooth(1.0, 0.25, r);
                    let bump = smooth(0.95, 0.1, ((ox + 0.10) * (ox + 0.10) + oy * oy).sqrt() / big);
                    on * (cup - bow * 0.95 * bump * cup).max(0.0) * a.k.max(0.0)
                };
                let e = (0.03 * pit).max(a.px * 0.5);
                let g = deep * pit * 0.45;
                let h0 = h(x, y);
                l.n = tilt(l.n, du, dv, -(h(x + e, y) - h0) / e * g * near, -(h(x, y + e) - h0) / e * g * near);
                hole = h0;
                l.r1 += 0.10 * (1.0 - near) * deep;
            }
            if a.c.max3() > 1.6 && s.film_on() {
                let k = smooth(6.0, 16.0, a.c.max3() + 5.0 * noise(a.p * 22.0));
                if let Film::Twist { nm, wide, peak } = l.film {
                    l.film = Film::Twist { nm, wide, peak: peak * (1.0 - k) };
                }
                l.r1 = lerp(l.r1, 0.85, k);
                l.f0 *= 1.0 - 0.6 * k;
                l.kd = mix(s.kd.v(band), V::all(0.74) * (0.9 + 0.2 * noise(a.p * 30.0)), k);
            }
            let q = a.p;
            if grain > 0.0 {
                let k = grain * smooth(0.02, 0.004, a.px);
                l.n = (l.n
                    + V(noise(q * 95.0), noise(q * 95.0 + V(9.0, 3.0, 1.0)), noise(q * 95.0 + V(2.0, 8.0, 5.0))) * (0.05 * k)
                    + V(noise(q * 7.0), noise(q * 7.0 + V(9.0, 3.0, 1.0)), noise(q * 7.0 + V(2.0, 8.0, 5.0))) * (0.035 * grain))
                    .unit();
                l.r1 += 0.06 * grain * (1.0 - smooth(0.02, 0.004, a.px));
            }
            if let Film::Twist { nm, wide, peak } = l.film {
                let w = warm * (0.7 * noise(q * 0.35) + 0.4 * noise(q * 1.3) + 0.35 * noise(q * 6.0));
                l.film = Film::Twist {
                    nm: nm + w + 26.0 * hole,
                    wide,
                    peak: peak * (0.86 + 0.14 * noise(q * 3.0)) * (1.0 - 0.5 * hole),
                };
            }
            if dust > 0.0 {
                let up = 0.5 + 0.5 * a.n.2;
                let d = dust
                    * (0.35 + 0.65 * up)
                    * smooth(-0.15, 0.5, noise(q * 1.7) + 0.7 * noise(q * 23.0) + 0.5 * noise(q * 61.0) + 0.5 * hole);
                l.kd = mix(l.kd, C4(0.30, 0.25, 0.18, 0.10).v(band), d * 0.5);
                l.r1 = lerp(l.r1, 0.7, d * 0.55);
                if let Film::Twist { nm, wide, peak } = l.film {
                    l.film = Film::Twist { nm, wide, peak: peak * (1.0 - 0.5 * d) };
                }
            }
        }
        Pat::Wing(i) => {
            wings[i as usize].dress(&mut l, a, band);
        }
        Pat::Clear { nm, wave, gain } => {
            let t = nm[0] + (nm[1] - nm[0]) * sat(a.k);
            let q = V(x, y, 0.0);
            let th = t * (1.0 + 0.16 * noise(q * 0.9) + 0.09 * noise(q * 3.1));
            let e = V(noise(q * 2.2), noise(q * 2.2 + V(9.0, 3.0, 1.0)), noise(q * 2.2 + V(2.0, 8.0, 5.0))) * wave
                + V(noise(q * 11.0), noise(q * 11.0 + V(9.0, 3.0, 1.0)), noise(q * 11.0 + V(2.0, 8.0, 5.0))) * (wave * 0.35);
            l.n = (l.n + e).unit();
            l.film = Film::Thin { n: 1.56, nm: th, gain };
            let r = l.film.back(l.n.dot(a.dir), band);
            let way = 1.0 / l.n.dot(a.dir).abs().max(0.12);
            let p = l.pass;
            l.pass = V(p.0.powf(way) * (1.0 - r.0), p.1.powf(way) * (1.0 - r.1), p.2.powf(way) * (1.0 - r.2));
            l.f0 = 0.0;
        }
        Pat::Eye { facet, dark, ring } => {
            let (ox, oy) = hex(x / facet, y / facet);
            let near = smooth(0.7, 0.2, a.px / facet);
            let r = ox.hypot(oy);
            let g = 0.62 * near;
            let sm = a.n;
            l.n = tilt(l.n, du, dv, -ox * g * 0.9, -oy * g * 0.9);
            let gap = smooth(0.40, 0.52, r) * near;
            l.r1 += 0.12 * (1.0 - near);
            let v = -a.dir;
            let (tx, ty) = (v.dot(du), v.dot(dv));
            let c = v.dot(sm).max(0.0);
            let w = tx.hypot(ty);
            let mut hide = if dark > 0.0 { smooth(1.35 * dark, 0.75 * dark, w) } else { 0.0 };
            if ring > 0.0 {
                for i in 0..6 {
                    let q = i as f32 * 1.0471976;
                    let s = dark * 3.4;
                    hide = hide.max(ring * smooth(1.1 * dark, 0.4 * dark, (tx - s * q.cos()).hypot(ty - s * q.sin())));
                }
            }
            let cell = 0.88 + 0.24 * hash((x / facet - ox).round(), (y / facet - oy).round() * 3.0, 3.0);
            l.kd = l.kd * ((1.0 - 0.94 * hide) * (1.0 - 0.45 * gap) * cell * (0.55 + 0.45 * c));
            l.f0 *= 1.0 - 0.6 * gap;
        }
        Pat::Petal { veins } => {
            let (u, v) = (a.uv[0], a.uv[1] - 0.5);
            let fan = v * veins * (2.6 - 1.7 * u.min(1.0));
            let q = fan + 0.55 * noise(V(u * 5.0, v * 9.0, 1.0)) + 0.25 * noise(V(u * 14.0, v * 22.0, 3.0));
            let f = smooth(0.80, 1.0, (q - q.floor() - 0.5).abs() * 2.0) * smooth(1.05, 0.5, u) * smooth(0.25, 0.05, a.px);
            let q2 = q * 2.0 + 0.6 * noise(V(u * 22.0, v * 40.0, 5.0));
            let f = f + 0.5 * smooth(0.85, 1.0, (q2 - q2.floor() - 0.5).abs() * 2.0) * smooth(0.2, 0.05, a.px);
            let b = noise(a.p * 1.9) + 0.7 * noise(V(a.uv[2] * 1.6, a.uv[3] * 14.0, a.uv[0]));
            l.kd = l.kd * (1.0 - 0.10 * f) * (1.0 + 0.11 * b);
            l.kt = l.kt * (1.0 - 0.34 * f) * (1.0 + 0.10 * b);
            let g = smooth(0.06, 0.02, a.px);
            let w = V(noise(a.p * 34.0), noise(a.p * 34.0 + V(9.0, 3.0, 1.0)), noise(a.p * 34.0 + V(2.0, 8.0, 5.0)));
            l.n = (l.n + w * (0.16 * g) + dv * (0.05 * noise(V(q * 1.3, u * 2.0, 8.0)))).unit();
        }
        Pat::Leaf { veins } => {
            let (u, v) = (a.uv[0], (a.uv[1] - 0.5) * 2.0);
            let near = smooth(0.35, 0.05, a.px);
            let (vein, net) = if veins < 0.0 {
                let q = v * -veins;
                (smooth(0.55, 1.0, (q - q.floor() - 0.5).abs() * 2.0) * 0.5 + smooth(0.10, 0.02, v.abs()), 0.0)
            } else {
                let q = (u - 0.30 * v.abs()) * veins;
                let f = (q - q.floor() - 0.5).abs() * 2.0;
                let mid = smooth(0.045, 0.02, v.abs());
                let (a1, b1, _, _, _) = cells(x * 2.4, y * 2.4, 0.9);
                (sat(mid + smooth(0.90, 1.0, f) * smooth(1.0, 0.7, v.abs())), smooth(0.14, 0.02, b1 - a1))
            };
            let b = noise(a.p * 0.35) + 0.5 * noise(a.p * 1.7);
            l.kd = mix(l.kd * (1.0 + 0.14 * b), l.kd * 1.7 + V(0.02, 0.025, 0.01), 0.55 * vein);
            l.kt = l.kt * (1.0 - 0.45 * vein) * (1.0 - 0.22 * net * near) * (1.0 + 0.12 * b);
            let w = V(noise(a.p * 3.1), noise(a.p * 3.1 + V(9.0, 3.0, 1.0)), noise(a.p * 3.1 + V(2.0, 8.0, 5.0)));
            let g = V(noise(a.p * 22.0), noise(a.p * 22.0 + V(9.0, 3.0, 1.0)), noise(a.p * 22.0 + V(2.0, 8.0, 5.0)));
            l.n = (l.n + w * 0.10 + g * (0.10 * near)).unit();
            let spot = smooth(0.56, 0.66, noise(a.p * 0.9 + V(3.0, 3.0, 3.0)) + 0.3 * noise(a.p * 4.0));
            l.kd = mix(l.kd, V(0.10, 0.06, 0.03), 0.7 * spot);
            l.kt = l.kt * (1.0 - 0.7 * spot);
        }
        Pat::Soil => {
            let k = 1.0 + 0.35 * noise(a.p * 0.4) + 0.4 * noise(a.p * 3.0) + 0.3 * noise(a.p * 13.0);
            l.kd = l.kd * k;
            let w = V(noise(a.p * 9.0), noise(a.p * 9.0 + V(9.0, 3.0, 1.0)), noise(a.p * 9.0 + V(2.0, 8.0, 5.0)));
            l.n = (l.n + w * 0.35).unit();
        }
        Pat::Rock { grain } => {
            let q = a.p * (1.0 / grain);
            let (d1, d2, id, _, _) = cells(q.0 + 0.6 * q.2, q.1 - 0.5 * q.2, 1.0);
            let h = hash(id.0, id.1, 4.0);
            let g = if h < 0.10 {
                V(0.32, 0.31, 0.32)
            } else if h < 0.45 {
                V(1.18, 1.14, 1.06)
            } else {
                V(0.92, 0.89, 0.84)
            };
            let near = smooth(0.9, 0.25, a.px / grain);
            let g = mix(V::all(0.95), g, near);
            let stain = 1.0 + 0.22 * noise(a.p * 0.09) + 0.16 * noise(a.p * 0.5);
            l.kd = l.kd * g * (stain * (1.0 - 0.25 * near * smooth(0.10, 0.0, d2 - d1)));
            l.n = (l.n
                + V(hash(id.0, id.1, 5.0) - 0.5, hash(id.0, id.1, 6.0) - 0.5, 0.0) * (0.34 * near)
                + V(noise(q * 2.7), noise(q * 2.7 + V(9.0, 3.0, 1.0)), noise(q * 2.7 + V(2.0, 8.0, 5.0))) * (0.16 * near))
                .unit();
            let _ = d1;
        }
        Pat::Stem => {
            let q = a.uv[1] * 26.0;
            let f = (q * 6.2831).sin();
            l.n = (l.n + dv * (0.22 * f * smooth(0.25, 0.04, a.px))).unit();
            l.kd = l.kd * (1.0 + 0.12 * f + 0.2 * noise(a.p * 1.1));
        }
        Pat::Snail => {
            let q = x * 5.5 + 0.8 * noise(V(x * 0.6, y * 0.2, 1.0));
            let f = noise(V(q, 0.3, 0.5)) * 0.7 + 0.5 * noise(V(q * 2.7, y * 0.15, 3.5));
            let near = smooth(0.2, 0.03, a.px);
            l.n = tilt(l.n, du, dv, 0.55 * f * near, 0.0);
            l.kd = l.kd * (1.0 + 0.32 * f);
            l.r1 += 0.08 * f.abs();
            let worn = smooth(0.35, 0.7, noise(a.p * 0.8) + 0.4 * noise(a.p * 5.0));
            l.kd = mix(l.kd, V(0.52, 0.47, 0.40), 0.35 * worn);
        }
        Pat::Skin { cell, deep } => {
            let (d1, d2, id, ox, oy) = cells(x / cell, y / cell, 0.85);
            let near = smooth(0.6, 0.15, a.px / cell);
            let gap = smooth(0.22, 0.02, d2 - d1);
            l.n = tilt(l.n, du, dv, -ox * deep * near, -oy * deep * near);
            l.kd = l.kd * ((1.0 - 0.45 * gap * near) * (0.86 + 0.28 * hash(id.0, id.1, 3.0)));
        }
    }
    if l.n.dot(a.ng) < 0.05 {
        l.n = (l.n + a.ng * (0.05 - l.n.dot(a.ng))).unit();
    }
    if l.n.dot(-a.dir) < 0.02 {
        l.n = (l.n - a.dir * (0.02 + l.n.dot(a.dir))).unit();
    }
    let top = (l.kd + l.kt).max3();
    if top > 0.92 {
        let k = 0.92 / top;
        l.kd = l.kd * k;
        l.kt = l.kt * k;
    }
    l
}
