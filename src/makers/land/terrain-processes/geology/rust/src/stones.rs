use super::*;

impl<'a> Scene<'a> {
    pub fn stones(&self, x: f64, y: f64, fp: f32, sl: f32, more: f32) -> f32 {
        let rc = &self.g.s.rc;
        let base =
            if rc.rain > 0.0 { mix(0.42, 0.12, self.wet) + 0.75 * smooth(0.35, 0.7, sl) } else { 0.42 }
                + more;
        let mut h = 0f32;
        let mut r = if more != 0.0 { 0.19f32 } else { 1.6f32 };
        let mut k = 0;
        while r > 0.02 && r > 0.7 * fp {
            let l = (r * if r < 0.12 { 2.5 } else { 4.2 }) as f64;
            let (qx, qy) = (x / l, y / l);
            let (cx, cy) = (qx.floor() as i64, qy.floor() as i64);
            let patchy = if more > 0.2 {
                1.0
            } else {
                (0.5 + 0.9 * noise([x / 23.0, y / 23.0, k as f64 * 0.2], 77))
                    * if r < 0.15 { 1.7 } else { 1.0 }
            };
            let on = smooth(0.7, 1.6, r / fp);
            let mut top = 0f32;
            for j in 0..2i64 {
                for i in 0..2i64 {
                    let (a, b) =
                        (cx + i - ((qx - cx as f64) < 0.5) as i64, cy + j - ((qy - cy as f64) < 0.5) as i64);
                    let hh = hash(a as i32, b as i32, k, 1234);
                    if (hh & 255) as f32 / 255.0 > base * patchy {
                        continue;
                    }
                    let px = a as f64 + 0.25 + 0.5 * (hh >> 8 & 255) as f64 / 255.0;
                    let py = b as f64 + 0.25 + 0.5 * (hh >> 16 & 255) as f64 / 255.0;
                    let (u, v) = (((qx - px) * l) as f32, ((qy - py) * l) as f32);
                    let rr = r * (0.55 + 0.55 * (hh >> 24) as f32 / 255.0);
                    if u * u + v * v > rr * rr * 1.7 {
                        continue;
                    }
                    let mut side = 9f32;
                    for f in 0..7u32 {
                        let g = hash(f as i32, hh as i32, 3, 5);
                        let t = (f as f32 + 0.8 * (g & 255) as f32 / 255.0) * 0.8976;
                        let st = 0.55 + 1.9 * ((g >> 8 & 255) as f32 / 255.0).powi(2);
                        let off = rr * (0.60 + 0.42 * (g >> 16 & 255) as f32 / 255.0);
                        let d = off - (u * cos(t as f64) as f32 + v * sin(t as f64) as f32);
                        side = side.min(d * st)
                    }
                    let lean = |s: u32| (hh >> s & 15) as f32 / 8.0 - 1.0;
                    let cap = (rr * 0.62 + 0.42 * (u * lean(3) + v * lean(11)))
                        .min(rr * 0.70 + 0.55 * (u * lean(7) - v * lean(18)));
                    let skin = if rr > 5.0 * fp {
                        rr * (0.030
                            * noise(
                                [
                                    u as f64 / (0.23 * rr) as f64,
                                    v as f64 / (0.23 * rr) as f64,
                                    (hh & 63) as f64,
                                ],
                                78,
                            )
                            + 0.016
                                * noise(
                                    [
                                        u as f64 / (0.08 * rr) as f64,
                                        v as f64 / (0.08 * rr) as f64,
                                        (hh & 63) as f64,
                                    ],
                                    79,
                                ))
                    } else {
                        0.0
                    };
                    let z = side.min(cap + skin);
                    top = top.max(z - 0.12 * rr)
                }
            }
            h = h.max(top * on);
            r *= 0.44;
            k += 1
        }
        h
    }
}
