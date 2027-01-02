use super::*;

#[derive(Clone, Copy)]
pub struct Deformation {
    pub thick: f32,
    pub strain: f32,
    pub rift: f32,
    pub open: f32,
}

impl Struct {
    pub fn vent_size(&self, v: &Vent) -> (f32, f32) {
        let max = self.lid.roof * 0.94;
        match v.kind {
            1 => {
                let r = pow(v.vol / 0.42, 0.3333) * 1e3 * 1.55;
                (r, (0.27 * r).min(max * 0.42))
            }
            2 => (v.vol * 500.0, -(500.0 + 1300.0 * ((v.vol * 7.3).fract()))),
            3 => {
                let r = 0.42 * self.rc.radius as f32;
                (r, 0.21 * self.lid.roof)
            }
            // source: Olympus Mons 22 km, 600 km, 5 deg (search)
            _ => {
                let t = if self.lid.plates > 1 { 0.105 } else { 0.082 };
                let r = pow(v.vol * 1e9 * 3.0 / (3.1416 * t), 0.33333);
                let h = r * t;
                if h <= max {
                    (r, h)
                } else {
                    ((v.vol * 1e9 * 3.0 / (3.1416 * max)).sqrt(), max)
                }
            }
        }
    }
    pub fn rd(&self, a: &[f32], d: V) -> f32 {
        cubic(a, self.n, d)
    }

    pub fn base(&self, d: V, dx: f32) -> f32 {
        let at = Spot::at(self.n, d);
        self.floating(&at) + self.over_float(d, &at, dx, || self.deformation(&at)) + self.sea
    }
    pub fn floating(&self, at: &Spot) -> f32 {
        if self.lid.plates == 1 { 0.0 } else { at.of(&self.float) }
    }
    pub fn deformation(&self, at: &Spot) -> Deformation {
        let [thick, strain, rift, open] =
            at.channels(|i| [self.thick[i], self.strain[i], self.rift[i], self.open[i]]);
        Deformation { thick, strain, rift, open }
    }
    pub fn over_float(&self, d: V, at: &Spot, dx: f32, deformation: impl FnOnce() -> Deformation) -> f32 {
        let rc = &self.rc;
        let rad = rc.radius;
        let p = [d[0] as f64 * rad, d[1] as f64 * rad, d[2] as f64 * rad];
        let roof = self.lid.roof;
        if self.lid.plates == 1 {
            // source: ESTIMATE, Mars/Venus/Moon spectra ~l^-2
            let big = if self.lid.pipe > 0.5 {
                0.010
            } else if rc.ice > 0.5 {
                0.05
            } else {
                0.085
            };
            let (a, _) = fbm(p, rad * 1.25, 60.0, dx as f64 * 2.0, 0.95, rc.seed + 400);
            let (b, _) = fbm(p, 4.0e4, 20.0, dx as f64 * 1.5, 0.75, rc.seed + 401);
            return a * 1.5 * big * roof + b * 0.0022 * roof.min(9000.0);
        }
        let mut h = 0.0;
        let Deformation { thick: t, strain, rift: r, open: o } = deformation();
        let land = smooth(12.0, 26.0, t);
        let x = at.of(&self.trench);
        let x = if self.off.is_empty() {
            x
        } else {
            let a = at.of(&self.off);
            if a > 2.5 * (rad * 1.5708 / self.n as f64) as f32 && x.abs() < 0.9 * a {
                if x < 0.0 {
                    -a
                } else {
                    a
                }
            } else {
                x
            }
        };
        let v = at.of(&self.speed);
        let s = smooth(4.0, 40.0, v);
        if x < 6e5 && x > -4e5 {
            let k = x * 1e-3;
            let wob = 1.0 + 0.3 * swell(d, 400.0, rc.seed + 330);
            h += s * if k < 0.0 {
                -3100.0 * wob * bell(k / 38.0) + 420.0 * bell((k + 135.0) / 55.0)
            } else {
                -3100.0 * wob * exp(-k / 26.0) - 500.0 * bell((k - 90.0) / 50.0) * (1.0 - land)
                    + (1.0 - land)
                        * (2700.0 + 700.0 * swell(d, 300.0, rc.seed + 331))
                        * bell((k - 222.0) / 42.0)
                    - (1.0 - land) * 500.0 * bell((k - 420.0) / 90.0)
            }
        }
        if r.abs() < 3.5e5 && o > 0.2 {
            h += self.graben(d, r, o) * smooth(10.0, 24.0, t)
        }
        h += land * (170.0 * swell(d, 2600.0, rc.seed + 340) + 120.0 * swell(d, 900.0, rc.seed + 341));
        let (n, _) = fbm(p, 2.2e5, 300.0, dx as f64 * 2.0, 0.8, rc.seed + 342);
        h += n * mix(210.0, 62.0 + 60.0 * smooth(4.0, 25.0, strain), land);
        h
    }

    pub fn graben(&self, d: V, r: f32, open: f32) -> f32 {
        let s = smooth(0.4, 5.0, open);
        let side = self.rd(&self.rift_side, d) * clamp1(3.0 * swell(d, 230.0, self.rc.seed + 350));
        let k = r * 1e-3;
        let depth = 1900.0 * (0.65 + 0.45 * swell(d, 170.0, self.rc.seed + 351)).max(0.15);
        let half = 26.0 + 5.0 * swell(d, 120.0, self.rc.seed + 352);
        let f = |k: f32| {
            let a = smooth(half + 2.2, half - 1.8, k);
            let ramp = ((k + half) / (2.0 * half)).clamp(0.0, 1.0);
            let y = ramp * 5.0 + 0.4 * swell(d, 60.0, self.rc.seed + 353);
            let st = (y.floor() + smooth(0.72, 1.0, y - y.floor())) / 5.0;
            -depth * a * mix(ramp, st, 0.55)
                + 850.0 * smooth(half - 1.0, half + 3.0, k) * exp(-(k - half).max(0.0) / 42.0)
        };
        let u = 0.5 + 0.5 * side;
        s * (u * f(k) + (1.0 - u) * f(-k))
    }
}
