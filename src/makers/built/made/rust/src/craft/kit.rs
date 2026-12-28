use super::{
    math::*,
    mats::*,
    mesh::Mesh,
    parts::{rail, Hand},
    size::Burn,
};
#[derive(Clone, Debug)]
pub struct Style {
    pub join: String,
    pub tank: K,
    pub skirt: K,
    pub nose: K,
    pub frame: K,
    pub band: K,
    pub shield: K,
    pub sym: usize,
    pub eyes: bool,
    pub seg: usize,
    pub roll: usize,
    pub pipes: usize,
}
pub fn tt(p: V) -> T {
    T::at(p)
}
pub fn face(p: V, z: V, x: V) -> T {
    T::new(M::look(z, x), p)
}
pub fn round(a: f64) -> V {
    v(a.cos(), a.sin(), 0.0)
}

pub fn loft(m: &mut Mesh, t: &T, g: &[Vec<V>], closed: bool, soft: f64, k: &dyn Fn(usize, usize) -> Option<K>) {
    let (n, w) = (g.len(), g[0].len());
    let q: Vec<Vec<V>> = g.iter().map(|r| r.iter().map(|p| t.ap(*p)).collect()).collect();
    let wj = if closed { w } else { w - 1 };
    let nx = |j: usize| (j + 1) % w;
    let f: Vec<Vec<V>> = (0..n - 1)
        .map(|i| {
            (0..wj)
                .map(|j| {
                    let (a, b, c, d) = (q[i][j], q[i][nx(j)], q[i + 1][nx(j)], q[i + 1][j]);
                    let x = (c - a).cross(d - b);
                    if x.len() < 1e-12 {
                        V::default()
                    } else {
                        x.norm()
                    }
                })
                .collect()
        })
        .collect();
    let mut along = vec![0.0; n];
    for i in 1..n {
        along[i] = along[i - 1] + (0..w).map(|j| (q[i][j] - q[i - 1][j]).len()).sum::<f64>() / w as f64
    }
    let mut run = vec![vec![0.0; w + 1]; n];
    for i in 0..n {
        for j in 0..wj {
            run[i][j + 1] = run[i][j] + (q[i][nx(j)] - q[i][j]).len()
        }
    }
    let mid = &run[(0..n).max_by(|&a, &b| run[a][wj].total_cmp(&run[b][wj])).expect("a loft joins at least two rings")];
    let cs = soft.cos();
    for i in 0..n - 1 {
        for j in 0..wj {
            let Some(kk) = k(i, j) else { continue };
            let me = f[i][j];
            if me.len() < 0.5 {
                continue;
            }
            let vn = |ii: usize, jj: usize| -> V {
                let mut s = V::default();
                for di in 0..2usize {
                    for dj in 0..2usize {
                        if ii < di || ii - di >= n - 1 {
                            continue;
                        }
                        let a = ii - di;
                        let b = if closed {
                            (jj + w - dj) % w
                        } else {
                            if jj < dj || jj - dj >= wj {
                                continue;
                            }
                            jj - dj
                        };
                        let o = f[a][b];
                        if o.dot(me) > cs {
                            s += o
                        }
                    }
                }
                if s.len() < 1e-9 {
                    me
                } else {
                    s.norm()
                }
            };
            let j2 = nx(j);
            let u = |jj: usize| mid[jj];
            m.quadn(
                [q[i][j], q[i][j2], q[i + 1][j2], q[i + 1][j]],
                [vn(i, j), vn(i, j2), vn(i + 1, j2), vn(i + 1, j)],
                [(u(j), along[i]), (u(j + 1), along[i]), (u(j + 1), along[i + 1]), (u(j), along[i + 1])],
                kk,
            )
        }
    }
}
include!("engines/engine.rs");
include!("engines/fuel_tank.rs");
include!("flight/fins.rs");
include!("flight/legs.rs");
include!("ships/capsule.rs");
