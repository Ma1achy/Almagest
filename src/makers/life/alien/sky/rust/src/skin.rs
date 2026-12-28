use crate::vector::*;
pub struct Skin {
    pub pos: Vec<V>,
    pub nrm: Vec<V>,
    pub idx: Vec<[u32; 3]>,
    pub fine: Vec<f32>,
}
const N: usize = 16;
pub fn par<T>(n: usize, f: impl Fn(usize) -> T) -> Vec<T> {
    (0..n).map(f).collect()
}
pub fn skin(
    lo: V,
    hi: V,
    band: f32,
    mass: &(dyn Fn(V) -> f32 + Sync),
    f: &(dyn Fn(V, f32) -> f32 + Sync),
    cell: &(dyn Fn(V, f32) -> f32 + Sync),
) -> Skin {
    let d = hi - lo;
    let mut size = d.0.max(d.1).max(d.2) / 4.0;
    let mut cubes = vec![];
    let mut o = lo;
    let _ = &mut o;
    let n = |a: f32| (a / size).ceil() as i32;
    let (nx, ny, nz) = (n(d.0), n(d.1), n(d.2));
    let mut work: Vec<(V, f32)> = vec![];
    for k in 0..nz {
        for j in 0..ny {
            for i in 0..nx {
                work.push((lo + V(i as f32, j as f32, k as f32) * size, size));
            }
        }
    }
    size *= 1.0;
    let _ = size;
    while !work.is_empty() {
        let next = par(work.len(), |i| {
            let (a, s) = work[i];
            let c = a + V::all(0.5 * s);
            if mass(c).abs() > band + 1.15 * s {
                return (None, vec![]);
            }
            if s < 40.0 {
                let (mut pl, mut mi) = (false, false);
                let mut least = f32::MAX;
                'q: for z in 0..5 {
                    for y in 0..5 {
                        for x in 0..5 {
                            let v = f(
                                a + V(x as f32 * 0.3 - 0.1, y as f32 * 0.3 - 0.1, z as f32 * 0.3 - 0.1) * s,
                                s * 0.22,
                            );
                            if v > 0.0 {
                                pl = true
                            } else {
                                mi = true
                            }
                            least = least.min(v.abs());
                            if pl && mi {
                                break 'q;
                            }
                        }
                    }
                }
                if !(pl && mi) && least > 0.20 * s {
                    return (None, vec![]);
                }
            }
            let want = cell(c, 0.87 * s);
            if s / N as f32 > want {
                let h = 0.5 * s;
                (
                    None,
                    (0..8)
                        .map(|k| (a + V((k & 1) as f32, (k >> 1 & 1) as f32, (k >> 2) as f32) * h, h))
                        .collect::<Vec<_>>(),
                )
            } else {
                (Some((a, s)), vec![])
            }
        });
        work = vec![];
        for (c, w) in next {
            if let Some(c) = c {
                cubes.push(c);
            }
            work.extend(w);
        }
    }
    let parts = par(cubes.len(), |i| cube(cubes[i].0, cubes[i].1, f));
    let mut o = Skin { pos: vec![], nrm: vec![], idx: vec![], fine: vec![] };
    for (p, n, t, c) in parts {
        let b = o.pos.len() as u32;
        o.fine.extend(std::iter::repeat(c).take(p.len()));
        o.pos.extend(p);
        o.nrm.extend(n);
        o.idx.extend(t.iter().map(|q| [q[0] + b, q[1] + b, q[2] + b]));
    }
    o
}
type Piece = (Vec<V>, Vec<V>, Vec<[u32; 3]>, f32);
fn cube(a: V, s: f32, f: &(dyn Fn(V, f32) -> f32 + Sync)) -> Piece {
    let c = s / N as f32;
    let m = N + 3;
    let at = |i: usize, j: usize, k: usize| a + V(i as f32 - 1.0, j as f32 - 1.0, k as f32 - 1.0) * c;
    let ix = |i: usize, j: usize, k: usize| (k * m + j) * m + i;
    let none = || (vec![], vec![], vec![], c);
    let mut v = vec![f32::NAN; m * m * m];
    let q = (m - 1) / 3;
    let w = q + 1;
    let mut any = false;
    let mut least = f32::MAX;
    let mut side = vec![0f32; w * w * w];
    for k in 0..w {
        for j in 0..w {
            for i in 0..w {
                let x = f(at(3 * i, 3 * j, 3 * k), c);
                side[(k * w + j) * w + i] = x;
                v[ix(3 * i, 3 * j, 3 * k)] = x;
                least = least.min(x.abs());
                if (x > 0.0) != (side[0] > 0.0) {
                    any = true;
                }
            }
        }
    }
    if !any && least > 1.6 * c {
        return none();
    }
    let mut hot = vec![false; q * q * q];
    for k in 0..q {
        for j in 0..q {
            for i in 0..q {
                let mut p = false;
                let mut n = false;
                let mut near = f32::MAX;
                for d in 0..8 {
                    let x = side[((k + (d >> 2)) * w + j + (d >> 1 & 1)) * w + i + (d & 1)];
                    if x > 0.0 {
                        p = true
                    } else {
                        n = true
                    }
                    near = near.min(x.abs());
                }
                if p && n || near < 0.7 * c {
                    for z in k.max(1) - 1..(k + 2).min(q) {
                        for y in j.max(1) - 1..(j + 2).min(q) {
                            for x in i.max(1) - 1..(i + 2).min(q) {
                                if (x != i) as u8 + (y != j) as u8 + (z != k) as u8 <= 1 {
                                    hot[(z * q + y) * q + x] = true;
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    for k in 0..q {
        for j in 0..q {
            for i in 0..q {
                if !hot[(k * q + j) * q + i] {
                    continue;
                }
                for z in 3 * k..3 * k + 4 {
                    for y in 3 * j..3 * j + 4 {
                        for x in 3 * i..3 * i + 4 {
                            let o = ix(x, y, z);
                            if v[o].is_nan() {
                                v[o] = f(at(x, y, z), c);
                            }
                        }
                    }
                }
            }
        }
    }
    for k in 0..m {
        for j in 0..m {
            for i in 0..m {
                let o = ix(i, j, k);
                if v[o].is_nan() {
                    v[o] = side[((k / 3) * w + j / 3) * w + i / 3];
                }
            }
        }
    }
    let mut id = vec![u32::MAX; m * m * m];
    let (mut pos, mut nrm, mut idx) = (vec![], vec![], vec![]);
    for k in 0..m - 1 {
        for j in 0..m - 1 {
            for i in 0..m - 1 {
                let q = [
                    v[ix(i, j, k)],
                    v[ix(i + 1, j, k)],
                    v[ix(i, j + 1, k)],
                    v[ix(i + 1, j + 1, k)],
                    v[ix(i, j, k + 1)],
                    v[ix(i + 1, j, k + 1)],
                    v[ix(i, j + 1, k + 1)],
                    v[ix(i + 1, j + 1, k + 1)],
                ];
                let n = q.iter().filter(|x| **x > 0.0).count();
                if n == 0 || n == 8 {
                    continue;
                }
                let mut p = V::all(0.0);
                let mut w = 0.0;
                for (x, y) in [
                    (0, 1),
                    (2, 3),
                    (4, 5),
                    (6, 7),
                    (0, 2),
                    (1, 3),
                    (4, 6),
                    (5, 7),
                    (0, 4),
                    (1, 5),
                    (2, 6),
                    (3, 7),
                ] {
                    let (e, g) = (q[x], q[y]);
                    if (e > 0.0) == (g > 0.0) {
                        continue;
                    }
                    let t = e / (e - g);
                    let c = |k: usize| V((k & 1) as f32, (k >> 1 & 1) as f32, (k >> 2) as f32);
                    p += c(x) + (c(y) - c(x)) * t;
                    w += 1.0;
                }
                let p = p * (1.0 / w);
                let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
                let g = V(
                    l(l(q[1] - q[0], q[3] - q[2], p.1), l(q[5] - q[4], q[7] - q[6], p.1), p.2),
                    l(l(q[2] - q[0], q[3] - q[1], p.0), l(q[6] - q[4], q[7] - q[5], p.0), p.2),
                    l(l(q[4] - q[0], q[5] - q[1], p.0), l(q[6] - q[2], q[7] - q[3], p.0), p.1),
                );
                id[ix(i, j, k)] = pos.len() as u32;
                pos.push(at(i, j, k) + p * c);
                nrm.push((-g).unit());
            }
        }
    }
    for k in 1..m - 1 {
        for j in 1..m - 1 {
            for i in 1..m - 1 {
                let a0 = v[ix(i, j, k)];
                for (b, u, w) in [
                    (ix(i + 1, j, k), (0, 1, 0), (0, 0, 1)),
                    (ix(i, j + 1, k), (0, 0, 1), (1, 0, 0)),
                    (ix(i, j, k + 1), (1, 0, 0), (0, 1, 0)),
                ] {
                    let b0 = v[b];
                    if (a0 > 0.0) == (b0 > 0.0) {
                        continue;
                    }
                    let g = |x: usize, y: usize| {
                        id[ix(i - x * u.0 - y * w.0, j - x * u.1 - y * w.1, k - x * u.2 - y * w.2)]
                    };
                    let q = [g(0, 0), g(1, 0), g(1, 1), g(0, 1)];
                    if q.iter().any(|x| *x == u32::MAX) {
                        continue;
                    }
                    if a0 > 0.0 {
                        idx.push([q[0], q[2], q[1]]);
                        idx.push([q[0], q[3], q[2]]);
                    } else {
                        idx.push([q[0], q[1], q[2]]);
                        idx.push([q[0], q[2], q[3]]);
                    }
                }
            }
        }
    }
    if idx.is_empty() {
        return none();
    }
    (pos, nrm, idx, c)
}
pub fn joined(s: Skin, least: f32) -> Skin {
    let n = s.pos.len();
    let mut up: Vec<u32> = (0..n as u32).collect();
    fn root(u: &mut [u32], mut i: u32) -> u32 {
        while u[i as usize] != i {
            u[i as usize] = u[u[i as usize] as usize];
            i = u[i as usize];
        }
        i
    }
    for t in &s.idx {
        let a = root(&mut up, t[0]);
        let b = root(&mut up, t[1]);
        up[a as usize] = b;
        let c = root(&mut up, t[2]);
        let b = root(&mut up, b);
        up[b as usize] = c;
    }
    let mut key: std::collections::HashMap<(i32, i32, i32, i32), u32> =
        std::collections::HashMap::with_capacity(n / 2);
    for i in 0..n {
        let c = s.fine[i];
        let lv = c.log2().round() as i32;
        for q in [0, 1] {
            let g = c * (1 << q) as f32;
            let p = s.pos[i];
            let k = ((p.0 / g).floor() as i32, (p.1 / g).floor() as i32, (p.2 / g).floor() as i32, lv + q);
            match key.get(&k) {
                Some(&j) => {
                    let a = root(&mut up, j);
                    let b = root(&mut up, i as u32);
                    up[a as usize] = b;
                }
                None => {
                    key.insert(k, i as u32);
                }
            }
        }
    }
    let mut area = vec![0f32; n];
    let mut all = 0.0;
    for t in &s.idx {
        let r = root(&mut up, t[0]) as usize;
        let (a, b, c) = (s.pos[t[0] as usize], s.pos[t[1] as usize], s.pos[t[2] as usize]);
        let q = (b - a).cross(c - a).len();
        area[r] += q;
        all += q;
    }
    let idx: Vec<[u32; 3]> =
        s.idx.iter().filter(|t| area[root(&mut up, t[0]) as usize] > least * all).copied().collect();
    Skin { idx, ..s }
}
