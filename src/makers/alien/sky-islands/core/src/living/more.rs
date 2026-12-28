use crate::m::*;
#[derive(Clone, Copy)]
pub struct Lamp {
    pub p: V,
    pub r: f32,
    pub i: V,
}
#[derive(Clone, Copy)]
pub struct Fog {
    pub kind: u32,
    pub c: V,
    pub r: V,
    pub dens: f32,
    pub size: f32,
    pub seed: f32,
    pub q: [f32; 6],
}
pub struct More {
    pub emit: Vec<(V, bool)>,
    pub lamps: Vec<Lamp>,
    pub fog: Vec<Fog>,
    cell: f32,
    grid: std::collections::HashMap<(i32, i32, i32), Vec<u32>>,
    sum: Vec<f32>,
    full: Vec<V>,
    rest: f32,
    touch: Vec<(V, f32, f32)>,
}
pub fn alive(p: V, nv: f32, fp: f32) -> f32 {
    let mut a = 0.5 + 0.55 * noise(p * 9.0) + 0.4 * noise(p * 37.0) * (1.0 - fp * 30.0).max(0.0);
    if fp < 0.002 {
        a += 0.45 * noise(p * 310.0) * (1.0 - fp * 500.0);
    }
    a.max(0.06).min(1.3) * (0.4 + 0.6 * nv)
}
impl More {
    pub fn awake(&self, p: V) -> f32 {
        let mut a = self.rest;
        for (c, r, s) in &self.touch {
            let q = p - *c;
            a += s * (-q.dot(q) / (r * r)).exp();
        }
        a.min(1.0)
    }
    pub fn wake(&mut self, rest: f32, touch: Vec<(V, f32, f32)>, gain: f32) {
        self.rest = rest;
        self.touch = touch;
        let mut s = 0.0;
        for k in 0..self.lamps.len() {
            let a = self.awake(self.lamps[k].p) * gain;
            self.lamps[k].i = self.full[k] * a;
            s += self.lamps[k].i.lum();
            self.sum[k] = s;
        }
    }
}
pub fn cloudy(c: f32, tau: f32) -> f32 {
    let hg = |g: f32| 0.0795775 * (1.0 - g * g) / (1.0 + g * g - 2.0 * g * c).powf(1.5);
    let (mut a, mut b, mut k, mut s) = (1.0, 1.0, 1.0, 0.0);
    for _ in 0..4 {
        s += a * (-tau * b).exp() * (0.72 * hg(0.82 * k) + 0.28 * hg(-0.18 * k));
        a *= 0.62;
        b *= 0.34;
        k *= 0.55;
    }
    s
}
fn h1(i: i32, s: i32) -> f32 {
    let mut h = (i as u32).wrapping_mul(0x8da6b343) ^ (s as u32).wrapping_mul(0xd8163841);
    h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d);
    h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39);
    ((h ^ (h >> 15)) & 0xffffff) as f32 / 16777216.0
}
fn block(x: f32, y: f32, s: i32) -> (f32, f32, f32, f32) {
    let (i, j) = (x.floor(), y.floor());
    let (mut a, mut b) = (9.0f32, 9.0f32);
    let mut o = (0.0, 0.0, 0.0);
    for q in -1..2 {
        for p in -1..2 {
            let (u, v) = (i as i32 + p, j as i32 + q);
            let id = u.wrapping_mul(7919) ^ v.wrapping_mul(104729);
            let (dx, dy) = (u as f32 + 0.1 + 0.8 * h1(id, s) - x, v as f32 + 0.1 + 0.8 * h1(id, s + 1) - y);
            let d = dx * dx + dy * dy;
            if d < a {
                b = a;
                a = d;
                o = (h1(id, s + 2), dx, dy);
            } else if d < b {
                b = d;
            }
        }
    }
    (b.sqrt() - a.sqrt(), o.0, o.1, o.2)
}
struct Face {
    h: f32,
    tone: f32,
    other: f32,
    dark: f32,
}
fn face(p: V, l: f32, soft: f32, fp: f32, full: bool) -> Face {
    let z =
        p.2 + 0.07 * p.0 - 0.04 * p.1 + 0.55 * l * noise(p * (0.16 / l)) + 0.10 * l * noise(p * (0.9 / l));
    let b = z / l + 0.75 * noise(V(0.3, 0.7, z / (2.6 * l)));
    let i = b.floor();
    let f = b - i;
    let bed = i as i32;
    let (id, hard) = (h1(bed, 3), h1(bed, 5));
    let e = f.min(1.0 - f) * l;
    let mut o = Face { h: 0.0, tone: 0.86 + 0.28 * id, other: smooth(0.45, 0.8, hard), dark: 0.0 };
    let w = 0.9 + 0.9 * h1(bed, 7);
    if fp > l * 0.8 {
        let k = sat((fp / l - 0.8) * 0.7);
        o.tone = o.tone * (1.0 - k) + k;
        o.other = o.other * (1.0 - k) + 0.42 * k;
    }
    let q = V(p.0, p.1, 0.0) * (1.0 / (l * w))
        + V(0.12 * noise(p * (0.8 / l)), 0.12 * noise(p * (0.8 / l) + V(3.0, 9.0, 1.0)), 0.0);
    let (ge, gi, gx, gy) = block(q.0 + h1(bed, 9) * 50.0, q.1 + 0.3 * z / l, bed & 1023);
    let g = ge * l * w;
    let open = 0.012 * l + fp;
    o.dark = (0.75 * smooth(open * 1.6, 0.0, g) * (0.35 + 0.65 * h1((gi * 4096.0) as i32, 11))
        + 0.8 * smooth(open * 2.0, 0.0, e) * h1(bed, 13))
    .min(1.0)
        * sat(1.2 - fp / (0.05 * l));
    o.tone *= 0.92 + 0.16 * gi;
    o.h += l * 0.10 * (gi - 0.5) * smooth(0.0, 0.06 * l, g)
        + 0.10 * l * (gx * (h1((gi * 9999.0) as i32, 1) - 0.5) + gy * (h1((gi * 9999.0) as i32, 2) - 0.5))
        - 0.05 * l * o.dark
        + 0.05 * l * hard * smooth(0.0, 0.08 * l, e);
    if full {
        let lam = noise(V(p.0 / (1.7 * l), p.1 / (1.7 * l), z / (0.045 * l)));
        let s = sat(1.5 - fp / (0.03 * l));
        o.h += 0.010 * l * lam * s * (1.0 - 0.7 * hard);
        o.tone *= 1.0 + 0.10 * lam * s;
    }
    let mut a = soft * 0.11 * l.powf(0.8);
    let mut k = 1.3 / l;
    let mut n = 0;
    while n < 9 && 1.0 / k > 1.4 * fp {
        let v = noise(p * k + V(n as f32 * 7.1, 3.0, 1.0));
        o.h += a * v;
        if n < 5 {
            o.tone *= 1.0 + 0.07 * v;
        }
        a *= 0.55;
        k *= 2.17;
        n += 1;
    }
    o
}

pub fn rock(
    c1: V,
    c2: V,
    l: f32,
    deep: f32,
    green: f32,
    crust: f32,
    stain: f32,
    p: V,
    n0: V,
    fp: f32,
    near: bool,
) -> (V, V, f32) {
    let f = face(p, l, 1.0, fp, true);
    let mut n = n0;
    if near {
        let e = (0.004f32).max(fp * 0.8);
        let g = V(
            face(p + V(e, 0.0, 0.0), l, 1.0, fp, true).h - f.h,
            face(p + V(0.0, e, 0.0), l, 1.0, fp, true).h - f.h,
            face(p + V(0.0, 0.0, e), l, 1.0, fp, true).h - f.h,
        ) * (deep / e);
        let g = g - n * g.dot(n);
        let s = g.len();
        n = (n - g * (1.0f32.min(1.3 / s.max(1e-6)))).unit();
    }
    let mut c = mix(c1, c2, f.other) * f.tone * (1.0 - 0.72 * f.dark);
    let wide = noise(p * (0.21 / l)) + 0.5 * noise(p * (0.77 / l));
    c = c * (1.0 + 0.16 * wide);
    let r = smooth(0.15, 0.75, noise(p * (0.5 / l) + V(4.0, 1.0, 8.0)) + 0.35 * noise(p * (2.3 / l)));
    c = mix(c, c * V(1.28, 1.0, 0.72), 0.55 * r);
    let steep = smooth(0.55, 0.15, n0.2.abs());
    let s = noise(V(p.0 * 0.45, p.1 * 0.45, p.2 * 0.035))
        + 0.6 * noise(V(p.0 * 1.5, p.1 * 1.5, p.2 * 0.09))
        + 0.5 * noise(p * 0.35);
    c = c * (1.0 - stain * 0.62 * steep * smooth(0.1, 0.75, s));
    let mut rough = 0.88 - 0.25 * stain * steep * smooth(0.3, 0.9, s);
    let lk = noise(p * 1.9) + 0.6 * noise(p * 5.7) + 0.4 * noise(p * 17.0);
    let w = smooth(0.35, 0.6, lk + crust - 0.45) * crust * sat(1.2 - fp * 2.5);
    c = mix(
        c,
        if noise(p * 1.1) > 0.25 { V(0.34, 0.29, 0.13) } else { V(0.29, 0.31, 0.26) }
            * (1.0 + 0.25 * noise(p * 40.0)),
        0.7 * w,
    );
    let k = 1.15 * n0.2
        + 0.30 * n.2
        + 0.34 * noise(p * (0.45 / l))
        + 0.22 * noise(p * (1.7 / l))
        + (0.18 * noise(p * 6.0)) * sat(1.3 - fp * 6.0);
    let w = smooth(0.72, 1.10, k + green) * sat(green * 2.0);
    if w > 0.0 {
        let t = 0.5 + 0.5 * noise(p * 3.3) + 0.3 * noise(p * 23.0);
        c = mix(c, mix(V(0.030, 0.052, 0.012), V(0.095, 0.115, 0.032), sat(t)), w);
        rough = 1.0;
        if near && fp < 0.05 {
            let q = p * 55.0;
            n = (n + V(noise(q), noise(q + V(9.0, 3.0, 1.0)), noise(q + V(2.0, 8.0, 5.0))) * (0.5 * w))
                .unit();
        }
    }
    (c, n, rough)
}

pub fn melt(c: V, dust: V, l: f32, dusty: f32, p: V, n0: V, fp: f32) -> (V, V, f32) {
    let w = V(noise(p * (0.6 / l)), noise(p * (0.6 / l) + V(7.0, 1.0, 3.0)), 0.0) * 0.22;
    let (e, id, gx, gy) = block(p.0 / l + w.0, p.1 / l + w.1, 71);
    let (e2, id2, _, _) = block(p.0 / (0.27 * l) + w.1, p.1 / (0.27 * l), 72);
    let split = id > 0.45;
    let g = if split { e.min(e2 * 0.27 / 0.9) } else { e } * l;
    let band = noise(V(p.0 * 0.9 / l + 2.2 * noise(p * (0.5 / l)), p.1 * 3.8 / l, 1.0))
        + 0.5 * noise(V(p.0 * 2.1 / l, p.1 * 11.0 / l, 4.0));
    let lie = noise(p * (0.33 / l))
        + 0.5 * noise(p * (1.1 / l))
        + 0.35 * noise(p * (4.1 / l))
        + 0.22 * noise(p * (17.0 / l));
    let crack = smooth(0.03 + fp, 0.0, g);
    let d = sat(smooth(0.28, 0.62, lie + 1.1 * dusty - 0.45 + 0.8 * smooth(0.16 * l, 0.0, g) * dusty)
        + 0.9 * crack * dusty);
    let tilt = V(gx * (id - 0.5) + 0.5 * (id2 - 0.5), gy * (0.5 - id) + 0.3 * (id2 - 0.5), 0.0) * 0.10;
    let chip = smooth(0.09 * l, 0.0, g) * (0.5 + 0.5 * noise(p * (9.0 / l)));
    let wave = V(noise(p * (2.7 / l)), noise(p * (2.7 / l) + V(4.0, 9.0, 1.0)), 0.0) * 0.045
        + V(noise(p * (21.0 / l)), noise(p * (21.0 / l) + V(4.0, 9.0, 1.0)), 0.0) * (0.02 + 0.25 * chip);
    let grain = V(noise(p * 140.0), noise(p * 140.0 + V(3.0, 1.0, 8.0)), 0.0) * (0.35 * sat(1.4 - fp * 90.0));
    let n = (n0 + (tilt + wave) * (1.0 - d) + grain * d).unit();
    let glass = c * (1.0 + 0.45 * band) * (1.0 - 0.7 * crack) + V::all(0.03) * chip;
    (
        mix(glass, dust * (1.0 + 0.16 * noise(p * 3.0) + 0.14 * noise(p * 60.0)), d),
        n,
        (0.10 + 0.14 * id + 0.35 * chip) * (1.0 - d) + 0.95 * d,
    )
}
