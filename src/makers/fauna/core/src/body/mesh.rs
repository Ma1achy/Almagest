use super::{m::*, par};
use std::collections::HashMap;
#[derive(Clone, Debug, Default)]
pub struct Mesh {
    pub p: Vec<V>,
    pub t: Vec<[u32; 3]>,
    pub n: Vec<V>,
}
impl Mesh {
    pub fn normals(&mut self) {
        self.n = normals(&self.p, &self.t);
    }
    pub fn volume(&self) -> f32 {
        self.t
            .iter()
            .map(|t| {
                let (a, b, c) = (self.p[t[0] as usize], self.p[t[1] as usize], self.p[t[2] as usize]);
                a.dot(b.cross(c)) as f64 / 6.0
            })
            .sum::<f64>() as f32
    }
    pub fn area(&self) -> f32 {
        self.t
            .iter()
            .map(|t| {
                let (a, b, c) = (self.p[t[0] as usize], self.p[t[1] as usize], self.p[t[2] as usize]);
                (b - a).cross(c - a).len() as f64 * 0.5
            })
            .sum::<f64>() as f32
    }
    pub fn ring(&self) -> (Vec<u32>, Vec<u32>) {
        ring(self.p.len(), &self.t)
    }
    pub fn open(&self) -> usize {
        let mut e: HashMap<(u32, u32), i32> = HashMap::new();
        for t in &self.t {
            for k in 0..3 {
                let (a, b) = (t[k], t[(k + 1) % 3]);
                *e.entry((a.min(b), a.max(b))).or_default() += 1;
            }
        }
        e.values().filter(|&&n| n != 2).count()
    }
}
pub fn normals(p: &[V], t: &[[u32; 3]]) -> Vec<V> {
    let mut n = vec![V::default(); p.len()];
    for t in t {
        let (a, b, c) = (p[t[0] as usize], p[t[1] as usize], p[t[2] as usize]);
        let x = (b - a).cross(c - a);
        for &k in t {
            n[k as usize] += x;
        }
    }
    n.into_iter().map(|v| v.unit()).collect()
}
pub fn ring(np: usize, t: &[[u32; 3]]) -> (Vec<u32>, Vec<u32>) {
    let mut s = vec![0u32; np + 1];
    for t in t {
        for &k in t {
            s[k as usize + 1] += 1;
        }
    }
    for i in 0..np {
        s[i + 1] += s[i];
    }
    let mut at = s.clone();
    let mut r = vec![0u32; s[np] as usize];
    for t in t {
        for k in 0..3 {
            let a = t[k] as usize;
            r[at[a] as usize] = t[(k + 1) % 3];
            at[a] += 1;
        }
    }
    (s, r)
}
pub fn net<F: Fn(V) -> f32 + Sync>(f: &F, lo: V, hi: V, h: f32) -> Mesh {
    const B: usize = 8;
    let s = hi - lo;
    let bn = [(s.0 / h) as usize / B + 1, (s.1 / h) as usize / B + 1, (s.2 / h) as usize / B + 1];
    let rad = 1.45 * (h * B as f32 * 0.87 + h);
    let blocks: Vec<Option<(usize, Vec<f32>)>> = par(bn[0] * bn[1] * bn[2], |b| {
        let (i, j, k) = (b % bn[0], b / bn[0] % bn[1], b / bn[0] / bn[1]);
        let o = lo + V(i as f32, j as f32, k as f32) * (h * B as f32);
        if f(o + V::all(h * B as f32 * 0.5)).abs() > rad {
            return None;
        }
        let mut v = vec![0f32; (B + 1) * (B + 1) * (B + 1)];
        let (mut a, mut z) = (false, false);
        for q in 0..v.len() {
            let (x, y, w) = (q % (B + 1), q / (B + 1) % (B + 1), q / (B + 1) / (B + 1));
            v[q] = f(o + V(x as f32, y as f32, w as f32) * h);
            if v[q] < 0.0 {
                a = true
            } else {
                z = true
            }
        }
        if a && z {
            Some((b, v))
        } else {
            None
        }
    });
    let gx = [bn[0] * B, bn[1] * B, bn[2] * B];
    let key = |i: usize, j: usize, k: usize| ((k * gx[1] + j) * gx[0] + i) as u64;
    let mut id: HashMap<u64, u32> = HashMap::new();
    let mut m = Mesh::default();
    let g = |v: &[f32], x: usize, y: usize, z: usize| v[(z * (B + 1) + y) * (B + 1) + x];
    let list: Vec<(usize, Vec<f32>)> = blocks.into_iter().flatten().collect();
    for (b, v) in &list {
        let (bi, bj, bk) = (b % bn[0] * B, b / bn[0] % bn[1] * B, b / bn[0] / bn[1] * B);
        for z in 0..B {
            for y in 0..B {
                for x in 0..B {
                    let mut c = [0f32; 8];
                    let mut neg = 0;
                    for q in 0..8 {
                        c[q] = g(v, x + (q & 1), y + (q >> 1 & 1), z + (q >> 2));
                        if c[q] < 0.0 {
                            neg += 1;
                        }
                    }
                    if neg == 0 || neg == 8 {
                        continue;
                    }
                    let (mut s, mut n) = (V::default(), 0.0);
                    for a in 0..8usize {
                        for ax in 0..3 {
                            let e = a | 1 << ax;
                            if e == a || (c[a] < 0.0) == (c[e] < 0.0) {
                                continue;
                            }
                            let t = c[a] / (c[a] - c[e]);
                            let mut q = [(a & 1) as f32, (a >> 1 & 1) as f32, (a >> 2) as f32];
                            q[ax] += t;
                            s += V(q[0], q[1], q[2]);
                            n += 1.0;
                        }
                    }
                    id.insert(key(bi + x, bj + y, bk + z), m.p.len() as u32);
                    m.p.push(lo + (V((bi + x) as f32, (bj + y) as f32, (bk + z) as f32) + s * (1.0 / n)) * h);
                }
            }
        }
    }
    for (b, v) in &list {
        let (bi, bj, bk) = (b % bn[0] * B, b / bn[0] % bn[1] * B, b / bn[0] / bn[1] * B);
        for z in 0..B {
            for y in 0..B {
                for x in 0..B {
                    let a = g(v, x, y, z);
                    let (i, j, k) = (bi + x, bj + y, bk + z);
                    for ax in 0..3 {
                        let e = g(v, x + (ax == 0) as usize, y + (ax == 1) as usize, z + (ax == 2) as usize);
                        if (a < 0.0) == (e < 0.0) {
                            continue;
                        }
                        let c = match ax {
                            0 => {
                                if j == 0 || k == 0 {
                                    continue;
                                }
                                [key(i, j - 1, k - 1), key(i, j, k - 1), key(i, j, k), key(i, j - 1, k)]
                            }
                            1 => {
                                if i == 0 || k == 0 {
                                    continue;
                                }
                                [key(i - 1, j, k - 1), key(i - 1, j, k), key(i, j, k), key(i, j, k - 1)]
                            }
                            _ => {
                                if i == 0 || j == 0 {
                                    continue;
                                }
                                [key(i - 1, j - 1, k), key(i, j - 1, k), key(i, j, k), key(i - 1, j, k)]
                            }
                        };
                        let q: Vec<u32> = c.iter().filter_map(|c| id.get(c).copied()).collect();
                        if q.len() < 4 {
                            continue;
                        }
                        if a < 0.0 {
                            m.t.push([q[0], q[1], q[2]]);
                            m.t.push([q[0], q[2], q[3]]);
                        } else {
                            m.t.push([q[0], q[2], q[1]]);
                            m.t.push([q[0], q[3], q[2]]);
                        }
                    }
                }
            }
        }
    }
    m
}
pub fn main_piece(m: &mut Mesh) {
    let mut up: Vec<u32> = (0..m.p.len() as u32).collect();
    fn root(u: &mut [u32], mut a: u32) -> u32 {
        while u[a as usize] != a {
            u[a as usize] = u[u[a as usize] as usize];
            a = u[a as usize];
        }
        a
    }
    for t in &m.t {
        let (a, b, c) = (root(&mut up, t[0]), root(&mut up, t[1]), root(&mut up, t[2]));
        up[b as usize] = a;
        let c = root(&mut up, c);
        let a = root(&mut up, a);
        up[c as usize] = a;
    }
    let mut n: HashMap<u32, usize> = HashMap::new();
    for i in 0..m.p.len() as u32 {
        *n.entry(root(&mut up, i)).or_default() += 1;
    }
    let best = n.iter().max_by_key(|x| x.1).map(|x| *x.0).unwrap_or(0);
    let keep: Vec<bool> = (0..m.p.len() as u32).map(|i| root(&mut up, i) == best).collect();
    m.t.retain(|t| keep[t[0] as usize]);
    pack(m);
}
fn pack(m: &mut Mesh) {
    let mut id = vec![u32::MAX; m.p.len()];
    let mut p = vec![];
    for t in &mut m.t {
        for k in t {
            if id[*k as usize] == u32::MAX {
                id[*k as usize] = p.len() as u32;
                p.push(m.p[*k as usize]);
            }
            *k = id[*k as usize];
        }
    }
    m.p = p;
}
pub fn even<F: Fn(V) -> f32 + Sync, S: Fn(V) -> f32 + Sync>(m: &mut Mesh, f: &F, size: &S, rounds: usize, unit: f32) {
    for r in 0..rounds {
        let mut l: Vec<f32> = par(m.p.len(), |i| size(m.p[i]));
        for _ in 0..if r == 0 { 3 } else { 1 } {
            let mut mid: HashMap<(u32, u32), u32> = HashMap::new();
            let mut want: Vec<(u32, u32)> = vec![];
            for t in &m.t {
                for k in 0..3 {
                    let (a, b) = (t[k], t[(k + 1) % 3]);
                    if a < b {
                        let w = 0.5 * (l[a as usize] + l[b as usize]) * 1.38;
                        if (m.p[a as usize] - m.p[b as usize]).len() > w {
                            want.push((a, b));
                        }
                    }
                }
            }
            if want.is_empty() {
                break;
            }
            for (a, b) in want {
                let q = (m.p[a as usize] + m.p[b as usize]) * 0.5;
                mid.insert((a, b), m.p.len() as u32);
                m.p.push(q);
                l.push(0.5 * (l[a as usize] + l[b as usize]));
            }
            let mut t2 = Vec::with_capacity(m.t.len() * 2);
            for t in &m.t {
                let e: Vec<Option<u32>> = (0..3)
                    .map(|k| {
                        let (a, b) = (t[k], t[(k + 1) % 3]);
                        mid.get(&(a.min(b), a.max(b))).copied()
                    })
                    .collect();
                match (e[0], e[1], e[2]) {
                    (None, None, None) => t2.push(*t),
                    (Some(x), Some(y), Some(z)) => {
                        t2.extend([[t[0], x, z], [x, t[1], y], [z, y, t[2]], [x, y, z]]);
                    }
                    _ => {
                        let n = e.iter().flatten().count();
                        if n == 1 {
                            let k = e.iter().position(|x| x.is_some()).expect("exactly one of the three edges is split");
                            let q = e[k].expect("the search found a split edge");
                            let (a, b, c) = (t[k], t[(k + 1) % 3], t[(k + 2) % 3]);
                            t2.extend([[a, q, c], [q, b, c]]);
                        } else {
                            let k = e.iter().position(|x| x.is_none()).expect("exactly two of the three edges are split");
                            let (a, b, c) = (t[k], t[(k + 1) % 3], t[(k + 2) % 3]);
                            let (y, z) = (
                                e[(k + 1) % 3].expect("both edges adjacent to the unsplit edge are split"),
                                e[(k + 2) % 3].expect("both edges adjacent to the unsplit edge are split"),
                            );
                            t2.extend([[a, b, y], [a, y, z], [z, y, c]]);
                        }
                    }
                }
            }
            m.t = t2;
        }
        let (s, rg) = m.ring();
        let nb = |i: u32| &rg[s[i as usize] as usize..s[i as usize + 1] as usize];
        let mut to: Vec<u32> = (0..m.p.len() as u32).collect();
        let mut lock = vec![false; m.p.len()];
        let mut tri: Vec<Vec<u32>> = vec![vec![]; m.p.len()];
        for (i, t) in m.t.iter().enumerate() {
            for &k in t {
                tri[k as usize].push(i as u32);
            }
        }
        for a in 0..m.p.len() as u32 {
            if lock[a as usize] {
                continue;
            }
            for &b in nb(a) {
                if b < a || lock[b as usize] {
                    continue;
                }
                let w = 0.5 * (l[a as usize] + l[b as usize]) * 0.72;
                if (m.p[a as usize] - m.p[b as usize]).len() >= w {
                    continue;
                }
                let common: Vec<u32> = nb(a).iter().filter(|x| nb(b).contains(x)).copied().collect();
                if common.len() != 2
                    || nb(a).iter().chain(nb(b)).any(|&x| lock[x as usize])
                    || common.iter().any(|&c| nb(c).len() < 5)
                {
                    continue;
                }
                let q = (m.p[a as usize] + m.p[b as usize]) * 0.5;
                let good = tri[a as usize].iter().chain(&tri[b as usize]).all(|&t| {
                    let t = m.t[t as usize];
                    let has = |x| t.contains(&x);
                    if has(a) && has(b) {
                        return true;
                    }
                    let g = |x: u32| if x == a || x == b { q } else { m.p[x as usize] };
                    let (x, y, z) = (m.p[t[0] as usize], m.p[t[1] as usize], m.p[t[2] as usize]);
                    let (u, v, w) = (g(t[0]), g(t[1]), g(t[2]));
                    let (n0, n1) = ((y - x).cross(z - x), (v - u).cross(w - u));
                    n0.dot(n1) > 0.35 * n0.len() * n1.len()
                });
                if !good {
                    continue;
                }
                m.p[a as usize] = q;
                to[b as usize] = a;
                for &x in nb(a).iter().chain(nb(b)) {
                    lock[x as usize] = true;
                }
                lock[a as usize] = true;
                lock[b as usize] = true;
                break;
            }
        }
        for t in &mut m.t {
            for k in t {
                *k = to[*k as usize];
            }
        }
        m.t.retain(|t| t[0] != t[1] && t[1] != t[2] && t[2] != t[0]);
        pack(m);
        flip(m);
        drift(m, f, 2, unit);
    }
    m.normals();
}
fn flip(m: &mut Mesh) {
    let mut val = vec![0i32; m.p.len()];
    for t in &m.t {
        for &k in t {
            val[k as usize] += 1;
        }
    }
    let mut e: HashMap<(u32, u32), u32> = HashMap::new();
    for (i, t) in m.t.iter().enumerate() {
        for k in 0..3 {
            e.insert((t[k], t[(k + 1) % 3]), i as u32);
        }
    }
    let mut busy = vec![false; m.t.len()];
    for i in 0..m.t.len() {
        for k in 0..3 {
            if busy[i] {
                break;
            }
            let (a, b, c) = (m.t[i][k], m.t[i][(k + 1) % 3], m.t[i][(k + 2) % 3]);
            let Some(&j) = e.get(&(b, a)) else { continue };
            let j = j as usize;
            if busy[j] || i >= j {
                continue;
            }
            let u = m.t[j];
            let Some(&d) = u.iter().find(|x| **x != a && **x != b) else { continue };
            if e.contains_key(&(c, d)) || e.contains_key(&(d, c)) {
                continue;
            }
            let v = |x: u32| val[x as usize] - 6;
            let now = v(a).pow(2) + v(b).pow(2) + v(c).pow(2) + v(d).pow(2);
            let then = (v(a) - 1).pow(2) + (v(b) - 1).pow(2) + (v(c) + 1).pow(2) + (v(d) + 1).pow(2);
            if then >= now || val[a as usize] < 5 || val[b as usize] < 5 {
                continue;
            }
            let p = |x: u32| m.p[x as usize];
            let n0 = ((p(b) - p(a)).cross(p(c) - p(a)) + (p(a) - p(b)).cross(p(d) - p(b))).unit();
            let (n1, n2) = ((p(d) - p(a)).cross(p(c) - p(a)), (p(b) - p(d)).cross(p(c) - p(d)));
            if n1.dot(n0) < 0.7 * n1.len() || n2.dot(n0) < 0.7 * n2.len() {
                continue;
            }
            m.t[i] = [a, d, c];
            m.t[j] = [d, b, c];
            val[a as usize] -= 1;
            val[b as usize] -= 1;
            val[c as usize] += 1;
            val[d as usize] += 1;
            busy[i] = true;
            busy[j] = true;
            e.insert((c, d), i as u32);
            e.insert((d, c), j as u32);
        }
    }
}
fn drift<F: Fn(V) -> f32 + Sync>(m: &mut Mesh, f: &F, n: usize, unit: f32) {
    let (s, r) = m.ring();
    for _ in 0..n {
        m.normals();
        m.p = par(m.p.len(), |i| {
            let q = &r[s[i] as usize..s[i + 1] as usize];
            let p = m.p[i];
            if q.is_empty() {
                return p;
            }
            let mut c = V::default();
            for &k in q {
                c += m.p[k as usize];
            }
            let d = c * (1.0 / q.len() as f32) - p;
            let nn = m.n[i];
            let mut x = p + (d - nn * d.dot(nn)) * 0.6;
            let e = f(x);
            if e.abs() < 0.03 * unit {
                let h = 0.0004 * unit;
                let g = V(
                    f(x + V(h, 0.0, 0.0)) - f(x - V(h, 0.0, 0.0)),
                    f(x + V(0.0, h, 0.0)) - f(x - V(0.0, h, 0.0)),
                    f(x + V(0.0, 0.0, h)) - f(x - V(0.0, 0.0, h)),
                ) * (0.5 / h);
                let l = g.dot(g).max(0.2);
                x += g * (-0.9 * e.max(-0.004 * unit).min(0.004 * unit) / l);
            }
            x
        });
    }
}
pub fn split(m: &mut Mesh) {
    m.normals();
    let mut mid: HashMap<(u32, u32), u32> = HashMap::new();
    let old = std::mem::take(&mut m.t);
    for t in &old {
        let mut e = [0u32; 3];
        for k in 0..3 {
            let (a, b) = (t[k].min(t[(k + 1) % 3]), t[k].max(t[(k + 1) % 3]));
            e[k] = *mid.entry((a, b)).or_insert_with(|| {
                let (p, q, n, o) = (m.p[a as usize], m.p[b as usize], m.n[a as usize], m.n[b as usize]);
                let d = q - p;
                m.p.push((p + q) * 0.5 + (o * d.dot(o) - n * d.dot(n)) * 0.125);
                m.p.len() as u32 - 1
            });
        }
        m.t.extend([[t[0], e[0], e[2]], [e[0], t[1], e[1]], [e[2], e[1], t[2]], [e[0], e[1], e[2]]]);
    }
    m.normals();
}
