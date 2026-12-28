use crate::{vector::*, noise::*, rock::*, scene::Raw, skin::par};
pub const DOWN: V = V(0.0, 0.0, -1.0);
#[derive(Clone, Copy, Debug)]
pub struct Mats {
    pub root: u32,
    pub leaf: u32,
    pub leaf2: u32,
    pub moss: u32,
    pub stem: u32,
    pub drop: u32,
    pub soil: u32,
}
pub fn tint(c: V) -> [u8; 4] {
    let f = |x: f32| (x * 128.0).clamp(0.0, 255.0) as u8;
    [f(c.0), f(c.1), f(c.2), 128]
}

pub fn tube(o: &mut Raw, p: &[V], r: &[f32], sides: usize, mat: u32, rough: f32, seed: u32, col: V) {
    if p.len() < 2 {
        return;
    }
    let n = p.len();
    let mut x = basis((p[1] - p[0]).unit()).0;
    let base = o.pos.len() as u32;
    let mut along = 0.0;
    let c = tint(col);
    let w = sides + 1;
    for i in 0..n {
        let d = (p[(i + 1).min(n - 1)] - p[i.max(1) - 1]).unit();
        x = (x - d * x.dot(d)).unit();
        let y = d.cross(x);
        if i > 0 {
            along += (p[i] - p[i - 1]).len();
        }
        for k in 0..w {
            let a = (k % sides) as f32 / sides as f32 * 6.2831853;
            let q = x * a.cos() + y * a.sin();
            let f = if rough > 0.0 {
                let u = V(a.cos() * 1.3, a.sin() * 1.3, along / (r[i].max(0.01) * 5.0));
                1.0 + rough
                    * (gn(u, seed)
                        + 0.5 * (gn(V(u.0 * 2.6, u.1 * 2.6, u.2 * 0.5), seed + 1).abs() * 2.0 - 0.5))
            } else {
                1.0
            };
            o.pos.push(p[i] + q * (r[i] * f));
            o.nrm.push(q);
            o.uv.push([a * r[i], along]);
            o.col.push(c);
        }
        if i > 0 {
            let (a, b) = (base + ((i - 1) * w) as u32, base + (i * w) as u32);
            for k in 0..sides as u32 {
                o.idx.push([a + k, a + k + 1, b + k + 1]);
                o.idx.push([a + k, b + k + 1, b + k]);
                o.mat.push(mat);
                o.mat.push(mat);
            }
        }
    }
    if rough > 0.0 {
        let at = |i: usize, k: usize| o.pos[base as usize + i * w + k % sides];
        let mut nn = Vec::with_capacity(n * w);
        for i in 0..n {
            for k in 0..w {
                let a = at(i, k + 1) - at(i, k + sides - 1);
                let b = at((i + 1).min(n - 1), k) - at(i.max(1) - 1, k);
                let m = a.cross(b).unit();
                let q = o.nrm[base as usize + i * w + k];
                nn.push(if m.dot(q) < 0.0 { -m } else { m });
            }
        }
        let b = base as usize;
        o.nrm[b..b + n * w].copy_from_slice(&nn);
    }
}
pub fn leaf(o: &mut Raw, at: V, z: V, up: V, l: f32, mat: u32, col: V) {
    let z = z.unit();
    let x = z.cross(up).unit();
    let n = x.cross(z);
    let b = o.pos.len() as u32;
    let c = tint(col);
    let prof = [(0.0f32, 0.0f32), (0.16, 0.42), (0.42, 0.44), (0.72, 0.24), (1.0, 0.0)];
    for (t, w) in prof {
        let bend = -0.22 * t * t;
        let m = at + z * (l * t) + n * (l * bend);
        for s in [-1.0f32, 0.0, 1.0] {
            o.pos.push(m + x * (s * w * l) + n * (0.14 * l * s.abs() * w * 2.0));
            o.nrm.push((n - x * (0.35 * s) + z * (0.3 * t)).unit());
            o.uv.push([s, t]);
            o.col.push(c);
        }
    }
    for i in 0..4u32 {
        for s in 0..2u32 {
            let a = b + i * 3 + s;
            o.idx.push([a, a + 1, a + 4]);
            o.idx.push([a, a + 4, a + 3]);
            o.mat.push(mat);
            o.mat.push(mat);
        }
    }
}
pub fn strand(l: f32, off: f32, n: usize, seed: u32) -> Vec<V> {
    let a = 6.283 * bit(seed, 1);
    let mut p = V(0.0, 0.0, 0.0);
    let mut o = vec![p];
    let h = l / n as f32;
    for i in 0..n {
        let s = i as f32 * h;
        let e = (-s / 0.5).exp();
        let w = 0.10 * (l / 8.0).min(1.0);
        let d = V(
            w * gn(V(s * 0.45, 1.5, 0.5), seed) + off * e,
            w * gn(V(s * 0.45, 7.5, 0.5), seed),
            -1.0 + 0.8 * e,
        )
        .unit();
        p += d * h;
        o.push(p);
    }
    let _ = a;
    o
}
pub fn vine(m: &Mats, l: f32, seed: u32, big: f32) -> Raw {
    let mut o = Raw::default();
    let mut stem = |o: &mut Raw, p: &[V], r0: f32, dens: f32, s: u32| {
        let n = p.len();
        let r: Vec<f32> = (0..n).map(|i| r0 * (1.0 - 0.8 * i as f32 / n as f32)).collect();
        tube(o, p, &r, 4, m.stem, 0.0, s, V::all(0.85));
        let mut acc = 0.0;
        for i in 1..n {
            let seg = p[i] - p[i - 1];
            let sl = seg.len();
            let clump = sat(0.35 + 1.5 * gn(V(i as f32 * sl / 0.9, 0.5, s as f32 * 0.37), 60));
            acc += sl * dens * (0.15 + 1.5 * clump) * (0.7 + 0.3 * (1.0 - i as f32 / n as f32));
            while acc > 0.0 {
                acc -= 1.0;
                let h = hash(o.pos.len() as i32, i as i32, 1, s);
                let a = 6.283 * bit(h, 1);
                let side = V(a.cos() * 0.8 + 0.65, a.sin(), 0.0).unit();
                let z = V(side.0, side.1, -0.35 - 1.1 * bit(h, 2));
                let up = V(side.0 * 0.6 + 0.5, side.1 * 0.6, 1.0);
                let t = 0.72 + 0.5 * bit(h, 4);
                let y = bit(h, 5);
                leaf(
                    o,
                    p[i - 1] + seg * bit(h, 3) + side * r0,
                    z,
                    up,
                    big * (0.55 + 0.75 * bit(h, 6)) * (1.0 - 0.3 * i as f32 / n as f32),
                    if bit(h, 8) < 0.16 { m.leaf2 } else { m.leaf },
                    V(t * (0.88 + 0.35 * y), t, t * (1.05 - 0.3 * y)),
                );
            }
        }
    };
    let n = ((l * 2.2) as usize).max(6);
    for k in 0..(2 + (l > 10.0) as u32) {
        let p = strand(l * (1.0 - 0.18 * k as f32), 0.3 + 0.2 * k as f32, n, seed + 31 * k);
        stem(&mut o, &p, 0.012 + 0.0009 * l, 15.0, seed + k);
        for q in 0..(l * 0.7) as u32 {
            let h = hash(q as i32, k as i32, 3, seed);
            let i = ((n - 2) as f32 * bit(h, 1).powf(0.8)) as usize;
            let sl = 0.5 + 0.16 * l * bit(h, 2);
            let s = strand(sl, 0.8, ((sl * 3.0) as usize).max(4), h);
            let a = 6.283 * bit(h, 3);
            let (c, sn) = (a.cos(), a.sin());
            let s: Vec<V> = s.iter().map(|v| p[i] + V(v.0 * c - v.1 * sn, v.0 * sn + v.1 * c, v.2)).collect();
            stem(&mut o, &s, 0.007, 18.0, h);
        }
    }
    o
}
pub fn curtain(m: &Mats, wide: f32, l: f32, seed: u32) -> Raw {
    let mut o = Raw::default();
    let n = (wide * 85.0) as u32;
    for k in 0..n {
        let h = hash(k as i32, 1, 2, seed);
        let y = (bit(h, 1) - 0.5) * wide;
        let e = 1.0 - (2.0 * y / wide).powi(2);
        let tooth = 0.45 + 0.55 * sat(0.5 + 1.1 * gn(V(y * 2.6, 0.5, 0.5), seed));
        let sl = l * e.max(0.1).powf(0.6) * tooth * (0.55 + 0.6 * bit(h, 2));
        let s = (sl * 9.0) as usize + 3;
        let p = strand(sl, 0.12, s, h);
        let c = V(0.75 + 0.5 * bit(h, 4), 0.8 + 0.35 * bit(h, 5), 0.7 + 0.4 * bit(h, 6));
        let at = V(0.10 * bit(h, 3), y, 0.05 * bit(h, 7));
        let w = 0.010 + 0.012 * bit(h, 8);
        for i in 1..p.len() {
            let (a, b) = (p[i - 1] + at, p[i] + at);
            let g = 6.283 * bit(hash(i as i32, k as i32, 5, seed), 1);
            let x = V(g.cos(), g.sin(), 0.25);
            let nn = V(-g.sin(), g.cos(), 0.3).unit();
            let ba = o.pos.len() as u32;
            let t = i as f32 / p.len() as f32;
            let c = tint(c * (1.12 - 0.35 * t));
            for q in [a - x * w, a + x * w, b + V(0.0, 0.0, -0.02) + x * (w * 0.4)] {
                o.pos.push(q);
                o.nrm.push(nn);
                o.uv.push([0.0, 0.5]);
                o.col.push(c);
            }
            o.idx.push([ba, ba + 1, ba + 2]);
            o.mat.push(m.moss);
            let y2 = V(-x.1, x.0, 0.2);
            let ba = o.pos.len() as u32;
            for q in [a - y2 * w, a + y2 * w, b + V(0.0, 0.0, -0.02) - y2 * (w * 0.4)] {
                o.pos.push(q);
                o.nrm.push(x.unit());
                o.uv.push([0.0, 0.5]);
                o.col.push(c);
            }
            o.idx.push([ba, ba + 1, ba + 2]);
            o.mat.push(m.moss);
        }
    }
    o
}
pub fn hair(m: &Mats, l: f32, seed: u32) -> Raw {
    let mut o = Raw::default();
    fn go(o: &mut Raw, m: &Mats, p: V, l: f32, r: f32, d: u32, seed: u32, lean: V) {
        let n = ((l * 5.0) as usize).clamp(4, 22);
        let mut q = p;
        let mut w = vec![p];
        let mut dir = (lean + DOWN * 0.8).unit();
        for i in 0..n {
            let s = i as f32 * 0.55;
            dir = (dir * 0.72
                + DOWN * 0.30
                + V(gn(V(s, 0.5, 1.5), seed), gn(V(s, 5.5, 1.5), seed), 0.0) * 0.26)
                .unit();
            q += dir * (l / n as f32);
            w.push(q);
        }
        let rr: Vec<f32> = (0..=n).map(|i| r * (1.0 - 0.75 * i as f32 / n as f32)).collect();
        let t = 0.8 + 0.6 * bit(seed, 9);
        tube(o, &w, &rr, if d == 0 { 6 } else { 3 }, m.root, 0.0, seed, V(t * 1.25, t * 1.1, t * 0.95));
        if d < 2 {
            let k = if d == 0 { 13 } else { 4 };
            for i in 0..k {
                let h = hash(i, d as i32, 3, seed);
                let j = 1 + ((n - 1) as f32 * bit(h, 1)) as usize;
                let a = 6.283 * bit(h, 2);
                go(
                    o,
                    m,
                    w[j],
                    l * (0.25 + 0.5 * bit(h, 3)) * (1.0 - 0.5 * j as f32 / n as f32),
                    rr[j] * 0.55,
                    d + 1,
                    h,
                    V(a.cos(), a.sin(), 0.1) * 0.8,
                );
            }
        }
    }
    for k in 0..5u32 {
        let h = hash(k as i32, 8, 8, seed);
        go(
            &mut o,
            m,
            V((bit(h, 1) - 0.5) * 0.12 * l, (bit(h, 2) - 0.5) * 0.12 * l, 0.0),
            l * (0.5 + 0.5 * bit(h, 3)),
            0.0045 * l.sqrt(),
            0,
            h,
            V(bit(h, 4) - 0.5, bit(h, 5) - 0.5, 0.0),
        );
    }
    o
}
pub fn ball(m: u32, r: f32) -> Raw {
    let mut o = Raw::default();
    let (a, b) = (12, 16);
    for i in 0..=a {
        for k in 0..=b {
            let t = 3.14159 * i as f32 / a as f32;
            let p = 6.28318 * k as f32 / b as f32;
            let n = V(t.sin() * p.cos(), t.sin() * p.sin(), t.cos());
            o.pos.push(V(n.0 * r, n.1 * r, n.2 * r * if n.2 > 0.0 { 1.25 } else { 1.0 }));
            o.nrm.push(n);
            o.uv.push([0.0; 2]);
            o.col.push([128; 4]);
        }
    }
    for i in 0..a {
        for k in 0..b {
            let q = (i * (b + 1) + k) as u32;
            let w = b as u32 + 1;
            o.idx.push([q, q + w, q + 1]);
            o.idx.push([q + 1, q + w, q + w + 1]);
            o.mat.push(m);
            o.mat.push(m);
        }
    }
    o
}

#[derive(Clone, Copy, Debug)]
pub struct Spot {
    pub p: V,
    pub n: V,
    pub under: bool,
    pub rim: Option<V>,
}

pub fn spots(i: &Isle, g: f32, down: &(dyn Fn(V) -> Vec<(V, V)> + Sync)) -> Vec<Spot> {
    let (lo, hi) = (i.lo(), i.hi());
    let nx = ((hi.0 - lo.0) / g) as usize + 1;
    let ny = ((hi.1 - lo.1) / g) as usize + 1;
    let fp = 1.2f32.min(g * 0.5);
    par(ny, |y| {
        let mut o = vec![];
        for x in 0..nx {
            let h = hash(x as i32, y as i32, 21, i.rec.seed);
            let (px, py) = (lo.0 + (x as f32 + bit(h, 1)) * g, lo.1 + (y as f32 + bit(h, 2)) * g);
            if i.mass(V(px, py, -0.12 * i.rec.t)) < -1.2 * i.rec.r {
                continue;
            }
            for (seen, (q, _)) in down(V(px, py, hi.2)).into_iter().enumerate() {
                let n = (-i.grad(q, 1.6).1).unit();
                if n.2 < 0.45 {
                    continue;
                }
                let mut out = V::all(0.0);
                let mut c = 0;
                for k in 0..8 {
                    let a = k as f32 * 0.7854;
                    let d = V(a.cos(), a.sin(), 0.0);
                    let e = q + d * 3.2;
                    if i.solid(V(e.0, e.1, e.2 - 1.5), fp) < 0.0 && i.solid(V(e.0, e.1, e.2 - 6.0), fp) < 0.0
                    {
                        out += d;
                        c += 1;
                    }
                }
                o.push(Spot {
                    p: q,
                    n,
                    under: seen > 0,
                    rim: if c > 0 && c < 8 { Some(out.unit()) } else { None },
                });
            }
        }
        o
    })
    .concat()
}

#[derive(Clone, Debug)]
pub struct Root {
    pub p: Vec<V>,
    pub r: Vec<f32>,
    pub free: Vec<bool>,
    pub order: u8,
}
struct Tip {
    p: V,
    d: V,
    len: f32,
    up: i32,
    order: u8,
    seed: u32,
    free: f32,
}
struct Node {
    p: V,
    up: i32,
    free: bool,
    chain: u32,
}
pub fn roots(i: &Isle, start: &[(V, V, f32)], life: f32, seed: u32) -> Vec<Root> {
    let mut nodes: Vec<Node> = vec![];
    let mut chains: Vec<(u8, Vec<u32>)> = vec![];
    let mut near: std::collections::HashMap<(i32, i32, i32), Vec<u32>> = Default::default();
    let cell = 2.4;
    let key = |p: V| ((p.0 / cell).floor() as i32, (p.1 / cell).floor() as i32, (p.2 / cell).floor() as i32);
    let old = (i.rec.age / 30.0).clamp(0.35, 2.0).powf(0.35);
    let t = i.rec.t;
    let mut tips: std::collections::VecDeque<Tip> = start
        .iter()
        .enumerate()
        .map(|(k, (p, d, l))| Tip {
            p: *p,
            d: *d,
            len: *l * (0.35 + 0.65 * life),
            up: -1,
            order: 0,
            seed: hash(k as i32, 5, 5, seed),
            free: 0.0,
        })
        .collect();
    while let Some(tip) = tips.pop_front() {
        if nodes.len() > 400_000 {
            break;
        }
        let (mut p, mut d, mut left, mut up, mut free) = (tip.p, tip.d, tip.len, tip.up, tip.free);
        let ds = 1.1f32;
        let chain = chains.len() as u32;
        let mut list = vec![];
        if up >= 0 {
            list.push(up as u32);
        }
        let mut n = V(0.0, 0.0, 1.0);
        let mut age = 0;
        let mut next = 5.0 + 16.0 * bit(tip.seed, 1);
        while left > 0.0 {
            let me = nodes.len() as i32;
            nodes.push(Node { p, up, free: free > 0.0, chain });
            list.push(me as u32);
            if free <= 0.0 {
                near.entry(key(p)).or_default().push(me as u32);
            }
            up = me;
            age += 1;
            left -= ds;
            let s = age as f32 * ds;
            if free > 0.0 {
                free -= ds;
                if free <= 0.0 {
                    break;
                }
                let w = V(gn(V(s * 0.2, 1.5, 0.5), tip.seed), gn(V(s * 0.2, 9.5, 0.5), tip.seed), 0.0) * 0.10;
                d = (d * 0.55 + DOWN * 0.6 + w).unit();
                let q = p + d * ds;
                if i.mass(q) > -i.big && i.solid(q, 1.2) > 0.0 {
                    free = 0.0;
                    let (v, g) = i.grad(q, 1.0);
                    let gl = g.len().max(0.2);
                    p = q - g * ((v + 0.25) / (gl * gl)).min(2.5);
                    n = (-g).unit();
                    d = (DOWN - n * n.dot(DOWN)).unit();
                    if left < 6.0 {
                        break;
                    }
                    continue;
                }
                p = q;
                if bit(hash(age, 3, 3, tip.seed), 1) < 0.035 && tip.order < 4 {
                    let h = hash(age, 4, 4, tip.seed);
                    tips.push_back(Tip {
                        p,
                        d: (d + V(bit(h, 2) - 0.5, bit(h, 3) - 0.5, 0.0)).unit(),
                        len: free * (0.3 + 0.5 * bit(h, 4)),
                        up,
                        order: tip.order + 1,
                        seed: h,
                        free: free * (0.3 + 0.5 * bit(h, 4)),
                    });
                }
                continue;
            }
            let (_, g) = i.grad(p, 1.0);
            let gl = g.len();
            if gl > 1e-3 {
                n = (-g).unit();
            }
            let mut down = DOWN - n * n.dot(DOWN);
            if down.len() < 0.35 {
                down = d - n * n.dot(d);
            }
            let down = down.unit();
            let side = down.cross(n).unit();
            let q = p + n * 1.0;
            let (a, b) = (i.solid(q + side * 1.7, 1.2), i.solid(q - side * 1.7, 1.2));
            let crack = ((a - b) * 0.45).clamp(-0.75, 0.75);
            let w = 0.45 * gn(V(s * 0.13, 3.5, 0.5), tip.seed) + 0.25 * gn(V(s * 0.4, 6.5, 0.5), tip.seed);
            d = (d * 0.55 + down * 0.55 + side * (crack + w)).unit();
            d = (d - n * d.dot(n)).unit();
            let mut q = p + d * ds;
            let (v, g) = i.grad(q, 1.0);
            let gl = g.len().max(0.35);
            q = q - g * (((v + 0.22) / (gl * gl)).clamp(-1.4, 2.5));
            let gone = i.solid(q - n * 0.8, 1.2) < 0.0;
            if n.2 < -0.55 || gone {
                let h = hash(age, 6, 6, tip.seed);
                if gone || bit(h, 1) < 0.5 {
                    free = (5.0
                        + 0.34
                            * t
                            * bit(h, 2).powf(1.7)
                            * (0.5 + 0.8 * i.rec.wet)
                            * (1.0 - 0.13 * tip.order as f32))
                        .min(left.max(4.0) * 1.4)
                        * (0.4 + 0.6 * life);
                    left = left.max(free);
                }
            }
            p = q;
            if age > 6 {
                let k = key(p);
                if let Some(l) = near.get(&k) {
                    if let Some(&m) = l.iter().find(|m| {
                        nodes[**m as usize].chain != chain && (nodes[**m as usize].p - p).len() < 0.7
                    }) {
                        if bit(hash(age, 7, 7, tip.seed), 1) < 0.45 {
                            list.push(m);
                            break;
                        }
                    }
                }
            }
            if s > next && left > 8.0 && tip.order < 4 {
                let h = hash(age, 8, 8, tip.seed);
                next = s + (6.0 + 20.0 * bit(h, 1)) / (0.5 + 0.8 * life);
                let sg = if bit(h, 2) < 0.5 { -1.0 } else { 1.0 };
                tips.push_back(Tip {
                    p,
                    d: (d * 0.6 + side * (sg * 0.9)).unit(),
                    len: left * (0.35 + 0.6 * bit(h, 3)),
                    up,
                    order: tip.order + 1,
                    seed: h,
                    free: 0.0,
                });
            }
        }
        chains.push((tip.order, list));
    }
    let mut load = vec![0f32; nodes.len()];
    let mut kids = vec![false; nodes.len()];
    for n in &nodes {
        if n.up >= 0 {
            kids[n.up as usize] = true;
        }
    }
    for k in (0..nodes.len()).rev() {
        if !kids[k] {
            load[k] += 1.0;
        }
        load[k] += if nodes[k].free { 0.030 } else { 0.012 };
        if nodes[k].up >= 0 {
            load[nodes[k].up as usize] += load[k];
        }
    }
    chains
        .into_iter()
        .filter(|(_, l)| l.len() > 2)
        .map(|(o, l)| {
            let r: Vec<f32> = l
                .iter()
                .enumerate()
                .map(|(k, &q)| {
                    let me = l[k.min(l.len() - 1)];
                    let v = if k == 0 && l.len() > 1 {
                        load[l[1] as usize]
                    } else {
                        load[me as usize].min(if k + 1 == l.len() {
                            load[l[k - 1] as usize]
                        } else {
                            f32::MAX
                        })
                    };
                    let _ = q;
                    0.046 * old * v.powf(1.0 / 2.05)
                })
                .collect();
            Root {
                p: l.iter().map(|&k| nodes[k as usize].p).collect(),
                free: l.iter().map(|&k| nodes[k as usize].free).collect(),
                r,
                order: o,
            }
        })
        .collect()
}
pub fn finer(p: &[V], r: &[f32], k: usize) -> (Vec<V>, Vec<f32>) {
    let n = p.len();
    let (mut a, mut b) = (vec![], vec![]);
    for i in 0..n - 1 {
        let (p0, p1, p2, p3) = (p[i.max(1) - 1], p[i], p[i + 1], p[(i + 2).min(n - 1)]);
        for q in 0..k {
            let t = q as f32 / k as f32;
            let (t2, t3) = (t * t, t * t * t);
            a.push(
                p0 * (-0.5 * t3 + t2 - 0.5 * t)
                    + p1 * (1.5 * t3 - 2.5 * t2 + 1.0)
                    + p2 * (-1.5 * t3 + 2.0 * t2 + 0.5 * t)
                    + p3 * (0.5 * t3 - 0.5 * t2),
            );
            b.push(r[i] + (r[i + 1] - r[i]) * t);
        }
    }
    a.push(p[n - 1]);
    b.push(r[n - 1]);
    (a, b)
}
pub fn rope(a: V, b: V, slack: f32, n: usize) -> Vec<V> {
    let d = b - a;
    let h = d.0.hypot(d.1);
    let l = d.len() * (1.0 + slack.max(1e-4));
    let k = ((l * l - d.2 * d.2).max(0.0)).sqrt() / h;
    let mut u =
        if k < 3.0 { (6.0 * (k - 1.0)).max(1e-6).sqrt() } else { (2.0 * k).ln() + (2.0 * k).ln().ln() };
    for _ in 0..30 {
        let s = u.sinh();
        let f = s / u - k;
        let g = (u.cosh() * u - s) / (u * u);
        u -= f / g;
    }
    let c = h / (2.0 * u);
    let x0 = 0.5 * h - c * (d.2 / l).atanh();
    let z0 = a.2 - c * (x0 / c).cosh();
    (0..=n)
        .map(|i| {
            let s = l * i as f32 / n as f32;
            let x = x0 + c * (s / c - (x0 / c).sinh()).asinh();
            let f = x / h;
            V(a.0 + d.0 * f, a.1 + d.1 * f, z0 + c * ((x - x0) / c).cosh())
        })
        .collect()
}
#[derive(Clone, Copy, Debug)]
pub struct Seat {
    pub p: V,
    pub up: V,
    pub to: V,
    pub u: f32,
    pub edge: bool,
}
pub fn bridge(
    m: &Mats,
    line: &[V],
    w: f32,
    n: usize,
    seed: u32,
    torn: bool,
    near: &(dyn Fn(V) -> f32 + Sync),
) -> (Vec<Raw>, Vec<Seat>, Vec<(V, f32)>) {
    let total: Vec<f32> = line
        .iter()
        .scan((0.0f32, line[0]), |s, p| {
            s.0 += (*p - s.1).len();
            s.1 = *p;
            Some(s.0)
        })
        .collect();
    let len = *total.last().expect("the rope starts at its anchor");
    let frame = |i: usize| {
        let t = (line[(i + 1).min(line.len() - 1)] - line[i.max(1) - 1]).unit();
        let side = if t.2.abs() > 0.97 { V(0.0, 1.0, 0.0) } else { t.cross(V(0.0, 0.0, 1.0)).unit() };
        (t, side, side.cross(t))
    };
    let mut ends = vec![];
    let made = par(n, |k| {
        let h = hash(k as i32, 1, 9, seed);
        let u0 = 2.0 * (k as f32 + bit(h, 1)) / n as f32 - 1.0;
        let thick = (w * (0.016 + 0.085 * bit(h, 2).powi(4))).max(0.016);
        let rail = k % 9 == 4;
        let stop = if torn { 0.35 + 0.65 * bit(h, 3).powf(0.6) } else { 1.0 };
        let (mut p, mut r) = (vec![], vec![]);
        for i in 0..line.len() {
            let s = total[i];
            let f = s / len;
            if f > stop {
                break;
            }
            let (_, side, up) = frame(i);
            let e = s.min(if torn { 1e9 } else { len - s });
            let fan = 1.0 + 1.5 * (-e / (2.2 * w + 3.0)).exp();
            let nar = if torn { 1.0 - 0.6 * f } else { 1.0 };
            let v = s / (3.2 * w + 4.0);
            let u = (u0
                + 0.55 * gn(V(v, k as f32 * 3.7, 0.5), seed + 1)
                + 0.18 * gn(V(v * 3.1, k as f32 * 3.7, 0.5), seed + 2))
            .clamp(-1.15, 1.15);
            let lay = gn(V(v * 1.3, k as f32 * 5.1, 7.5), seed + 3);
            let y = u * w * fan * nar;
            let mut z = (u * u - 1.0) * 0.30 * w + 0.16 * w * lay;
            if rail {
                z += 0.55 * w * (1.0 - (-e / (3.0 * w)).exp()) * 0.6 + 0.9 * (-e / (2.5 * w)).exp() * w;
            }
            p.push(line[i] + side * y + up * z);
            r.push(
                thick
                    * (1.0 + 0.9 * (-e / (2.0 * w)).exp())
                    * (1.0 + 0.25 * gn(V(v * 2.0, k as f32, 3.5), seed + 4))
                    * if torn { (1.0 - f / stop * 0.85).max(0.08) } else { 1.0 },
            );
        }
        if p.len() < 3 {
            return (Raw::default(), V::all(0.0), 0.0);
        }
        let d = p.iter().step_by(3).map(|q| near(*q)).fold(1e9, f32::min);
        let sides = if d < 12.0 {
            26
        } else if d < 60.0 {
            14
        } else {
            8
        };
        let (p, r) = finer(
            &p,
            &r,
            if d < 12.0 {
                5
            } else if d < 60.0 {
                3
            } else {
                1
            },
        );
        let mut o = Raw::default();
        let t = 0.75 + 0.5 * bit(h, 6);
        tube(&mut o, &p, &r, sides, m.root, 0.22, h, V(t, t * 0.98, t * 0.95));
        (
            o,
            *p.last().expect("at least three points remain"),
            *r.last().expect("each point has a radius"),
        )
    });
    let mut raws = vec![];
    if w > 1.1 && !torn {
        let mut o = Raw::default();
        let d = line.iter().step_by(2).map(|q| near(*q)).fold(1e9, f32::min);
        let (nu, k) = if d < 15.0 { (64usize, 8usize) } else { (12, 2) };
        let (fine, _) = finer(line, &vec![1.0; line.len()], k);
        let m0 = fine.len();
        for i in 0..m0 {
            let t = (fine[(i + 1).min(m0 - 1)] - fine[i.max(1) - 1]).unit();
            let side = t.cross(V(0.0, 0.0, 1.0)).unit();
            let up = side.cross(t);
            for j in 0..=nu {
                let u = (j as f32 / nu as f32 * 2.0 - 1.0) * 0.86;
                let c = fine[i] + side * (u * w);
                let bump = 0.10 * gn(c * 0.9, seed + 50)
                    + 0.05 * gn(c * 3.1, seed + 51)
                    + 0.018 * gn(c * 11.0, seed + 52)
                    - 0.25 * smooth(0.55, 0.86, u.abs());
                o.pos.push(c + up * ((u * u - 1.0) * 0.30 * w + 0.07 * w + bump));
                o.nrm.push(up);
                o.uv.push([u, i as f32]);
                o.col.push([128; 4]);
            }
        }
        let nw = nu + 1;
        for i in 0..m0 {
            for j in 0..nw {
                let a = o.pos[i * nw + (j + 1).min(nu)] - o.pos[i * nw + j.max(1) - 1];
                let b = o.pos[(i + 1).min(m0 - 1) * nw + j] - o.pos[(i.max(1) - 1) * nw + j];
                let q = a.cross(b).unit();
                o.nrm[i * nw + j] = if q.2 < 0.0 { -q } else { q };
            }
        }
        for i in 0..m0 - 1 {
            for j in 0..nu {
                let a = (i * nw + j) as u32;
                let u = (j as f32 / nu as f32 * 2.0 - 1.0).abs();
                if gn(o.pos[a as usize] * 1.3, seed + 53) > 1.25 - u * 0.9 {
                    continue;
                }
                let b = nw as u32;
                o.idx.push([a, a + 1, a + b + 1]);
                o.idx.push([a, a + b + 1, a + b]);
                o.mat.push(m.soil);
                o.mat.push(m.soil);
            }
        }
        raws.push(o);
    }
    for (r, e, q) in made {
        if !r.pos.is_empty() {
            raws.push(r);
            if torn {
                ends.push((e, q));
            }
        }
    }
    let mut seats = vec![];
    let stepn = (len / 0.4) as usize;
    for i in 0..stepn {
        let s = (i as f32 + 0.5) / stepn as f32 * len;
        let j = total.partition_point(|x| *x < s).clamp(1, line.len() - 1);
        let f = (s - total[j - 1]) / (total[j] - total[j - 1]).max(1e-3);
        let c = mix(line[j - 1], line[j], f);
        let (t, side, up) = frame(j);
        let across = (w * 4.0).ceil().max(2.0) as i32;
        for k in 0..across {
            let h = hash(i as i32, k, 4, seed + 9);
            let u = 2.0 * (k as f32 + bit(h, 1)) / across as f32 - 1.0;
            let nar = if torn { 1.0 - 0.6 * s / len } else { 1.0 };
            seats.push(Seat {
                p: c + side * (u * w * nar)
                    + up * ((u * u - 1.0) * 0.30 * w + 0.05 * w)
                    + t * (0.5 * (bit(h, 2) - 0.5)),
                up,
                to: t,
                u,
                edge: u.abs() > 0.8,
            });
        }
    }
    (raws, seats, ends)
}
