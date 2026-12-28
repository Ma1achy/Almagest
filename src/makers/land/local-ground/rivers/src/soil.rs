use crate::{vector::*, pat::*};
pub fn crumbs(x: f32, y: f32, big: f32, cover: f32, fp: f32, s: u32) -> (f32, f32, f32) {
    let (mut h, mut tone, mut l, mut k) = (0.0f32, 0.0f32, big, 0u32);
    let mut gap = 0.0;
    while l > 2.0 * fp && k < 9 {
        let f = smooth(2.0, 4.0, l / fp);
        let a = 0.5 + k as f32;
        let (c, q) = (a.cos(), a.sin());
        let (u, v) = ((x * c - y * q) / l, (x * q + y * c) / l);
        let (u, v) = (
            u + 0.30 * g2(u * 1.7, v * 1.7, s + 90 + k),
            v + 0.30 * g2(u * 1.7 + 9.0, v * 1.7, s + 91 + k),
        );
        let e = cell2(u, v, s + k, 0.95);
        let on = bit(e.id, 4);
        if on < cover {
            let r = 0.26 + 0.28 * bit(e.id, 5);
            let q = 1.0 - (e.d1 / r).powi(2);
            if q > 0.0 {
                let z = f * l * r * (0.55 + 0.7 * bit(e.id, 6)) * q.sqrt().min(0.4 + 0.6 * q);
                if z > h {
                    h = z;
                    tone = f * (bit(e.id, 7) - 0.5);
                }
            } else if h <= 0.0 {
                gap += 0.25 * f * smooth(-0.8, 0.0, q);
            }
        }
        l *= 0.5;
        k += 1;
    }
    (h, tone, sat(gap))
}
pub fn ripples(x: f32, y: f32, l: f32, tall: f32, dir: f32, fp: f32, s: u32) -> (f32, f32) {
    let f = smooth(2.5, 6.0, l / fp);
    if f <= 0.0 {
        return (0.0, 0.5);
    }
    let (x, y) = (
        x + 0.6 * l * g2(x / (7.0 * l), y / (7.0 * l), s + 1) * 2.0,
        y + 0.6 * l * g2(x / (7.0 * l) + 5.0, y / (7.0 * l), s + 1) * 2.0,
    );
    let (p, a) = waves(x / l, y / l, dir, 0.75, s);
    let lee = 0.30;
    let t = if p < 1.0 - lee { p / (1.0 - lee) } else { (1.0 - p) / lee };
    let r = smooth(-0.1, 1.05, t) * (0.35 + 0.65 * smooth(0.1, 0.5, a));
    (f * l * tall * r, r)
}
pub fn curl(
    p: &Plates,
    x: f32,
    y: f32,
    open: f32,
    deep: f32,
    lift: f32,
    fp: f32,
    s: u32,
) -> (f32, f32, f32, u32) {
    let w = p.width;
    let (wx, wy) = (
        x + 0.10 * w * g2(x / w * 1.6, y / w * 1.6, s) + 0.025 * w * g2(x / w * 7.0, y / w * 7.0, s + 1),
        y + 0.10 * w * g2(x / w * 1.6 + 7.0, y / w * 1.6, s)
            + 0.025 * w * g2(x / w * 7.0, y / w * 7.0 + 3.0, s + 1),
    );
    let (e, id) = p.at(wx, wy);
    let h = hash(id as i32, 0, 0, s);
    let o = open * (0.5 + 1.0 * bit(h, 1));
    let crack = smooth(o + 0.7 * fp, (o - 0.7 * fp).max(0.0), e);
    let u = sat((e - o) / (0.42 * w));
    let up = lift * (0.25 + 1.5 * bit(h, 2).powi(2)) * (1.0 - u) * (1.0 - u);
    let tilt = (bit(h, 3) - 0.5) * 0.02 * x.sin().abs() * 0.0;
    ((up + tilt + 0.10 * lift * (bit(h, 4) - 0.5)) * (1.0 - crack) - deep * crack, crack, u, h)
}
