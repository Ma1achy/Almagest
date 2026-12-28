use super::*;

impl<'a> Scene<'a> {
    pub fn lie(&self, x: f64, y: f64) -> (Lie, f32) {
        let m = x.abs().max(y.abs());
        for p in self.s.p.iter().rev() {
            if m < 0.92 * p.half {
                let (u, v) = ((x + p.half) / p.dx - 0.5, (y + p.half) / p.dx - 0.5);
                let r = |k: usize| bil(&p.lie[k], p.w, u, v);
                let i = (v.round().clamp(0.0, p.w as f64 - 1.0) as usize) * p.w
                    + u.round().clamp(0.0, p.w as f64 - 1.0) as usize;
                let salt = bil(&p.laid.salt, p.w, u, v);
                let lava = if p.lava[i].is_finite() {
                    let l = bil(&p.lava, p.w, u, v);
                    if l.is_finite() {
                        l
                    } else {
                        p.lava[i]
                    }
                } else {
                    f32::NAN
                };
                return (
                    Lie { top: r(0), cover: r(1), pluton: r(2), grain: r(3), start: p.start, salt },
                    lava,
                );
            }
        }
        let d = self.s.f.dir(x, y);
        let i = cell_of(self.g.n, f3(d));
        let l = self.g.s.lie(f3(d), self.g.dx());
        let young = self.g.w.laid.lava[i] < 1e8;
        (l, if young { self.g.w.form[i] } else { f32::NAN })
    }

    pub fn face(&self, l: &Lie, lava: f32, p: [f32; 3], fp: f32, broad: f32) -> (f32, f32) {
        let r = self.rk.at(l, p[2], fp.max(0.5), lava);
        let pile = if r.flows { &self.rk.flows } else { &self.rk.beds };
        let u = r.u;
        let mut o = 0f32;
        let mut crack = 0f32;
        let lay = 1.0 - 0.8 * r.mass;
        for (w, k) in [(48.0f32, 0.10), (11.0, 0.20), (2.4, 0.30), (0.6, 0.30)] {
            if w > broad {
                continue;
            }
            let on = smooth(1.2, 3.0, w / fp);
            if on <= 0.0 {
                break;
            }
            let a = pile.mean(u, w)[0];
            let b = pile.mean(u, w * 5.0)[0];
            o += on * lay * w * k * (b - a).clamp(-1.3, 1.3)
        }
        if r.bed > 1.5 * fp {
            let b = pile.at(u);
            let f = ((u - b.top) / b.thick).min(1.0 - (u - b.top) / b.thick) * b.thick;
            let g =
                (0.01 + 0.03 * (hash(b.top.to_bits() as i32, 2, 2, 8) & 255) as f32 / 255.0).max(1.2 * fp);
            let c = smooth(g, 0.0, f) * smooth(1.5, 4.0, b.thick / fp);
            o -= c * (0.07 * b.thick).min(0.25);
            crack = c * 0.4
        }
        if r.bed > 1.5 * fp && lay > 0.3 {
            let b = pile.at(u);
            let f = ((u - b.top) / b.thick).clamp(0.0, 1.0);
            o += lay
                * smooth(1.5, 4.0, b.thick / fp)
                * b.thick.min(2.6)
                * 0.17
                * b.tone.clamp(-1.0, 1.0)
                * smooth(0.0, 0.12, f)
                * smooth(0.0, 0.12, 1.0 - f)
        }
        let th = 0.6 + 0.5 * noise([p[0] as f64 / 900.0, p[1] as f64 / 900.0, 0.5], 40) as f64;
        let (c, s) = (cos(th) as f32, sin(th) as f32);
        let k = MATS[r.kind as usize].joint;
        for (z, sp) in [
            (0, 27.0f32),
            (3, 8.3),
            (1, (r.bed * k).clamp(0.7, 11.0)),
            (2, (r.bed * k * 0.3).clamp(0.12, 2.0)),
        ] {
            let on = smooth(1.5, 4.0, sp / fp);
            if on <= 0.0 {
                continue;
            }
            let lv = if z == 0 {
                0
            } else if z == 3 {
                (u / 17.0 + 0.4 * noise([p[0] as f64 / 60.0, p[1] as f64 / 60.0, 3.1], 47) as f32).floor()
                    as i32
            } else {
                (pile.at(u).top * 4.0) as i32
            };
            let bend = 0.22
                * noise(
                    [
                        p[0] as f64 / (2.6 * sp) as f64,
                        p[1] as f64 / (2.6 * sp) as f64,
                        p[2] as f64 / (4.0 * sp) as f64,
                    ],
                    44 + z,
                );
            let row = if r.mass > 0.5 {
                (p[2] / (sp * 1.3) + 0.8 * bend).floor() as i32
            } else if z == 2 {
                (u / (sp * 0.8)).floor() as i32
            } else {
                lv
            };
            let mut edge = 9f32;
            let mut id = [0i32; 2];
            for (q, v) in [p[0] * c + p[1] * s, p[1] * c - p[0] * s].into_iter().enumerate() {
                let v = v / (sp * if q == 0 { 1.0 } else { 1.5 })
                    + bend * if q == 0 { 1.0 } else { -1.0 }
                    + 7.3 * h01(row, q as i32, z as i32, 71);
                let i = v.floor();
                let at = |i: i32| i as f32 + 0.62 * (h01(i, q as i32, row, 72 + z) - 0.5);
                let shut = |i: i32| h01(i, q as i32, row, 82 + z) < 0.45;
                let mut a = i as i32;
                if v < at(a) {
                    a -= 1
                } else if v >= at(a + 1) {
                    a += 1
                }
                let mut b = a + 1;
                if shut(a) {
                    a -= 1
                }
                if shut(a) {
                    a -= 1
                }
                if shut(b) {
                    b += 1
                }
                if shut(b) {
                    b += 1
                }
                edge = edge.min((v - at(a)).min(at(b) - v));
                id[q] = a
            }
            let d = edge * sp;
            let lost = h01(id[0], id[1], row, 91 + z);
            let gap = (0.015 + 0.05 * h01(id[0], id[1], row, 95)) * sp;
            let g = smooth(0.0, gap.max(1.3 * fp), d);
            let amp = sp * [0.16, 0.24, 0.26, 0.17][z as usize] * if r.soft > 0.9 { 0.35 } else { 1.0 };
            o += on * amp * ((lost - 0.55) * g - if lost < 0.16 { 0.8 * g } else { 0.0 } - 0.22 * (1.0 - g));
            crack = crack.max(on * (1.0 - g) * 0.8)
        }
        let mut l2 = 6.4f32;
        let mut z = 0;
        while l2 > 2.0 * fp && l2 > 0.015 {
            o += smooth(2.0, 4.0, l2 / fp)
                * l2
                * 0.072
                * noise(
                    [p[0] as f64 / l2 as f64, p[1] as f64 / l2 as f64, 1.5 * p[2] as f64 / l2 as f64],
                    130 + z,
                );
            l2 *= 0.42;
            z += 1
        }
        (o, crack)
    }
}
