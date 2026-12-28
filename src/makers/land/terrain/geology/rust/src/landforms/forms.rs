use crate::{globe::*, grid::*, math::*, terrain_noise::*, plates::*};
fn u8_(h: u32, s: u32) -> f32 {
    (h >> s & 255) as f32 / 255.0
}
pub fn scatter(radius: f64, c: D3, cap: f64, gap: f64, seed: u32) -> Vec<(D3, u32)> {
    let nf = ((1.5708 * radius / gap) as usize).max(2).next_power_of_two();
    let ang = 1.5708 / nf as f64;
    let mut o = vec![];
    for f in 0..6usize {
        let k = f / 2;
        let w = if f & 1 == 1 { -c[k] } else { c[k] };
        if w < 0.3 {
            continue;
        }
        let t = |x: f64| x.atan() * (2.0 / std::f64::consts::PI) + 0.5;
        let (u, v) = (t(c[(k + 1) % 3] / w), t(c[(k + 2) % 3] / w));
        let s = (cap / ang * 1.5) as i64 + 2;
        let (ci, cj) = ((u * nf as f64) as i64, (v * nf as f64) as i64);
        for j in (cj - s).max(0)..(cj + s).min(nf as i64) {
            for i in (ci - s).max(0)..(ci + s).min(nf as i64) {
                let h = hash(i as i32, j as i32, f as i32, seed);
                let d = d3(chart(
                    f,
                    i as f64 + 0.2 + 0.6 * u8_(h, 0) as f64,
                    j as f64 + 0.2 + 0.6 * u8_(h, 8) as f64,
                    nf,
                ));
                if ddot(d, c) > cos((cap + 2.0 * ang).min(3.1)) {
                    o.push((d, h))
                }
            }
        }
    }
    o
}
pub fn stand(s: &Struct, b: &Bed, h: &mut [f32], salt: &mut [f32], near: &dyn Fn(D3, f64) -> Vec<u32>) {
    if s.lid.plates < 2 || b.cap > 0.2 {
        return;
    }
    let rad = s.rc.radius;
    // source: Jahani salt dome 918 m, 50-100 m thick, 3 km (search)
    for (d, q) in scatter(rad, b.mid, b.cap, 2.6e4, s.rc.seed + 801) {
        let v = f3(d);
        let r = 1500.0 + 2400.0 * u8_(q, 16);
        if r < 1.2 * b.dx {
            continue;
        }
        let want = smooth(2600.0, 4200.0, s.rd(&s.cover, v)) * smooth(0.22, 0.08, runoff(&s.rc, v));
        if u8_(q, 24) > 0.55 * want {
            continue;
        }
        let high = (130.0 + 620.0 * u8_(q, 4) * u8_(q, 12)) * smooth(1.0, 1.7, r / b.dx);
        for i in near(d, 2.4 * r as f64 / rad) {
            let i = i as usize;
            let e = sub(f3((b.dir)(i)), v);
            let l = len(e);
            let p = [
                e[0] as f64 / l.max(1e-9) as f64,
                e[1] as f64 / l.max(1e-9) as f64,
                e[2] as f64 / l.max(1e-9) as f64,
            ];
            let w = |f: f64, z: u32| {
                let k = l as f64 * rad / r as f64;
                noise([p[0] * k * f, p[1] * k * f, p[2] * k * f], q ^ z)
            };
            let lob = noise([p[0] * 1.7, p[1] * 1.7, p[2] * 1.7], q ^ 1);
            let x = l * rad as f32 / r * (1.0 - 0.32 * lob) + 0.10 * w(3.0, 2);
            let dome = high * smooth(1.05, 0.0, x);
            let run = 1.0 + 0.9 * lob.max(0.0);
            let tongue = 70.0 * smooth(run + 0.03, run - 0.10, x);
            let on = smooth(run + 0.03, run - 0.03, x);
            let pit =
                14.0 * (w(9.0, 3) - 0.25).min(0.0) + 7.0 * (w(21.0, 4) - 0.2).min(0.0) + 9.0 * w(5.0, 5);
            h[i] += dome + tongue + on * pit;
            salt[i] = salt[i].max(on)
        }
    }
    for (d, q) in scatter(rad, b.mid, b.cap, 2100.0, s.rc.seed + 811) {
        let v = f3(d);
        let r = 130.0 + 520.0 * u8_(q, 16) * u8_(q, 20);
        if r < 2.2 * b.dx {
            continue;
        }
        let l0 = s.lie(v, 100.0);
        let bare =
            smooth(0.08, 0.35, l0.pluton) * smooth(400.0, 60.0, l0.cover) * smooth(45.0, 15.0, uplift(s, v));
        if u8_(q, 24) > 0.62 * bare {
            continue;
        }
        let high = r * (0.42 + 0.38 * u8_(q, 4)) * smooth(2.2, 4.0, r / b.dx);
        let e = dunit(dcross([0.0, 0.0, 1.0], d));
        let n = dcross(d, e);
        let t = 0.6 + 0.7 * u8_(q, 9) as f64;
        let (ct, st) = (cos(t), sin(t));
        let long = 1.0 + 1.1 * u8_(q, 13);
        for i in near(d, 2.0 * r as f64 * long as f64 / rad) {
            let i = i as usize;
            let z = (b.dir)(i);
            let (a, c) = (ddot(z, e) * rad / r as f64, ddot(z, n) * rad / r as f64);
            let (a, c) = ((a * ct + c * st) as f32 / long, (c * ct - a * st) as f32);
            let w = |f: f64, o: u32| noise([a as f64 * f, c as f64 * f, u8_(q, 2) as f64 * 9.0], q ^ o);
            let g = (a.abs().powf(2.7) + c.abs().powf(2.7)).powf(0.37)
                * (1.0 + 0.17 * w(1.4, 1) + 0.05 * w(4.0, 2));
            if g > 1.35 {
                continue;
            }
            let y = (1.0 - g.powf(2.4)).max(0.0).powf(0.62);
            let k = c * (1.6 + 1.2 * u8_(q, 6)) + 0.12 * w(1.1, 3);
            let f = (k - k.floor() - 0.5).abs() * 2.0;
            let cleft = smooth(0.92, 1.0, f) * 0.16 * smooth(0.3, 0.8, y);
            let heap = 0.05 * smooth(1.35, 0.98, g) * (1.0 + 0.8 * w(7.0, 4));
            h[i] += high * ((y * (1.0 + 0.10 * w(1.7, 5)) - cleft).max(0.0) + heap)
        }
    }
}
/// source: Svalbard sorted circles 1-5 m (search)
pub fn frost(x: f64, y: f64, gx: f32, gy: f32) -> (f32, f32) {
    let s = (gx * gx + gy * gy).sqrt();
    let (ux, uy) = if s > 1e-3 { ((gx / s) as f64, (gy / s) as f64) } else { (1.0, 0.0) };
    let pull = 1.0 + 1.5 * smooth(0.06, 0.13, s);
    let w = 0.42 * noise([x / 4.1, y / 4.1, 1.3], 833) as f64;
    let q = [x / 2.9 + w + 0.12 * noise([x / 0.9, y / 0.9, 2.0], 834) as f64, y / 2.9 - w];
    let mut d = [(9f32, 0f32); 2];
    let (ci, cj) = (q[0].floor() as i32, q[1].floor() as i32);
    for j in -1..=1 {
        for i in -1..=1 {
            let h = hash(ci + i, cj + j, 0, 835);
            let r = 0.50 + 0.85 * u8_(h, 16) * u8_(h, 4);
            let (u, v) = (
                (ci + i) as f64 + 0.1 + 0.8 * u8_(h, 0) as f64 - q[0],
                (cj + j) as f64 + 0.1 + 0.8 * u8_(h, 8) as f64 - q[1],
            );
            let (a, b) = ((u * ux + v * uy) as f32 / pull, (u * uy - v * ux) as f32 * pull.sqrt());
            let e = (a * a + b * b).sqrt() / r;
            if e < d[0].0 {
                d[1] = d[0];
                d[0] = (e, u8_(h, 24))
            } else if e < d[1].0 {
                d[1] = (e, u8_(h, 24))
            }
        }
    }
    let rim = smooth(0.62, 0.12, d[1].0 - d[0].0);
    (rim * (0.35 + 0.65 * (d[0].1 + d[1].1) * 0.5), smooth(0.7, 0.1, d[0].0) * 0.10)
}

#[derive(Clone, Copy)]
pub struct Arch {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub t: f32,
    pub seed: u32,
}
impl Arch {
    pub fn frame(&self, p: [f32; 3]) -> [f32; 3] {
        let (c, s) = (cos(self.t as f64) as f32, sin(self.t as f64) as f32);
        let (a, b) = (p[0] - self.x, p[1] - self.y);
        [a * c + b * s, b * c - a * s, p[2] - self.z]
    }
    pub fn solid(&self, p: [f32; 3]) -> f32 {
        let q = self.frame(p);
        let n = |f: f32, o: u32| {
            noise([q[0] as f64 / f as f64, q[1] as f64 / f as f64, q[2] as f64 / f as f64], self.seed + o)
        };
        let up = q[2];
        let top = 41.0 - 0.10 * (q[0] + 60.0) - 5.0 * smooth(18.0, 46.0, q[0])
            + 2.2 * n(17.0, 1)
            + 1.0 * (n(6.0, 2) * 2.0).round() * 0.5;
        let thick =
            8.5 + 2.6 * n(23.0, 3) + 3.5 * smooth(9.0, 1.0, up) - 1.6 * bell((up - 1.6) / 1.1) - 0.05 * up;
        let end = 47.0 + 3.0 * n(9.0, 4) - 0.22 * up;
        let side = q[1].abs() - thick;
        let wall = side.max(up - top).max(q[0] - end).max(-(q[0] + 400.0));
        let half = 11.5 + 1.8 * n(13.0, 5) - 0.10 * (up - 6.0) + 1.1 * (n(5.0, 6) * 2.4).round() / 2.4;
        let c = q[0] - 13.0 - 0.13 * up;
        let edge = (c.abs() - half * 0.62).max(0.0) / (half * 0.38);
        let roof = 25.0 + 0.12 * c - 8.0 * edge.min(1.6).powi(2) + 1.3 * ((n(4.2, 7) * 2.0).round() * 0.5);
        let hole = (c.abs() - half).max(up - roof).max(-up - 2.0);
        wall.max(-hole)
    }
}
fn bell(x: f32) -> f32 {
    exp(-x * x)
}

#[derive(Clone, Copy)]
pub struct Spring {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub t: f32,
    pub seed: u32,
}
impl Spring {
    pub fn at(&self, x: f32, y: f32, old: f32) -> (f32, f32, f32) {
        let (c, s) = (cos(self.t as f64) as f32, sin(self.t as f64) as f32);
        let (a, b) = (x - self.x, y - self.y);
        let (u, v) = (a * c + b * s, b * c - a * s);
        let nn = |f: f32, o: u32| noise([u as f64 / f as f64, v as f64 / f as f64, 0.5], self.seed + o);
        let rr = (u * u + v * v).sqrt();
        let old = {
            let k = smooth(330.0, 170.0, rr);
            mix(old, self.z - 0.6 - 0.17 * u + 1.2 * nn(38.0, 12), k)
        };
        let wide = 24.0 + 0.42 * (u + 20.0).max(0.0);
        let on = smooth(1.0, 0.8, (v / wide).abs() + 0.10 * nn(11.0, 1))
            * smooth(-24.0, -16.0, u)
            * smooth(118.0, 96.0, u + 8.0 * nn(14.0, 2));
        if on <= 0.0 {
            return (old, -1e9, 0.0);
        }
        let slope = |u: f32, v: f32| {
            self.z - 0.17 * u - 0.0016 * (v * v) / (1.0 + 0.02 * u.max(0.0))
                + 1.5 * noise([u as f64 / 31.0, v as f64 / 31.0, 0.1], self.seed + 3)
        };
        let (wu, wv) = (u + 0.9 * nn(3.4, 4) + 0.22 * nn(0.8, 5), v + 1.0 * nn(3.9, 6) + 0.22 * nn(0.9, 7));
        let mut best = (9f32, 0f32, 9f32, 0f32, 1f32);
        for (k, g) in [(0, 13.0f32), (1, 6.0), (2, 2.7)] {
            let (pu, pv) = (wu / (0.62 * g), wv / g);
            let (i0, j0) = (pu.floor() as i32, pv.floor() as i32);
            let mut d = [(9f32, 0f32, 0u32); 2];
            for j in -1..=1 {
                for i in -1..=1 {
                    let h = hash(i0 + i, j0 + j, k, self.seed + 8);
                    let (su, sv) =
                        ((i0 + i) as f32 + 0.15 + 0.7 * u8_(h, 0), (j0 + j) as f32 + 0.15 + 0.7 * u8_(h, 8));
                    let e = ((su - pu).powi(2) + (sv - pv).powi(2)).sqrt() - 0.10 * (pu - su);
                    let l = slope(su * 0.62 * g, sv * g);
                    if e < d[0].0 {
                        d[1] = d[0];
                        d[0] = (e, l, h)
                    } else if e < d[1].0 {
                        d[1] = (e, l, h)
                    }
                }
            }
            let edge = (d[1].0 - d[0].0) * 0.5 * 0.75 * g;
            if k == 2 || u8_(d[0].2, 16) < 0.38 {
                best = (edge, d[0].1, g, d[1].1, u8_(d[0].2, 24));
                break;
            }
        }
        let (edge, level, g, other, dry) = best;
        let step = (level - other).max(0.0);
        let rim = 0.05 + 0.035 * g.sqrt();
        let lip = smooth(0.34 * rim.sqrt() + 0.12, 0.0, edge) * if step > 0.0 { 1.0 } else { 0.55 };
        let deep = (0.16 + 0.05 * g) * smooth(0.1, 0.32 * g, edge);
        let up = (other - level).max(0.0);
        let riser = up * smooth(0.16 + 0.32 * up * (1.0 + 0.5 * nn(0.7, 9)), 0.0, edge).powf(1.5);
        let h = level + rim * lip - deep * (1.0 - lip) + riser;
        let h = h + 0.012 * nn(0.21, 10);
        let w = if dry > 0.2 { level + 0.35 * rim } else { -1e9 };
        (mix(old, h, on), if on > 0.9 { w } else { -1e9 }, on)
    }
}
