use super::light::*;
use crate::core::*;
use planet_water::{mirror, refract};
pub const UPS: usize = 16;
pub const TURNS: usize = 24;
const D: usize = UPS * TURNS;
pub struct Field {
    pub z: Vec<f32>,
    turned: Vec<S>,
    along: Vec<S>,
    cube: Vec<[S; 6]>,
    pub rounds: usize,
}
fn way(o: usize) -> V3 {
    let c = -1.0 + 2.0 * ((o / TURNS) as f32 + 0.5) / UPS as f32;
    let a = std::f32::consts::TAU * ((o % TURNS) as f32 + 0.5) / TURNS as f32;
    let s = (1.0 - c * c).sqrt();
    [s * a.cos(), s * a.sin(), c]
}
pub struct Top<'a> {
    pub sun: V3,
    pub e: S,
    pub sky: &'a (dyn Fn(V3) -> S + Sync),
    pub lid: Option<S>,
}
impl Field {
    pub fn new(w: &Water, top: &Top, deep: f32, floor: S) -> Field {
        const K: usize = 26;
        let z: Vec<f32> = (0..K).map(|k| deep * (k as f32 / (K - 1) as f32).powf(1.7)).collect();
        let dirs: Vec<V3> = (0..D).map(way).collect();
        let om = 4.0 * std::f32::consts::PI / D as f32;
        let beam = |z: f32| fade(w.k, z / top.sun[2].max(0.05));
        let mut pm = vec![0f32; D * D];
        let mut pd = vec![0f32; D * D];
        for a in 0..D {
            for b in 0..D {
                let c = dot(dirs[a], dirs[b]);
                pm[a * D + b] = molecular(c) * om;
                let mut s = 0.0;
                for (i, j) in [(-1.0f32, -1.0f32), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] {
                    let q = dirs[b];
                    let e = cross([0.0, 0.0, 1.0], unit([q[0], q[1], 1e-6]));
                    let n = cross(q, e);
                    s += 0.25 * w.phase.dust(dot(dirs[a], unit(add(add(q, e, 0.065 * i), n, 0.065 * j))));
                }
                pd[a * D + b] = s * om;
            }
            let (s, t): (f32, f32) = (pm[a * D..][..D].iter().sum(), pd[a * D..][..D].iter().sum());
            for b in 0..D {
                pm[a * D + b] /= s;
                pd[a * D + b] *= (1.0 - w.phase.cut) / t;
            }
        }
        let from = mul(top.sun, -1.0);
        let (tm, td): (f32, f32) = dirs.iter().fold((0.0, 0.0), |a, d| {
            (a.0 + om * molecular(dot(*d, from)), a.1 + om * w.phase.dust(dot(*d, from)))
        });
        let td = (1.0 - w.phase.cut) / td;
        let first: Vec<S> = (0..K * D)
            .map(|o| {
                let c = dot(dirs[o % D], from);
                let (m, p) = (molecular(c) / tm, w.phase.dust(c) * td);
                sm(each(|i| (w.bm[i] * m + w.bp[i] * p) * top.e[i]), beam(z[o / D]))
            })
            .collect();
        let sky: Vec<S> = dirs
            .iter()
            .map(|d| {
                if d[2] >= 0.0 {
                    return [0.0; N];
                }
                if let Some(l) = top.lid {
                    return l;
                }
                let up = mul(*d, -1.0);
                match refract(up, [0.0, 0.0, -1.0], w.n) {
                    Some(r) => sk(
                        (top.sky)([r[0], r[1], r[2].max(0.02)]),
                        (1.0 - mirror(up[2], 1.0 / w.n)) * w.n * w.n,
                    ),
                    None => [0.0; N],
                }
            })
            .collect();
        let back: Vec<f32> = dirs
            .iter()
            .map(|d| if top.lid.is_some() { 0.6 } else { mirror(d[2].abs(), 1.0 / w.n) })
            .collect();
        let flip = |o: usize| (UPS - 1 - o / TURNS) * TURNS + o % TURNS;
        let mut l = vec![[0f32; N]; K * D];
        let mut j = first.clone();
        let mut rounds = 0;
        for r in 0..60 {
            rounds = r + 1;
            let old = l.clone();
            {
                let (jj, zz, dd, lo) = (&j, &z, &dirs, &old);
                let mut cols: Vec<Vec<S>> = vec![vec![]; D];
                par(&mut cols, 1, |o, c| {
                    let mu = dd[o][2];
                    let mut v = vec![[0f32; N]; K];
                    let step = |a: S, k0: usize, k1: usize| {
                        let s = (zz[k1] - zz[k0]).abs() / mu.abs();
                        let t = fade(w.k, s);
                        each(|i| {
                            let (x, y) = (jj[k0 * D + o][i], jj[k1 * D + o][i]);
                            a[i] * t[i] + 0.5 * (x + y) * (1.0 - t[i]) / w.k[i].max(1e-9)
                        })
                    };
                    if mu < 0.0 {
                        v[0] = sa(sky[o], lo[flip(o)], back[o]);
                        for k in 1..K {
                            v[k] = step(v[k - 1], k - 1, k);
                        }
                    } else {
                        let mut e = sk(sm(top.e, beam(zz[K - 1])), top.sun[2]);
                        for q in 0..D {
                            if dd[q][2] < 0.0 {
                                e = sa(e, lo[(K - 1) * D + q], -dd[q][2] * om);
                            }
                        }
                        v[K - 1] = sk(sm(e, floor), 1.0 / std::f32::consts::PI);
                        for k in (0..K - 1).rev() {
                            v[k] = step(v[k + 1], k + 1, k);
                        }
                    }
                    c[0] = v;
                });
                for o in 0..D {
                    for k in 0..K {
                        l[k * D + o] = cols[o][k];
                    }
                }
            }
            let (ll, fi) = (&l, &first);
            par(&mut j, 1, |o, q| {
                let (k, a) = (o / D, o % D);
                let mut s = [0f32; N];
                let (rm, rd) = (&pm[a * D..][..D], &pd[a * D..][..D]);
                for b in 0..D {
                    let v = &ll[k * D + b];
                    for i in 0..N {
                        s[i] += v[i] * (rm[b] * w.bm[i] + rd[b] * w.bp[i]);
                    }
                }
                q[0] = sa(fi[o], s, 1.0);
            });
            let (mut d, mut m) = (0f32, 1e-20f32);
            for (a, b) in l.iter().zip(&old) {
                for i in 0..N {
                    d = d.max((a[i] - b[i]).abs());
                    m = m.max(a[i]);
                }
            }
            if d < 2e-4 * m {
                break;
            }
        }
        let turned = j.iter().zip(&first).map(|(a, b)| sa(*a, *b, -1.0)).collect();
        let cube = (0..K)
            .map(|k| {
                let mut c = [[0f32; N]; 6];
                for o in 0..D {
                    for f in 0..6 {
                        let q = -dirs[o][f / 2] * if f % 2 == 0 { 1.0 } else { -1.0 };
                        if q > 0.0 {
                            c[f] = sa(c[f], l[k * D + o], q * om);
                        }
                    }
                }
                c
            })
            .collect();
        Field { z, turned, along: l, cube, rounds }
    }
    fn at(&self, z: f32) -> (usize, f32) {
        let k = (self.z.partition_point(|q| *q <= z).max(1) - 1).min(self.z.len() - 2);
        (k, sat((z - self.z[k]) / (self.z[k + 1] - self.z[k])))
    }
    pub fn column(&self, d: V3) -> Vec<S> {
        self.dir(&self.turned, d)
    }
    fn dir(&self, t: &[S], d: V3) -> Vec<S> {
        let u = ((d[2] + 1.0) * 0.5 * UPS as f32 - 0.5).clamp(0.0, UPS as f32 - 1.001);
        let a = (d[1].atan2(d[0]) / std::f32::consts::TAU + 1.0) * TURNS as f32 - 0.5;
        let (i, j) = (u as usize, a as usize);
        let (p, q) = (u - i as f32, a - j as f32);
        let (j0, j1) = (j % TURNS, (j + 1) % TURNS);
        (0..self.z.len())
            .map(|k| {
                let g = |i: usize, j: usize| &t[k * D + i * TURNS + j];
                let (a, b, c, e) = (g(i, j0), g(i, j1), g(i + 1, j0), g(i + 1, j1));
                each(|s| (a[s] * (1.0 - q) + b[s] * q) * (1.0 - p) + (c[s] * (1.0 - q) + e[s] * q) * p)
            })
            .collect()
    }
    #[inline]
    pub fn pick(&self, col: &[S], z: f32) -> S {
        let (k, f) = self.at(z);
        smix(col[k], col[k + 1], f)
    }
    pub fn radiance(&self, z: f32, d: V3) -> S {
        let c = self.dir(&self.along, d);
        self.pick(&c, z)
    }
    #[inline]
    pub fn on(&self, z: f32, n: V3) -> S {
        let (k, f) = self.at(z);
        let mut r = [0.0; N];
        for a in 0..3 {
            let q = 2 * a + (n[a] < 0.0) as usize;
            let w = n[a] * n[a];
            r = sa(r, smix(self.cube[k][q], self.cube[k + 1][q], f), w);
        }
        r
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use planet_water::{Record, SEA};
    fn water(chl: f32) -> Water {
        Water::new(&Record { chl, ..SEA }, &Bands::new("visible", 5778.0))
    }
    fn field(w: &Water, deep: f32, floor: f32) -> Field {
        let s = |_: V3| [0.05; N];
        Field::new(w, &Top { sun: [0.0, 0.0, 1.0], e: [1.0; N], sky: &s, lid: None }, deep, [floor; N])
    }
    #[test]
    fn light_falls_off_near_the_measured_rate() {
        // Kd at 450 nm, high sun: type I to IB .022 to .034 1/m (Solonenko and Mobley 2015)
        let w = water(0.08);
        let f = field(&w, 80.0, 0.0);
        let e = |z: f32| f.on(z, [0.0, 0.0, 1.0])[1] + exp(-w.k[1] * z);
        let k = (e(10.0) / e(40.0)).ln() / 30.0;
        assert!(k > 0.016 && k < 0.045, "{k}");
        assert!(k > w.a[1] * 0.98, "{k} {}", w.a[1]);
    }
    #[test]
    fn nothing_is_made() {
        let mut w = water(0.3);
        w.a = [0.0; N];
        w.k = each(|i| w.bm[i] + w.bp[i] * (1.0 - w.phase.cut));
        let f = Field::new(
            &w,
            &Top { sun: [0.0, 0.0, 1.0], e: [1.0; N], sky: &|_| [0.0; N], lid: None },
            20.0,
            [0.0; N],
        );
        let net = |z: f32| f.on(z, [0.0, 0.0, 1.0])[3] - f.on(z, [0.0, 0.0, -1.0])[3] + exp(-w.k[3] * z);
        let (a, b) = (net(2.0), net(18.0));
        assert!((a / b - 1.0).abs() < 0.03, "{a} {b}");
    }
    #[test]
    fn a_pale_floor_lights_from_below() {
        let w = water(0.05);
        let (a, b) = (field(&w, 4.0, 0.0), field(&w, 4.0, 0.5));
        assert!(b.on(3.0, [0.0, 0.0, -1.0])[3] > 5.0 * a.on(3.0, [0.0, 0.0, -1.0])[3]);
    }
}
