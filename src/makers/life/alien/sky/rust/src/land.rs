use crate::{vector::*, noise::*, skin::par};
pub struct Land {
    pub n: usize,
    pub g: f32,
    pub o: (f32, f32),
    pub z: Vec<f32>,
    pub area: Vec<f32>,
    pub seed: u32,
    pub water: f32,
}
const NB: [(i32, i32); 8] = [(1, 0), (0, 1), (-1, 0), (0, -1), (1, 1), (-1, 1), (-1, -1), (1, -1)];
impl Land {
    pub fn new(seed: u32, size: f32, n: usize, high: f32) -> Land {
        let g = size / n as f32;
        let o = (-0.5 * size, -0.5 * size);
        let mut z: Vec<f32> = (0..n * n)
            .map(|k| {
                let (x, y) = ((k % n) as f32 * g, (k / n) as f32 * g);
                40.0 + 30.0 * crate::noise::fbm(V(x / 2500.0, y / 2500.0, 0.5), 0.55, 0.02, seed)
            })
            .collect();
        let up: Vec<f32> = (0..n * n)
            .map(|k| {
                let (x, y) = ((k % n) as f32 * g + o.0, (k / n) as f32 * g + o.1);
                let v = gn(V(x / 5200.0 + 3.0, y / 5200.0, 0.5), seed + 3)
                    + 0.5 * gn(V(x / 2100.0, y / 2100.0, 0.5), seed + 4);
                let valley = smooth(300.0, 2300.0, (x + 900.0 * gn(V(y / 4200.0, 0.5, 0.5), seed + 5)).abs());
                (0.25 + 0.75 * valley) * (0.75 + 0.7 * v).clamp(0.15, 1.7)
            })
            .collect();
        let mut area = vec![0f32; n * n];
        let dt = 1.0;
        for it in 0..70 {
            let mut to = vec![u32::MAX; n * n];
            let mut ord: Vec<u32> = Vec::with_capacity(n * n);
            let mut heap = std::collections::BinaryHeap::new();
            #[derive(PartialEq)]
            struct H(f32, u32);
            impl Eq for H {}
            impl PartialOrd for H {
                fn partial_cmp(&self, o: &H) -> Option<std::cmp::Ordering> {
                    Some(self.cmp(o))
                }
            }
            impl Ord for H {
                fn cmp(&self, o: &H) -> std::cmp::Ordering {
                    o.0.total_cmp(&self.0)
                }
            }
            for i in 0..n {
                let k = i;
                to[k] = k as u32;
                heap.push(H(z[k], k as u32));
            }
            while let Some(H(h, k)) = heap.pop() {
                ord.push(k);
                let (x, y) = ((k as usize % n) as i32, (k as usize / n) as i32);
                for (dx, dy) in NB {
                    let (a, b) = (x + dx, y + dy);
                    if a < 0 || b < 0 || a >= n as i32 || b >= n as i32 {
                        continue;
                    }
                    let q = b as usize * n + a as usize;
                    if to[q] == u32::MAX {
                        to[q] = k;
                        let w = z[q].max(h + 1e-3);
                        heap.push(H(w, q as u32));
                    }
                }
            }
            area.iter_mut().for_each(|a| *a = g * g);
            for &k in ord.iter().rev() {
                let t = to[k as usize];
                if t != k {
                    area[t as usize] += area[k as usize];
                }
            }
            let old = z.clone();
            for &k in &ord {
                let k = k as usize;
                let t = to[k] as usize;
                if t == k {
                    z[k] = 0.0;
                    continue;
                }
                let l = if (t % n == k % n) || (t / n == k / n) { g } else { 1.4142 * g };
                let f = 0.028 * dt * area[k].powf(0.45) / l;
                let u = up[k] * high * 0.030;
                let v = (old[k] + u + f * z[t]) / (1.0 + f);
                z[k] = v.min(z[t] + 0.85 * l);
            }
            if it > 30 {
                let c = z.clone();
                for y in 1..n - 1 {
                    for x in 1..n - 1 {
                        let k = y * n + x;
                        let m = 0.25 * (c[k - 1] + c[k + 1] + c[k - n] + c[k + n]);
                        z[k] += 0.10 * (m - c[k]);
                    }
                }
            }
        }
        Land { n, g, o, z, area, seed, water: 0.0 }
    }
    fn look(&self, m: &[f32], x: f32, y: f32) -> f32 {
        let u = ((x - self.o.0) / self.g).clamp(1.0, self.n as f32 - 2.01);
        let v = ((y - self.o.1) / self.g).clamp(1.0, self.n as f32 - 2.01);
        let (i, j) = ((u + 0.5) as usize, (v + 0.5) as usize);
        let w = |f: f32| [0.5 * (0.5 - f) * (0.5 - f), 0.75 - f * f, 0.5 * (0.5 + f) * (0.5 + f)];
        let (a, b) = (w(u - i as f32), w(v - j as f32));
        let mut s = 0.0;
        for q in 0..3 {
            for r in 0..3 {
                s += a[r] * b[q] * m[(j + q - 1) * self.n + i + r - 1];
            }
        }
        s
    }
    pub fn drains(&self, x: f32, y: f32) -> f32 {
        self.look(&self.area, x, y)
    }
    pub fn height(&self, x: f32, y: f32) -> f32 {
        let z = self.look(&self.z, x, y);
        let a = self.drains(x, y);
        let bed = smooth(1.2e6, 9e6, a);
        z - 7.0 * bed
            + (1.0 - bed)
                * (9.0 * gn(V(x / 150.0, y / 150.0, 0.5), self.seed + 11)
                    + 3.5 * gn(V(x / 47.0, y / 47.0, 0.5), self.seed + 12)
                    + 0.8 * gn(V(x / 11.0, y / 11.0, 0.5), self.seed + 13))
    }
    pub fn slope(&self, x: f32, y: f32) -> f32 {
        let e = 14.0;
        ((self.look(&self.z, x + e, y) - self.look(&self.z, x - e, y)) / (2.0 * e))
            .hypot((self.look(&self.z, x, y + e) - self.look(&self.z, x, y - e)) / (2.0 * e))
    }
    pub fn river(&self, x: f32, y: f32) -> f32 {
        smooth(3.0e6, 7.0e6, self.drains(x, y))
    }
    pub fn wood(&self, x: f32, y: f32) -> f32 {
        let open = gn(V(x / 420.0, y / 420.0, 0.5), self.seed + 14)
            + 0.5 * gn(V(x / 130.0, y / 130.0, 0.5), self.seed + 15);
        smooth(-0.42, -0.22, open) * (1.0 - self.river(x, y)) * smooth(1.25, 0.85, self.slope(x, y))
    }
    pub fn crown(&self, x: f32, y: f32) -> f32 {
        let (d, _, h, _, _) = cell2(x / 11.0, y / 11.0, 0.8, self.seed + 16);
        (15.0 + 13.0 * bit(h, 1)) * (1.0 - (d * 1.15).powi(2)).max(0.0).sqrt()
    }
    pub fn paint(&self, p: V, n: V, fp: f32) -> (V, V, f32) {
        let s = self.seed;
        let w = self.wood(p.0, p.1);
        let r = self.river(p.0, p.1);
        if r > 0.5 {
            return (
                V(0.016, 0.021, 0.019),
                V(0.02 * gn(p * 0.3, s + 20), 0.02 * gn(p * 0.3, s + 21), 1.0).unit(),
                0.10,
            );
        }
        let k = gn(p * (1.0 / 60.0), s + 22) + 0.5 * gn(p * (1.0 / 17.0), s + 23);
        let steep = smooth(0.85, 1.3, self.slope(p.0, p.1));
        let grass = mix(V(0.070, 0.082, 0.030), V(0.105, 0.098, 0.045), sat(0.5 + 0.6 * k));
        let rock = V(0.19, 0.165, 0.135) * (1.0 + 0.4 * k);
        let c = mix(grass, rock, steep);
        let (_, _, h, _, _) = cell2(p.0 / 11.0, p.1 / 11.0, 0.8, s + 16);
        let t = 0.7 + 0.6 * bit(h, 2);
        let tree = V(0.040 * (0.85 + 0.5 * bit(h, 3)), 0.055, 0.020)
            * t
            * (1.0 + 0.25 * gn(p * 0.5, s + 24) * smooth(4.0, 1.0, fp));
        (mix(c, tree, smooth(0.35, 0.65, w)), n, 0.95)
    }
    pub fn skin(&self, eye: V, mid: f32, half: f32, step: f32, trees_to: f32, mat: u32) -> crate::scene::Raw {
        let mut az = vec![];
        let mut a = -half;
        while a < half {
            az.push(mid + a);
            a += step;
        }
        let nf = az.len();
        let rest = 6.28318 - 2.0 * half;
        let m = (rest / 0.02).ceil() as usize;
        for i in 0..m {
            az.push(mid + half + rest * i as f32 / m as f32);
        }
        let _ = nf;
        let mut rr = vec![0.5f32];
        while *rr.last().expect("the first radius is present") < 9000.0 {
            let r = *rr.last().expect("the first radius is present");
            rr.push(r * (1.0 + 1.6 * step) + 0.35);
        }
        let w = az.len();
        let q = par(rr.len(), |j| {
            az.iter()
                .map(|a| {
                    let (x, y) = (eye.0 + rr[j] * a.cos(), eye.1 + rr[j] * a.sin());
                    let mut z = self.height(x, y);
                    if rr[j] > trees_to {
                        let c = self.wood(x, y);
                        if c > 0.3 {
                            z += self.crown(x, y) * smooth(0.3, 0.6, c);
                        }
                    }
                    V(x, y, z)
                })
                .collect::<Vec<V>>()
        });
        let h = q.len();
        let pos = q.concat();
        let at = |j: usize, i: usize| pos[j.min(h - 1) * w + i % w];
        let nrm: Vec<V> = (0..h * w)
            .map(|k| {
                let (j, i) = (k / w, k % w);
                let a = at(j + 1, i) - at(j.max(1) - 1, i);
                let b = at(j, i + 1) - at(j, i + w - 1);
                let n = a.cross(b).unit();
                if n.2 < 0.0 {
                    -n
                } else {
                    n
                }
            })
            .collect();
        let mut idx = vec![];
        for j in 0..h - 1 {
            for i in 0..w {
                let (a, b) = ((j * w + i) as u32, (j * w + (i + 1) % w) as u32);
                let u = w as u32;
                idx.push([a, b, b + u]);
                idx.push([a, b + u, a + u]);
            }
        }
        let t = idx.len();
        let n = pos.len();
        crate::scene::Raw { pos, nrm, uv: vec![[0.0; 2]; n], col: vec![[128; 4]; n], idx, mat: vec![mat; t] }
    }
}
