use super::plan::*;
use crate::{alien::mesh::Mesh, core::*};

pub fn skin(p: &Plan, lo: V3, hi: V3, h: f32, hole: Option<(V3, V3)>) -> Mesh {
    let n = [0, 1, 2].map(|a| ((hi[a] - lo[a]) / h).ceil() as usize + 1);
    let at =
        |i: usize, j: usize, k: usize| [lo[0] + i as f32 * h, lo[1] + j as f32 * h, lo[2] + k as f32 * h];
    let nz = n[2];
    let mut f = vec![0f32; n[0] * n[1] * nz];
    let mut cols: Vec<Option<Col>> = vec![None; n[0] * n[1]];
    {
        let q = cols.as_mut_ptr() as usize;
        par(&mut f, n[0] * nz, |j, row| {
            for i in 0..n[0] {
                let a = at(i, j, 0);
                let c = p.col(a[0], a[1]);
                unsafe {
                    *(q as *mut Option<Col>).add(j * n[0] + i) = Some(c);
                }
                for k in 0..nz {
                    row[i * nz + k] = p.at(&c, [a[0], a[1], lo[2] + k as f32 * h], h);
                }
            }
        });
    }
    let id = |i: usize, j: usize, k: usize| (j * n[0] + i) * nz + k;
    let mut m = Mesh::default();
    let mut no = vec![u32::MAX; f.len()];
    let e: Vec<([usize; 3], [usize; 3])> = {
        let mut v = vec![];
        for a in 0..3 {
            for b in 0..4 {
                let mut c = [0; 3];
                c[(a + 1) % 3] = b & 1;
                c[(a + 2) % 3] = b >> 1;
                let mut d = c;
                d[a] = 1;
                v.push((c, d));
            }
        }
        v
    };
    for j in 0..n[1] - 1 {
        for i in 0..n[0] - 1 {
            for k in 0..nz - 1 {
                let mut s = 0;
                for c in 0..8 {
                    if f[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))] > 0.0 {
                        s += 1;
                    }
                }
                if s == 0 || s == 8 {
                    continue;
                }
                let (mut q, mut w) = ([0f32; 3], 0.0);
                for (a, b) in &e {
                    let (x, y) = (f[id(i + a[0], j + a[1], k + a[2])], f[id(i + b[0], j + b[1], k + b[2])]);
                    if (x > 0.0) != (y > 0.0) {
                        let t = x / (x - y);
                        for z in 0..3 {
                            q[z] += a[z] as f32 * (1.0 - t) + b[z] as f32 * t;
                        }
                        w += 1.0;
                    }
                }
                let v = add(at(i, j, k), mul(q, 1.0 / w), h);
                let c = cols[j * n[0] + i].expect("the grid pass filled every column");
                no[id(i, j, k)] = m.at(v, [c.e, c.w, 0.0, 0.0]);
            }
        }
    }
    for j in 1..n[1] - 1 {
        for i in 1..n[0] - 1 {
            for k in 1..nz - 1 {
                let a = f[id(i, j, k)] > 0.0;
                if let Some((l, g)) = hole {
                    let p = at(i, j, k);
                    if (0..3).all(|z| p[z] > l[z] + h && p[z] < g[z] - h) {
                        continue;
                    }
                }
                for ax in 0..3 {
                    let mut o = [i, j, k];
                    o[ax] += 1;
                    let b = f[id(o[0], o[1], o[2])] > 0.0;
                    if a == b {
                        continue;
                    }
                    let (u, v) = ((ax + 1) % 3, (ax + 2) % 3);
                    let g = |du: usize, dv: usize| {
                        let mut c = [i, j, k];
                        c[u] -= du;
                        c[v] -= dv;
                        no[id(c[0], c[1], c[2])]
                    };
                    let q = [g(1, 1), g(0, 1), g(0, 0), g(1, 0)];
                    if q.contains(&u32::MAX) {
                        continue;
                    }
                    let q = if a { q } else { [q[3], q[2], q[1], q[0]] };
                    m.tri(q[0], q[1], q[2], 0);
                    m.tri(q[0], q[2], q[3], 0);
                }
            }
        }
    }
    let mut up: Vec<u32> = (0..m.p.len() as u32).collect();
    fn root(u: &mut [u32], mut i: u32) -> u32 {
        while u[i as usize] != i {
            u[i as usize] = u[u[i as usize] as usize];
            i = u[i as usize];
        }
        i
    }
    for f in &m.f {
        let a = root(&mut up, f[0]);
        for k in [f[1], f[2]] {
            let b = root(&mut up, k);
            up[b as usize] = a;
        }
    }
    let mut size = vec![0u32; m.p.len()];
    for f in &m.f {
        size[root(&mut up, f[0]) as usize] += 1;
    }
    let mut side = vec![false; m.p.len()];
    for i in 0..m.p.len() {
        let p = m.p[i];
        let out = (0..3).any(|a| p[a] < lo[a] + 3.0 * h || p[a] > hi[a] - 3.0 * h)
            || hole.map_or(false, |(l, g)| (0..3).all(|a| p[a] > l[a] - 3.0 * h && p[a] < g[a] + 3.0 * h));
        if out {
            let r = root(&mut up, i as u32);
            side[r as usize] = true;
        }
    }
    let big = size.iter().max().copied().unwrap_or(0);
    let keep: Vec<bool> =
        m.f.clone()
            .iter()
            .map(|f| {
                let r = root(&mut up, f[0]) as usize;
                size[r] > big / 4 || (side[r] && hole.is_none() && h < 0.8) || (side[r] && hole.is_some())
            })
            .collect();
    let mut i = 0;
    m.f.retain(|_| {
        i += 1;
        keep[i - 1]
    });
    let mut i = 0;
    m.h.retain(|_| {
        i += 1;
        keep[i - 1]
    });
    m.again();
    m
}
