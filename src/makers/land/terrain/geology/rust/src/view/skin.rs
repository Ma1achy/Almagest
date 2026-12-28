use super::*;

pub struct Skin {
    pub mix: Vec<(usize, f32)>,
    pub rust: f32,
    pub dark: f32,
    pub temp: f32,
    pub water: f32,
    pub melt: f32,
    pub rough: f32,
    pub pool: f32,
}
impl<'a> Scene<'a> {
    pub fn skin(&self, x: f64, y: f64, z: f32, n: V, bn: V, fp: f32) -> Skin {
        let broad = (1.0 - bn[2] * bn[2]).max(0.0).sqrt() / bn[2].max(0.05);
        let g = self.g;
        let rc = &g.s.rc;
        let d = f3(self.s.f.dir(x, y));
        let gi = cell_of(g.n, d);
        let (l, lava) = self.lie(x, y);
        let slope = ((1.0 - n[2] * n[2]).max(0.0).sqrt() / n[2].max(0.05)).min(9.0);
        let r = self.rk.at(&l, z, fp * slope.clamp(0.06, 2.0), lava);
        let q = |f: f64, s: u32| noise([x / f, y / f, z as f64 / f], s);
        let shown = |f: f32| smooth(1.0, 3.0, f / fp);
        let temp = rc.t_at(d, z);
        let mut s =
            Skin { mix: vec![], rust: r.fe, dark: 1.0, temp, water: 0.0, melt: 0.0, rough: 0.5, pool: 0.0 };
        let mut left = 1f32;
        let put = |s: &mut Skin, left: &mut f32, k: usize, a: f32| {
            let v = a.clamp(0.0, 1.0) * *left;
            if v > 1e-3 {
                s.mix.push((k, v));
                *left -= v
            }
        };
        let mut mott = 0f32;
        for (i, (l, a)) in [
            (230.0, 0.075f32),
            (95.0, 0.06),
            (38.0, 0.06),
            (15.0, 0.06),
            (6.2, 0.06),
            (2.6, 0.06),
            (1.05, 0.06),
            (0.43, 0.06),
            (0.17, 0.065),
            (0.07, 0.07),
            (0.03, 0.07),
        ]
        .into_iter()
        .enumerate()
        {
            let on = shown(l as f32);
            if on > 0.0 {
                mott += on * a * q(l, 400 + i as u32)
            }
        }
        if rc.ice > 0.5 {
            let st = self.layer(x, y, &|p| &p.laid.stain, &|d| cubic(&g.w.laid.stain, g.n, f3(d)));
            let ray = self.layer(x, y, &|p| &p.laid.ray, &|d| cubic(&g.w.laid.ray, g.n, f3(d)));
            let old = 0.30
                + 0.25 * swell(d, 2100.0, 700)
                + 0.14 * swell(d, 500.0, 701)
                + 0.10 * swell(d, 90.0, 702);
            put(&mut s, &mut left, id::SNOW, 0.6 * ray + 0.12 * smooth(0.2, 0.5, slope));
            put(
                &mut s,
                &mut left,
                id::STAIN,
                (0.95 * st + 0.42 * old * (1.0 - st) - 0.25 * smooth(0.15, 0.45, slope)).max(0.0),
            );
            put(&mut s, &mut left, Kind::DirtyIce as usize, 0.30 + 0.5 * old);
            put(&mut s, &mut left, Kind::Ice as usize, 1.0);
            s.dark = 1.0 + mott;
            return s;
        }
        if let Some(k) = &self.s.spring {
            let (h, w, on) = k.at(x as f32, y as f32, -1e6);
            if on > 0.5 {
                let _ = h;
                if w > z {
                    s.water = 1.0;
                    s.pool = w - z;
                    return s;
                }
                let mat = smooth(-0.2, 0.7, q(2.1, 90) + 0.6 * q(9.0, 91)) * smooth(0.9, 0.3, slope);
                put(&mut s, &mut left, id::STAIN, 0.55 * mat);
                put(&mut s, &mut left, Kind::Lime as usize, 1.0);
                s.rust = 0.10 + 0.35 * mat;
                s.dark = 1.18 + mott;
                return s;
            }
        }
        if rc.sea > 0.0 && z <= 0.05 {
            s.water = 1.0;
            s.temp = temp.max(271.0);
            return s;
        }
        let lakes = self.layer(x, y, &|p| &p.wet, &|d| smooth(0.0, 25.0, g.w.lake[cell_of(g.n, f3(d))]));
        s.water = lakes * smooth(0.12, 0.05, broad.min(slope));
        let melt = self.layer(x, y, &|p| &p.laid.melt, &|d| cubic(&g.w.laid.melt, g.n, f3(d)));
        s.melt = melt;
        if melt > 0.0 {
            let p = d3(d);
            let k = rc.radius / (3.4e5 * (1.0 + 0.55 * swell(d, 2600.0, 724) as f64));
            let w = [
                0.6 * swell(d, 420.0, 720) as f64 + 0.2 * swell(d, 90.0, 725) as f64,
                0.6 * swell(d, 420.0, 721) as f64 + 0.2 * swell(d, 90.0, 726) as f64,
                0.0,
            ];
            let (e0, e1, id) = worley([p[0] * k + w[0], p[1] * k + w[1], p[2] * k], 722);
            let (f0, f1, _) = worley([p[0] * k * 4.3 + w[1], p[1] * k * 4.3, p[2] * k * 4.3 + w[0]], 723);
            let seam = (smooth(0.055, 0.0, e1 - e0) * (0.55 + 0.6 * swell(d, 500.0, 727)))
                .clamp(0.0, 1.0)
                .max(0.35 * smooth(0.07, 0.0, f1 - f0) * smooth(1.0, 5.0, 6.0e4 / fp));
            let t0 = rc.t_at(d, 0.0).max(1400.0);
            let skin = t0 * (0.855 + 0.045 * (id >> 5 & 255) as f32 / 255.0 + 0.03 * swell(d, 900.0, 728));
            s.temp = mix(s.temp.min(1250.0), mix(skin, t0, seam), melt)
        }
        let rain = runoff(rc, d);
        let bare = smooth(
            mix(0.30, 0.60, self.wet),
            mix(0.65, 0.85, self.wet),
            slope.max(0.75 * broad) + 0.25 * q(37.0, 65) * shown(37.0) + 0.12 * q(6.0, 66) * shown(6.0),
        );
        let rk0 = r.kind as usize;
        if rc.rain > 0.0 {
            let ice = if z > 0.0 { self.g.w.ice[gi].min(200.0) / 200.0 } else { 0.0 };
            let (mut t, mut hid) =
                (temp + 1.2 * q(3100.0, 69) + 3.0 * bn[1] * d[2].signum() + 1.6 * (slope - 0.55), 0.10f32);
            for (i, (l, a)) in [
                (700.0, 0.9f32),
                (260.0, 0.8),
                (95.0, 0.75),
                (34.0, 0.7),
                (12.0, 0.6),
                (4.5, 0.5),
                (1.6, 0.4),
                (0.6, 0.3),
            ]
            .into_iter()
            .enumerate()
            {
                let on = shown(l as f32);
                if on > 0.0 {
                    t += on * a * q(l, 340 + i as u32)
                }
                hid += (1.0 - on) * a * 0.45
            }
            let cold = smooth(267.2 + hid, 267.2 - hid, t);
            put(&mut s, &mut left, id::SNOW, (cold * smooth(1.25, 0.75, slope)).max(ice));
            let warm = smooth(270.0, 276.0, temp);
            let green = smooth(0.05, 0.40, rain) * warm;
            let wood = smooth(0.22, 0.5, rain)
                * smooth(273.5, 277.0, temp + 1.2 * q(300.0, 69))
                * smooth(0.95, 0.6, slope)
                * smooth(
                    -0.35,
                    0.2,
                    q(700.0, 70) + 0.7 * q(140.0, 71) * shown(140.0) + 0.5 * q(24.0, 72) * shown(24.0),
                );
            put(&mut s, &mut left, id::WOOD, 0.93 * wood * (1.0 - bare));
            put(&mut s, &mut left, id::GRASS, 0.75 * green * (1.0 - bare) * smooth(0.12, 0.45, rain));
            put(
                &mut s,
                &mut left,
                id::STRAW,
                0.5 * warm * smooth(0.01, 0.1, rain) * (1.0 - bare) * (0.6 + 0.5 * q(50.0, 73) * shown(50.0)),
            );
        } else {
            let sf = self.layer(x, y, &|p| &p.laid.sulph, &|d| cubic(&g.w.laid.sulph, g.n, f3(d)));
            let hot = lava.is_finite() && rc.sulphur > 0.0;
            if rc.sulphur > 0.0 && !hot {
                let f = 0.5 + 0.35 * swell(d, 420.0, 710) + 0.25 * swell(d, 90.0, 711);
                let pole = smooth(0.55, 0.85, d[2].abs());
                let f = f + 0.16 * swell(d, 33.0, 716) + 0.10 * swell(d, 9.0, 717);
                put(
                    &mut s,
                    &mut left,
                    id::FROST,
                    rc.sulphur * smooth(0.35, 1.15, f + 0.45 * sf - 0.35 * pole) * 0.85 * (1.0 - 0.6 * bare),
                );
                put(
                    &mut s,
                    &mut left,
                    Kind::Breccia as usize,
                    0.10 + 0.32 * pole + 0.30 * smooth(0.55, 0.1, f) + 0.25 * bare,
                );
                put(&mut s, &mut left, id::STAIN, 0.22 + 0.30 * smooth(0.6, 0.2, f) + 0.25 * pole);
                put(&mut s, &mut left, id::SULPHUR, 0.9)
            }
            if hot {
                put(&mut s, &mut left, id::GLASS, 0.75)
            }
            let ray = self.layer(x, y, &|p| &p.laid.ray, &|d| cubic(&g.w.laid.ray, g.n, f3(d)));
            s.dark *= 1.0 + 0.55 * ray * (1.0 - rc.air.min(0.01) * 60.0);
            s.rust = rc.rust * (0.8 + 0.25 * swell(d, 900.0, 712));
            let dust = rc.rust
                * smooth(0.9, 0.35, slope)
                * smooth(
                    -0.5,
                    0.5,
                    swell(d, 1500.0, 713) + 0.6 * swell(d, 260.0, 714) + 0.35 * q(900.0, 715),
                );
            put(&mut s, &mut left, Kind::Soil as usize, 0.85 * dust)
        }
        if rc.rain <= 0.0 && rc.sulphur <= 0.0 {
            let a = self.layer(x, y, &|p| &p.laid.ray, &|_| 0.0);
            let _ = a;
            let young = smooth(
                0.25,
                0.60,
                rc.age
                    - g.s.rd(
                        &g.s.fresh,
                        unit([
                            d[0] + 0.016 * swell(d, 330.0, 731)
                                + 0.008 * swell(d, 110.0, 732)
                                + 0.004 * swell(d, 37.0, 733),
                            d[1] + 0.016 * swell(d, 330.0, 734) + 0.008 * swell(d, 110.0, 735),
                            d[2] + 0.016 * swell(d, 330.0, 736) + 0.004 * swell(d, 37.0, 737),
                        ]),
                    )
                    - 0.05
                    + 0.08 * swell(d, 60.0, 738),
            );
            put(&mut s, &mut left, Kind::Basalt as usize, 0.72 * young * (1.0 - bare))
        }
        let rk = r.kind as usize;
        let tone = (1.0 + 0.24 * r.tone).clamp(0.55, 1.5);
        if rc.rain <= 0.0 {
            put(&mut s, &mut left, Kind::Breccia as usize, 0.9 * (1.0 - bare));
        }
        if self.cold > 0.0 && fp < 1.2 {
            let k = self.cold * smooth(0.30, 0.18, broad);
            if k > 0.0 {
                let (rim, _) = crate::forms::frost(x, y, -bn[0] / bn[2], -bn[1] / bn[2]);
                let shows = smooth(1.2, 0.4, fp);
                put(&mut s, &mut left, id::STRAW, 0.5 * k * (1.0 - rim) * smooth(-0.3, 0.5, q(1.1, 95)));
                put(&mut s, &mut left, rk0, 0.75 * k * rim * shows)
            }
        }
        let flat = if rc.rain > 0.0 {
            self.layer(x, y, &|p| &p.silt, &|_| 0.0).min(20.0) / 20.0
                * smooth(0.10, 0.02, broad)
                * smooth(0.25, 0.08, rain)
        } else {
            0.0
        };
        put(&mut s, &mut left, Kind::Lime as usize, 0.45 * flat);
        put(&mut s, &mut left, Kind::Soil as usize, 0.55 * (1.0 - bare));
        if l.salt > 0.5 {
            put(
                &mut s,
                &mut left,
                Kind::Soil as usize,
                (0.62 * (1.0 - 0.6 * bare) + 0.3 * q(120.0, 92) * shown(120.0)).max(0.1),
            );
            put(&mut s, &mut left, Kind::Salt as usize, 1.0)
        }
        let varnish = if rain < 0.12 && rc.rain > 0.0 {
            0.22 * bare * smooth(-0.1, 0.5, q(9.0, 74) + 0.6 * q(60.0, 75))
        } else {
            0.0
        };
        put(&mut s, &mut left, id::VARNISH, varnish);
        put(&mut s, &mut left, rk, 1.0);
        s.dark *= mix(1.0, tone, 0.35 + 0.65 * bare) * (1.0 + mott);
        s.rough = 0.35 + 0.4 * bare;
        s
    }
    pub fn reflect(&self, s: &Skin) -> [f32; 3] {
        if self.grey {
            return [0.3; 3];
        }
        let nd = &self.nodes;
        let mut c = [0f32; 3];
        for &(k, a) in &s.mix {
            let t = nd.r[k];
            let ru = if matches!(k, 14..=21) { 0.0 } else { s.rust };
            for q in 0..3 {
                c[q] += a * t[q] * mix(1.0, nd.rust[q], ru) * if k == 14 { 1.0 } else { s.dark }
            }
        }
        c.map(|x| x.clamp(0.0, 0.96))
    }
}
