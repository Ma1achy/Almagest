use super::*;

impl Struct {
    pub(super) async fn arcs(&mut self, nt: &Net<1>, st: &[u32]) {
        let mut cand: Vec<(u32, u32)> = (0..nt.n)
            .filter(|&i| {
                st[i] != u32::MAX && self.speed[i] > 14.0 && {
                    let a = 2.15e5 + 4.5e4 * swell(self.dir[i], 500.0, self.rc.seed + 320);
                    let w = nt.len[i][0] * 0.75;
                    (self.trench[i] - a).abs() < w
                }
            })
            .map(|i| (hash(i as i32, 3, 9, self.rc.seed), i as u32))
            .collect();
        cand.sort();
        let mut kept: Vec<(D3, f64, f64)> = vec![];
        let mut q = Rng(self.rc.seed + 4242);
        for (index, (h, i)) in cand.into_iter().enumerate() {
            if index % 128 == 0 { steps::pause().await; }
            let gap = (3.2e4 + 6.0e4 * ((h >> 3 & 255) as f64 / 255.0)) / self.rc.radius;
            let d = d3(self.dir[i as usize]);
            let limit = cos(gap);
            if kept.iter().any(|(e, g, other)| ddot(*e, d) > if gap < *g { limit } else { *other }) {
                continue;
            }
            kept.push((d, gap, limit));
            let j = q.dir();
            let r = 5e3 / self.rc.radius;
            self.vents.push(Vent {
                d: dunit([d[0] + j[0] * r, d[1] + j[1] * r, d[2] + j[2] * r]),
                age: 0.05 + 1.6 * q.u() * q.u(),
                vol: exp(3.3 + 2.4 * q.u()) * if self.thick[i as usize] < 14.0 { 12.0 } else { 1.6 },
                kind: 1,
            });
        }
        steps::pause().await;
        for i in 0..nt.n {
            if self.open[i] > 2.0
                && self.rift[i].abs() < nt.len[i][0] * 1.4
                && hash(i as i32, 5, 9, self.rc.seed) & 255 < 9
            {
                self.vents.push(Vent {
                    d: d3(self.dir[i]),
                    age: 0.1 + 6.0 * q.u() * q.u(),
                    vol: exp(4.0 + 3.5 * q.u()),
                    kind: 1,
                })
            }
        }
    }
    pub(super) fn still(&mut self) {
        let rc = self.rc.clone();
        let mut q = Rng(rc.seed * 17 + 3);
        if self.lid.plates == 1 && rc.ice < 0.5 && self.lid.pipe < 0.5 {
            let v0: Vec<Vent> = self.vents.drain(..).collect();
            for v in v0 {
                let n = 1 + (q.u() * 4.0) as usize;
                for k in 0..n {
                    let e = q.dir();
                    let s = if k == 0 { 0.05 } else { 0.32 };
                    self.vents.push(Vent {
                        d: dunit([v.d[0] + e[0] * s, v.d[1] + e[1] * s, v.d[2] + e[2] * s]),
                        age: v.age * (0.5 + q.u()),
                        vol: v.vol * if k == 0 { 1.0 } else { 0.35 },
                        kind: 0,
                    })
                }
                self.vents.push(Vent { kind: 3, ..v })
            }
        }
        if self.lid.pipe > 0.5 {
            self.vents.clear();
            let a = (rc.radius / 1.82e6).powi(2); // source: Schenk et al. 2001 Io mountains (search); paterae ESTIMATE
            for _ in 0..(400.0 * a) as usize {
                let w = exp(3.35 + 0.75 * q.n()).clamp(8.0, 200.0);
                self.vents.push(Vent { d: q.dir(), age: q.u() * 0.1, vol: w, kind: 2 })
            }
            for k in 0..(130.0 * a) as usize {
                let l = exp(4.85 + 0.55 * q.n()).clamp(40.0, 520.0) * 1e3;
                self.blocks.push(Block {
                    d: q.dir(),
                    t: q.u() as f64 * 6.283,
                    long: l,
                    wide: l * (0.32 + 0.35 * q.u()),
                    high: (exp(1.62 + 0.52 * q.n()) * 1e3).clamp(1500.0, 17500.0).min(self.lid.roof * 0.5),
                    id: k as u32,
                })
            }
        }
        if rc.ice > 0.5 {
            self.vents.clear();
            self.cracks = ice::cracks(&rc, [0.0, 0.0, 1.0], 9.0, true);
            self.cracks.sort_by(|a, b| a.when.total_cmp(&b.when))
        }
        if rc.interior.is_some_and(|inside| inside.volcanic_flux_km3_yr == 0.0) {
            self.vents.clear();
        }
    }

    pub(super) fn date_surface(&mut self) {
        let rc = &self.rc;
        let c = self.dir.len();
        self.fresh.resize(c, rc.age);
        let turn = if self.lid.lava > 0.0 { (400.0 / self.lid.lava * 1e-3).min(rc.age) } else { rc.age };
        for i in 0..c {
            let d = self.dir[i];
            self.fresh[i] = if self.lid.plates > 1 {
                if self.floor[i] >= 0.0 {
                    self.floor[i] * 1e-3 * 0.3
                } else {
                    0.05
                }
            } else if self.lid.pipe > 0.5 || rc.ice > 0.5 {
                turn
            } else {
                let h = self.base(d, 5e4) / (0.11 * self.lid.roof);
                let low = smooth(-0.35, -0.6, h);
                let mut a =
                    mix(rc.age - 0.15, (rc.age - 0.15) - 0.75, low * smooth(1.0e6, 1.6e6, rc.radius as f32));
                for v in &self.vents {
                    if v.kind != 3 {
                        let r = self.vent_size(v);
                        let x = len(sub(d, f3(v.d))) * rc.radius as f32 / r.0;
                        a = mix(a, (v.age * 1e-3 * 2.0).min(a), smooth(1.35, 1.05, x))
                    }
                }
                a
            }
        }
    }
}
