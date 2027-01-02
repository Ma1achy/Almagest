use super::{fire::Puff, grow::Craft, kit::*, land, math::*, mats::*, mesh::*, parts::Hand, size::Burn, trace::Scene};
pub struct Site {
    pub deck: f64,
    pub tower: V,
    pub half: f64,
}
fn lattice(m: &mut Mesh, c: V, w: f64, z0: f64, z1: f64, bay: f64, r: f64, k: K, floors: bool, hd: &Hand) {
    let n = ((z1 - z0) / bay).round().max(1.0) as usize;
    let h = w * 0.5;
    let q = [(-h, -h), (h, -h), (h, h), (-h, h)];
    let p = |i: usize, z: f64| c + v(q[i % 4].0, q[i % 4].1, z);
    for i in 0..4 {
        m.beam(p(i, z0), p(i, z1), r * 2.0, r * 2.0, v(1., 0., 0.), k)
    }
    for j in 0..=n {
        let z = mix(z0, z1, j as f64 / n as f64);
        for i in 0..4 {
            m.beam(p(i, z), p(i + 1, z), r * 1.3, r * 1.6, v(0., 0., 1.), k)
        }
        if j < n {
            let y = mix(z0, z1, (j + 1) as f64 / n as f64);
            for i in 0..4 {
                let mid = (p(i, y) + p(i + 1, y)) * 0.5;
                m.beam(p(i, z), mid, r, r, v(0., 0., 1.), k);
                m.beam(p(i + 1, z), mid, r, r, v(0., 0., 1.), k)
            }
        }
        if floors && j > 0 {
            m.slab(&tt(c + v(0., 0., z + r)), v(w * 0.98, w * 0.98, 0.06), K::TOWERS);
            let rl = 1.05 * (hd.gap / 0.71);
            for i in 0..4 {
                for e in [0.5, 1.0] {
                    m.tube(p(i, z + rl * e) * 1.0, p(i + 1, z + rl * e), 0.025, 5, K::YELLOW)
                }
                let l = w;
                let ns = (l / 1.8).ceil() as usize;
                for s in 0..ns {
                    let a = p(i, z).mix(p(i + 1, z), s as f64 / ns as f64);
                    m.tube(a, a + v(0., 0., rl), 0.025, 5, K::YELLOW)
                }
            }
            if j < n {
                let y = mix(z0, z1, (j + 1) as f64 / n as f64);
                let s = if j % 2 == 0 { 1.0 } else { -1.0 };
                let (a, b) = (c + v(-h * 0.7 * s, h * 0.55, z + 0.1), c + v(h * 0.7 * s, h * 0.55, y));
                for e in [-0.45, 0.45] {
                    m.beam(a + v(0., e, 0.), b + v(0., e, 0.), 0.05, 0.22, v(0., 0., 1.), K::TOWERS)
                }
                let ns = ((y - z) / 0.2) as usize;
                for s in 0..ns {
                    m.slab(&tt(a.mix(b, (s as f64 + 0.5) / ns as f64)), v(0.28, 0.9, 0.03), K::TOWERS)
                }
            }
        }
    }
}

pub fn site(s: &mut Scene, c: &Craft, away: f64, hd: &Hand, lit: bool, seed: u64) -> Site {
    let h = c.tall;
    let bell = c.fires.iter().filter(|f| f.stage == 0).map(|f| f.re).fold(0.3, f64::max);
    let push = c.get("thrust");
    let deck = (6.0 * bell + 2.5 * (push / 1e7).sqrt()).clamp(1.2, 26.0);
    let half = (c.wide + 4.0 * bell).max(1.2);
    let lw = half * 1.25;
    let mut m = Mesh::new();
    let tk = deck * 0.46;
    for (x, y, a, b) in [
        (0.0, half + lw * 0.5, 2.0 * (half + lw), lw),
        (0.0, -half - lw * 0.5, 2.0 * (half + lw), lw),
        (half + lw * 0.5, 0.0, lw, 2.0 * half),
        (-half - lw * 0.5, 0.0, lw, 2.0 * half),
    ] {
        m.block(&tt(v(x, y, deck - tk * 0.5 - 0.2)), v(a, b, tk), 0.08, K::TOWERS)
    }
    for x in [-1.0, 1.0] {
        for y in [-1.0, 0.0, 1.0] {
            m.block(
                &tt(v(x * (half + lw * 0.8), y * (half + lw * 0.8), (deck - tk) * 0.5)),
                v(lw * 0.34, lw * 0.34, (deck - tk) * 1.0),
                0.05,
                K::TOWERS,
            )
        }
    }
    let wz = deck * 0.5;
    for s in [-1.0, 1.0] {
        let y = half * 1.15;
        let n = 10;
        for i in 0..n {
            let f = |u: f64| (s * (half * 1.5) * u, wz * (1.0 - u).powf(1.7));
            let (a, b) = (f(i as f64 / n as f64), f((i + 1) as f64 / n as f64));
            let q = [v(a.0, -y, a.1), v(b.0, -y, b.1), v(b.0, y, b.1), v(a.0, y, a.1)];
            if s > 0.0 {
                m.quad(q[0], q[1], q[2], q[3], K::CONC)
            } else {
                m.quad(q[3], q[2], q[1], q[0], K::CONC)
            }
        }
    }
    {
        let hb = deck - tk - 0.25;
        let (y0, y1, y2) = (half * 1.18, half + lw + deck * 0.6, half + lw + deck * 0.6 + hb * 3.2);
        let lx = (half + lw) * 1.7;
        for e in [-1.0, 1.0] {
            let p = |x: f64, y: f64, z: f64| v(x, e * y, z);
            let q =
                |m: &mut Mesh, a: V, b: V, c: V, d: V, k: K| if e > 0.0 { m.quad(a, b, c, d, k) } else { m.quad(d, c, b, a, k) };
            let r = hb * 3.2;
            q(&mut m, p(-lx, y0, hb), p(lx, y0, hb), p(lx, y1, hb), p(-lx, y1, hb), K::CONC);
            q(&mut m, p(-lx, y1, hb), p(lx, y1, hb), p(lx + r, y2, 0.), p(-lx - r, y2, 0.), K::CONC);
            q(&mut m, p(lx, y0, hb), p(lx + r, y0, 0.), p(lx + r, y2, 0.), p(lx, y1, hb), K::CONC);
            q(&mut m, p(-lx - r, y0, 0.), p(-lx, y0, hb), p(-lx, y1, hb), p(-lx - r, y2, 0.), K::CONC);
            q(&mut m, p(-lx, y0, 0.), p(lx, y0, 0.), p(lx, y0, hb), p(-lx, y0, hb), K::CONC);
            q(&mut m, p(lx, y0, 0.), p(lx + r, y0, 0.), p(lx, y0, hb), p(lx, y0, hb), K::CONC);
            q(&mut m, p(-lx - r, y0, 0.), p(-lx, y0, 0.), p(-lx, y0, hb), p(-lx, y0, hb), K::CONC);
            let n = (lx * 2.0 / 2.4) as usize;
            for i in 0..=n {
                let x = mix(-lx, lx, i as f64 / n as f64);
                m.tube(p(x, y1, hb), p(x, y1, hb + 1.05), 0.03, 5, K::YELLOW)
            }
            for z in [0.55, 1.05] {
                m.tube(p(-lx, y1, hb + z), p(lx, y1, hb + z), 0.025, 5, K::YELLOW)
            }
        }
    }
    for e in [-1.0, 1.0] {
        let w = half + lw;
        let n = (w / 1.6).round().max(3.0) as usize;
        for i in 0..=n {
            let u = (i as f64 / n as f64 * 2.0 - 1.0) * w * 0.98;
            m.beam(v(u, e * (w + 0.06), deck - tk - 0.2), v(u, e * (w + 0.06), deck - 0.2), 0.22, 0.3, v(1., 0., 0.), K::TOWERS);
            m.beam(v(e * (w + 0.06), u, deck - tk - 0.2), v(e * (w + 0.06), u, deck - 0.2), 0.22, 0.3, v(0., 1., 0.), K::TOWERS)
        }
        m.beam(v(-w, e * (w + 0.3), deck - tk * 0.5), v(w, e * (w + 0.3), deck - tk * 0.5), 1.1, 0.1, v(0., 0., 1.), K::TOWERS);
        for i in 0..n * 2 {
            let u = (i as f64 / (n * 2 - 1) as f64 * 2.0 - 1.0) * w;
            m.tube(v(u, e * (w + 0.8), deck - tk * 0.5), v(u, e * (w + 0.8), deck - tk * 0.5 + 1.05), 0.03, 5, K::YELLOW)
        }
    }
    for i in 0..4 {
        let a = TAU * (i as f64 + 0.5) / 4.0;
        let q = round(a) * (c.wide.min(half) * 0.95);
        let q = v(q.0, q.1, deck);
        m.block(&tt(q + round(a) * 0.5 * bell + v(0., 0., 0.35 * bell)), v(0.8, 0.8, 1.0) * (0.4 + bell), 0.05, K::TOWERG)
    }
    for i in 0..14 {
        let y = (i as f64 / 13.0 - 0.5) * 2.0 * (half + lw * 0.9);
        for x in [-1.0, 1.0] {
            m.rod(v(x * (half + lw * 0.96), y, deck - 0.2), v(x * (half + lw * 0.96), y, deck + 0.9), 0.03, 6, K::YELLOW)
        }
    }
    let native = c.native;
    let st = &c.style;
    let tw = (2.2 + h * 0.075).min(11.0);
    let tc = v(0., half + lw * 0.45 + tw * 0.5, 0.0);
    let big = h > 6.0;
    let top = deck + h * 1.04;
    if big && native {
        let bay = (hd.gap / 0.71 * 3.4).max(tw * 0.55);
        lattice(&mut m, tc, tw, deck - 0.2, top, bay, 0.10 + tw * 0.012, K::TOWERG, true, hd);
        let z = top;
        m.rod(tc + v(0., 0., z), tc + v(0., 0., z + h * 0.16), 0.16, 10, K::WHITE);
        m.block(&tt(tc + v(0., 0., z + 1.4)), v(tw * 0.5, tw * 0.5, 2.6), 0.05, K::HULL);
        let bh = tc + v(0., 0., z + 3.6);
        m.truss(bh + v(0., tw * 0.7, 0.), bh + v(0., -tw * 1.5, 0.), 1.1, 16, 0.045, v(0., 0., 1.), K::YELLOW);
        let mut zs: Vec<f64> = c.joints.iter().map(|z| z + deck).collect();
        zs.push(deck + h * 0.88);
        if c.joints.is_empty() {
            zs.push(deck + h * 0.5)
        }
        for (i, z) in zs.iter().enumerate() {
            let r = c
                .pieces
                .iter()
                .filter(|p| !p.name.starts_with("side"))
                .flat_map(|p| p.m.t.iter())
                .filter(|t| ((t.p[0][2] as f64 + deck) - z).abs() < 0.8 && t.p[0][0].abs() < 1.5)
                .map(|t| t.p[0][1] as f64)
                .fold(0.3, f64::max);
            let root = tc + v(0., -tw * 0.5, 0.0) + v(0., 0., *z);
            let root = v(root.0 + tw * 0.35, root.1, root.2);
            let l = (root.1 - r - 0.15).max(0.5);
            let a = -PI * 0.5 + away * 1.55;
            let d = round(a);
            let e = root + d * l;
            m.truss(root, e, 1.3f64.min(tw * 0.4), (l / 1.3).max(2.0) as usize, 0.05, v(0., 0., 1.), K::TOWERG);
            m.slab(&T::new(M::look(v(0., 0., 1.), d), (root + e) * 0.5 - v(0., 0., 0.55)), v(l, 0.9, 0.05), K::TOWERS);
            for k in 0..3 {
                let o = v(0., 0., 0.75 + 0.12 * k as f64) + v(-d.1, d.0, 0.0) * (0.18 * k as f64 - 0.18);
                m.cable(root + o, e + o * 0.7, v(0., 0., -0.05 * l), 0.07, if k == 1 { K::CLOTH } else { K::PIPE })
            }
            if i + 1 == zs.len() && c.design.as_ref().map_or(false, |d| d.need.crew > 0.0) {
                m.block(&T::new(M::look(v(0., 0., 1.), d), e - d * 0.9), v(1.9, 2.2, 2.6), 0.05, K::WHITE)
            }
        }
        for p in 0..3 {
            m.rod(
                tc + v(-tw * 0.3 + 0.35 * p as f64, -tw * 0.5 - 0.2, 0.0),
                tc + v(-tw * 0.3 + 0.35 * p as f64, -tw * 0.5 - 0.2, top * 0.93),
                0.13,
                10,
                if p == 1 { K::CLOTH } else { K::PIPE },
            )
        }
    }
    if big && !native {
        let st = st.as_ref().expect("grown assigns a style to every built craft");
        let n = st.sym;
        let root = half + lw * 0.55;
        let ph = deck + h * 0.80;
        for i in 0..n {
            let a = TAU * (i as f64 + 0.5) / n as f64;
            let c0 = round(a);
            let g: Vec<Vec<V>> = (0..=40)
                .map(|k| {
                    let u = k as f64 / 40.0;
                    let rr = h * mix(0.060, 0.018, u.powf(0.7)) * if k % 5 == 0 { 1.06 } else { 1.0 };
                    let q = c0 * mix(root, c.wide * 1.25 + h * 0.035, u) + v(0., 0., deck - 0.3 + (ph - deck) * u);
                    let y = v(-c0.1, c0.0, 0.0);
                    [
                        (1.5, 0.45),
                        (1.2, 0.75),
                        (-1.2, 0.75),
                        (-1.5, 0.45),
                        (-1.5, -0.45),
                        (-1.2, -0.75),
                        (1.2, -0.75),
                        (1.5, -0.45),
                    ]
                    .iter()
                    .map(|(a, b)| q + c0 * (a * rr) + y * (b * rr))
                    .collect()
                })
                .collect();
            loft(&mut m, &T::ONE, &g, true, 0.2, &|i, _| Some(if i % 5 == 0 || i % 5 == 4 { st.frame } else { st.tank }));
            for z in c.joints.iter().map(|z| z + deck).chain([deck + h * 0.42]) {
                let u = ((z - deck) / (ph - deck)).clamp(0.0, 1.0);
                let q = c0 * mix(root, c.wide * 1.25 + h * 0.035, u) + v(0., 0., z);
                let e = c0 * (c.wide * 0.55 + 0.4) + v(0., 0., z);
                let e = q.mix(e, 1.0 - 0.75 * away);
                m.cone(q, e, h * 0.016, h * 0.009, 18, true, st.frame);
                m.ball(&tt(e), h * 0.012, 18, st.frame)
            }
        }
        for z in [0.33, 0.66] {
            let u: f64 = z;
            let q = mix(root, c.wide * 1.25 + h * 0.035, u);
            for i in 0..n {
                let (a, b) = (TAU * (i as f64 + 0.5) / n as f64, TAU * (i as f64 + 1.5) / n as f64);
                let z = v(0., 0., deck + (ph - deck) * u);
                m.beam(round(a) * q + z, round(b) * q + z, h * 0.012, h * 0.02, v(0., 0., 1.), st.frame)
            }
        }
    }
    let far = half + lw + h * 0.55 + 6.0;
    let mh = deck + h * 1.45;
    if big && native {
        for i in 0..3 {
            let a = TAU * i as f64 / 3.0 + 0.52;
            let b = round(a) * far;
            let n = 14;
            for q in 0..3 {
                let p = |u: f64| b + round(TAU * q as f64 / 3.0) * mix(h * 0.035, 0.3, u) + v(0., 0., mh * u);
                let p2 = |u: f64| b + round(TAU * (q + 1) as f64 / 3.0) * mix(h * 0.035, 0.3, u) + v(0., 0., mh * u);
                m.rod(p(0.0), p(1.0), 0.09, 6, K::TOWERS);
                for k in 0..n {
                    let (u, w) = (k as f64 / n as f64, (k + 1) as f64 / n as f64);
                    m.tube(p(u), p2(w), 0.045, 5, K::TOWERS);
                    m.tube(p(w), p2(w), 0.045, 5, K::TOWERS)
                }
            }
            m.rod(b + v(0., 0., mh), b + v(0., 0., mh * 1.10), 0.18, 10, K::WHITE);
            let b2 = round(TAU * (i as f64 + 1.0) / 3.0 + 0.52) * far;
            m.cable(b + v(0., 0., mh * 1.09), b2 + v(0., 0., mh * 1.09), v(0., 0., -mh * 0.05), 0.03, K::STEEL)
        }
    }
    if lit && native {
        for i in 0..5 {
            let a = TAU * i as f64 / 5.0 + 0.35;
            let b = round(a) * (half + lw + h * 0.8 + 12.0);
            let hh = 14.0f64.min(h * 0.4 + 3.0);
            lattice(&mut m, b, 1.4, 0.0, hh, 2.4, 0.05, K::TOWERS, false, hd);
            let aim = (v(0., 0., deck + h * 0.45) - b - v(0., 0., hh + 1.0)).norm();
            let f = T::new(M::look(aim, v(0., 0., 1.)), b + v(0., 0., hh + 1.1));
            m.block(&f, v(2.0, 2.6, 0.3), 0.03, K::HULL);
            for q in 0..12 {
                m.turned(
                    &T::new(f.m, f.ap(v(((q % 3) as f64 - 1.0) * 0.6, ((q / 3) as f64 - 1.5) * 0.6, 0.17))),
                    &[(0.0, 0.02), (0.22, 0.0)],
                    14,
                    0.0,
                    TAU,
                    0.4,
                    K::LAMP,
                )
            }
            s.spot(f.ap(v(0., 0., 0.6)), aim, 0.34, 0.8, 1700.0 * (h / 100.0f64).max(0.05).powi(2) + 90.0, 5200.0)
        }
    }
    if big {
        let r = (h * 0.075).clamp(1.5, 11.0);
        for (a, k) in [(2.55, K::PAINT), (3.75, K::PAINT)] {
            let b = round(a) * (h * 2.0 + 60.0);
            m.ball(&tt(b + v(0., 0., r * 1.35)), r, 48, k);
            for q in 0..10 {
                let c0 = round(TAU * q as f64 / 10.0);
                m.rod(b + c0 * r * 0.96, b + c0 * r * 0.96 + v(0., 0., r * 1.35), r * 0.05, 10, K::PAINT)
            }
            m.sweep(&[b + v(0., 0., 1.0), b * 0.55 + v(0., 8.0, 1.0), tc + v(0., tw, 1.0)], 0.35, 10, K::CLOTH)
        }
        let b = round(0.75) * (h * 1.1 + 30.0);
        let wh = h * 0.75;
        m.ball(&tt(b + v(0., 0., wh)), h * 0.06, 40, K::PAINT);
        m.turned(
            &tt(b),
            &[(h * 0.03, 0.0), (h * 0.012, h * 0.08), (h * 0.012, wh - h * 0.09), (h * 0.045, wh - h * 0.04)],
            32,
            0.0,
            TAU,
            0.6,
            K::PAINT,
        );
        let _ = seed;
    }
    if !native {
        let st = st.as_ref().expect("grown assigns a style to every built craft");
        for t in m.t.iter_mut() {
            let k = t.mat;
            if k == K::TOWERS as u16 || k == K::CONC as u16 {
                t.mat = K::SINTER as u16
            } else if k == K::TOWERG as u16 || k == K::YELLOW as u16 || k == K::STEEL as u16 {
                t.mat = st.frame as u16
            } else if k == K::PAINT as u16 || k == K::WHITE as u16 {
                t.mat = st.nose as u16
            }
        }
    }
    s.place(m, T::ONE);
    Site { deck, tower: tc + v(0., 0., top), half: half + lw }
}
pub fn coast(s: &mut Scene, r0: f64, seed: u32, sea: f64) {
    let water = move |x: f64, y: f64| -> f64 {
        let r = (x * x + y * y).sqrt();
        let l = fbm(v(x / 2300.0, y / 1500.0, 3.0), 7, 0.55, 0.0, seed) + 0.28
            - 0.75 * (-(r / (r0 * 9.0)).powi(2)).exp() * 1.6
            - 0.12;
        let shore = (y + sea + 260.0 * fbm(v(x / 1800.0, 0.0, 9.0), 4, 0.5, 0.0, seed + 5)) / 90.0;
        (-l * 3.0).min(shore)
    };
    let f = move |x: f64, y: f64| {
        let w = water(x, y);
        let r = (x * x + y * y).sqrt();
        let flat = step(r0 * 1.5, r0 * 3.0, r);
        if w < 0.0 {
            -0.8
        } else {
            (w.min(1.0) * 1.2
                + 0.8 * noise(v(x / 60.0, y / 60.0, 1.0), 4) * w.min(1.0)
                + 1.6 * step(0.5, 2.5, w) * noise(v(x / 420.0, y / 420.0, 5.0), 6))
                * flat
                - 0.05
        }
    };
    let k = move |x: f64, y: f64| {
        let r = (x * x + y * y).sqrt();
        let w = water(x, y);
        if w < 0.0 {
            return K::WATER;
        }
        if x.abs().max(y.abs()) < r0 * 1.35 || (y.abs() < 0.12 * r0 && x > 0.0 && x < r0 * 26.0) || ((r - r0 * 3.1).abs() < 5.0) {
            return K::ROAD;
        }
        if w < 0.35 && y < -sea + 900.0 {
            return K::SAND;
        }
        if fbm(v(x / 55.0, y / 55.0, 7.0), 4, 0.6, 0.0, seed + 9) > 0.18 {
            K::LEAF
        } else {
            K::GRASS
        }
    };
    let m = land::net(0.0, 0.0, 1.0, 6.0e4, 520, 0.0, TAU, 1400, &f, &k);
    s.place(m, T::ONE)
}
pub fn clouds(
    t: f64,
    push: f64,
    b: Burn,
    path: &dyn Fn(f64) -> (V, V),
    tail: f64,
    rs: f64,
    seed: u64,
    wind: V,
    off: f64,
) -> Vec<Puff> {
    let mut o = vec![];
    let k = (push / 1.2e7).sqrt().clamp(0.02, 3.0);
    let k = k.max(rs * 0.12);
    let n = 900;
    for i in 0..n {
        let mut r = R::new(hash2(seed, 77), i as u64);
        let tb = 14.0 * ((i as f64 + r.u()) / n as f64).powf(1.55);
        let age = t - tb;
        if age <= 0.0 {
            continue;
        }
        let side = if i % 2 == 0 { 0.0 } else { PI };
        let spread = 0.30 + 0.45 * step(1.5, 7.0, tb);
        let a = side + r.n() * spread * 0.55;
        let v0 = 62.0 * k * r.r(0.25, 1.15);
        let tau = 3.4 * k.sqrt();
        let s = v0 * tau * (1.0 - (-age / tau).exp()) + rs * 0.6;
        let rr = (2.4 * k + 0.15 * s * r.r(0.6, 1.4)).max(0.4);
        let up = r.u().powf(1.3) * 1.25 * rr + 0.30 * k.sqrt() * (age.max(0.0)).powf(1.45) * r.r(0.0, 1.6);
        let p = round(a) * s + v(0., 0., up) + wind * age;
        o.push(Puff {
            p,
            r: rr,
            k: (3.4 / rr) * step(0.0, 0.6, age),
            al: if b == Burn::Kero || b == Burn::Alcohol {
                if r.u() < 0.35 {
                    0.93
                } else {
                    0.985
                }
            } else {
                0.996
            },
        })
    }
    o.extend(trail(t, b, path, tail, seed, wind, off));
    o
}
#[derive(Clone, Copy)]
pub struct Birth {
    pub t: f64,
    pub p: V,
    pub off: V,
    pub grow: f64,
    pub wide: f64,
    pub stuff: f64,
}
// source: OURS, a puff is born every 0.028 s and seen for 900 of them
pub const BIRTH_S: f64 = 0.028;
const SEEN: usize = 900;
pub fn birth(i: usize, b: Burn, path: &dyn Fn(f64) -> (V, V), tail: f64, seed: u64, off: f64) -> Birth {
    let (kt, grow) = match b {
        Burn::Solid => (1.0, 0.26),
        Burn::Kero => (0.12, 0.30),
        Burn::Methane => (0.13, 0.35),
        Burn::Hydrogen => (0.05, 0.3),
        _ => (0.15, 0.35),
    };
    let mut r = R::new(hash2(seed, 78), i as u64);
    let t = off + (i as f64 + 0.5) * BIRTH_S;
    let (p, d) = path(t);
    let grow = grow * r.r(0.75, 1.25);
    let p = p + d * (tail * if b == Burn::Solid { r.r(13.0, 24.0) } else { r.r(14.0, 30.0) });
    Birth { t, p, off: r.ball() * 0.35, grow, wide: tail * 0.9, stuff: kt * 2.6 }
}
// source: OURS, so few that all may stand over one place; each is as wide as a fifth of its way
pub const PAD_BIRTHS: usize = 96;
// source: MEASURED in photographs of NASA by the 56.4 m of the stack or the 18.3 m of the hydrogen sphere, the seconds from the height of the craft on our own climb: STS-41-D, 41d-3087, some 4 s after lift-off, 130 m high and more than 170 m to one side; STS-121, KSC-06pp1467, some 8 s, 90 m high and more than 190 m to one side; STS-100, KSC01pp0824, some 21 s, 190 m high and 370 m to each side. Counted from the first fire, that is 70 m to a side and 38 m up by the root of the age in seconds
const PAD_WIDE: f64 = 70.0;
const PAD_HIGH: f64 = 38.0;
// source: `clouds`, two banks out of the trench, whose puffs go out by their own width, as those of a trail do
pub fn pad_birth(i: usize, push: f64, rs: f64, seed: u64, lit: f64, start: (V, V, V, V)) -> Birth {
    let (ground, up, east, north) = start;
    let k = (push / 2.7e7).sqrt().clamp(0.02, 2.0);
    let mut r = R::new(hash2(seed, 77), i as u64);
    let share = (i as f64 + r.u()) / PAD_BIRTHS as f64;
    let t = lit + (14.0 - lit) * share.powf(1.55);
    let side = if i % 2 == 0 { 0.0 } else { PI };
    let a = side + r.n() * (0.30 + 0.45 * step(1.5, 7.0, t - lit)) * 0.55;
    let opens = 0.2 * r.r(0.7, 1.4);
    let goes = k * PAD_WIDE / (1.0 + opens) * mix(0.15, 1.0, r.u().sqrt());
    let wide = 2.4 * (push / 1.2e7).sqrt().clamp(0.02, 3.0).max(rs * 0.12);
    // source: the same photographs, the banks are low beside the craft and highest far out
    let rises = (PAD_HIGH / PAD_WIDE * goes * r.u() - goes * opens * 0.5).max(0.0);
    let way = east * a.cos() + north * a.sin();
    let off = way * (1.0 / opens) + up * (rises / (goes * opens));
    // source: ESTIMATE, the cloud holds what the engines send into the trench in 14 s, 2.5 km/s out of the mouth, and covers 90 m2 a kilogram as the alumina of a booster does; track.rs SOLID_M2_KG
    let covers = push / 2500.0 * 14.0 * 90.0 / PAD_BIRTHS as f64;
    Birth { t, p: ground + way * (rs * 0.6) - off * wide, off, grow: goes * opens / wide, wide, stuff: covers }
}
pub fn trail(t: f64, b: Burn, path: &dyn Fn(f64) -> (V, V), tail: f64, seed: u64, wind: V, off: f64) -> Vec<Puff> {
    let al = match b {
        Burn::Solid | Burn::Methane => 0.985,
        Burn::Kero => 0.93,
        Burn::Hydrogen => 0.996,
        _ => 0.96,
    };
    let m = ((t - off).max(0.0) / BIRTH_S).floor() as usize;
    (m.saturating_sub(SEEN)..=m)
        .filter_map(|i| {
            let born = birth(i, b, path, tail, seed, off);
            let age = t - born.t;
            if age <= 0.0 {
                return None;
            }
            let r = born.wide * (1.0 + born.grow * age.powf(0.72));
            let p = born.p + born.off * r + wind * age;
            (p.2 >= r * 0.4).then(|| Puff { p, r, k: born.stuff / r * step(0.05, 0.7, age), al })
        })
        .collect()
}
pub fn breath(c: &Craft, deck: f64, t: f64, wind: V, seed: u64) -> Vec<Puff> {
    let mut o = vec![];
    let Some(d) = &c.design else { return o };
    let mut z = vec![];
    for p in &c.pieces {
        if p.wear.fz.1 > p.wear.fz.0 && p.name.starts_with("stage") {
            z.push((p.wear.fz.1, p.name[5..].parse::<usize>().unwrap_or(0)))
        }
    }
    for (zt, i) in z {
        let rad = d.stages[i].r;
        let now = (t / 0.054).floor() as i64;
        for k in 0..130i64 {
            let mut r = R::new(hash2(seed, 5 + i as u64), (now - k) as u64);
            let age = t - ((now - k) as f64 - r.u()) * 0.054;
            let gust = 0.6 + 0.4 * ((t - age) * 1.3).sin();
            let a = 0.4;
            let s = 1.6 * rad.sqrt() * (1.0 - (-age * 1.2).exp());
            let rr = 0.12 * rad.sqrt() + 0.24 * age.powf(0.8) * rad.sqrt() * r.r(0.7, 1.3);
            let p = round(a) * (rad + s) + v(0., 0., deck + zt - 0.55 * age.powf(1.25)) + wind * age + r.ball() * (0.25 * rr);
            o.push(Puff { p, r: rr, k: 0.55 * gust / rr * (-(age / 2.2)).exp(), al: 0.998 })
        }
    }
    o
}
