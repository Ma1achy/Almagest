//! source: Greeley Europa; 44-ridge study; EGU24-11349 (search)
use crate::{
    grid::V,
    math::*,
    terrain_noise::{hash, noise},
    plates::*,
    record::Rec,
};
#[derive(Clone, Copy)]
pub struct Crack {
    pub p: D3,
    pub off: f64,
    pub mid: D3,
    pub half: f64,
    pub wide: f32,
    pub high: f32,
    pub when: f32,
    pub cusp: f64,
    pub kind: u8,
    pub id: u32,
}
pub fn cracks(rc: &Rec, c: D3, cap: f64, long: bool) -> Vec<Crack> {
    let mut q = Rng(rc.seed.wrapping_mul(131) + 7);
    let mut out = vec![];
    let mut make = |q: &mut Rng, mid: D3, half: f64, id: u32| {
        let e = dunit(dcross([0.0, 0.0, 1.0], mid));
        let n = dcross(mid, e);
        let fam = if q.u() < 0.5 { 0.65 } else { -0.55 };
        let b = (fam * (1.0 - 0.5 * mid[2] * mid[2])
            + 0.8 * noise([mid[0] * 1.6, mid[1] * 1.6, mid[2] * 1.6], rc.seed + 5) as f64
            + 0.22 * q.n() as f64)
            * if mid[2] < 0.0 { -1.0 } else { 1.0 };
        let t = [e[0] * cos(b) + n[0] * sin(b), e[1] * cos(b) + n[1] * sin(b), e[2] * cos(b) + n[2] * sin(b)];
        let curve = 0.35 * q.n() as f64;
        let side = dcross(mid, t);
        let p = dunit([
            side[0] * cos(curve) + mid[0] * sin(curve),
            side[1] * cos(curve) + mid[1] * sin(curve),
            side[2] * cos(curve) + mid[2] * sin(curve),
        ]);
        let kind = {
            let u = q.u();
            if u < 0.22 {
                0
            } else if u < 0.9 {
                1
            } else {
                2 + (q.u() * 2.4) as u8
            }
        };
        let wide = (exp(q.n() * 0.45)
            * 900.0
            * smooth(-7.5, -1.0, ln(half as f32)).max(0.12)
            * if long { 1.6 } else { 1.0 })
        .clamp(60.0, 3400.0);
        let slope = 0.17 + 0.2 * q.u();
        let high = (wide * 0.62 * slope).min(300.0);
        let when = q.u();
        out.push(Crack {
            p,
            off: ddot(p, mid),
            mid,
            half,
            wide,
            high,
            when,
            cusp: if q.u() < 0.28 { 0.05 + 0.08 * q.u() as f64 } else { 0.0 },
            kind,
            id,
        })
    };
    if long {
        for k in 0..420 {
            let mid = q.dir();
            let half = 0.07 + 0.75 * (q.u() as f64).powi(2);
            make(&mut q, mid, half, k * 977 + 13)
        }
        return out;
    }
    let mut half = 0.05f64;
    let mut lv = 0;
    while half > cap * 0.02 && lv < 9 {
        let nf = ((1.5708 / (half * 2.0)) as usize).max(2).next_power_of_two();
        let reach = cap + half * 1.6 + 1.6 / nf as f64;
        for f in 0..6 {
            for j in 0..nf {
                for i in 0..nf {
                    let m = d3(crate::grid::chart(f, i as f64 + 0.5, j as f64 + 0.5, nf));
                    if ddot(m, c) < cos(reach.min(3.1)) {
                        continue;
                    }
                    let h = hash(f as i32 * 64 + lv, i as i32, j as i32, rc.seed + 301);
                    let mut r = Rng(h);
                    let n = 3 + (r.u() * 4.0) as i32;
                    for z in 0..n {
                        let d =
                            d3(crate::grid::chart(f, i as f64 + r.u() as f64, j as f64 + r.u() as f64, nf));
                        let s = half * (0.6 + 0.8 * r.u() as f64);
                        make(&mut r, d, s, h ^ z as u32)
                    }
                }
            }
            if nf > 256 {
                break;
            }
        }
        if nf > 256 {
            break;
        }
        half *= 0.42;
        lv += 1;
    }
    out
}

pub fn across(rc: &Rec, k: &Crack, d: D3, reach: f32) -> Option<(f32, f32)> {
    let s = ddot(d, k.p) - k.off;
    if s.abs() * rc.radius > (reach + 0.02 * k.half as f32 * rc.radius as f32 + 9000.0) as f64 {
        return None;
    }
    let u = [d[0] - k.mid[0], d[1] - k.mid[1], d[2] - k.mid[2]];
    let t = dunit(dcross(k.p, k.mid));
    let a = ddot(u, t) / k.half;
    if a.abs() > 1.0 {
        return None;
    }
    let w = k.half
        * (0.018 * noise([a * 2.2, k.id as f64 * 0.37, 1.5], k.id) as f64
            + 0.0035 * noise([a * 11.0, k.id as f64 * 0.11, 7.5], k.id) as f64)
        + if k.cusp > 0.0 {
            let z = a * k.half / k.cusp;
            let f = z - z.floor();
            k.cusp * 0.42 * (f * (1.0 - f) * 4.0 - 0.5)
        } else {
            0.0
        };
    Some((((s - w) * rc.radius) as f32, a as f32))
}

pub fn ridge(k: &Crack, x: f32, a: f32, q: [f32; 2]) -> (f32, f32, f32) {
    let end = smooth(1.0, 0.8, a.abs());
    let w = k.wide * (0.8 + 0.25 * q[0]) * (0.35 + 0.65 * end);
    let n = if k.kind < 2 { 1.0 } else { k.kind as f32 };
    let mut z = 0f32;
    let y = x.abs();
    let half = 0.5 * w;
    if k.kind == 0 {
        let g = exp(-(x / (0.22 * w)) * (x / (0.22 * w)));
        return (-0.35 * k.high * g * end, 0.0, 0.5 * g * end);
    }
    let jig = |m: f32| ((hash(m as i32, 3, 1, k.id) & 255) as f32 / 255.0 - 0.5) * 0.42;
    let mut m = (x / w).round();
    if (x / w - m - jig(m)).abs() > (x / w - m - 1.0 - jig(m + 1.0)).abs() {
        m += 1.0
    } else if (x / w - m - jig(m)).abs() > (x / w - m + 1.0 - jig(m - 1.0)).abs() {
        m -= 1.0
    }
    let m = m.clamp(-(n - 1.0), n - 1.0);
    let c = (x - (m + jig(m)) * w).abs();
    let own = 0.45 + 0.55 * (hash(m as i32, 5, 1, k.id) & 255) as f32 / 255.0;
    let own = if n > 1.0 { own } else { 1.0 };
    let hi = k.high * end * own * (1.0 - 0.25 * (m / n).abs()) * (0.86 + 0.42 * q[0] + 0.34 * q[1]).max(0.25);
    let crest = 0.26 * w * (1.0 + 0.22 * q[1]);
    let run = (half * 1.5 * (1.0 + 0.35 * q[0])).max(0.3 * w);
    let out = if c > crest {
        let t = (1.0 - (c - crest) / run).max(0.0);
        t * (0.72 + 0.28 * t)
    } else {
        0.42 + 0.58 * smooth(0.0, 1.0, c / crest)
    };
    z = z.max(hi * out);
    let cover = smooth((n - 0.2) * w + 0.25 * w, (n - 1.0) * w + 0.35 * w, y) * end;
    (z, 0.8 * cover, exp(-(y / (n * w * 0.9)) * (y / (n * w * 0.9))) * end)
}
pub fn dir_noise(d: D3, f: f64, s: u32) -> f32 {
    noise([d[0] * f, d[1] * f, d[2] * f], s)
}
fn _v(_: V) {}
