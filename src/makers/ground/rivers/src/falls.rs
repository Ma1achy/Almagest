use super::*;

#[derive(Clone, Copy)]
pub struct Drop {
    pub x: f32,
    pub y: f32,
    pub half: f32,
    pub z1: f32,
    pub z0: f32,
    pub u: f32,
    pub q: f32,
    pub g: f32,
}
impl Drop {
    pub fn at(&self, p: V, t: f32, lip: &dyn Fn(f32) -> f32) -> (f32, f32) {
        let f = self.z1 - p.2;
        if f < -0.1 || p.2 < self.z0 - 0.1 {
            return (0.0, 0.0);
        }
        let f = f.max(0.0);
        let y = p.1 - self.y;
        let tau = (2.0 * f / self.g).sqrt();
        let grow = 0.045 * f;
        if y.abs() > self.half + grow + 0.4 {
            return (0.0, 0.0);
        }
        let born = t - tau;
        let src = y / (1.0 + 0.030 * f / self.half.max(0.5));
        let part = (f / (6.0 * self.q.powf(0.32))).min(1.6);
        let edge = smooth(
            1.05,
            0.80,
            src.abs() / self.half
                + 0.22 * g2(src * 1.7, born * 1.3, 31)
                + 0.25 * part * g2(src * 0.9, born * 2.0, 32),
        );
        if edge <= 0.0 {
            return (0.0, 0.0);
        }
        let n = 0.55 * g2(src * 0.8, born * 2.0, 33)
            + 0.40 * g2(src * 2.3, born * 4.7, 34)
            + 0.30 * g2(src * 6.1, born * 10.0, 35)
            + 0.13 * g2(src * 13.0, born * 21.0, 36)
            + 0.30 * g2(src * 0.6, born * 0.35, 37);
        let s = smooth(-0.45 + 0.42 * part, 0.05 + 0.62 * part, n + 0.10);
        let x = lip(p.1)
            + self.u * tau * (1.0 + 0.20 * g2(src * 1.4, born * 3.0, 38))
            + 0.05 * f.sqrt() * g2(src * 3.7, born * 6.0, 39);
        let th = 0.07 + 0.10 * (self.q / self.u).min(1.5) + 0.018 * f;
        let e = (-((p.0 - x) / th).powi(2)).exp();
        if e < 0.01 {
            return (0.0, 0.0);
        }
        let k = e * edge * s * (5.0 + 9.0 * part.min(1.0));
        let veil = 0.35
            * (-((p.0 - x) / (2.8 * th)).powi(2)).exp()
            * edge
            * part
            * (0.6 + g2(src * 1.1, born * 2.6, 40));
        (k + veil, 1.0)
    }
}
fn mist(p: V, c: V, r: f32, high: f32, much: f32, t: f32, drift: V) -> f32 {
    let q = p - c;
    let z = q.2;
    if z < 0.0 || z > 2.2 * high {
        return 0.0;
    }
    let r2 = (q.0 / r).powi(2) + (q.1 / r).powi(2);
    if r2 > 6.0 {
        return 0.0;
    }
    let m = p - drift * t;
    let n = 0.6 * gn(m * (1.1 / r) + V(0.0, 0.0, -0.5 * t), 41)
        + 0.4 * gn(m * (2.9 / r) + V(0.0, 0.0, -0.9 * t), 42)
        + 0.22 * gn(m * (7.0 / r) + V(0.0, 0.0, -1.7 * t), 43);
    much * (-r2 * 0.9).exp() * (-z / high).exp() * smooth(-0.40, 0.55, n + 0.25 * (-z / high).exp())
}
pub(super) fn falls(name: &str, a: &Args, k: Kind) -> Kind {
    let (h, half, n, run, q) = match name {
        "plunge" => (24.0f32, 1.5f32, 1usize, 0.0f32, 1.6f32),
        "curtain" => (12.0, 19.0, 1, 0.0, 1.1),
        "cascade" => (14.0, 3.6, 9, 1.35, 0.8),
        _ => (3.4, 7.0, 4, 11.0, 0.9),
    };
    let q = a.f("q", q);
    let u = 1.0 + 0.9 * q.powf(0.33);
    let total = h * if n > 5 { 1.0 } else { n as f32 };
    let each = total / n as f32;
    let sd = 150 + n as u32;
    let list: Vec<Drop> = (0..n)
        .map(|i| {
            let j = i as i32;
            let b = |k: u32| bit(hash(j, 2, 1, sd), k) - 0.5;
            let jag = if n > 5 { 1.2 } else { 0.5 };
            let z1 = total - each * i as f32 + if i > 0 { jag * each * b(1) } else { 0.0 };
            let z0 = if i + 1 == n {
                0.0
            } else {
                total - each * (i + 1) as f32 + jag * each * (bit(hash(j + 1, 2, 1, sd), 1) - 0.5)
            };
            Drop {
                x: -(run * (n - 1 - i) as f32) + 0.8 * run * b(2),
                y: if n > 5 { 3.6 * b(3) } else { 0.8 * b(3) },
                half: half * (1.0 + if n > 5 { 0.9 } else { 0.45 } * b(4) * (n > 1) as i32 as f32),
                z1,
                z0,
                u,
                q,
                g: 9.81,
            }
        })
        .collect();
    let l1 = list.clone();
    let edge = move |i: usize, y: f32| {
        let d = &l1[i];
        let o = ((y - d.y).abs() - d.half).max(0.0);
        let am = if n == 1 { 0.055 * o.powf(1.55).min(60.0) } else { 0.10 * o.powf(1.3) };
        d.x + am + 0.55 * g2(y / 3.1, i as f32 * 9.0, sd + 1) + 0.20 * g2(y / 0.9, i as f32 * 9.0, sd + 2)
    };
    let l2 = list.clone();
    let e2 = edge.clone();
    let level = move |x: f32, y: f32| {
        for i in 0..n {
            if x < e2(i, y) - 0.12 - if (y - l2[i].y).abs() > l2[i].half * 1.04 { 3.0 } else { 0.0 } {
                return l2[i].z1;
            }
        }
        -0.008 * (x - 9.0).max(0.0)
    };
    let back = if n > 5 {
        0.9f32
    } else if each < 5.0 {
        2.2
    } else {
        5.0
    };
    let ld = list.clone();
    let aside = move |i: usize, y: f32| {
        if n > 5 {
            1.1 * ((y - ld[i].y).abs() - ld[i].half - 0.3).clamp(0.0, 6.0)
        } else {
            0.0
        }
    };
    let aside2 = aside.clone();
    let l3 = list.clone();
    let e3 = edge.clone();
    let ground = move |x: f32, y: f32| {
        let side = |y: f32, c: f32, w: f32| ((y - c).abs() - w).max(0.0);
        let mut z = f32::NAN;
        for i in 0..n {
            let d = &l3[i];
            let e = e3(i, y) - back - aside(i, y);
            let shelf = {
                let s = side(y, d.y, d.half);
                d.z1 - 0.32
                    * (1.0 - ((y - d.y) / d.half).powi(2)).max(0.0)
                    * smooth(0.0, -0.5, x - e).max(0.55)
                    + 0.55 * smooth(0.0, 0.8, s)
                    + 0.35 * s.min(20.0)
                    + 0.45 * g2(x / 2.7, y / 2.7, sd + 3) * smooth(0.0, 1.0, s)
                    - 0.55 * (x - e).max(-3.0).min(0.0) * 0.0
            };
            if x < e {
                z = shelf
                    - if i > 0 {
                        let b = &l3[i - 1];
                        let q = ((x - e3(i - 1, y) - 1.2) / 1.6).powi(2);
                        0.7 * (-q).exp() * (side(y, b.y, b.half) < 0.3) as i32 as f32
                    } else {
                        0.0
                    };
                break;
            }
            let foot = if i + 1 < n { l3[i + 1].z1 } else { 0.0 };
            let wide = 0.10 * (d.z1 - foot) + 0.15;
            if x < e + wide {
                let low = if i + 1 < n {
                    foot + 0.35 * side(y, d.y, d.half)
                } else {
                    0.35 * side(y, 0.0, half + 2.5).min(20.0)
                };
                let v = (x - e) / wide;
                let st = (v * 5.0 + 0.6 * g2(y / 2.0, v * 3.0, sd + 4)).floor() / 5.0;
                let v = 0.35 * v + 0.65 * smooth(0.0, 1.0, st + 0.2).clamp(0.0, 1.0);
                z = shelf + (low - shelf) * v.clamp(0.0, 1.0);
                break;
            }
        }
        if z.is_nan() {
            let r = ((x - 3.0 - 0.1 * h).max(0.0) * 0.75).hypot(y);
            let basin = half + 3.0 + 0.10 * total;
            let pool = -(0.10 * total).clamp(0.5, 2.4) * (1.0 - (r / basin).powi(2));
            let out = {
                let w = (0.8 * half).clamp(2.2, 9.0);
                let c = 2.4 * g2(x / 17.0, 3.0, sd + 5) * smooth(4.0, 16.0, x);
                let u = (y - c).abs() / w;
                -0.008 * (x - 9.0).max(0.0)
                    + if u < 1.0 { -0.45 * (1.0 - u * u) } else { 0.16 * w * (u - 1.0) }
            };
            let bank = -0.008 * (x - 9.0).max(0.0)
                + 0.5
                + 0.30 * (y.abs() - basin).max(0.0).min(26.0)
                + 0.4 * g2(x / 4.0, y / 4.0, sd + 6);
            z = (if r < basin { pool } else { 0.35 * (r - basin) }).min(out.max(-3.0)).min(bank)
        }
        z
    };
    let st = Stuff {
        bank: 0.9,
        mid: 0.16,
        big: (1.7, 0.22),
        green: 0.9,
        moss: 0.65,
        lichen: 0.25,
        weed: 0.3,
        sand: V(0.16, 0.135, 0.10),
        dark: V(0.085, 0.07, 0.05),
        rocks: if name == "curtain" {
            vec![("gneiss", 1.0, 0.35), ("veined greywacke", 0.5, 0.3)]
        } else {
            vec![("basalt", 1.0, 0.25), ("veined greywacke", 0.4, 0.4)]
        },
        ..stuff()
    };
    let rock = if name == "curtain" { "gneiss" } else { "basalt" };
    let s = free(st, sd, dull(q * 2.0 * half, 0.008), false, Box::new(level), Box::new(ground));
    let half_w = (half + 13.0 + 0.9 * total).min(40.0);
    let (l6, e6) = (list.clone(), edge.clone());
    let soft = if name == "curtain" { 1.0 } else { 0.0 };
    let ledge = if each < 5.0 { 0.55 } else { 1.0 };
    let mid = 0.5 * total;
    let face = move |y: f32, z: f32, fp: f32| -> G {
        let mut i = 0;
        while i + 1 < n && z < l6[i + 1].z1 - 0.1 {
            i += 1;
        }
        let d = &l6[i];
        let e = e6(i, y) - 0.35 * ledge;
        let foot = if i + 1 < n { l6[i + 1].z1 } else { 0.0 };
        let v = ((d.z1 - z) / (d.z1 - foot).max(0.1)).clamp(-0.3, 1.1);
        let hang = if n == 1 {
            -0.9 * (3.1416 * v.clamp(0.0, 1.0)).sin() * (-((y - d.y) / (half + 4.0)).powi(2)).exp()
        } else {
            0.10 * (d.z1 - foot) * v
        };
        let t = z + 0.10 * y + 0.5 * g2(y / 13.0, z / 13.0, sd + 20) + 0.10 * g2(y / 1.9, z / 1.9, sd + 21);
        let mut x = 0.0;
        let mut crack = 0.0f32;
        let mut tone = 0.0;
        let mut a = 1.0f32;
        for l in 0..3u32 {
            let th = ledge * [2.9, 1.05, 0.36][l as usize];
            let b = cell2(t / th, 0.5 + 7.0 * l as f32, sd + 30 + l, 0.85);
            let bh = hash(b.id as i32, l as i32, 4, sd);
            let long = th * [2.0, 1.7, 1.5][l as usize] * (0.6 + 1.1 * bit(bh, 2));
            let yy = y
                + 0.25 * long * g2(z / th, y / long, sd + 40 + l)
                + 0.16 * th * g2(y / (0.3 * th), z / (0.3 * th), sd + 41 + l);
            let c = cell2(yy / long + 13.0 * bit(bh, 3), 0.5 + (b.id % 977) as f32, sd + 50 + l, 0.8);
            let q = hash(c.id as i32, b.id as i32, l as i32, sd);
            let eb = (b.d2 - b.d1) * 0.5 * th;
            let ec = (c.d2 - c.d1) * 0.5 * long;
            let near = eb.min(ec);
            let out = 0.50 * th * (bit(bh, 1) - 0.5) + 0.36 * th * (bit(q, 1) - 0.5)
                - 0.5 * th * (bit(q, 2) > 0.93) as i32 as f32;
            let tilt =
                0.10 * ((yy - c.c.0 * long) * (bit(q, 3) - 0.5) * 0.0 + (t - b.c.0 * th) * (bit(q, 4) - 0.5));
            let w = 0.05 * th + 0.02;
            let worn = smooth(0.0, w * 2.2, near);
            x += a * (out * smooth(0.0, 0.10 * th, near) + tilt - 0.10 * th * (1.0 - worn));
            crack = crack.max(smooth(w * 0.5, 0.0, near) * [1.0, 0.8, 0.5][l as usize]);
            tone += [0.5, 0.35, 0.25][l as usize] * (bit(q, 5) - 0.5) + 0.3 * (bit(bh, 6) - 0.5);
            a *= 0.9;
        }
        x += 0.16 * rough2(y, z, 1.7, 0.75, fp, sd + 60);
        let cap = back + 0.7 + aside2(i, y);
        let top = s.base(e - cap, y) + 0.03;
        let zc = z.min(top + 0.12);
        let lid = sat((z - top) / 0.10);
        x = x * (1.0 - lid) - (cap + 0.3) * lid;
        let near_fall = (-(((y - d.y).abs() - d.half).max(0.0) / (2.0 + 0.10 * total)).powi(2)).exp();
        let seep = smooth(0.05, 0.6, g2(y / 1.6, z / 19.0, sd + 61) + 0.5 * g2(y / 0.45, z / 7.0, sd + 62));
        let wet = (near_fall + 0.6 * seep).min(1.0);
        let up = {
            let e = 0.12;
            let g = |z: f32| {
                let t = z + 0.10 * y + 0.5 * g2(y / 13.0, z / 13.0, sd + 20);
                let b = cell2(t / ledge / 1.05, 7.5, sd + 31, 0.85);
                b.id
            };
            (g(z + e * 2.0) != g(z)) as i32 as f32
        };
        let mossy = smooth(
            0.15,
            0.75,
            0.55 * up
                + 0.35 * near_fall
                + 0.8 * g2(y / 2.3, z / 2.3, sd + 63)
                + 0.5 * g2(y / 0.5, z / 0.5, sd + 64)
                - 0.15,
        ) * smooth(1.2, 0.3, near_fall * 1.1);
        let rock = mix(V(0.115, 0.108, 0.098), V(0.165, 0.150, 0.130), soft)
            * (1.0 + 0.9 * tone)
            * (1.0 + 0.30 * rough2(y, z, 0.35, 0.4, fp, sd + 65));
        let rust = smooth(0.2, 0.8, g2(y / 3.1, z / 5.0, sd + 66));
        let mut c = mix(rock, rock * V(1.35, 0.98, 0.68), 0.6 * rust);
        c = mix(c, V(0.055, 0.075, 0.020) * (1.0 + 0.5 * g2(y / 0.15, z / 0.15, sd + 67)), 0.85 * mossy)
            * (1.0 - 0.65 * crack);
        c = mix(c, wetter(c, 0.95), wet);
        let c = mix(
            c,
            s.st.turf * (1.0 + 0.4 * rough2(y, z, 0.6, 0.5, fp, sd + 69)),
            lid * smooth(0.0, 1.0, (y - d.y).abs() - d.half),
        );
        x += 0.05 * (1.0 - lid) * mossy * (1.0 + rough2(y, z, 0.1, 0.6, fp, sd + 68));
        G { z: e + hang + x, dx: 0.0, dy: zc - z, c, a: 0.95 - 0.55 * wet * (1.0 - mossy), ..G::default() }
    };
    let dens = if a.f("quick", 0.0) > 0.0 { 700 } else { 1500 };
    let cliff = Face {
        mid,
        half: half_w,
        n: dens,
        top: total + 9.0,
        at: Box::new(move |u, v, fp| {
            if v < -2.5 || v > total + 9.0 {
                G { z: -30.0, dy: -40.0 - v, ..G::default() }
            } else {
                face(u, v, fp)
            }
        }),
    };
    let set: Vec<Put> = vec![];
    let _ = rock;
    let big = total.min(26.0);
    let (l4, l5, e4) = (list.clone(), list.clone(), edge.clone());
    let far = u * (2.0 * each / 9.81).sqrt();
    let lo = V(list[0].x - 1.0, -(half + 3.0 + 0.30 * big), -0.2);
    let hi = V(far + 4.0 + 0.55 * big, half + 3.0 + 0.30 * big, total + 0.4);
    let drift = V(0.9, 0.35, 0.25);
    let fine = move |p: V, _d: f32| {
        let t = now();
        let mut k = 0.0f32;
        let mut th = 0.0f32;
        for (i, d) in l4.iter().enumerate() {
            if p.2 > d.z1 + 0.1
                || p.2 < d.z0 - 0.1
                || p.0 < d.x - 1.0
                || p.0 > d.x + far + 3.0 + 0.06 * (p.1 - d.y).abs().powf(1.55).min(60.0)
            {
                continue;
            }
            let (a, b) = d.at(p, t, &|y| e4(i, y));
            if a > 0.0 {
                k += a;
                th = b;
            }
        }
        for d in &l4 {
            let f = d.z1 - d.z0;
            let land = V(d.x + d.u * (2.0 * f / 9.81).sqrt(), d.y, d.z0);
            let wide = d.half;
            let y = (p.1 - d.y).clamp(-wide, wide);
            let m = mist(
                p,
                V(land.0, d.y + y, land.2),
                0.7 + 0.16 * f,
                0.35 + 0.16 * f,
                (0.035 + 0.55 / f.max(1.0)).min(0.5) * d.q.min(2.0),
                t,
                drift,
            ) + mist(
                p,
                V(land.0 + 0.3 * f, d.y + y, land.2),
                1.2 + 0.30 * f,
                0.6 + 0.30 * f,
                0.022 * d.q.min(2.0),
                t,
                drift,
            );
            k += m;
            if m > 0.3 * k {
                th = 0.15;
            }
        }
        (k, th)
    };
    let churn = move |x: f32, y: f32| {
        let mut o = (0.0f32, 0.0f32);
        for d in &l5 {
            let f = d.z1 - d.z0;
            let lx = d.x + d.u * (2.0 * f / 9.81).sqrt();
            let dy = ((y - d.y).abs() - d.half).max(0.0);
            let r = (x - lx).hypot(dy);
            let s = 0.5 + 0.09 * f;
            if x < d.x - 0.2 {
                continue;
            }
            o.0 += 1.1 * (-r / (2.6 * s + 1.2)).exp()
                + 0.5 * (-(x - lx).abs() / (6.0 * s) - dy / s).exp() * (x > lx) as i32 as f32;
            o.1 += (-(r / (1.7 * s)).powi(2)).exp();
        }
        (o.0.min(0.96), o.1.min(1.0))
    };
    let c = half + 2.0;
    let back = 7.0 + 1.15 * total + 0.35 * half;
    Kind {
        s,
        water: Record { cdom: 0.12, chl: 0.3, ..CLEAR },
        foam: 1.0,
        rough: 1.4,
        life: 3.5,
        light: (0.0, 0.0, 0.10, 0.3),
        heaven: Some(Box::new(move |a| sky(a, a.f("sunaz", 38.0), a.f("sunel", 33.0), 0.10, 0.3))),
        churn: Some(Box::new(churn)),
        paint: Some(Box::new(move |x, y, fp, g| {
            let e = 0.3;
            let sl =
                (s.base(x + e, y) - s.base(x - e, y)).hypot(s.base(x, y + e) - s.base(x, y - e)) / (2.0 * e);
            let k = smooth(0.8, 1.4, sl);
            if k > 0.0 {
                let n = rough2(x + 0.7 * g.z, y + 0.7 * g.z, 1.3, 0.5, fp, sd + 9);
                g.c = mix(g.c, V(0.062, 0.058, 0.052) * (1.0 + 0.6 * n), k);
                g.z += 0.2 * k * n;
            }
        })),
        drops: list.clone(),
        drift,
        spray: vec![Spray {
            lo,
            hi,
            f: Box::new(fine),
            step: if big > 15.0 { 0.10 } else { 0.05 },
            bow: 1.0,
        }],
        set,
        cliff: Some(cliff),
        weather: Weather { wet: 0.75, moss: 0.7, lichen: 0.2, ..DRY },
        spots: vec![
            (
                "bank",
                at(s, back, c * 0.55 + 1.5, 1.7),
                V(-0.6 * run * (n as f32 - 1.0) * 0.5, -0.05 * total, 0.40 * total),
                if n == 1 && total > 20.0 { 70.0 } else { 64.0 },
                (far + 4.0, 0.0),
                (0.05 * half + 0.16 * total + 9.0) * 1.5 / 512.0,
            ),
            (
                "side",
                at(s, 0.30 * total + 5.0, c + 0.35 * total + 2.0, 1.6),
                V(far * 0.5, 0.0, 0.35 * total),
                70.0,
                (far + 2.0, 0.0),
                0.05,
            ),
        ],
        ..k
    }
}
