#![allow(non_snake_case)]
pub use almagest_math::bvh;
pub use almagest_math::vector;
pub mod more;
pub mod scene;
use vector::*;
use scene::*;
pub struct Lit {
    pub n: V,
    pub refl: V,
    pub tran: V,
    pub rough: f32,
    pub f0: f32,
}
fn cells(x: f32, y: f32) -> f32 {
    let (i, j) = (x.floor(), y.floor());
    let (mut a, mut b) = (9.0f32, 9.0f32);
    for q in -1..2 {
        for p in -1..2 {
            let (u, v) = (i + p as f32, j + q as f32);
            let h = |k: f32| 0.5 + 0.45 * noise(V(u * 7.31 + 0.5, v * 5.17 + 0.5, k));
            let (dx, dy) = (u + h(1.5) - x, v + h(8.5) - y);
            let d = dx * dx + dy * dy;
            if d < a {
                b = a;
                a = d;
            } else if d < b {
                b = d;
            }
        }
    }
    b.sqrt() - a.sqrt()
}
#[derive(Clone, Copy)]
pub struct Env {
    pub snow: f32,
    pub band: u32,
    pub time: f32,
    pub pix: f32,
}
pub fn dress(sc: &Scene, s: &Surf, p: V, env: &Env, far: f32, first: bool) -> Lit {
    let time = env.time;
    let m = &s.mat;
    let mut n = s.n;
    let (mut refl, mut tran, mut rough) = (m.refl * s.col, m.tran * s.col, m.rough);
    match m.kind {
        0 if m.vein == 4 => {
            let (u, v) = (s.uv[0], s.uv[1]);
            let q = u * (7.0 + 5.0 * v) + 0.5 * noise(V(u * 4.0, v * 6.0, 1.0));
            let l = smooth(0.62, 0.98, (q - q.floor() - 0.5).abs() * 2.0) * smooth(1.0, 0.3, v);
            refl = refl * (1.0 - 0.13 * l);
            tran = tran * (1.0 - 0.30 * l) * (1.0 + 0.12 * noise(V(u * 6.0, v * 9.0, 4.0)));
            let (a, c) = basis(n);
            let k = 0.11 * m.nv;
            n = (n + a * (k * noise(V(u * 11.0, v * 5.0, 3.0))) + c * (k * noise(V(u * 11.0, v * 5.0, 9.0))))
                .unit();
        }
        0 => {
            if m.vein > 0 {
                let (u, v) = (s.uv[0], s.uv[1]);
                let mid = (1.0 - (u.abs() / 0.05).min(1.0)).powi(2);
                let side = match m.vein {
                    1 => {
                        let q = (v - 0.32 * u.abs()) * m.nv;
                        let f = (q - q.floor() - 0.5).abs() * 2.0;
                        smooth(0.86, 1.0, f) * smooth(1.0, 0.6, u.abs())
                    }
                    2 => {
                        let q = u * m.nv;
                        smooth(0.6, 1.0, (q - q.floor() - 0.5).abs() * 2.0) * 0.6
                    }
                    _ => {
                        let a = u.abs().atan2(v + 0.02) * m.nv;
                        smooth(0.9, 1.0, (a - a.floor() - 0.5).abs() * 2.0)
                    }
                };
                let w = sat(mid + 0.45 * side);
                let net = if m.vein == 1 || m.vein == 3 {
                    smooth(0.16, 0.02, cells(u * 9.0, v * 24.0)) * (1.0 - w)
                } else {
                    0.0
                };
                tran = tran * (1.0 - 0.05 * net);
                refl = refl * (1.0 + 0.03 * net);
                refl = mix(refl, (refl * 1.45 + V::all(0.02)).min(V(0.30, 0.34, 0.22).max(refl)), 0.6 * w);
                tran = tran * (1.0 - 0.5 * w);
                let b = noise(V(u * 9.0, v * 30.0, 0.5));
                refl = refl * (1.0 + 0.10 * b);
                tran = tran * (1.0 + 0.10 * b);
                if m.spot > 0.0 {
                    let e = (u * u).min(1.0) * 0.30 + 0.22 * v * v;
                    let sick = 0.5 + 0.5 * noise(p * 2.7);
                    let k = 0.62 * noise(p * 41.0) + 0.38 * noise(p * 97.0) + e;
                    let t = smooth(1.0 - m.spot * (0.5 + sick), 1.16 - m.spot * (0.5 + sick), k);
                    let y = m.spot * sat(noise(p * 9.0) + 0.2);
                    refl = refl * V(1.0 + 0.7 * y, 1.0 + 0.22 * y, 1.0);
                    tran = tran * V(1.0 + 0.5 * y, 1.0 + 0.1 * y, 1.0);
                    refl = mix(refl, V(0.15, 0.088, 0.035), 0.8 * t);
                    tran = mix(tran, V(0.05, 0.02, 0.004), 0.8 * t);
                }
                let (a, c) = basis(n);
                n = (n
                    + a * (0.10 * noise(V(u * 5.0, v * 16.0, 3.0)))
                    + c * (0.10 * noise(V(u * 5.0, v * 16.0, 9.0))))
                .unit();
            }
        }
        1 => {
            let t = &sc.tex[m.tex];
            let w = smooth(-0.18, 0.18, noise(p * 1.3) + 0.4 * noise(p * 5.1));
            let at = |u: f32, v: f32| {
                let a = t.at(u, v);
                if w <= 0.0 {
                    return a;
                }
                let b = t.at(u + 0.37, v * 0.86 + 0.29);
                let mut o = [0.0; 4];
                for i in 0..4 {
                    o[i] = a[i] * (1.0 - w) + b[i] * w;
                }
                o
            };
            let c = at(s.uv[0], s.uv[1]);
            refl = V(c[0] * c[0], c[1] * c[1], c[2] * c[2]) * s.col;
            if m.bump > 0.0 && s.du.len() > 0.0 {
                let e = 1.0 / t.w as f32;
                let (hu, hv) = (
                    (at(s.uv[0] + e, s.uv[1])[3] - at(s.uv[0] - e, s.uv[1])[3]) / (2.0 * e) * m.bump,
                    (at(s.uv[0], s.uv[1] + e)[3] - at(s.uv[0], s.uv[1] - e)[3]) / (2.0 * e) * m.bump,
                );
                let (lu, lv) = (s.du.dot(s.du), s.dv.dot(s.dv));
                let g = s.du * (hu / lu.max(1e-9)) + s.dv * (hv / lv.max(1e-9));
                let gl = g.len();
                n = (n - g * (1.0f32.min(1.6 / gl.max(1e-6)))).unit();
            }
            {
                let wet = 0.24 * n.1 + 0.50 * n.2;
                let g = noise(p * 90.0);
                let up = s.local.2.max(0.0);
                let li = 0.55 * noise(p * 5.3)
                    + 0.45 * noise(p * 13.0)
                    + 0.35 * noise(p * 37.0)
                    + 0.25 * noise(p * 110.0);
                let lw = smooth(0.42, 0.56, li + 0.5 * m.lichen - 0.10) * (m.lichen * 1.6).min(1.0);
                if lw > 0.0 {
                    let hue = noise(p * 3.1);
                    refl = mix(
                        refl,
                        (if hue > 0.45 { V(0.36, 0.30, 0.10) } else { V(0.27, 0.30, 0.235) })
                            * (1.0 + 0.3 * g),
                        0.75 * lw,
                    );
                }
                if m.moss > 0.0 {
                    let k = 0.8 * fbm(p * 2.3, 4) + 0.35 * fbm(p * 19.0, 3) + wet
                        - 0.10 * (up - 0.8).max(0.0).min(7.0)
                        + 0.55 * (-up * 1.6).exp();
                    let w = smooth(0.0, 0.30, k - 0.80 + m.moss) * 0.94;
                    if w > 0.0 {
                        let q = p * 340.0;
                        n = (n + V(noise(q), noise(q + V(9.0, 3.0, 1.0)), noise(q + V(2.0, 8.0, 5.0)))
                            * (0.55 * w))
                            .unit();
                        refl = mix(
                            refl,
                            mix(
                                V(0.050, 0.085, 0.014),
                                V(0.115, 0.145, 0.030),
                                sat(0.5 + 0.7 * noise(p * 11.0) + 0.3 * g),
                            ) * (0.8 + 0.4 * sat(0.5 + g)),
                            w,
                        );
                        rough = 1.0;
                    }
                }
            }
        }
        2 if s.open < 0.97 => {
            let w = 1.0 - s.open;
            let q = V(p.0 / 8.5, p.1 / 8.5, p.2 / 14.0);
            let g = |d: V| noise(q + d) + 0.45 * noise((q + d) * 2.7);
            let (h, e) = (g(V::all(0.0)), 0.12);
            let t = V(g(V(e, 0.0, 0.0)) - h, g(V(0.0, e, 0.0)) - h, 0.0) * (0.55 / e);
            refl = refl * (1.0 - w * 0.42 + w * 0.42 * (h * 1.1).max(-1.0));
            n = (n - t * w).unit();
        }
        2 => {
            let k = 1.0 + 0.30 * fbm(p * 1.1, 3) + 0.45 * fbm(p * 17.0, 5);
            refl = refl * k;
            if m.bump > 0.0 {
                let e = 0.004;
                let f = |q: V| fbm(q * 14.0, 6) + 0.5 * fbm(q * 1.7, 3);
                let h = f(p);
                n = (n - V(f(p + V(e, 0.0, 0.0)) - h, f(p + V(0.0, e, 0.0)) - h, f(p + V(0.0, 0.0, e)) - h)
                    * (m.bump / e))
                    .unit();
            }
            if m.moss > 0.0 {
                let l = fbm(p * 9.0, 5) + 0.5 * n.2;
                let w = smooth(0.35, 0.5, l - 0.5 + m.moss);
                refl = mix(
                    refl,
                    if noise(p * 5.0) > 0.1 { V(0.24, 0.26, 0.19) } else { V(0.07, 0.10, 0.025) },
                    w * 0.85,
                );
            }
        }
        3 => {
            let q = |f: f32, a: f32, s: f32| {
                let x = V(p.0 * f + time * s, p.1 * f * 0.7, time * 0.7 + f);
                V(noise(x), noise(x + V(31.0, 7.0, 3.0)), 0.0) * a
            };
            n = (n + q(1.6, m.bump, 0.9) + q(5.3, m.bump * 0.7, 1.6) + q(17.0, m.bump * 0.4, 3.0)).unit();
        }
        8 => {
            let (u, v) = (s.uv[0], s.uv[1]);
            let w = m.nv.max(0.002);
            let q = s.local * (1.0 / w);
            let fp = far * env.pix / w;
            let (fu, fv) = if m.vein == 1 { (u * 34.0, v * 5.0) } else { (u * 46.0, v * 3.2) };
            let wob = 1.4 * noise(q * 1.3);
            let keep = |f: f32| sat(1.6 - 2.0 * f * fp);
            let f1 = noise(V(fu + wob, fv, 1.0)) * keep(14.0)
                + 0.6 * noise(V(fu * 2.7 + 2.0 * wob, fv * 2.1, 5.0)) * keep(38.0)
                + 0.4 * noise(V(fu * 6.1, fv * 5.3, 9.0)) * keep(90.0);
            let big = noise(q * 1.7 + V(3.0, 1.0, 7.0)) + 0.55 * noise(q * 4.3);
            let warts =
                smooth(0.30, 0.52, noise(q * 9.0) + 0.45 * noise(q * 21.0) * keep(21.0)) * m.spot * keep(9.0);
            let grain = noise(q * 60.0) * keep(60.0);
            let scale =
                smooth(0.1, 0.6, noise(V(fu * 0.55 + wob, fv * 3.4 - 0.6 * fu.sin(), 3.0)) + 0.25 * big)
                    * m.spot
                    * keep(8.0)
                    * if m.vein == 1 { 0.8 } else { 0.55 };
            let old = smooth(0.35, 0.95, big + 0.35 * f1);
            let rim = if m.vein == 0 { smooth(0.80, 1.0, v) } else { 0.0 };
            let k = 1.0 + 0.17 * f1 + 0.20 * big + 0.08 * grain;
            refl = refl * k;
            refl = mix(refl, refl * V(0.62, 0.50, 0.40), 0.75 * scale + 0.35 * rim);
            refl = mix(refl, (refl * 1.5 + V(0.10, 0.095, 0.075)).min(V::all(0.6)), 0.55 * warts);
            refl = mix(refl, refl * V(0.55, 0.43, 0.30), 0.55 * old);
            tran = tran * (k * (1.0 - 0.55 * scale) * (1.0 - 0.5 * old) * (1.0 + 0.9 * rim));
            let (a, c) = basis(n);
            let e = |d: V, f: f32| noise(q * f + d) * keep(f);
            n = (n
                + (a * (e(V(1.0, 2.0, 3.0), 3.1) * 0.16
                    + e(V(4.0, 0.0, 3.0), 11.0) * 0.15
                    + e(V(9.0, 2.0, 1.0), 37.0) * 0.16)
                    + c * (e(V(7.0, 2.0, 3.0), 3.1) * 0.16
                        + e(V(1.0, 8.0, 3.0), 11.0) * 0.15
                        + e(V(5.0, 5.0, 1.0), 37.0) * 0.16))
                    * m.bump
                + a * (0.18 * f1 * m.bump))
                .unit();
            rough = (m.rough + 0.22 * big + 0.35 * scale + 0.2 * warts + 0.10 * f1).max(0.16).min(1.0);
        }
        6 => {
            let q = p * 23.0;
            n = (n
                + V(noise(q), noise(q + V(9.0, 3.0, 1.0)), noise(q + V(2.0, 8.0, 5.0))) * (0.05 * m.bump)
                + V(noise(p * 90.0), noise(p * 90.0 + V(5.0, 5.0, 1.0)), 0.0) * (0.02 * m.bump))
                .unit();
        }
        7 => {
            let (c, k, r) =
                more::melt(m.refl * s.col, m.tran, m.nv, m.moss, p, n, (far * env.pix).max(0.0015));
            refl = c;
            n = k;
            rough = r;
            tran = V::all(0.0);
        }
        5 => {
            let q = if m.tex > 0 { s.local } else { p };
            let (c, k, r) = more::rock(
                m.refl * s.col,
                m.tran * s.col,
                m.nv,
                m.bump,
                m.moss,
                m.lichen,
                m.spot,
                q,
                n,
                (far * env.pix).max(0.0015),
                first,
            );
            refl = c;
            n = k;
            rough = r * m.rough;
            tran = V::all(0.0);
        }
        _ => {
            rough = m.rough;
            if m.spot > 0.0 {
                let q = p * 55.0;
                let g = fbm(q, 4);
                let e = V(
                    noise(p * 210.0),
                    noise(p * 210.0 + V(9.0, 3.0, 1.0)),
                    noise(p * 210.0 + V(2.0, 8.0, 5.0)),
                );
                refl = refl * (1.0 + m.spot * (0.9 * g + 0.25 * e.0));
                n = (n + e * (0.16 * m.spot)).unit();
                rough = (rough + 0.15 * g).max(0.15).min(1.0);
            }
        }
    }
    if env.snow > 0.0 && m.kind != 3 {
        let k = n.2
            + 0.22 * noise(p * 3.0)
            + 0.16 * noise(p * 17.0)
            + if m.kind == 2 {
                0.6
            } else if m.kind == 0 {
                0.30
            } else {
                0.05
            };
        if m.kind == 2 {
            n = (n + s.ng * 2.2).unit();
        }
        let w = smooth(0.92 - 0.75 * env.snow, 1.08 - 0.75 * env.snow, k);
        if w > 0.0 {
            refl = mix(refl, V(0.84, 0.86, 0.885), w);
            tran = tran * (1.0 - 0.7 * w);
            rough = rough * (1.0 - w) + 0.7 * w;
            let q = p * 60.0;
            n = (n + V(noise(q), noise(q + V(9.0, 3.0, 1.0)), 0.0) * (0.12 * w)).unit();
        }
    }
    if env.band == 1 && m.kind != 3 {
        let l = refl.lum();
        let snowy = l > 0.7;
        if m.kind == 0 && !snowy {
            let g = sat(1.6 * (refl.1 - 0.6 * refl.0) / refl.1.max(1e-4));
            refl = V::all(0.40 + 0.07 * g);
            tran = V::all(0.36 + 0.08 * g);
        } else if !snowy {
            refl = V::all((0.10 + 1.25 * l).min(0.55));
        } else {
            refl = V::all(0.78);
        }
    }
    if n.dot(s.ng) < 0.05 {
        n = (n + s.ng * (0.05 - n.dot(s.ng))).unit();
    }
    let c = refl.max(tran);
    let top = c.0.max(c.1).max(c.2);
    let lim = if env.snow > 0.0 { 0.90 } else { 0.66 };
    let sum = (refl.0 + tran.0).max(refl.1 + tran.1).max(refl.2 + tran.2);
    if top > lim {
        refl = refl * (lim / top);
        tran = tran * (lim / top);
    } else if sum > 0.95 {
        refl = refl * (0.95 / sum);
        tran = tran * (0.95 / sum);
    }
    Lit { n, refl, tran, rough, f0: m.f0 }
}
