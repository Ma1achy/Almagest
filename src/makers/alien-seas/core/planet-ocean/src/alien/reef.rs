//! source: Kaandorp et al., accretive supply-limited reef growth
use super::{life::*, mesh::*, plan::Sea};
use crate::{core::*, dive::light::*};
use planet_water::noise::{cells, grad3, hash, unit as frac, Rand};
#[derive(Clone, Debug)]
pub struct Habit {
    pub light: f32,
    pub food: f32,
    pub cost: f32,
    pub knot: f32,
    pub wild: f32,
    pub flat: f32,
    pub age: usize,
    pub bites: usize,
    pub seeds: usize,
}
impl Habit {
    pub fn of(s: &Sea, seed: u32) -> Habit {
        let f = |k: i32| frac(hash(seed as i32, k, 8, s.seed));
        let lit = smooth(-3.0, -0.3, s.light.max(1e-9).log10());
        let fed = sat(s.grown * 1.3 + s.spring * 0.5);
        let way = (0.2 * (seed % 5) as f32 + 0.2 * f(1)).fract();
        let (light, food, cost, flat) = if way < 0.42 * lit {
            (0.85, 0.35, 0.22, 0.0)
        } else if way < 0.42 * lit + 0.30 {
            (1.15 * (0.4 + 0.6 * lit) + 0.2, 1.10, 0.62, 0.92)
        } else {
            (0.25 * lit, 2.7 + 0.5 * fed, 0.44, 0.0)
        };
        Habit {
            light,
            food,
            cost,
            flat,
            knot: 0.09 + 0.20 * f(2),
            wild: 0.45 + 0.75 * f(3),
            age: 30 + (16.0 * f(4)) as usize,
            bites: (7.0 * f(5) + 2.5 * lit) as usize,
            seeds: 1 + (4.0 * f(6)) as usize,
        }
    }
}

#[derive(Clone)]
pub struct Grown {
    n: usize,
    h: usize,
    f: Vec<f32>,
    when: Vec<f32>,
    alive: Vec<f32>,
}
fn blur(src: &[f32], n: usize, h: usize, r: usize, rounds: usize) -> Vec<f32> {
    let mut a = src.to_vec();
    let w = 1.0 / (2 * r + 1) as f32;
    for _ in 0..rounds {
        for ax in 0..3 {
            let (len, step) = [(n, 1), (n, n), (h, n * n)][ax];
            let mut b = vec![0f32; a.len()];
            let from = a.as_slice();
            let line = |s: usize, out: &mut dyn FnMut(usize, f32)| {
                let g = |i: i64| {
                    if i < 0 {
                        from[s]
                    } else if i as usize >= len {
                        0.0
                    } else {
                        from[s + i as usize * step]
                    }
                };
                let mut t: f32 = (-(r as i64)..=r as i64).map(g).sum();
                for i in 0..len as i64 {
                    out(s + i as usize * step, t * w);
                    t += g(i + r as i64 + 1) - g(i - r as i64);
                }
            };
            for s in 0..a.len() {
                let first = match ax {
                    0 => s % n == 0,
                    1 => (s / n) % n == 0,
                    _ => s < n * n,
                };
                if first {
                    line(s, &mut |i, v| b[i] = v);
                }
            }
            a = b;
        }
    }
    a
}
pub fn build(k: &Habit, n: usize, seed: u32) -> Grown {
    let h = n * 7 / 10;
    let at = |i: usize, j: usize, l: usize| (l * n + j) * n + i;
    let cell = 2.0 / n as f32;
    let pos = |i: usize, j: usize, l: usize| {
        [-1.0 + (i as f32 + 0.5) * cell, -1.0 + (j as f32 + 0.5) * cell, (l as f32 + 0.5) * cell]
    };
    let mut q = Rand(seed as u64 * 97 + 3);
    let len = n * n * h;
    let mut f = vec![0f32; len];
    let mut when = vec![-1f32; len];
    let mut rate = vec![0f32; len];
    let founders: Vec<V3> = (0..k.seeds)
        .map(|i| {
            let a = q.u() as f32 * 6.283;
            let r = if i == 0 { 0.0 } else { 0.10 + 0.22 * q.u() as f32 };
            [r * a.cos(), r * a.sin(), 0.0]
        })
        .collect();
    for l in 0..h {
        for j in 0..n {
            for i in 0..n {
                let p = pos(i, j, l);
                let d = founders
                    .iter()
                    .map(|c| {
                        let v = add(p, *c, -1.0);
                        dot(v, v).sqrt()
                    })
                    .fold(9f32, f32::min);
                f[at(i, j, l)] = sat((0.085 - d) / cell + 0.5);
                if f[at(i, j, l)] > 0.5 {
                    when[at(i, j, l)] = 0.0;
                }
            }
        }
    }
    let vigour: Vec<f32> = (0..len)
        .map(|c| {
            let p = pos(c % n, c / n % n, c / n / n);
            1.0 + k.wild
                * (1.6 * grad3(p[0] / k.knot, p[1] / k.knot, p[2] / k.knot, seed)
                    + 0.8 * grad3(p[0] / k.knot * 2.3, p[1] / k.knot * 2.3, p[2] / k.knot * 2.3, seed ^ 5))
        })
        .collect();
    let reach = (n / if k.food > 1.5 { 17 } else { 11 }).max(2);
    let steps = (k.age * n / 84).max(8);
    for step in 0..steps {
        let near = blur(&f, n, h, 1, 2);
        let crowd = blur(&f, n, h, reach, 2);
        let mut shade = vec![1f32; n * n];
        let mut light = vec![0f32; len];
        for l in (0..h).rev() {
            let old = shade.clone();
            for j in 0..n {
                for i in 0..n {
                    let mut s = 0.0;
                    let mut w = 0.0;
                    for (a, b, g) in
                        [(0i32, 0i32, 0.36f32), (1, 0, 0.16), (-1, 0, 0.16), (0, 1, 0.16), (0, -1, 0.16)]
                    {
                        let (x, y) = (i as i32 + a, j as i32 + b);
                        s += g * if x < 0 || y < 0 || x >= n as i32 || y >= n as i32 {
                            1.0
                        } else {
                            old[y as usize * n + x as usize]
                        };
                        w += g;
                    }
                    light[at(i, j, l)] = s / w;
                    shade[j * n + i] = s / w * (1.0 - 0.9 * f[at(i, j, l)]);
                }
            }
        }
        let t = (step + 1) as f32 / steps as f32;
        let edge = n as f32 * 0.5;
        for l in 0..h {
            for j in 0..n {
                for i in 0..n {
                    let c = at(i, j, l);
                    if near[c] < 0.02 || near[c] > 0.985 {
                        continue;
                    }
                    let food = sat(1.0 - 2.1 * crowd[c]);
                    let up = light[(c + n * n).min(len - 1)];
                    let r = ((k.light * up + k.food * food * food - k.cost) * vigour[c]).clamp(-0.2, 1.0);
                    let r = if k.flat > 0.0 {
                        let g = |a: usize, b: usize| near[a] - near[b];
                        let nx = if i > 0 && i + 1 < n { g(c - 1, c + 1) } else { 0.0 };
                        let ny = if j > 0 && j + 1 < n { g(c - n, c + n) } else { 0.0 };
                        let nz = if l > 0 && l + 1 < h { g(c - n * n, c + n * n) } else { 0.0 };
                        let z = nz / (nx * nx + ny * ny + nz * nz).sqrt().max(1e-6);
                        let young = smooth(0.34, 0.26, t);
                        let table = (1.0 - z * z).max(0.0) * smooth(-0.75, -0.05, z) + 0.10;
                        let foot = z.max(0.0) + 0.12;
                        r.max(0.0) * mix(1.0, mix(table, foot, young), k.flat)
                    } else {
                        r
                    };
                    rate[c] = r;
                    let ro = ((i as f32 + 0.5 - edge).hypot(j as f32 + 0.5 - edge) / edge)
                        .hypot(1.25 * (l as f32 + 0.5) / edge)
                        * (0.55 + 0.45 * vigour[c]).clamp(0.8, 1.25);
                    let off = smooth(0.42, 0.92, ro);
                    let new = sat((near[c] + 0.55 * r.max(0.0) * (1.0 - off).max(0.0) - 0.5) * 3.0 + 0.5);
                    if new > f[c] {
                        f[c] = new;
                    }
                    if f[c] > 0.5 && when[c] < 0.0 {
                        when[c] = t;
                    }
                }
            }
        }
    }
    let mut alive: Vec<f32> = rate.iter().map(|r| smooth(0.0, 0.16, *r)).collect();
    alive = blur(&alive, n, h, 1, 1).iter().map(|v| smooth(0.10, 0.42, *v)).collect();
    for _ in 0..k.bites {
        let a = q.u() as f32 * 6.283;
        let d = 0.15 + 0.55 * q.u() as f32;
        let (mut c, dir) = ([d * a.cos(), d * a.sin(), h as f32 * cell], [0.0, 0.0, -cell]);
        let read = |p: V3| {
            let i = [0, 1].map(|x| (((p[x] + 1.0) / cell) as usize).min(n - 1));
            let l = ((p[2] / cell) as usize).min(h - 1);
            f[at(i[0], i[1], l)]
        };
        while c[2] > cell && read(c) < 0.5 {
            c = add(c, dir, 1.0);
        }
        if c[2] <= 2.0 * cell {
            continue;
        }
        let r = 0.05 + 0.20 * (q.u() as f32).powf(2.5);
        for l in 0..h {
            for j in 0..n {
                for i in 0..n {
                    let p = pos(i, j, l);
                    let v = add(p, c, -1.0);
                    let d = dot(v, v).sqrt()
                        * (1.0 + 0.35 * grad3(p[0] * 9.0, p[1] * 9.0, p[2] * 9.0, seed ^ 8))
                        - r;
                    if d < 2.0 * cell {
                        let c = at(i, j, l);
                        f[c] = f[c].min(sat(d / cell + 0.5));
                        alive[c] *= smooth(0.5 * cell, 2.0 * cell, d);
                    }
                }
            }
        }
    }
    Grown { n, h, f, when, alive }
}
impl Grown {
    pub fn mesh(&self, skip: usize, hide: u16) -> Mesh {
        let (n0, n, h) = (self.n, self.n / skip, self.h / skip);
        let k3 = (skip * skip * skip) as f32;
        let cell = 2.0 / self.n as f32 * skip as f32;
        let mean = |src: &[f32], i: usize, j: usize, l: usize| {
            let mut s = 0.0;
            for c in 0..skip {
                for b in 0..skip {
                    for a in 0..skip {
                        s += src[((l * skip + c) * n0 + j * skip + b) * n0 + i * skip + a];
                    }
                }
            }
            s / k3
        };
        let (nx, nz) = (n + 2, h + 2);
        let id = |i: usize, j: usize, l: usize| (l * nx + j) * nx + i;
        let mut g = vec![0f32; nx * nx * nz];
        for l in 0..h {
            for j in 0..n {
                for i in 0..n {
                    g[id(i + 1, j + 1, l + 1)] = mean(&self.f, i, j, l);
                }
            }
        }
        for j in 0..nx {
            for i in 0..nx {
                g[id(i, j, 0)] = g[id(i, j, 1)];
            }
        }
        let solid = blur(&self.f, self.n, self.h, 2, 1);
        let mut m = Mesh::default();
        let mut at = vec![u32::MAX; g.len()];
        for l in 0..nz - 1 {
            for j in 0..nx - 1 {
                for i in 0..nx - 1 {
                    let c =
                        [0, 1, 2, 3, 4, 5, 6, 7].map(|q| g[id(i + (q & 1), j + (q >> 1 & 1), l + (q >> 2))]);
                    let s = c.iter().filter(|v| **v > 0.5).count();
                    if s == 0 || s == 8 {
                        continue;
                    }
                    let mut p = [0f32; 3];
                    let mut w = 0.0;
                    for a in 0..8usize {
                        for ax in 0..3 {
                            let b = a | 1 << ax;
                            if a != b && (c[a] > 0.5) != (c[b] > 0.5) {
                                let t = (0.5 - c[a]) / (c[b] - c[a]);
                                let mut v = [(a & 1) as f32, (a >> 1 & 1) as f32, (a >> 2) as f32];
                                v[ax] = t;
                                p = add(p, v, 1.0);
                                w += 1.0;
                            }
                        }
                    }
                    let p = mul(p, 1.0 / w);
                    let p = [
                        (i as f32 + p[0] - 0.5) * cell - 1.0,
                        (j as f32 + p[1] - 0.5) * cell - 1.0,
                        (l as f32 + p[2] - 0.5) * cell,
                    ];
                    let o = [0, 1].map(|x| (((p[x] + 1.0) / 2.0 * n0 as f32) as i32).clamp(0, n0 as i32 - 1));
                    let z = ((p[2] / 2.0 * n0 as f32) as i32).clamp(0, self.h as i32 - 1);
                    let (mut wh, mut al, mut cnt, mut ca) = (0.0, 0.0, 0.0, 0.0);
                    for c in -1..=1 {
                        for b in -1..=1 {
                            for a in -1..=1 {
                                let (x, y, z) = (o[0] + a, o[1] + b, z + c);
                                if x < 0
                                    || y < 0
                                    || z < 0
                                    || x >= n0 as i32
                                    || y >= n0 as i32
                                    || z >= self.h as i32
                                {
                                    continue;
                                }
                                let c = ((z as usize * n0) + y as usize) * n0 + x as usize;
                                al += self.alive[c];
                                ca += 1.0;
                                if self.when[c] >= 0.0 {
                                    wh += self.when[c];
                                    cnt += 1.0;
                                }
                            }
                        }
                    }
                    let full = solid[((z as usize * n0) + o[1] as usize) * n0 + o[0] as usize];
                    at[id(i, j, l)] = m.at(
                        p,
                        [
                            if cnt > 0.0 { wh / cnt } else { 1.0 },
                            if ca > 0.0 { al / ca } else { 0.0 },
                            smooth(0.45, 0.18, full) * 0.6,
                            0.0,
                        ],
                    );
                }
            }
        }
        for l in 1..nz - 1 {
            for j in 1..nx - 1 {
                for i in 1..nx - 1 {
                    let a = g[id(i, j, l)] > 0.5;
                    for (o, e) in [
                        (
                            id(i + 1, j, l),
                            [id(i, j - 1, l - 1), id(i, j, l - 1), id(i, j, l), id(i, j - 1, l)],
                        ),
                        (
                            id(i, j + 1, l),
                            [id(i - 1, j, l - 1), id(i - 1, j, l), id(i, j, l), id(i, j, l - 1)],
                        ),
                        (
                            id(i, j, l + 1),
                            [id(i - 1, j - 1, l), id(i, j - 1, l), id(i, j, l), id(i - 1, j, l)],
                        ),
                    ] {
                        if a == (g[o] > 0.5) {
                            continue;
                        }
                        let q = e.map(|x| at[x]);
                        if q.contains(&u32::MAX) {
                            continue;
                        }
                        if a {
                            m.tri(q[0], q[1], q[2], hide);
                            m.tri(q[0], q[2], q[3], hide);
                        } else {
                            m.tri(q[0], q[2], q[1], hide);
                            m.tri(q[0], q[3], q[2], hide);
                        }
                    }
                }
            }
        }
        m.again();
        m
    }
    pub fn bare(m: &Mesh, want: usize, seed: u32) -> Vec<(V3, V3)> {
        let mut o = vec![];
        let n = m.p.len();
        if n == 0 {
            return o;
        }
        for i in 0..want * 6 {
            let c = hash(i as i32, 3, 3, seed) as usize % n;
            if m.q[c][1] < 0.35 && m.p[c][2] > 0.05 {
                o.push((m.p[c], m.n[c]));
                if o.len() >= want {
                    break;
                }
            }
        }
        o
    }
}
impl Life {
    pub(super) fn built(&self, h: &Hit, k: &Hide, skin: S, fp: f32, s: u32) -> S {
        let l = h.local;
        let n = |z: f32, q: u32| {
            let f = smooth(0.7, 0.25, fp / z);
            if f > 0.0 {
                f * grad3(l[0] / z, l[1] / z, l[2] / z, s ^ q)
            } else {
                0.0
            }
        };
        let life = h.q[1] + 0.30 * n(0.11, 41) + 0.16 * n(0.03, 42);
        let a = smooth(0.42, 0.50, life);
        let lip = smooth(0.40, 0.49, life) * smooth(0.66, 0.54, life);
        let wave = (h.q[0] * 70.0 + 1.4 * n(0.2, 43)).sin();
        let fine = smooth(0.02, 0.004, fp);
        let bone = sk(k.b, 0.86 + 0.16 * wave * fine + 0.25 * n(0.02, 44));
        let film = sat(0.55 + 1.3 * n(0.24, 45) + 0.8 * n(0.06, 46) + 0.35 * h.n[2]);
        let mut dead = smix(bone, k.turf, 0.85 * film);
        let ax = if h.n[0].abs() > h.n[1].abs().max(h.n[2].abs()) {
            [1, 2]
        } else if h.n[1].abs() > h.n[2].abs() {
            [0, 2]
        } else {
            [0, 1]
        };
        let u = 0.034;
        let c = cells(l[ax[0]] / u, l[ax[1]] / u, s ^ 47, 0);
        let hole = smooth(0.26, 0.17, c.0) * smooth(0.02, 0.12, n(0.3, 48)) * smooth(0.012, 0.003, fp);
        dead = sk(dead, 1.0 - 0.9 * hole);
        let live = smix(skin, sk(sa(skin, [0.42; N], 0.55), 1.0), 0.75 * lip);
        smix(dead, live, a)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn k(light: f32, food: f32, cost: f32) -> Habit {
        Habit { flat: 0.0, light, food, cost, knot: 0.2, wild: 0.4, age: 24, bites: 0, seeds: 1 }
    }
    fn shape(g: &Grown) -> (f32, f32, f32) {
        let m = g.mesh(1, 0);
        let (l, h) = m.p.iter().fold(([9f32; 3], [-9f32; 3]), |a, p| (lo(a.0, *p), hi(a.1, *p)));
        let area: f32 =
            m.f.iter()
                .map(|f| {
                    let [a, b, c] = f.map(|i| m.p[i as usize]);
                    let n = cross(add(b, a, -1.0), add(c, a, -1.0));
                    0.5 * dot(n, n).sqrt()
                })
                .sum();
        (h[0] - l[0], h[2], area)
    }
    #[test]
    fn light_and_food_make_the_form() {
        let (dome, tips) =
            (shape(&build(&k(0.85, 0.35, 0.22), 72, 3)), shape(&build(&k(0.05, 3.0, 0.44), 72, 3)));
        let solid = |h: &Habit| build(h, 72, 3).f.iter().sum::<f32>() * (2f32 / 72.0).powi(3);
        let (a, b) = (
            dome.2 / solid(&k(0.85, 0.35, 0.22)).powf(0.667),
            tips.2 / solid(&k(0.05, 3.0, 0.44)).powf(0.667),
        );
        println!("{dome:?} {tips:?} {a} {b}");
        assert!(dome.0 > 0.3 && tips.0 > 0.2 && dome.1 > 0.1);
        assert!(b > 1.12 * a, "food at tips makes more skin for the same stone: {b} {a}");
    }
    #[test]
    fn dear_light_makes_a_table() {
        let mut h = k(1.0, 1.1, 0.62);
        h.flat = 0.92;
        h.age = 40;
        let g = build(&h, 48, 3);
        let s = shape(&g);
        println!("table {s:?}");
        let m = g.mesh(1, 0);
        let under = m.n.iter().zip(&m.p).filter(|(n, p)| n[2] < -0.5 && p[2] > 0.12).count();
        assert!(under * 14 > m.p.len(), "it hangs over its foot: {under} of {}", m.p.len());
    }
    #[test]
    fn no_supply_no_growth() {
        let g = build(&k(0.0, 0.0, 0.3), 32, 3);
        let s = shape(&g);
        assert!(s.0 < 0.35 && s.1 < 0.25, "{s:?}");
    }
    #[test]
    fn same_seed_same_reef_and_layers_run_outward() {
        let (a, b) = (build(&k(0.8, 0.4, 0.2), 32, 9), build(&k(0.8, 0.4, 0.2), 32, 9));
        assert_eq!(a.f, b.f);
        let m = a.mesh(1, 0);
        let mid: f32 = m.q.iter().map(|q| q[0]).sum::<f32>() / m.q.len() as f32;
        assert!(mid > 0.5, "the skin is the youngest layer: {mid}");
        assert!(a.mesh(2, 0).f.len() * 3 < m.f.len());
    }
    #[test]
    fn a_bite_shows_old_layers() {
        let mut h = k(0.85, 0.35, 0.22);
        let whole = build(&h, 40, 5);
        h.bites = 4;
        let hurt = build(&h, 40, 5);
        let old = |g: &Grown| g.mesh(1, 0).q.iter().filter(|q| q[0] < 0.75 && q[1] < 0.3).count();
        assert!(old(&hurt) > old(&whole));
    }
}
