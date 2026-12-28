use crate::{
    coat::Pal,
    geometry::*,
    law::{facing, Solid},
    mesh::*,
};
#[derive(Clone, Copy)]
pub struct Weed {
    pub long: f32,
    pub wide: f32,
    pub fork: f32,
    pub open: f32,
    pub ruffle: f32,
    pub air: bool,
    pub strands: usize,
    pub mid: bool,
    pub tone: [f32; 3],
}
pub const BLADDER: Weed = Weed {
    long: 270.0,
    wide: 13.0,
    fork: 42.0,
    open: 0.42,
    ruffle: 1.2,
    air: true,
    strands: 3,
    mid: true,
    tone: [0.55, 0.12, 0.25],
};
pub const CHANNEL: Weed = Weed {
    long: 85.0,
    wide: 4.5,
    fork: 17.0,
    open: 0.40,
    ruffle: 0.6,
    air: false,
    strands: 6,
    mid: false,
    tone: [0.9, 0.45, 0.35],
};
pub const LETTUCE: Weed = Weed {
    long: 120.0,
    wide: 52.0,
    fork: 900.0,
    open: 0.5,
    ruffle: 11.0,
    air: false,
    strands: 2,
    mid: false,
    tone: [0.0, 0.0, 0.05],
};
pub const GUT: Weed = Weed {
    long: 95.0,
    wide: 2.6,
    fork: 900.0,
    open: 0.3,
    ruffle: 0.8,
    air: false,
    strands: 9,
    mid: false,
    tone: [0.05, 0.05, 0.25],
};
pub const THREAD: Weed = Weed {
    long: 130.0,
    wide: 0.7,
    fork: 26.0,
    open: 0.3,
    ruffle: 0.0,
    air: false,
    strands: 12,
    mid: false,
    tone: [0.1, 0.15, 0.3],
};
#[derive(Clone, Copy)]
pub struct Water {
    pub level: f32,
    pub push: V,
}
pub fn weed(w: &Weed, seed: u64, root: V, f: Solid, sea: Water, mat: u16, pal: &Pal, fine: f32) -> Mesh {
    let mut g = Rng::new(seed, 81);
    let mut m = Mesh::default();
    let size = g.r(0.65, 1.15);
    let n0 = facing(f, root, 2.0);
    let nw = if w.wide < 1.5 {
        2
    } else if w.ruffle > 5.0 {
        11
    } else {
        5
    };
    let step = (w.fork.min(w.long * 0.3) / 7.0).clamp(2.2, 7.0) * fine;
    let old = g.r(0.0, 0.5);
    struct S {
        p: V,
        d: V,
        left: f32,
        gone: f32,
        wide: f32,
        k: usize,
    }
    let mut todo: Vec<S> = (0..w.strands)
        .map(|_| {
            let (x, y) = basis(n0);
            let a = g.r(0.0, TAU);
            S {
                p: root,
                d: (n0 * 0.8 + x * a.cos() + y * a.sin()).unit(),
                left: w.long * size * g.r(0.6, 1.1),
                gone: 0.0,
                wide: w.wide * g.r(0.8, 1.1),
                k: 0,
            }
        })
        .collect();
    let whole = w.long * size;
    while let Some(mut s) = todo.pop() {
        if s.k > 6 || m.v.len() > 14000 {
            continue;
        }
        let len = s.left.min(w.fork * g.r(0.75, 1.3));
        let n = ((len / step) as usize).max(3);
        let sd = g.r(0.0, 99.0);
        let mut rows: Vec<(V, V, V, f32)> = vec![];
        let mut side = V::default();
        for i in 0..=n {
            let ds = len / n as f32;
            let under = s.p.2 < sea.level;
            let nn = facing(f, s.p, 2.0);
            let along = (s.gone + len * i as f32 / n as f32) / whole;
            let pull = if under {
                let room = smooth(0.0, 30.0, sea.level - s.p.2);
                V(0.0, 0.0, if w.air { 1.0 } else { 0.55 } * room)
                    + sea.push * (0.4 + along)
                    + V(noise(V(sd, along * 3.0, 0.0)), noise(V(sd, along * 3.0, 7.0)), 0.0) * 0.6
            } else {
                V(0.0, 0.0, -1.0) + V(noise(V(sd, along * 2.5, 0.0)), noise(V(sd, along * 2.5, 7.0)), 0.0) * 0.45
            };
            s.d = (s.d + pull * (0.055 * ds).min(0.6)).unit();
            let c = f(s.p);
            let thick = 0.6 + (g.u() - 0.5) * 0.3 + (sd % 7.0) * 0.35;
            if c < thick {
                s.p = s.p + nn * (thick - c);
                let into = s.d.dot(nn);
                if into < 0.0 {
                    s.d = (s.d - nn * (into * 1.02)).unit()
                }
            }
            let lay = if c < 14.0 { nn } else { UP * 0.6 + nn };
            let sv = s.d.cross(lay).unit();
            side = if i == 0 || side.dot(sv) == 0.0 {
                sv
            } else {
                (side * 0.6 + sv * if side.dot(sv) < 0.0 { -0.4 } else { 0.4 }).unit()
            };
            rows.push((s.p, side, side.cross(s.d).unit(), along));
            if i < n {
                s.p = s.p + s.d * ds
            }
        }
        let end = s.left - len <= w.fork * 0.3;
        let wide = s.wide;
        let o0 = m.v.len();
        m.grid(rows.len(), nw, false, false, mat, |i, j| {
            let (p, sv, nv, al) = rows[i];
            let t = i as f32 / n as f32;
            let u = j as f32 / (nw - 1) as f32 * 2.0 - 1.0;
            let foot = smooth(0.0, 0.10, al);
            let taper =
                if end { (1.0 - (t * 1.03 - 0.45).max(0.0).powi(2) * 3.2).max(0.03).sqrt() } else { 1.0 } * mix(0.25, 1.0, foot);
            let sh = if w.ruffle > 5.0 { (PI * (0.12 + 0.86 * t)).sin().max(0.05).powf(0.6) } else { taper };
            let ww = 0.5 * wide * sh * (1.0 + 0.12 * noise(V(al * 14.0, u, sd)));
            let ruf = w.ruffle * u.abs().powf(1.5) * noise(V(al * whole / (4.0 * w.ruffle.max(1.0)), u * 0.8, sd)) * 1.3;
            let rib = if w.mid { 0.7 * smooth(0.25, 0.0, u.abs()) } else { 0.0 };
            let q = p + sv * (u * ww) + nv * (ruf + rib);
            let q = {
                let c = f(q);
                if c < 0.25 {
                    q + facing(f, q, 2.0) * (0.25 - c)
                } else {
                    q
                }
            };
            let tip = smooth(0.75, 1.0, al);
            (
                q,
                [
                    w.tone[0] * (0.8 + old) + 0.35 * (1.0 - foot) + 0.35 * noise(q * 0.05).max(0.0) - 0.3 * tip,
                    w.tone[1] + 0.2 * rib + 0.25 * (1.0 - foot),
                    w.tone[2] + 0.7 * tip * if w.air { 1.0 } else { 0.3 },
                    1.0,
                ],
            )
        });
        let _ = o0;
        if w.air && s.k >= 1 && s.k <= 3 && wide > 5.0 {
            for q in [-1.0f32, 1.0] {
                if g.u() < 0.55 {
                    let (p, sv, nv, _) = rows[n / 2];
                    let c = p + sv * (q * wide * 0.28) + nv * 1.0;
                    let r = g.r(0.30, 0.42) * wide * 0.8;
                    m.grid(8, 12, false, true, mat, |i, j| {
                        let (a, b) = (PI * i as f32 / 7.0, TAU * j as f32 / 12.0);
                        (
                            c + V(a.sin() * b.cos(), a.sin() * b.sin(), a.cos()) * r,
                            [w.tone[0] * 0.8, w.tone[1], w.tone[2] + 0.4, 1.0],
                        )
                    });
                }
            }
        }
        let left = s.left - len;
        if !end {
            let nv = rows[n].2;
            let sv = rows[n].1;
            for q in [-1.0f32, 1.0] {
                let a = w.open * g.r(0.7, 1.3) * q;
                todo.push(S {
                    p: rows[n].0 + sv * (q * wide * 0.16) + nv * (0.3 * q),
                    d: (s.d * a.cos() + sv * a.sin()).unit(),
                    left: left * g.r(0.75, 1.05),
                    gone: s.gone + len,
                    wide: s.wide * 0.90,
                    k: s.k + 1,
                })
            }
        }
    }
    let _ = pal;
    m
}
pub fn barnacle(seed: u64, pal: &Pal) -> Mesh {
    let mut g = Rng::new(seed, 82);
    let mut m = Mesh::default();
    let sd = g.r(0.0, 99.0);
    let h = g.r(0.35, 0.65);
    m.grid(12, 30, false, true, pal.shell, |i, j| {
        let t = i as f32 / 11.0;
        let a = TAU * j as f32 / 30.0;
        let rib = 1.0 + 0.10 * (a * 9.0 + sd).sin() * (1.0 - t) + 0.10 * noise(V(a.cos() * 2.0, a.sin() * 2.0, sd));
        let (r, z) = if t < 0.7 {
            let q = t / 0.7;
            (0.5 * (1.0 - 0.62 * q.powf(1.3)), h * q)
        } else {
            let q = (t - 0.7) / 0.3;
            (0.19 * (1.0 - q * 0.9), h * (1.0 - 0.7 * q))
        };
        (
            V(r * rib * a.cos(), r * rib * a.sin() * 0.85, z - 0.04),
            [0.15 + if t > 0.75 { 1.6 } else { 0.25 * (1.0 - t) }, 0.12, 0.05, 0.2],
        )
    });
    m
}
pub fn shell(seed: u64, pal: &Pal) -> Mesh {
    let mut g = Rng::new(seed, 83);
    let mut m = Mesh::default();
    let sd = g.r(0.0, 99.0);
    let h = g.r(0.32, 0.5);
    let off = g.r(0.05, 0.12);
    m.grid(16, 48, false, true, pal.shell, |i, j| {
        let t = i as f32 / 15.0;
        let a = TAU * j as f32 / 48.0;
        let r = 0.5
            * (1.0 - t).powf(0.72)
            * (1.0 + 0.05 * (a * 15.0).sin() * (1.0 - t) + 0.05 * noise(V(a.cos() * 1.5, a.sin() * 1.5, sd)));
        let ring = 0.5 + 0.5 * (t * 40.0 + 2.0 * noise(V(a.cos(), a.sin(), sd))).sin();
        (
            V(r * a.cos() + off * t, r * a.sin() * 0.86, h * t - 0.03),
            [0.45 + 0.3 * ring * 0.5 + 0.2 * noise(V(a.cos() * 4.0, a.sin() * 4.0, sd)), 0.5, 0.15, 0.3],
        )
    });
    m
}
