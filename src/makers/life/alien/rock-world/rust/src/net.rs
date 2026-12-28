use crate::vector::*;
use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Mutex,
};
#[derive(Default, Clone)]
pub struct Mesh {
    pub p: Vec<V>,
    pub n: Vec<V>,
    pub t: Vec<[u32; 3]>,
}
#[derive(Default)]
struct Mixer(u64);
impl Hasher for Mixer {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, _: &[u8]) {}
    fn write_u64(&mut self, x: u64) {
        let z = x.wrapping_mul(0x9E3779B97F4A7C15);
        self.0 = z ^ (z >> 29);
    }
}
type Map = HashMap<u64, u32, BuildHasherDefault<Mixer>>;
pub fn threads() -> usize {
    std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4)
}
pub fn par<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> {
    if cfg!(target_arch = "wasm32") {
        return (0..n).map(f).collect();
    }
    let next = AtomicUsize::new(0);
    let all: Mutex<Vec<(usize, T)>> = Mutex::new(Vec::with_capacity(n));
    std::thread::scope(|s| {
        for _ in 0..threads() {
            s.spawn(|| {
                let mut mine = vec![];
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    if i >= n {
                        break;
                    }
                    mine.push((i, f(i)));
                }
                all.lock().expect("workers only append completed meshes").append(&mut mine);
            });
        }
    });
    let mut v = all.into_inner().expect("all scoped workers completed successfully");
    v.sort_by_key(|x| x.0);
    v.into_iter().map(|x| x.1).collect()
}
const B: usize = 12;
pub fn skin(f: &(dyn Fn(V) -> f32 + Sync), lo: V, hi: V, cell: f32, lip: f32) -> Mesh {
    let d = hi - lo;
    let nb = |x: f32| ((x / cell / B as f32).ceil() as usize).max(1);
    let (bx, by, bz) = (nb(d.0), nb(d.1), nb(d.2));
    let half = cell * B as f32 * 0.5;
    let key =
        |x: i64, y: i64, z: i64| -> u64 { ((x + 8) as u64) << 42 | ((y + 8) as u64) << 21 | (z + 8) as u64 };
    struct Part {
        v: Vec<(u64, V)>,
        q: Vec<[u64; 4]>,
    }
    let parts = par(bx * by * bz, |b| {
        let (ix, iy, iz) = (b % bx, b / bx % by, b / bx / by);
        let o = lo + V(ix as f32, iy as f32, iz as f32) * (2.0 * half);
        let mut part = Part { v: vec![], q: vec![] };
        if f(o + V::all(half)).abs() > lip * (half + cell) * 1.7321 {
            return part;
        }
        const S: usize = B + 2;
        let mut g = vec![0f32; S * S * S];
        let at = |i: usize, j: usize, k: usize| i + S * (j + S * k);
        for k in 0..S {
            for j in 0..S {
                for i in 0..S {
                    g[at(i, j, k)] = f(o + V(i as f32, j as f32, k as f32) * cell);
                }
            }
        }
        let base = ((ix * B) as i64, (iy * B) as i64, (iz * B) as i64);
        let id = |i: i64, j: i64, k: i64| key(base.0 + i, base.1 + j, base.2 + k);
        for k in 0..B {
            for j in 0..B {
                for i in 0..B {
                    let mut c = V::default();
                    let mut n = 0.0;
                    let mut pull = |a: V, b: V, x: f32, y: f32| {
                        if (x < 0.0) != (y < 0.0) {
                            let t = x / (x - y);
                            c += a + (b - a) * t;
                            n += 1.0;
                        }
                    };
                    let v = |a: usize, b: usize, c: usize| {
                        (V(a as f32, b as f32, c as f32), g[at(i + a, j + b, k + c)])
                    };
                    for a in 0..2 {
                        for b in 0..2 {
                            let (p, x) = v(0, a, b);
                            let (q, y) = v(1, a, b);
                            pull(p, q, x, y);
                            let (p, x) = v(a, 0, b);
                            let (q, y) = v(a, 1, b);
                            pull(p, q, x, y);
                            let (p, x) = v(a, b, 0);
                            let (q, y) = v(a, b, 1);
                            pull(p, q, x, y);
                        }
                    }
                    if n > 0.0 {
                        let p = o + (V(i as f32, j as f32, k as f32) + c * (1.0 / n)) * cell;
                        part.v.push((id(i as i64, j as i64, k as i64), p));
                    }
                }
            }
        }
        for k in 0..B {
            for j in 0..B {
                for i in 0..B {
                    let s = g[at(i, j, k)] < 0.0;
                    let (i, j, k) = (i as i64, j as i64, k as i64);
                    if (g[at(i as usize + 1, j as usize, k as usize)] < 0.0) != s {
                        let q = [id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k)];
                        part.q.push(if s { q } else { [q[3], q[2], q[1], q[0]] });
                    }
                    if (g[at(i as usize, j as usize + 1, k as usize)] < 0.0) != s {
                        let q = [id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1)];
                        part.q.push(if s { q } else { [q[3], q[2], q[1], q[0]] });
                    }
                    if (g[at(i as usize, j as usize, k as usize + 1)] < 0.0) != s {
                        let q = [id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k)];
                        part.q.push(if s { q } else { [q[3], q[2], q[1], q[0]] });
                    }
                }
            }
        }
        part
    });
    let mut m = Mesh::default();
    let mut map: Map = HashMap::default();
    map.reserve(parts.iter().map(|p| p.v.len()).sum());
    for a in &parts {
        for (k, p) in &a.v {
            map.insert(*k, m.p.len() as u32);
            m.p.push(*p);
        }
    }
    for a in &parts {
        for q in &a.q {
            if let (Some(&a), Some(&b), Some(&c), Some(&d)) =
                (map.get(&q[0]), map.get(&q[1]), map.get(&q[2]), map.get(&q[3]))
            {
                let l = |x: u32, y: u32| {
                    let e = m.p[x as usize] - m.p[y as usize];
                    e.dot(e)
                };
                if l(a, c) < l(b, d) {
                    m.t.push([a, b, c]);
                    m.t.push([a, c, d]);
                } else {
                    m.t.push([a, b, d]);
                    m.t.push([b, c, d]);
                }
            }
        }
    }
    let e = cell * 0.45;
    const C: usize = 2048;
    let ps = &m.p;
    m.n = par(ps.len().div_ceil(C), |c| {
        ps[c * C..((c + 1) * C).min(ps.len())].iter().map(|&p| slope(f, p, e)).collect::<Vec<V>>()
    })
    .concat();
    m
}
pub fn slope(f: &(dyn Fn(V) -> f32 + Sync), p: V, e: f32) -> V {
    V(
        f(p + V(e, 0.0, 0.0)) - f(p - V(e, 0.0, 0.0)),
        f(p + V(0.0, e, 0.0)) - f(p - V(0.0, e, 0.0)),
        f(p + V(0.0, 0.0, e)) - f(p - V(0.0, 0.0, e)),
    )
    .unit()
}
