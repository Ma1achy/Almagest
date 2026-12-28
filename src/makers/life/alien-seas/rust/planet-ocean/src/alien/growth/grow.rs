use super::mesh::*;
use crate::core::*;
use planet_water::noise::{grad2, grad3, Rand};
use std::f32::consts::{PI, TAU};
pub fn r(q: &mut Rand, a: f32, b: f32) -> f32 {
    a + (b - a) * q.u() as f32
}
pub fn way(q: &mut Rand) -> V3 {
    unit([q.n() as f32, q.n() as f32, q.n() as f32])
}
#[derive(Clone, Copy, Default, Debug)]
pub struct Parts {
    pub stem: u16,
    pub blade: u16,
    pub bulb: u16,
    pub tip: u16,
}
pub fn wander(o: V3, d: V3, len: f32, n: usize, pull: V3, wild: f32, q: &mut Rand) -> Vec<V3> {
    let s = len / n as f32;
    let (a, b) = (r(q, 0.0, 99.0), r(q, 0.0, 99.0));
    let mut p = o;
    let mut d = unit(d);
    let mut v = vec![p];
    for i in 0..n {
        let t = i as f32 / n as f32 * 3.0;
        d = unit(add(
            add(d, pull, 1.0 / n as f32),
            [grad2(t, a, 1), grad2(t, b, 2), grad2(t, a + b, 3)],
            wild * 3.0 / n as f32,
        ));
        p = add(p, d, s);
        v.push(p);
    }
    v
}
#[derive(Clone, Debug)]
pub struct Stalk {
    pub high: f32,
    pub thick: f32,
    pub gap: [f32; 2],
    pub blades: [f32; 2],
    pub blade: [f32; 2],
    pub float: f32,
    pub lean: f32,
    pub trail: f32,
    pub ruffle: f32,
    pub bare: f32,
}
#[allow(clippy::too_many_arguments)]
pub fn blade(
    m: &mut Mesh,
    o: V3,
    d: V3,
    flow: V3,
    len: f32,
    wide: f32,
    ruffle: f32,
    hang: f32,
    h: u16,
    e: f32,
    q: &mut Rand,
) {
    let nu = ((len / (e * 26.0).max(0.012)).sqrt() * 2.2).ceil().clamp(3.0, 22.0) as usize;
    let nv = if e < 0.004 {
        6
    } else if e < 0.02 {
        4
    } else {
        2
    };
    let mut p = o;
    let mut d = unit(d);
    let mut c = vec![(p, d)];
    let twist = r(q, -1.2, 1.2);
    for _ in 0..nu {
        d = unit(add(add(d, flow, 1.6 / nu as f32), [0.0, 0.0, -1.0], hang / nu as f32));
        p = add(p, d, len / nu as f32);
        c.push((p, d));
    }
    let (w0, f) = (r(q, 0.0, TAU), r(q, 5.0, 9.0));
    let side0 = unit(cross(c[0].1, [0.3, 0.2, 1.0]));
    let torn = r(q, 0.86, 1.0);
    m.sheet(nu, nv, h, false, &|u, v| {
        let k = u * nu as f32;
        let i = (k as usize).min(nu - 1);
        let t = k - i as f32;
        let (p, d) = (mix3(c[i].0, c[i + 1].0, t), unit(mix3(c[i].1, c[i + 1].1, t)));
        let s0 = unit(add(side0, d, -dot(side0, d)));
        let b = cross(d, s0);
        let a = twist * u;
        let s = add(mul(s0, a.cos()), b, a.sin());
        let nn = cross(d, s);
        let x = 2.0 * v - 1.0;
        let w = wide
            * 0.5
            * (u * 7.0 + 0.12).min(1.0)
            * (1.0 - u.powf(2.6)).max(0.0).sqrt()
            * if u > torn { 0.6 } else { 1.0 };
        let z = ruffle
            * wide
            * x
            * x
            * ((u * f * TAU + w0 + if x > 0.0 { 1.9 } else { 0.0 }).sin())
            * (u * 6.0).min(1.0)
            + 0.10 * wide * x.abs();
        (add(add(p, s, x * w), nn, z), 1.0, 0.0)
    });
}
pub fn stalk(k: &Stalk, up: f32, flow: V3, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let all = k.high + k.trail;
    let n = ((all / 0.55) as usize).clamp(8, 90);
    let ph = r(q, 0.0, 99.0);
    let bow = k.lean * r(q, 0.6, 1.5);
    let dir = [flow[0], flow[1], 0.0];
    let mut path = vec![[0.0f32; 3]];
    let step = all / n as f32;
    for i in 0..n {
        let u = (i as f32 + 0.5) * step;
        let p = *path.last().expect("the path starts at its base");
        let t = u / k.high;
        let lean = bow * t.powf(1.3);
        let w = [0.16 * grad2(u / 4.0, ph, 4), 0.16 * grad2(u / 4.0, ph, 5), 0.0];
        let mut d = unit(add(add([0.0, 0.0, 1.0], dir, lean), w, 1.0));
        if p[2] > up - 0.25 {
            d = unit([dir[0] + w[0] * 2.5, dir[1] + w[1] * 2.5, (up - 0.10 - p[2]) * 1.2]);
        }
        path.push(add(p, d, step));
    }
    let at = |u: f32| {
        let x = (u / all).clamp(0.0, 0.9999) * n as f32;
        let i = x as usize;
        (mix3(path[i], path[i + 1], x - i as f32), unit(add(path[i + 1], path[i], -1.0)))
    };
    let sd = sides(k.thick, e, 10);
    let tw = r(q, 2.0, 4.0);
    m.tube(&path, &|u| k.thick * (1.0 - 0.72 * u), sd, h.stem, 1.0, 0.0, &|u, a| {
        0.80 + 0.20 * (3.0 * a + u * all * tw).cos().abs()
    });
    for _ in 0..9 {
        let a = r(q, 0.0, TAU);
        let l = k.thick * r(q, 4.0, 9.0);
        let p = wander([0.0, 0.0, k.thick * 1.5], [a.cos(), a.sin(), -0.25], l, 4, [0.0, 0.0, -1.1], 0.6, q);
        m.round(&p, k.thick * 0.7, k.thick * 0.22, sides(k.thick * 0.6, e, 6), h.stem);
    }
    let mut u = k.high * k.bare * r(q, 0.8, 1.2) + 0.1;
    while u < all - 0.05 {
        let t = (u / k.high).min(1.0);
        let (p, d) = at(u);
        let a = u * 2.4 + ph;
        let (x, y) = basis(d);
        let s = add(mul(x, a.cos()), y, a.sin());
        let big = r(q, 0.65, 1.25) * mix(0.75, 1.0, t);
        let f = k.float * big;
        let foot = add(p, s, k.thick * 0.8 + f * 1.6);
        m.round(
            &[p, add(p, s, k.thick + f * 0.4), foot],
            k.thick * 0.28,
            k.thick * 0.22,
            sides(k.thick * 0.3, e, 5),
            h.stem,
        );
        if f > 0.6 * e {
            let nb = sides(f, e, 12);
            m.lathe(add(foot, s, -f), s, (nb / 2).max(3), nb, h.bulb, 0.0, &|u, _| {
                let a = PI * u;
                (f * 0.62 * a.sin().max(0.0).powf(0.75), f * 1.5 * (1.0 - a.cos()) * 0.9)
            });
        }
        let nb = mix(k.blades[0], k.blades[1], t);
        let nb = nb as usize + ((q.u() as f32) < nb.fract()) as usize;
        for j in 0..nb.max(1) {
            let c = a + (j as f32 - 0.5 * (nb as f32 - 1.0)) * 0.9;
            let s = add(mul(x, c.cos()), y, c.sin());
            blade(
                &mut m,
                add(foot, s, f * 0.9),
                unit(add(s, d, 0.55)),
                mul(flow, r(q, 0.5, 1.5)),
                k.blade[0] * big,
                k.blade[1] * big,
                k.ruffle,
                r(q, 0.1, 0.9),
                h.blade,
                e,
                q,
            );
        }
        u += mix(k.gap[0], k.gap[1], t * t) * r(q, 0.6, 1.4);
    }
    m
}
#[derive(Clone, Debug)]
pub struct Branch {
    pub len: f32,
    pub thick: f32,
    pub orders: u32,
    pub kids: [f32; 2],
    pub angle: f32,
    pub short: f32,
    pub thin: f32,
    pub pull: V3,
    pub wild: f32,
    pub flat: f32,
    pub from: f32,
    pub taper: f32,
}
#[allow(clippy::too_many_arguments)]
pub fn branch(
    m: &mut Mesh,
    k: &Branch,
    o: V3,
    d: V3,
    len: f32,
    thick: f32,
    order: u32,
    plane: V3,
    h: u16,
    e: f32,
    q: &mut Rand,
    end: &mut dyn FnMut(&mut Mesh, V3, V3, u32, &mut Rand),
) {
    if thick * k.taper.max(0.3) < 0.22 * e && order > 0 {
        return;
    }
    let n = ((len / (e * 40.0).max(0.01)).sqrt() * 2.0).ceil().clamp(3.0, 16.0) as usize;
    let p = wander(o, d, len, n, k.pull, k.wild, q);
    m.tube(&p, &|u| thick * mix(1.0, k.taper, u), sides(thick, e, 9), h, 1.0, 0.0, &|_, _| 1.0);
    let tip = *p.last().expect("the stem includes its base");
    let td = unit(add(tip, p[n - 1], -1.0));
    end(m, tip, td, order, q);
    if order + 1 >= k.orders {
        return;
    }
    let c = r(q, k.kids[0], k.kids[1]).round() as usize;
    let mut side = if q.u() < 0.5 { 1.0 } else { -1.0f32 };
    for i in 0..c {
        let u = mix(k.from, 0.98, (i as f32 + r(q, 0.1, 0.9)) / c as f32);
        let x = u * n as f32;
        let j = (x as usize).min(n - 1);
        let b = mix3(p[j], p[j + 1], x - j as f32);
        let t = unit(add(p[j + 1], p[j], -1.0));
        let (a0, a1) = basis(t);
        let w = r(q, 0.0, TAU);
        let any = add(mul(a0, w.cos()), a1, w.sin());
        let inp = mul(unit(cross(plane, t)), side);
        side = -side;
        let s = unit(mix3(any, inp, k.flat));
        let an = k.angle * r(q, 0.7, 1.25);
        branch(
            m,
            k,
            b,
            add(mul(t, an.cos()), s, an.sin()),
            len * k.short * r(q, 0.6, 1.25) * (1.15 - 0.5 * u),
            thick * k.thin * r(q, 0.8, 1.1),
            order + 1,
            plane,
            h,
            e,
            q,
            end,
        );
    }
}
pub fn mat(half: f32, thick: f32, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let s = (q.u() * 1e6) as u32;
    let mut m = Mesh::default();
    let n = ((half * 2.0 / (e * 9.0).max(0.05)) as usize).clamp(12, 150);
    let edge = |x: f32, y: f32| {
        let a = y.atan2(x);
        half * (0.70
            + 0.22 * grad2(1.6 * a.cos() + 7.0, 1.6 * a.sin(), s)
            + 0.12 * grad2(4.7 * a.cos(), 4.7 * a.sin() + 3.0, s)
            + 0.06 * grad2(13.0 * a.cos(), 13.0 * a.sin(), s))
    };
    for low in [true, false] {
        m.sheet(n / 2, n * 2, if low { h.stem } else { h.blade }, true, &|u, v| {
            let a = v * TAU;
            let (c, z) = (a.cos(), a.sin());
            let r = edge(c, z) * u.max(0.001);
            let (x, y) = (r * c, r * z);
            let body = thick * (1.0 - u.powi(5)).max(0.0).sqrt();
            let l = 0.55 * grad2(x / 1.4, y / 1.4, s ^ 3)
                + 0.4 * grad2(x / 0.5, y / 0.5, s ^ 4)
                + 0.22 * grad2(x / 0.19, y / 0.19, s ^ 5);
            if low {
                ([x, y, -body * (0.62 + 0.5 * l) - 0.02], 0.0, 0.0)
            } else {
                ([x, y, 0.10 * body + 0.02], 0.0, 0.0)
            }
        });
    }
    m
}
pub fn roots(len: f32, thick: f32, flow: V3, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let k = Branch {
        len,
        thick,
        orders: 3,
        kids: [12.0, 24.0],
        angle: 0.55,
        short: 0.34,
        thin: 0.40,
        pull: add([0.0, 0.0, -2.6], flow, 1.0),
        wild: 0.75,
        flat: 0.0,
        from: 0.06,
        taper: 0.25,
    };
    let n = 1 + (q.u() * 3.0) as usize;
    for _ in 0..n {
        let d = [0.25 * q.n() as f32, 0.25 * q.n() as f32, -1.0];
        let l = len * r(q, 0.35, 1.0);
        let bulbs = q.u() < 0.35;
        branch(
            &mut m,
            &k,
            [0.0; 3],
            d,
            l,
            thick * r(q, 0.6, 1.1),
            0,
            [0.0, 0.0, 1.0],
            h.stem,
            e,
            q,
            &mut |m, p, d, o, q| {
                if o == 1 && bulbs && q.u() < 0.4 {
                    let b = thick * r(q, 0.7, 1.3);
                    if b > e {
                        let n = sides(b, e, 9);
                        m.lathe(p, d, (n / 2).max(3), n, h.tip, 0.4, &|u, _| {
                            (b * (PI * u).sin().max(0.0).powf(0.8), 3.2 * b * u)
                        });
                    }
                }
            },
        );
    }
    m
}
#[derive(Clone, Debug)]
pub struct Basket {
    pub high: f32,
    pub wide: f32,
    pub cords: usize,
    pub turns: f32,
    pub rings: usize,
    pub cord: f32,
    pub belly: f32,
    pub flare: f32,
    pub lean: f32,
}
pub fn basket(k: &Basket, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let s = (q.u() * 1e6) as u32;
    let ln = [k.lean * q.n() as f32, k.lean * q.n() as f32];
    let rad = |u: f32| {
        k.wide * (0.30 + 0.70 * (-((u - k.belly) / 0.42).powi(2)).exp() + k.flare * smooth(0.72, 1.0, u))
    };
    let at = |u: f32, a: f32, o: f32| {
        let (c, z) = (a.cos(), a.sin());
        let lump =
            1.0 + 0.20 * grad3(1.3 * c, 1.3 * z, u * 3.0, s) + 0.08 * grad3(4.0 * c, 4.0 * z, u * 9.0, s ^ 1);
        let r = rad(u) * lump + o;
        let top = 0.10 * grad2(1.5 * c, 1.5 * z, s ^ 2) * smooth(0.6, 1.0, u);
        [r * c + ln[0] * u * u * k.high, r * z + ln[1] * u * u * k.high, (u + top) * k.high]
    };
    let nu = ((k.high / (e * 14.0).max(0.02)) as usize).clamp(10, 46);
    let sd = sides(k.cord, e, 7);
    for w in [-1.0f32, 1.0] {
        for i in 0..k.cords {
            let a0 = TAU * (i as f32 + 0.35 * r(q, -1.0, 1.0)) / k.cords as f32;
            let stop = r(q, 0.86, 1.0);
            let p: Vec<V3> = (0..=nu)
                .map(|j| {
                    let u = stop * j as f32 / nu as f32;
                    at(
                        u,
                        a0 + w * k.turns * u * TAU + 0.10 * grad2(u * 5.0, i as f32 * 3.3, s ^ 5),
                        w * 0.55 * k.cord,
                    )
                })
                .collect();
            let t = r(q, 0.7, 1.25);
            m.tube(&p, &|u| k.cord * t * (1.25 - 0.55 * u), sd, h.stem, 1.0, 0.0, &|u, a| {
                1.0 + 0.18 * (u * 40.0 + a * 2.0 + i as f32).sin()
            });
        }
    }
    for i in 0..k.rings {
        let u = (i as f32 + 0.6 * r(q, 0.0, 1.0)) / k.rings as f32;
        let n = nu.max(18);
        let p: Vec<V3> = (0..=n)
            .map(|j| {
                at(u + 0.012 * grad2(j as f32 * 0.4, i as f32, s ^ 8), TAU * (j % n) as f32 / n as f32, 0.0)
            })
            .collect();
        m.tube(&p, &|_| k.cord * 0.72, sd, h.stem, 1.0, 0.0, &|_, _| 1.0);
    }
    let nv = 4 * k.cords.min(12);
    let fine = e < 0.25 * k.cord;
    let (mu, mv) = if fine { (nu * 3, (nv * 3).min(190)) } else { (nu, nv) };
    let cells_ = [k.rings.max(3) as f32, k.cords as f32];
    for inner in [false, true] {
        m.sheet(mu, mv, if inner { h.blade } else { h.stem }, true, &|u, v| {
            let a = v * TAU;
            let puff = ((u * cells_[0] * PI).sin() * (a * cells_[1] * 0.5 + 3.0 * u).sin()).abs().sqrt();
            let lump = grad3(2.2 * a.cos(), 2.2 * a.sin(), u * 7.0, s ^ 9);
            let o = if inner { -3.2 * k.cord } else { k.cord * (1.1 * puff - 1.5 + 1.2 * lump) };
            let lip = smooth(0.93, 1.0, u);
            (at(u * 0.985, a, mix(o, -1.8 * k.cord, lip)), 0.5 * smooth(0.80, 1.0, u), 0.0)
        });
    }
    m
}
pub fn combs(
    high: f32,
    post: f32,
    reach: f32,
    tiers: usize,
    h: Parts,
    e: f32,
    flow: V3,
    q: &mut Rand,
) -> Mesh {
    let mut m = Mesh::default();
    let path = wander([0.0; 3], [0.0, 0.0, 1.0], high, 14, [0.0, 0.0, 0.8], 0.35, q);
    m.tube(&path, &|u| post * (1.25 - 0.8 * u), sides(post, e, 12), h.stem, 1.0, 0.0, &|u, a| {
        1.0 + 0.12 * (a * 5.0 + 9.0 * u).sin()
    });
    let fa = flow[1].atan2(flow[0]);
    for t in 0..tiers {
        let u = mix(0.22, 0.99, (t as f32 + r(q, 0.0, 0.6)) / tiers as f32);
        let x = u * 14.0;
        let j = (x as usize).min(13);
        let c = mix3(path[j], path[j + 1], x - j as f32);
        let rr = reach * (1.0 - 0.55 * u) * r(q, 0.75, 1.15);
        let n = 7 + (q.u() * 6.0) as usize;
        let wound = r(q, 0.0, 1.0);
        for i in 0..n {
            let w = (i as f32 / (n - 1) as f32 - 0.5) * 2.0 + r(q, -0.10, 0.10);
            let a = fa + w * 2.1;
            let bitten = (q.u() as f32) < 0.10 + 0.10 * wound;
            let l = rr * (1.0 - 0.35 * w * w) * r(q, 0.70, 1.15) * if bitten { r(q, 0.35, 0.7) } else { 1.0 };
            let d = [a.cos(), a.sin(), 0.10];
            let side = cross(unit(d), [0.0, 0.0, 1.0]);
            let (sag, curl, yaw) = (r(q, 0.2, 0.7), r(q, 0.5, 1.25), r(q, -0.22, 0.22));
            const K: usize = 14;
            let mut p = vec![c];
            let mut at = c;
            for k in 0..K {
                let s = (k as f32 + 0.5) / K as f32;
                let turn = -sag * 0.6 + (sag + 0.9) * s + curl * s * s * s * 2.0;
                let go = add(add(mul(unit(d), turn.cos()), [0.0, 0.0, 1.0], turn.sin()), side, yaw * s);
                at = add(add(at, unit(go), l / K as f32), [flow[0], flow[1], 0.0], 0.10 * l * s / K as f32);
                p.push(at);
            }
            let th = post * 0.085;
            m.tube(&p, &|u| th * (1.0 - 0.72 * u), sides(th, e, 6), h.stem, 1.0, 0.0, &|u, _| {
                1.0 + 0.10 * (u * 60.0).sin()
            });
            let long = (0.16 * rr).min(l * 0.3);
            let swell = |s: f32| (PI * (0.10 + 0.86 * s)).sin().max(0.05);
            let gap = (long * 0.13).max(1.6 * e);
            let rows = ((l / gap) as usize).clamp(3, 60);
            if long * 0.10 > 0.35 * e {
                for k in 1..rows {
                    let s = k as f32 / rows as f32;
                    let x = s * K as f32;
                    let g = (x as usize).min(K - 1);
                    let b = mix3(p[g], p[g + 1], x - g as f32);
                    let along = unit(add(p[g + 1], p[g], -1.0));
                    let up = cross(side, along);
                    for z in [-1.0f32, 1.0] {
                        if q.u() < 0.06 {
                            continue;
                        }
                        let len = long * swell(s) * r(q, 0.75, 1.15);
                        let out = unit(add(add(mul(side, z), along, 0.55), up, r(q, 0.15, 0.55)));
                        let wide = len * 0.10;
                        m.sheet(3, 1, h.blade, false, &|u, v| {
                            let mid = add(add(b, out, len * u), up, len * 0.28 * u * u);
                            (add(mid, along, (v - 0.5) * 2.0 * wide * (1.0 - 0.85 * u)), 1.0, 0.0)
                        });
                    }
                }
            } else {
                m.sheet(8, 2, h.blade, false, &|u, v| {
                    let x = u * K as f32;
                    let g = (x as usize).min(K - 1);
                    let b = mix3(p[g], p[g + 1], x - g as f32);
                    (add(b, side, (v - 0.5) * 1.5 * long * swell(u)), 1.0, 0.0)
                });
            }
        }
    }
    m
}
pub fn fan(size: f32, across: V3, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let k = Branch {
        len: size * 0.42,
        thick: size * 0.020,
        orders: 5,
        kids: [3.0, 5.0],
        angle: 0.62,
        short: 0.66,
        thin: 0.66,
        pull: [0.0, 0.0, 0.35],
        wild: 0.45,
        flat: 0.94,
        from: 0.28,
        taper: 0.62,
    };
    branch(
        &mut m,
        &k,
        [0.0; 3],
        [0.0, 0.0, 1.0],
        k.len,
        k.thick,
        0,
        across,
        h.stem,
        e,
        q,
        &mut |m, p, d, o, _| {
            if o >= 3 {
                let b = size * 0.0065;
                if b > 0.4 * e {
                    m.lathe(p, d, 3, 5, h.tip, 0.3, &|u, _| (b * (PI * u).sin(), 3.0 * b * u));
                }
            }
        },
    );
    m
}
pub fn shelves(size: f32, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let n = 2 + (q.u() * 5.0) as usize;
    let mut y = 0.0;
    for i in 0..n {
        let s = size * r(q, 0.45, 1.0);
        let (sd, off) = ((q.u() * 1e6) as u32, r(q, -0.35, 0.35) * size);
        let nv = ((s / (e * 9.0).max(0.004)) as usize).clamp(10, 60);
        let nu = nv / 2 + 2;
        for low in [false, true] {
            m.sheet(nu, nv, if low { h.blade } else { h.stem }, false, &|u, v| {
                let a = (v - 0.5) * PI * 1.04;
                let rim = s * (0.86 + 0.16 * grad2(a * 1.5, 0.3, sd) + 0.07 * grad2(a * 5.0, 0.7, sd));
                let l = rim * u;
                let t = s * 0.085 * (1.0 - u * u * 0.93) * if low { -1.0 } else { 0.55 };
                let ring = 0.008 * s * (u * 34.0 + 2.0 * grad2(a * 2.0, u * 3.0, sd ^ 2)).sin();
                let x = y + t + ring + s * (0.16 * u * u + 0.07 * u * grad2(a * 2.6, 1.7, sd ^ 1));
                (
                    [x, off + l * a.sin(), l * a.cos() - 0.02 * s],
                    smooth(0.6, 1.0, u) * 0.5,
                    if low { smooth(0.72, 0.98, u) } else { 0.0 },
                )
            });
        }
        y += s * r(q, 0.22, 0.50);
        let _ = i;
    }
    m
}
pub fn tubes(size: f32, count: usize, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    for _ in 0..count {
        let a = r(q, 0.0, TAU);
        let d = size * 0.34 * (q.u() as f32).sqrt();
        let l = size * r(q, 0.35, 1.0);
        let th = size * r(q, 0.010, 0.019);
        let out = [a.cos() * r(q, 0.1, 0.55), a.sin() * r(q, 0.1, 0.55), 1.0];
        let p = wander([d * a.cos(), d * a.sin(), -0.05 * size], out, l, 12, [0.0, 0.0, 0.9], 0.7, q);
        let w = r(q, 0.0, 9.0);
        m.tube(&p, &|u| th * (0.72 + 0.45 * u), sides(th, e, 12), h.stem, 1.0, 0.0, &|u, _| {
            1.0 + 0.10 * (u * 46.0 + w).sin().powi(5)
        });
        if q.u() < 0.72 {
            let t = *p.last().expect("the stem includes its base");
            let d = unit(add(t, p[11], -1.0));
            let pl = th * r(q, 5.0, 9.0);
            let lobes = if e < th * 0.4 { 4 } else { 2 };
            let sp = r(q, 0.0, PI);
            for i in 0..lobes {
                let (x, y) = basis(d);
                let a = sp + PI * i as f32 / lobes as f32;
                let s = add(mul(x, a.cos()), y, a.sin());
                let nb = cross(d, s);
                m.sheet(9, 8, h.tip, false, &|u, v| {
                    let x = 2.0 * v - 1.0;
                    let w = pl * 0.30 * (PI * u.powf(0.8)).sin().max(0.0).powf(0.7);
                    (
                        add(
                            add(add(t, d, pl * u - th * 0.5), s, x * w),
                            nb,
                            0.16 * w * (9.0 * u + 3.0 * x).sin() + 0.35 * w * x * x,
                        ),
                        1.0,
                        u,
                    )
                });
            }
        }
    }
    m
}
pub fn tuft(size: f32, count: usize, wide: f32, flow: V3, h: u16, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    for _ in 0..count {
        let a = r(q, 0.0, TAU);
        let s = r(q, 0.0, 0.16) * size;
        let l = size * r(q, 0.4, 1.0);
        let lean = r(q, 0.1, 0.8);
        blade(
            &mut m,
            [s * a.cos(), s * a.sin(), -0.01],
            [a.cos() * lean, a.sin() * lean, 1.0],
            mul(flow, r(q, 0.2, 0.9)),
            l,
            wide * r(q, 0.7, 1.3),
            0.12,
            r(q, 0.0, 0.5),
            h,
            e,
            q,
        );
    }
    m
}
pub fn dome(size: f32, high: f32, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let s = (q.u() * 1e6) as u32;
    let nv = ((size * 3.0 / (e * 8.0).max(0.004)) as usize).clamp(14, 90);
    let neck = r(q, 0.55, 0.9);
    m.sheet(nv / 2, nv, h.stem, true, &|u, v| {
        let a = v * TAU;
        let (c, z) = (a.cos(), a.sin());
        let t = (u * 1.0).min(1.0);
        let prof = if t < 0.5 {
            mix(neck, 1.0, smooth(0.0, 0.9, t * 2.0))
        } else {
            (1.0 - ((t - 0.5) * 2.0).powi(3)).max(0.0).sqrt()
        };
        let hh = if t < 0.5 { t * 1.2 } else { 0.6 + 0.4 * (PI * (t - 0.5)).sin() };
        let knob = grad3(2.6 * c, 2.6 * z, hh * 3.4, s ^ 1);
        let l = 1.0
            + 0.13 * grad3(1.2 * c, 1.2 * z, hh * 1.6, s)
            + 0.17 * (0.35 - knob.abs())
            + 0.05 * (0.3 - grad3(7.0 * c, 7.0 * z, hh * 9.0, s ^ 6).abs())
            + 0.02 * (hh * high / size * 30.0 + 3.0 * grad2(c * 2.0, z * 2.0, s ^ 2)).sin();
        let r = size * 0.5 * prof * l;
        (
            [
                r * c,
                r * z,
                high * (hh * (0.92 + 0.12 * grad2(r * c / size * 5.0, r * z / size * 5.0, s ^ 4)))
                    - 0.1 * high,
            ],
            0.0,
            sat(1.4 - u * 1.4),
        )
    });
    m
}
pub fn curtain(len: f32, wide: f32, flow: V3, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let n = (wide / 0.05).clamp(5.0, 46.0) as usize;
    let s = (q.u() * 1e6) as u32;
    let turn = r(q, -0.6, 0.6);
    for i in 0..n {
        let x = (i as f32 / n as f32 - 0.5) * wide + 0.02 * q.n() as f32;
        let y = 0.35 * wide * grad2(x / wide * 2.0, 0.5, s) + turn * x;
        let l =
            len * (0.30 + 0.9 * (0.5 + grad2(x / wide * 3.5, 1.5, s ^ 1))).clamp(0.06, 1.2) * r(q, 0.5, 1.1);
        let p = wander(
            [x, y, 0.34],
            [0.1 * q.n() as f32, 0.1 * q.n() as f32, -1.0],
            l + 0.34,
            10,
            add([0.0, 0.0, -0.9], flow, 1.2),
            0.55,
            q,
        );
        let th = 0.010 * r(q, 0.5, 1.7);
        let w0 = r(q, 0.0, 9.0);
        m.tube(&p, &|u| th * (1.2 - u), sides(th, e, 6), h.stem, 0.55, 0.5, &|u, _| {
            1.0 + 0.45 * (u * 31.0 + w0).sin().powi(3)
        });
        if q.u() < 0.55 {
            let j = 4 + (q.u() * 5.0) as usize;
            blade(
                &mut m,
                p[j],
                [q.n() as f32 * 0.4, q.n() as f32 * 0.4, -1.0],
                flow,
                l * r(q, 0.25, 0.7),
                0.022 * r(q, 0.5, 1.8),
                0.35,
                0.8,
                h.blade,
                e,
                q,
            );
        }
    }
    m
}
pub fn hanger(size: f32, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let b = size * 0.11;
    let n = sides(b, e, 22);
    let l = r(q, 1.6, 3.0);
    m.lathe([0.0, 0.0, 0.3 * b], [0.0, 0.0, -1.0], 12, n, h.stem, 0.3, &|u, a| {
        let x = (PI * (0.06 + 0.9 * u)).sin().max(0.0).powf(0.55);
        (b * (0.55 + 0.45 * u) * x * (1.0 + 0.05 * (a * 11.0).cos()), b * l * u)
    });
    if e < 0.03 {
        let lobes = 5.0 + (q.u() as f32 * 4.0).floor();
        m.lathe([0.0, 0.0, 0.03 * b], [0.0, 0.0, -1.0], 8, n.max(14), h.tip, 0.7, &|u, a| {
            (
                b * (0.50
                    + 1.15 * (1.0 - u).powi(4) * (1.0 + 0.45 * (a * lobes).cos() + 0.2 * (a * 3.0).sin())),
                0.75 * b * u,
            )
        });
    }
    let c = 9 + (q.u() * 12.0) as usize;
    for i in 0..c {
        let a = TAU * (i as f32 + r(q, -0.2, 0.2)) / c as f32;
        let d = [a.cos(), a.sin(), -0.25];
        let p = wander(
            [0.75 * b * a.cos(), 0.75 * b * a.sin(), 0.3 * b - b * l * 0.97],
            d,
            size * r(q, 0.5, 1.0),
            12,
            [0.0, 0.0, -0.75],
            0.4,
            q,
        );
        m.tube(&p, &|u| b * 0.13 * (1.0 - 0.85 * u), sides(b * 0.12, e, 7), h.blade, 1.0, 0.8, &|_, _| {
            1.0
        });
        if q.u() < 0.6 {
            for j in 3..12 {
                let t = p[j];
                m.sheet(2, 2, h.tip, false, &|u, v| (add(t, [0.0, 0.0, -1.0], b * 0.5 * u), 1.0, v));
            }
        }
    }
    m
}
pub fn diver(h: Parts, e: f32) -> Mesh {
    let mut m = Mesh::default();
    let t = |m: &mut Mesh, a: V3, b: V3, r0: f32, r1: f32, k: u16| {
        let p: Vec<V3> = (0..=4).map(|i| mix3(a, b, i as f32 / 4.0)).collect();
        m.tube(
            &p,
            &|u| mix(r0, r1, u) * (1.0 - (2.0 * u - 1.0).abs().powi(6) * 0.35),
            sides(r0, e, 12),
            k,
            1.0,
            0.0,
            &|_, _| 1.0,
        );
        m.ball(a, [r0 * 0.9; 3], sides(r0, e, 10), k, 0.0);
        m.ball(b, [r1 * 0.9; 3], sides(r1, e, 10), k, 0.0);
    };
    let s = h.stem;
    t(&mut m, [0.42, 0.0, 0.02], [-0.12, 0.0, 0.0], 0.165, 0.135, s);
    m.ball([0.63, 0.0, 0.06], [0.125, 0.095, 0.12], 14, s, 0.0);
    t(&mut m, [0.48, 0.0, 0.03], [0.6, 0.0, 0.05], 0.07, 0.07, s);
    for y in [-1.0f32, 1.0] {
        t(&mut m, [-0.14, 0.09 * y, 0.0], [-0.55, 0.12 * y, -0.05 - 0.07 * y], 0.085, 0.06, s);
        t(&mut m, [-0.55, 0.12 * y, -0.05 - 0.07 * y], [-0.95, 0.12 * y, 0.10 * y], 0.058, 0.042, s);
        m.sheet(5, 3, h.blade, false, &|u, v| {
            (
                [-0.97 - 0.55 * u, 0.12 * y + (v - 0.5) * (0.11 + 0.12 * u), 0.10 * y - 0.10 * u * y],
                0.0,
                0.0,
            )
        });
        t(&mut m, [0.40, 0.19 * y, 0.0], [0.22, 0.28 * y, -0.18], 0.052, 0.045, s);
        t(&mut m, [0.22, 0.28 * y, -0.18], [0.45, 0.20 * y, -0.27], 0.043, 0.035, s);
    }
    t(&mut m, [0.40, 0.0, 0.24], [-0.16, 0.0, 0.20], 0.09, 0.09, h.bulb);
    m.ball([0.71, 0.0, 0.05], [0.04, 0.08, 0.06], 10, h.tip, 0.0);
    m
}
#[cfg(test)]
mod tests {
    use super::*;
    use planet_water::noise::Rand;
    #[test]
    fn same_seed_same_shape_and_less_when_small() {
        let k = Stalk {
            high: 12.0,
            thick: 0.03,
            gap: [0.5, 0.25],
            blades: [1.0, 2.0],
            blade: [0.7, 0.12],
            float: 0.05,
            lean: 0.2,
            trail: 1.0,
            ruffle: 0.2,
            bare: 0.15,
        };
        let g = |e: f32| stalk(&k, 12.0, [0.5, 0.0, 0.0], Parts::default(), e, &mut Rand(4));
        let (a, b, c) = (g(0.002), g(0.002), g(0.05));
        assert_eq!(a.p, b.p);
        assert!(c.f.len() * 2 < a.f.len(), "{} {}", c.f.len(), a.f.len());
        assert!(a.p.iter().all(|p| p[2] < 12.9 && p.iter().all(|x| x.is_finite())));
    }
    #[test]
    fn all_shapes_are_sound() {
        let q = &mut Rand(9);
        let h = Parts::default();
        let f = [0.4, 0.1, 0.0];
        for m in [
            mat(3.0, 0.4, h, 0.01, q),
            roots(4.0, 0.03, f, h, 0.004, q),
            basket(
                &Basket {
                    high: 2.0,
                    wide: 0.5,
                    cords: 12,
                    turns: 0.4,
                    rings: 9,
                    cord: 0.02,
                    belly: 0.4,
                    flare: 0.3,
                    lean: 0.1,
                },
                h,
                0.004,
                q,
            ),
            combs(1.5, 0.05, 0.6, 5, h, 0.004, f, q),
            fan(1.0, [1.0, 0.0, 0.0], h, 0.002, q),
            shelves(0.5, h, 0.003, q),
            tubes(1.0, 12, h, 0.003, q),
            tuft(0.3, 12, 0.02, f, h.stem, 0.002, q),
            dome(1.0, 0.7, h, 0.01, q),
            curtain(1.0, 0.8, f, h, 0.003, q),
            hanger(0.6, h, 0.003, q),
            diver(h, 0.004),
        ] {
            assert!(m.f.len() > 10 && m.f.len() < 400_000, "{}", m.f.len());
            assert!(m.p.iter().chain(&m.n).all(|p| p.iter().all(|x| x.is_finite())));
        }
    }
}
