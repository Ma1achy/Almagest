use crate::{body::*, deer::*, loft::*, m::*};
use std::collections::HashMap;
#[derive(Clone, Default)]
pub struct Skin {
    pub p: Vec<V>,
    pub n: Vec<V>,
    pub f: Vec<[u32; 3]>,
    pub tag: Vec<u8>,
    pub w: Vec<([u8; 4], [f32; 4])>,
    nb: (Vec<u32>, Vec<u32>),
}
pub fn par<T>(n: usize, f: impl Fn(usize) -> T) -> Vec<T> {
    (0..n).map(f).collect()
}
pub fn grow(b_: &Body, h: f32, fine: usize) -> Skin {
    let b = b_;
    let (lo, hi) = {
        let mut a = V::all(1e9);
        let mut b = V::all(-1e9);
        for l in &b_.lofts {
            let q = l.span();
            a = a.min(q.0);
            b = b.max(q.1);
        }
        if b_.quad.is_some() {
            a.2 = a.2.min(-0.02);
            a = a.min(V(0.0, -0.13, 0.0));
            b = b.max(V(0.20, 0.13, 0.0));
        }
        (a - V::all(2.0 * h), b + V::all(2.0 * h))
    };
    const B: usize = 8;
    let dim = [0, 1, 2].map(|a| (((hi[a] - lo[a]) / h / B as f32).ceil() as usize) * B);
    let (nx, ny) = (dim[0] + 1, dim[1] + 1);
    let at = |i: usize, j: usize, k: usize| (k * ny + j) * nx + i;
    let pos = |i: usize, j: usize, k: usize| lo + V(i as f32, j as f32, k as f32) * h;
    let bl = [dim[0] / B, dim[1] / B, dim[2] / B];
    let r = h * B as f32 * 0.87;
    let got = par(bl[0] * bl[1] * bl[2], |q| {
        let (i, j, k) = (q % bl[0], q / bl[0] % bl[1], q / bl[0] / bl[1]);
        let c = pos(i * B, j * B, k * B) + V::all(h * B as f32 * 0.5);
        let d = b.at(c).0;
        if d.abs() > r * 1.5 {
            return Err(d);
        }
        let mut o = Vec::with_capacity(729);
        for z in 0..=B {
            for y in 0..=B {
                for x in 0..=B {
                    o.push(b.at(pos(i * B + x, j * B + y, k * B + z)).0);
                }
            }
        }
        Ok(o)
    });
    let mut g = vec![1f32; nx * ny * (dim[2] + 1)];
    for pass in 0..2 {
        for (q, v) in got.iter().enumerate() {
            let (i, j, k) = (q % bl[0], q / bl[0] % bl[1], q / bl[0] / bl[1]);
            match v {
                Err(d) if pass == 0 => {
                    for z in 0..=B {
                        for y in 0..=B {
                            for x in 0..=B {
                                g[at(i * B + x, j * B + y, k * B + z)] = *d;
                            }
                        }
                    }
                }
                Ok(o) if pass == 1 => {
                    let mut n = 0;
                    for z in 0..=B {
                        for y in 0..=B {
                            for x in 0..=B {
                                g[at(i * B + x, j * B + y, k * B + z)] = o[n];
                                n += 1;
                            }
                        }
                    }
                }
                _ => {}
            }
        }
    }
    let mut id: HashMap<usize, u32> = HashMap::new();
    let mut s = Skin::default();
    for k in 0..dim[2] {
        for j in 0..dim[1] {
            for i in 0..dim[0] {
                let mut c = [0f32; 8];
                let mut m = 0;
                for q in 0..8 {
                    c[q] = g[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))];
                    if c[q] < 0.0 {
                        m |= 1 << q;
                    }
                }
                if m == 0 || m == 255 {
                    continue;
                }
                let mut a = V::all(0.0);
                let mut n = 0.0;
                for q in 0..8 {
                    for ax in 0..3 {
                        let t = q | 1 << ax;
                        if t != q && (c[q] < 0.0) != (c[t] < 0.0) {
                            let f = c[q] / (c[q] - c[t]);
                            let mut v = V((q & 1) as f32, (q >> 1 & 1) as f32, (q >> 2) as f32);
                            match ax {
                                0 => v.0 = f,
                                1 => v.1 = f,
                                _ => v.2 = f,
                            };
                            a += v;
                            n += 1.0;
                        }
                    }
                }
                id.insert(at(i, j, k), s.p.len() as u32);
                s.p.push(lo + (V(i as f32, j as f32, k as f32) + a * (1.0 / n)) * h);
            }
        }
    }
    for k in 1..dim[2] {
        for j in 1..dim[1] {
            for i in 1..dim[0] {
                let a = g[at(i, j, k)] < 0.0;
                for (n, e) in [
                    (at(i + 1, j, k), [at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k)]),
                    (at(i, j + 1, k), [at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1)]),
                    (at(i, j, k + 1), [at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k)]),
                ] {
                    if a == (g[n] < 0.0) {
                        continue;
                    }
                    let Some(q) = e.iter().map(|x| id.get(x).copied()).collect::<Option<Vec<u32>>>() else { continue };
                    if a {
                        s.f.push([q[0], q[1], q[2]]);
                        s.f.push([q[0], q[2], q[3]]);
                    } else {
                        s.f.push([q[0], q[2], q[1]]);
                        s.f.push([q[0], q[3], q[2]]);
                    }
                }
            }
        }
    }
    lay(b, &mut s.p, 2, h);
    for round in 0..if b.quad.is_some() { fine } else { 0 } {
        let pl = b.quad.as_ref().expect("only quadrupeds enter the refinement loop");
        let need: Vec<bool> = par(s.p.len(), |i| {
            let t = b.at(s.p[i]).1;
            let q = pl.to_head(s.p[i]);
            t == 5 && round < 2
                || t == 2
                    && q.0 > 0.02
                    && (round == 0
                        || round == 1 && (q.0 > 0.19 || (V(q.0, q.1.abs(), q.2) - pl.eye).len() < 0.036)
                        || round > 1 && (q.0 > 0.262 || (V(q.0, q.1.abs(), q.2) - pl.eye).len() < 0.026))
        });
        let mut mid: HashMap<(u32, u32), u32> = HashMap::new();
        let mut p = s.p.clone();
        let mut out = vec![];
        for t in &s.f {
            let mut m = [u32::MAX; 3];
            for e in 0..3 {
                let (a, c) = (t[e], t[(e + 1) % 3]);
                if need[a as usize] && need[c as usize] {
                    m[e] = *mid.entry((a.min(c), a.max(c))).or_insert_with(|| {
                        p.push((s.p[a as usize] + s.p[c as usize]) * 0.5);
                        p.len() as u32 - 1
                    });
                }
            }
            match m.iter().filter(|x| **x != u32::MAX).count() {
                0 => out.push(*t),
                3 => {
                    out.push([t[0], m[0], m[2]]);
                    out.push([m[0], t[1], m[1]]);
                    out.push([m[2], m[1], t[2]]);
                    out.push(m);
                }
                1 => {
                    let e = m.iter().position(|x| *x != u32::MAX).expect("this triangle has one split edge");
                    out.push([t[e], m[e], t[(e + 2) % 3]]);
                    out.push([m[e], t[(e + 1) % 3], t[(e + 2) % 3]]);
                }
                _ => unreachable!(),
            }
        }
        s.p = p;
        s.f = out;
        lay(b, &mut s.p, 2, h * 0.5f32.powi(round as i32 + 1));
    }
    s.tag = par(s.p.len(), |i| b.at(s.p[i]).1);
    s.w = par(s.p.len(), |i| share(b, s.p[i]));
    s.nb = links(s.p.len(), &s.f);
    even(&mut s, 6, b.quad.is_some());
    s.n = normals(&s.p, &s.f);
    s
}
pub fn lay(b: &Body, p: &mut Vec<V>, rounds: usize, h: f32) {
    let q = par(p.len(), |i| {
        let mut v = p[i];
        for _ in 0..rounds {
            let d = b.at(v).0;
            let g = b.grad(v, (h * 0.25).max(0.0004));
            let l = g.dot(g).max(0.09);
            let s = g * (d / l);
            let m = s.len();
            v = v - s * (1.0f32.min(h.max(0.004) * 1.5 / m.max(1e-9)));
        }
        v
    });
    *p = q;
}
fn share(b: &Body, p: V) -> ([u8; 4], [f32; 4]) {
    let mut acc = [0f32; BONES];
    let mut near = vec![];
    let mut least = 9.0f32;
    for (l, q) in b.flesh.iter().zip(&b.lofts) {
        if l.muscle || q.far(p) > 0.10 {
            continue;
        }
        let e = q.near(p);
        near.push((l, e.d, e.at));
        least = least.min(e.d);
    }
    for (l, d, at) in near {
        let w = (-((d - least) / 0.030).powi(2)).exp();
        let x = at * (l.n.len() - 1) as f32;
        let i = (x as usize).min(l.n.len() - 2);
        let t = x - i as f32;
        for (n, s) in [(&l.n[i], 1.0 - t), (&l.n[i + 1], t)] {
            acc[n.b0 as usize] += w * s * (1.0 - n.w1);
            acc[n.b1 as usize] += w * s * n.w1;
        }
    }
    if let Some(pl) = &b.quad {
        for leg in 0..if pl.mid.is_some() { 6 } else { 4 } {
            let (h, c) = if leg < 2 {
                (FORE as usize + 6 * leg + 5, pl.fet_f)
            } else if leg > 3 {
                (MID as usize + 5 * (leg - 4) + 4, pl.mid.expect("only six leg plans have middle feet"))
            } else {
                (HIND as usize + 5 * (leg - 2) + 4, pl.fet_h)
            };
            let c = flip(c, leg & 1);
            if p.2 < 0.034 && (V(p.0, p.1, 0.0) - V(c.0 + 0.03, c.1, 0.0)).len() < 0.07 {
                acc = [0.0; BONES];
                acc[h] = 1.0;
            }
        }
    }
    pick(&acc)
}
fn pick(acc: &[f32; BONES]) -> ([u8; 4], [f32; 4]) {
    let mut o: Vec<usize> = (0..BONES).filter(|i| acc[*i] > 1e-4).collect();
    o.sort_by(|a, b| acc[*b].total_cmp(&acc[*a]));
    let mut r = ([0u8; 4], [0f32; 4]);
    let t: f32 = o.iter().take(4).map(|i| acc[*i]).sum();
    for (k, i) in o.iter().take(4).enumerate() {
        r.0[k] = *i as u8;
        r.1[k] = acc[*i] / t;
    }
    if o.is_empty() {
        r.1[0] = 1.0;
    }
    r
}
fn links(n: usize, f: &[[u32; 3]]) -> (Vec<u32>, Vec<u32>) {
    let mut a = vec![0u32; n + 1];
    for t in f {
        for k in t {
            a[*k as usize + 1] += 1;
        }
    }
    for i in 0..n {
        a[i + 1] += a[i];
    }
    let mut b = vec![0u32; 3 * f.len()];
    let mut at = a.clone();
    for t in f {
        for e in 0..3 {
            let i = t[e] as usize;
            b[at[i] as usize] = t[(e + 1) % 3];
            at[i] += 1;
        }
    }
    (a, b)
}
fn even(s: &mut Skin, rounds: usize, quad: bool) {
    let mut nb: Vec<Vec<u32>> = vec![vec![]; s.p.len()];
    for t in &s.f {
        for e in 0..3 {
            nb[t[e] as usize].push(t[(e + 1) % 3]);
        }
    }
    for _ in 0..rounds {
        let w = par(s.p.len(), |i| {
            if quad && s.p[i].2 < 0.06 {
                return s.w[i];
            }
            let mut a = [0f32; BONES];
            let mut add = |j: usize, k: f32| {
                for q in 0..4 {
                    a[s.w[j].0[q] as usize] += k * s.w[j].1[q];
                }
            };
            add(i, nb[i].len() as f32 * 0.5);
            for j in &nb[i] {
                add(*j as usize, 1.0);
            }
            pick(&a)
        });
        s.w = w;
    }
}
pub fn normals(p: &[V], f: &[[u32; 3]]) -> Vec<V> {
    let mut n = vec![V::all(0.0); p.len()];
    for t in f {
        let (a, b, c) = (p[t[0] as usize], p[t[1] as usize], p[t[2] as usize]);
        let k = (b - a).cross(c - a);
        for i in t {
            n[*i as usize] += k;
        }
    }
    n.into_iter().map(|v| v.unit()).collect()
}
impl Skin {
    pub fn smooth(&self, f: &[V]) -> Vec<V> {
        par(f.len(), |i| {
            let (a, b) = (self.nb.0[i] as usize, self.nb.0[i + 1] as usize);
            let mut s = f[i];
            for j in a..b {
                s += f[self.nb.1[j] as usize];
            }
            s * (1.0 / (b - a + 1) as f32)
        })
    }
    pub fn posed(&self, b: &Body, h: f32) -> (Vec<V>, Vec<V>) {
        let mut p: Vec<V> = par(self.p.len(), |i| {
            let (o, w) = self.w[i];
            let mut v = V::all(0.0);
            for k in 0..4 {
                if w[k] > 0.0 {
                    v += b.bones[o[k] as usize].pt(self.p[i]) * w[k];
                }
            }
            v
        });
        let nb = &self.nb;
        let free = p.clone();
        for (rounds, i) in [(8, 0), (3, 1), (1, 2)] {
            lay(b, &mut p, 1, h * if i == 0 { 2.5 } else { 1.0 });
            let mut d: Vec<V> = p.iter().zip(&free).map(|(a, b)| *a - *b).collect();
            for _ in 0..rounds {
                d = par(d.len(), |i| {
                    if self.tag[i] == 5 || self.tag[i] == 2 {
                        return d[i];
                    }
                    let mut s = d[i] * 2.0;
                    for j in nb.0[i] as usize..nb.0[i + 1] as usize {
                        s += d[nb.1[j] as usize];
                    }
                    s * (1.0 / (2.0 + (nb.0[i + 1] - nb.0[i]) as f32))
                });
            }
            p = free.iter().zip(&d).map(|(a, b)| *a + *b).collect();
        }
        let n = normals(&p, &self.f);
        (p, n)
    }
}
pub fn simple(b: &Body, rest: &Body, sides: usize, step: usize, more: f32) -> (Vec<V>, Vec<V>, Vec<V>, Vec<[u32; 3]>, Vec<u8>) {
    let (mut p, mut q, mut f, mut t) = (vec![], vec![], vec![], vec![]);
    for (k, l) in b.lofts.iter().enumerate() {
        if b.flesh[k].muscle {
            continue;
        }
        let n = l.count();
        let mut at: Vec<usize> = (0..n).step_by(step).collect();
        if *at.last().expect("each loft starts with a section") != n - 1 {
            at.push(n - 1);
        }
        let base = p.len() as u32;
        let m = sides as u32;
        let wide = (3.14159265 / (0.5 * sides as f32 * (6.2831853 / sides as f32).sin())).sqrt();
        for (j, &i) in at.iter().enumerate() {
            let _ = j;
            for s in 0..sides {
                let a = 6.2831853 * (s as f32 + 0.5) / sides as f32;
                p.push(l.ring(i, a, wide, more));
                q.push(rest.lofts[k].ring(i, a, 1.0, 0.0));
                t.push(l.tag);
            }
        }
        for j in 0..at.len() as u32 - 1 {
            for s in 0..m {
                let (x, y) = (base + j * m + s, base + j * m + (s + 1) % m);
                f.push([x, y, y + m]);
                f.push([x, y + m, x + m]);
            }
        }
        for e in [0, at.len() as u32 - 1] {
            for s in 1..m - 1 {
                f.push([base + e * m, base + e * m + s, base + e * m + s + 1]);
            }
        }
    }
    let n = normals(&p, &f);
    (p, q, n, f, t)
}
