use crate::{
    geometry::*,
    law::{chance, facing, land, unit, Solid},
    mesh::*,
    trace::Cam,
};
use std::collections::HashSet;
#[derive(Clone, Copy, Debug)]
pub struct Dab {
    pub h: f32,
    pub mat: u16,
    pub a: [f32; 4],
}
pub struct Lens {
    pub eye: V,
    pub f: V,
    pub rt: V,
    pub up: V,
    pub k: f32,
    pub asp: f32,
}
impl Lens {
    pub fn new(c: &Cam, asp: f32) -> Lens {
        let f = (c.to - c.eye).unit();
        let rt = f.cross(UP).unit();
        let up = rt.cross(f);
        let foc = (c.sharp - c.eye).dot(f).max(1.0);
        Lens { eye: c.eye, f, rt, up, k: 18.0 / c.lens_mm * (1.0 - c.lens_mm / foc).max(0.2), asp }
    }
    pub fn dir(&self, x: f32, y: f32) -> V {
        (self.f + self.rt * (x * self.k) + self.up * (y * self.k * self.asp)).unit()
    }

    pub fn see(&self, p: V) -> (f32, f32, f32) {
        let d = p - self.eye;
        let z = d.dot(self.f);
        (d.dot(self.rt) / (z * self.k), d.dot(self.up) / (z * self.k * self.asp), z)
    }

    pub fn px(&self, z: f32, w: usize) -> f32 {
        2.0 * self.k * z / w as f32
    }
    pub fn holds(&self, p: V, m: f32) -> bool {
        let (x, y, z) = self.see(p);
        z > 0.0 && x.abs() < m && y.abs() < m
    }
}
pub fn march(f: Solid, o: V, d: V, far: f32, slack: f32) -> Option<f32> {
    let mut t = 0.0f32;
    for _ in 0..400 {
        let q = f(o + d * t);
        if q < 2e-4 * t.max(20.0) * 0.5 {
            return Some(t);
        }
        t += q * slack;
        if t > far {
            return None;
        }
    }
    None
}
pub fn seen(l: &Lens, w: usize, step: f32, far: f32, slack: f32, f: Solid, on: &(dyn Fn(V, V, f32) -> Dab + Sync)) -> Mesh {
    let m = 1.12f32;
    let nu = (w as f32 * m / step) as usize;
    let nv = (nu as f32 * l.asp) as usize;
    const T: usize = 8;
    let at = |i: f32, j: f32| l.dir((i / (nu - 1) as f32 * 2.0 - 1.0) * m, (1.0 - j / (nv - 1) as f32 * 2.0) * m);
    let wide = 2.0 * l.k * m / (nu - 1) as f32 * T as f32 * 0.75;
    let tu = nu.div_ceil(T);
    let start: Vec<Vec<f32>> = par((0..nv.div_ceil(T)).collect(), |tj| {
        (0..tu)
            .map(|ti| {
                let d = at((ti * T) as f32 + T as f32 * 0.5 - 0.5, (tj * T) as f32 + T as f32 * 0.5 - 0.5);
                let mut t = 0.0f32;
                for _ in 0..200 {
                    let q = f(l.eye + d * t) - wide * t * 1.05;
                    if q <= 0.02 * t.max(1.0) * wide || t > far {
                        break;
                    }
                    t += q * slack
                }
                t * 0.995
            })
            .collect()
    });
    let rows = par((0..nv).collect(), |j| {
        (0..nu)
            .map(|i| {
                let d = at(i as f32, j as f32);
                let t0 = start[j / T][i / T];
                if t0 > far {
                    return None;
                }
                let t = t0 + march(f, l.eye + d * t0, d, far - t0, slack)?;
                let z = t * d.dot(l.f);
                let px = l.px(z, w) * step;
                let p = l.eye + d * t;
                let n = facing(f, p, (px * 0.75).max(0.05));
                let q = on(p, n, px);
                Some((p + n * q.h, t, q.mat, q.a))
            })
            .collect::<Vec<_>>()
    });
    let mut me = Mesh::default();
    let mut id = vec![u32::MAX; nu * nv];
    let mut ds = vec![0f32; nu * nv];
    let mut mt = vec![0u16; nu * nv];
    for (j, r) in rows.iter().enumerate() {
        for (i, c) in r.iter().enumerate() {
            if let Some((p, t, m, a)) = c {
                id[j * nu + i] = me.v.len() as u32;
                ds[j * nu + i] = *t;
                mt[j * nu + i] = *m;
                me.v.push(Vert { p: *p, n: V::default(), a: *a })
            }
        }
    }
    for j in 0..nv - 1 {
        for i in 0..nu - 1 {
            let q = [j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1];
            for t in [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] {
                if t.iter().any(|k| id[*k] == u32::MAX) {
                    continue;
                }
                let e = |a: usize, b: usize| (me.v[id[t[a]] as usize].p - me.v[id[t[b]] as usize].p).len();
                let lim = 14.0 * l.px(ds[t[0]], w) * step;
                if e(0, 1).max(e(1, 2)).max(e(2, 0)) > lim {
                    continue;
                }
                me.t.push(t.map(|k| id[k]));
                me.m.push(mt[t[0]])
            }
        }
    }
    me
}
pub fn whole(f: Solid, lo: V, hi: V, n: usize, sink: f32, mat: u16, a: [f32; 4]) -> Mesh {
    let e = hi - lo;
    let s = e.max() / n as f32;
    let (nx, ny, nz) = ((e.0 / s) as usize + 2, (e.1 / s) as usize + 2, (e.2 / s) as usize + 2);
    let at = |i: usize, j: usize, k: usize| lo + V(i as f32, j as f32, k as f32) * s;
    const B: usize = 4;
    let (bx, by) = (nx.div_ceil(B), ny.div_ceil(B));
    let g: Vec<f32> = par((0..nz.div_ceil(B)).collect(), |c| {
        let ks: Vec<usize> = (c * B..((c + 1) * B).min(nz)).collect();
        let mut o = vec![0f32; nx * ny * ks.len()];
        for b in 0..by {
            for a in 0..bx {
                let mid = lo + V((a * B) as f32 + 1.5, (b * B) as f32 + 1.5, (c * B) as f32 + 1.5) * s;
                let d = f(mid) + sink;
                let clear = d.abs() > s * 4.2;
                for (kk, k) in ks.iter().enumerate() {
                    for j in b * B..((b + 1) * B).min(ny) {
                        for i in a * B..((a + 1) * B).min(nx) {
                            o[(kk * ny + j) * nx + i] = if clear { d } else { f(at(i, j, *k)) + sink }
                        }
                    }
                }
            }
        }
        o
    })
    .concat();
    let ix = |i: usize, j: usize, k: usize| (k * ny + j) * nx + i;
    let mut id = vec![u32::MAX; g.len()];
    let mut me = Mesh::default();
    for k in 0..nz - 1 {
        for j in 0..ny - 1 {
            for i in 0..nx - 1 {
                let mut c = V::default();
                let mut m = 0.0;
                let v = |q: usize| (i + (q & 1), j + (q >> 1 & 1), k + (q >> 2));
                for (p, q) in [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)] {
                    let (x, y) = (v(p), v(q));
                    let (gx, gy) = (g[ix(x.0, x.1, x.2)], g[ix(y.0, y.1, y.2)]);
                    if (gx < 0.0) != (gy < 0.0) {
                        let t = gx / (gx - gy);
                        c += mixv(at(x.0, x.1, x.2), at(y.0, y.1, y.2), t);
                        m += 1.0
                    }
                }
                if m > 0.0 {
                    id[ix(i, j, k)] = me.v.len() as u32;
                    me.v.push(Vert { p: c * (1.0 / m), n: V::default(), a })
                }
            }
        }
    }
    let mut quad = |a: usize, b: usize, c: usize, d: usize, flip: bool| {
        let q = [id[a], id[b], id[c], id[d]];
        if q.contains(&u32::MAX) {
            return;
        }
        let q = if flip { [q[0], q[3], q[2], q[1]] } else { q };
        for t in [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] {
            me.t.push(t);
            me.m.push(mat)
        }
    };
    for k in 1..nz - 1 {
        for j in 1..ny - 1 {
            for i in 1..nx - 1 {
                let a = g[ix(i, j, k)] < 0.0;
                if a != (g[ix(i + 1, j, k)] < 0.0) {
                    quad(ix(i, j - 1, k - 1), ix(i, j, k - 1), ix(i, j, k), ix(i, j - 1, k), !a)
                }
                if a != (g[ix(i, j + 1, k)] < 0.0) {
                    quad(ix(i - 1, j, k - 1), ix(i - 1, j, k), ix(i, j, k), ix(i, j, k - 1), !a)
                }
                if a != (g[ix(i, j, k + 1)] < 0.0) {
                    quad(ix(i - 1, j - 1, k), ix(i, j - 1, k), ix(i, j, k), ix(i - 1, j, k), !a)
                }
            }
        }
    }
    me
}
pub fn strew(near: &[V], gap: f32, seed: u32, f: Solid) -> Vec<(V, V, u32)> {
    let mut cells: HashSet<(i32, i32, i32)> = HashSet::new();
    for p in near {
        let c = ((p.0 / gap).floor() as i32, (p.1 / gap).floor() as i32, (p.2 / gap).floor() as i32);
        for k in -1..2 {
            for j in -1..2 {
                for i in -1..2 {
                    cells.insert((c.0 + i, c.1 + j, c.2 + k));
                }
            }
        }
    }
    let mut cells: Vec<_> = cells.into_iter().collect();
    cells.sort_unstable();
    par(cells.chunks(4096).map(|c| c.to_vec()).collect(), |c| {
        c.iter()
            .filter_map(|&(i, j, k)| {
                let h = |n: u32| unit(chance(i, j, k, 0, seed, n));
                let p = V(i as f32 + h(0), j as f32 + h(1), k as f32 + h(2)) * gap;
                if f(p).abs() > gap * 0.5 {
                    return None;
                }
                let p = land(f, p);
                Some((p, facing(f, p, gap.min(3.0)), chance(i, j, k, 0, seed, 3)))
            })
            .collect::<Vec<_>>()
    })
    .concat()
}
pub fn spots(me: &Mesh, l: &Lens, m: f32, z0: f32, z1: f32, gap: f32) -> Vec<V> {
    let mut was: HashSet<(i32, i32, i32)> = HashSet::new();
    me.v.iter()
        .filter(|v| {
            let (x, y, z) = l.see(v.p);
            z > z0
                && z < z1
                && x.abs() < m
                && y.abs() < m
                && was.insert(((v.p.0 / gap).floor() as i32, (v.p.1 / gap).floor() as i32, (v.p.2 / gap).floor() as i32))
        })
        .map(|v| v.p)
        .collect()
}

pub fn pit(f: Solid, p: V, n: V, e: f32) -> f32 {
    let g = ((f(p + n * 1.5) - f(p - n * 1.5)) / 3.0).max(0.05);
    smooth(0.95, 0.45, f(p + n * e) / (g * e))
}
