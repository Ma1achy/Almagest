use super::*;

impl Shore {
    pub fn solve(s: Spec) -> Shore {
        let n = s.n;
        let w = std::f32::consts::TAU / s.period;
        let mut bed: Page<2> = Page::new(n, s.cx, s.cy, s.half);
        let dx = bed.texel();
        {
            let q = Page::<1> { n, cx: s.cx, cy: s.cy, half: s.half, d: vec![] };
            let sp = &s;
            par(&mut bed.d, n, |j, r| {
                for (i, o) in r.iter_mut().enumerate() {
                    let (x, y) = q.place(i, j);
                    *o = [sp.ground(x, y, dx).z, 0.0];
                }
            });
        }
        let dmin = 0.12;
        let cc: Vec<[f32; 4]> = bed
            .d
            .iter()
            .map(|b| {
                let d = (-b[0]).max(dmin);
                let k = number(w, d);
                let c = w / k;
                let nn = 0.5 * (1.0 + 2.0 * k * d / (2.0 * k * d).min(60.0).sinh());
                let lim = s.hs / 0.78;
                let loss = if b[0] > -0.02 { 2.2 } else { 0.10 * c / d * smooth(1.15, 0.6, d / lim) };
                [c * c * nn, w * w - k * k * c * c * nn, loss, k]
            })
            .collect();
        let cmax = cc.iter().map(|c| c[0]).fold(0.0, f32::max).sqrt();
        let dt = (0.66 * dx / cmax).min(s.period / 24.0);
        let per = (s.period / dt).ceil() as usize;
        let dt = s.period / per as f32;
        let slow: f32 =
            cc.iter().step_by(97).map(|c| 1.0 / c[0].sqrt()).sum::<f32>() / (cc.len().div_ceil(97)) as f32;
        let steps = ((2.0 * s.half * 1.25 * slow / s.period).ceil() as usize + 5).min(70) * per;
        let deep = number(w, bed.d.iter().map(|b| -b[0]).fold(0.0, f32::max));
        let (kx, ky) = (deep * s.dir.cos(), deep * s.dir.sin());
        let rim = 18.0;
        let ring = s.kind == Kind::Islands;
        let bedr = &bed;
        let gate: Vec<f32> = (0..n * n)
            .map(|o| {
                let (i, j) = ((o % n) as f32, (o / n) as f32);
                let m = n as f32 - 1.0;
                let e = if ring {
                    i.min(j).min(m - i).min(m - j)
                } else if kx.abs() > ky.abs() {
                    if kx > 0.0 {
                        i
                    } else {
                        m - i
                    }
                } else if ky > 0.0 {
                    j
                } else {
                    m - j
                };
                if bedr.d[o][0] > -1.0 {
                    0.0
                } else {
                    (1.0 - e / rim).clamp(0.0, 1.0).powi(2)
                }
            })
            .collect();
        let mut a = vec![0f32; n * n];
        let mut b = vec![0f32; n * n];
        let mut acc = vec![[0f32; 2]; n * n];
        let r = dt * dt / (dx * dx);
        for st in 0..steps {
            let t = (st + 1) as f32 * dt;
            let ramp = smooth(0.0, 3.0 * s.period, t);
            {
                let (a, cc, gate, bd) = (&a, &cc, &gate, &bed);
                par(&mut b, n * 8, |c, rows| {
                    for (q, o) in rows.iter_mut().enumerate() {
                        let z = c * n * 8 + q;
                        let (i, j) = (z % n, z / n);
                        let v = a[z];
                        let k = cc[z];
                        let fl = |m: usize| (k[0] + cc[m][0]) * 0.5 * (a[m] - v);
                        let mut l = 0.0;
                        if i > 0 {
                            l += fl(z - 1);
                        }
                        if i + 1 < n {
                            l += fl(z + 1);
                        }
                        if j > 0 {
                            l += fl(z - n);
                        }
                        if j + 1 < n {
                            l += fl(z + n);
                        }
                        let f = k[2] * dt * 0.5;
                        let mut x = (2.0 * v - (1.0 - f) * *o + r * l - dt * dt * k[1] * v) / (1.0 + f);
                        let g = gate[z];
                        if g > 0.0 {
                            let (px, py) = bd.place(i, j);
                            x = mix(x, ramp * (kx * px + ky * py - w * t).cos(), g);
                        }
                        *o = x;
                    }
                });
            }
            std::mem::swap(&mut a, &mut b);
            if st + per >= steps {
                let (sn, co) = ((w * t) as f64).sin_cos();
                let k = 2.0 / per as f32;
                let a = &a;
                par(&mut acc, n * 16, |c, x| {
                    for (q, o) in x.iter_mut().enumerate() {
                        let v = a[c * n * 16 + q] * k;
                        o[0] += v * co as f32;
                        o[1] += v * sn as f32;
                    }
                });
            }
        }
        let amp = s.hs * 0.5;
        let mut m: Page<8> = Page::new(n, s.cx, s.cy, s.half);
        {
            let (acc, cc, bed) = (&acc, &cc, &bed);
            par(&mut m.d, n, |j, row| {
                for (i, o) in row.iter_mut().enumerate() {
                    let at = |i: usize, j: usize| acc[j * n + i];
                    let c = at(i, j);
                    let gx = [at((i + 1).min(n - 1), j), at(i.saturating_sub(1), j)];
                    let gy = [at(i, (j + 1).min(n - 1)), at(i, j.saturating_sub(1))];
                    let f = |g: [[f32; 2]; 2]| c[0] * (g[0][1] - g[1][1]) - c[1] * (g[0][0] - g[1][0]);
                    let (fx, fy) = (f(gx), f(gy));
                    *o = [c[0] * amp, c[1] * amp, fx, fy, cc[j * n + i][3], 0.0, 0.0, bed.d[j * n + i][0]];
                }
            });
        }
        for _ in 0..6 {
            let old: Vec<[f32; 2]> = m.d.iter().map(|x| [x[2], x[3]]).collect();
            par(&mut m.d, n, |j, row| {
                for (i, o) in row.iter_mut().enumerate() {
                    let mut s = [0.0; 2];
                    for (a, b) in [(0i32, 0i32), (1, 0), (-1, 0), (0, 1), (0, -1)] {
                        let q = &old[(j as i32 + b).clamp(0, n as i32 - 1) as usize * n
                            + (i as i32 + a).clamp(0, n as i32 - 1) as usize];
                        s[0] += q[0];
                        s[1] += q[1];
                    }
                    o[2] = s[0] * 0.2;
                    o[3] = s[1] * 0.2;
                }
            });
        }
        for o in m.d.iter_mut() {
            let a = o[0].hypot(o[1]);
            o[6] = 2.0 * a;
            let l = o[2].hypot(o[3]);
            if l > 0.0 {
                o[2] /= l;
                o[3] /= l;
            }
        }
        let rad = ((0.035 * std::f32::consts::TAU / number(w, (1.3 * s.hs).max(0.4))) / dx).round().max(1.0)
            as usize;
        for dir in 0..2 {
            let old: Vec<f32> = m.d.iter().map(|x| x[7].min(0.25)).collect();
            let raw: Vec<f32> = bed.d.iter().map(|x| x[0]).collect();
            par(&mut m.d, n, |j, row| {
                for (i, o) in row.iter_mut().enumerate() {
                    let mut t = 0.0;
                    let mut c = 0.0;
                    for q in -(rad as i32)..=rad as i32 {
                        let (a, b) =
                            if dir == 0 { (i as i32 + q, j as i32) } else { (i as i32, j as i32 + q) };
                        if a < 0 || b < 0 || a >= n as i32 || b >= n as i32 {
                            continue;
                        }
                        t += old[b as usize * n + a as usize];
                        c += 1.0;
                    }
                    o[7] = if raw[j * n + i] > 1.5 && dir == 1 { raw[j * n + i] } else { t / c };
                }
            });
        }
        for pass in 0..260 {
            let old: Vec<f32> = m.d.iter().map(|x| x[5]).collect();
            let hs = s.hs;
            par(&mut m.d, n, |j, row| {
                for (i, o) in row.iter_mut().enumerate() {
                    let d = -o[7];
                    let (x, y) = (
                        (i as f32 - o[2]).clamp(0.0, n as f32 - 1.01),
                        (j as f32 - o[3]).clamp(0.0, n as f32 - 1.01),
                    );
                    let (a, b) = (x as usize, y as usize);
                    let (p, q) = (x - a as f32, y - b as f32);
                    let up = (old[b * n + a] * (1.0 - p) + old[b * n + (a + 1).min(n - 1)] * p) * (1.0 - q)
                        + (old[(b + 1).min(n - 1) * n + a] * (1.0 - p)
                            + old[(b + 1).min(n - 1) * n + (a + 1).min(n - 1)] * p)
                            * q;
                    let over = 1.25 * hs.max(o[6]) / 0.80 - d;
                    let _ = pass;
                    o[5] = if over > 0.0 && o[6] > 0.12 * hs {
                        (up.max(0.0) + dx).min(200.0)
                    } else if up > 0.0 {
                        (up - 2.5 * dx).max(-20.0)
                    } else {
                        (-d / 0.03 + 1.25 * hs / 0.024).clamp(-20.0, 0.0)
                    };
                }
            });
        }
        Shore { s, map: m, w, steps }
    }
}
