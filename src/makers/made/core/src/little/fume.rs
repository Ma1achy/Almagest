use super::{
    globe::{ball, Far, Seen, Sun},
    math::*,
    mats::*,
};
#[derive(Clone, Copy)]
pub struct Puff {
    pub p: V,
    pub r: f64,
    pub thick: f64,
    pub hot: f64,
    pub white: f64,
}
pub struct Fume {
    pub puffs: Vec<Puff>,
    pub rough: f64,
    pub size: f64,
    pub seed: u32,
    pub fires: Vec<(V, f64, f64)>,
    pub steps: usize,
    pub sky: V,
    boxes: Vec<(V, f64, Vec<u32>)>,
}
impl Fume {
    pub fn new(puffs: Vec<Puff>, rough: f64, size: f64, fires: Vec<(V, f64, f64)>, sky: V, seed: u32) -> Fume {
        let mut order: Vec<u32> = (0..puffs.len() as u32).collect();
        fn split(o: &mut [u32], p: &[Puff], out: &mut Vec<(V, f64, Vec<u32>)>) {
            if o.is_empty() {
                return;
            }
            let (mut lo, mut hi) = (V::all(1e30), V::all(-1e30));
            for &i in o.iter() {
                let q = p[i as usize];
                lo = v(lo.0.min(q.p.0 - q.r), lo.1.min(q.p.1 - q.r), lo.2.min(q.p.2 - q.r));
                hi = v(hi.0.max(q.p.0 + q.r), hi.1.max(q.p.1 + q.r), hi.2.max(q.p.2 + q.r))
            }
            if o.len() <= 10 {
                out.push(((lo + hi) * 0.5, (hi - lo).len() * 0.5, o.to_vec()));
                return;
            }
            let d = hi - lo;
            let ax = if d.0 >= d.1 && d.0 >= d.2 {
                0
            } else if d.1 >= d.2 {
                1
            } else {
                2
            };
            o.sort_by(|a, b| p[*a as usize].p.at(ax).total_cmp(&p[*b as usize].p.at(ax)));
            let m = o.len() / 2;
            let (a, b) = o.split_at_mut(m);
            split(a, p, out);
            split(b, p, out)
        }
        let mut boxes = vec![];
        split(&mut order, &puffs, &mut boxes);
        Fume { puffs, rough, size, seed, fires, steps: 70, sky, boxes }
    }
    fn met(&self, o: V, d: V, far: f64) -> Vec<(f64, f64, u32)> {
        let mut l = vec![];
        for (c, r, ids) in &self.boxes {
            if ball(o, d, *c, *r).map_or(true, |x| x.1 <= 0.0 || x.0 > far) {
                continue;
            }
            for &i in ids {
                let q = &self.puffs[i as usize];
                if let Some((a, e)) = ball(o, d, q.p, q.r) {
                    if e > 0.0 && a < far {
                        l.push((a.max(0.0), e.min(far), i))
                    }
                }
            }
        }
        l
    }
    fn dense(&self, p: V, l: &[(f64, f64, u32)], t: f64, fine: f64) -> (f64, f64, f64) {
        let (mut k, mut heat, mut wh) = (0.0, 0.0, 0.0);
        for &(a, e, i) in l {
            if t < a || t > e {
                continue;
            }
            let q = &self.puffs[i as usize];
            let x = (p - q.p).len() / q.r;
            if x >= 1.0 {
                continue;
            }
            let n = if fine >= 0.0 {
                let z = self.size.min(q.r * 0.9);
                fbm((p - q.p * 0.0) / z, 5, 0.58, fine / z, self.seed)
            } else {
                0.0
            };
            let y = 1.0 - x * x;
            let w = clamp(y * 1.6 - self.rough * (0.55 - n * 0.9), 0.0, 1.0);
            let w = q.thick * w;
            k += w;
            heat += w * q.hot * (0.80 + 0.20 * y + 0.10 * n);
            wh += w * q.white
        }
        if k > 0.0 {
            (k, heat / k, wh / k)
        } else {
            (0.0, 0.0, 0.0)
        }
    }
    fn depth(&self, p: V, d: V) -> f64 {
        let l = self.met(p, d, 1e9);
        let mut s = 0.0;
        for &(a, e, i) in &l {
            let q = &self.puffs[i as usize];
            let near = (p + d * (0.5 * (a + e)) - q.p).len() / q.r;
            s += q.thick * (e - a) * (1.0 - near * near).max(0.0) * (1.0 - 0.42 * self.rough)
        }
        s
    }
}
impl Far for Fume {
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let l = self.met(o, d, far);
        if l.is_empty() {
            return None;
        }
        let a = l.iter().fold(1e30f64, |m, x| m.min(x.0));
        let e = l.iter().fold(0.0f64, |m, x| m.max(x.1));
        let small = l.iter().map(|x| self.puffs[x.2 as usize].r).fold(1e9, f64::min);
        let n = if rough { 10 } else { ((e - a) / (small * 0.22)).ceil().clamp(16.0, self.steps as f64 * 3.0) as usize };
        let dt = (e - a) / n as f64;
        let mut light = V::default();
        let mut t = 1.0;
        let mut first = a;
        let mut any = false;
        for i in 0..n {
            let s = a + dt * (i as f64 + dice);
            let p = o + d * s;
            let (k, hot, wh) = self.dense(p, &l, s, if rough { -1.0 } else { angle * s });
            if k <= 0.0 {
                continue;
            }
            if !any {
                first = s;
                any = true
            }
            let tau = k * dt;
            let gone = 1.0 - (-tau).exp();
            let mut src = V::default();
            if hot > 700.0 {
                src += b.body(hot) * (1.0 - wh * 0.6)
            }
            if b.kind == BandKind::Thermal {
                src += b.body(hot.max(285.0))
            } else {
                for q in suns {
                    let (sd, _, sun) = q.see(p, b);
                    let dep = self.depth(p, sd);
                    let c = d.dot(sd);
                    let ph = 0.55 * (1.0 - 0.36) / (1.0 + 0.36 - 1.2 * c).powf(1.5) + 0.45;
                    src += sun * (wh / (4.0 * PI) * (ph * (-dep).exp() + 0.55 * (-dep * 0.22).exp()))
                }
                src += self.sky * (wh * 0.7);
                for (fp, flow, kelvin) in &self.fires {
                    let q = *fp - p;
                    let r2 = q.dot(q).max(1.0);
                    src += b.lamp(flow / (4.0 * PI * r2), *kelvin) * (wh / (4.0 * PI) * (-(r2.sqrt()) * k * 0.10).exp() * 1.6)
                }
            }
            light += src * (t * gone);
            t *= 1.0 - gone;
            if t < 0.004 {
                t = 0.0;
                break;
            }
        }
        if !any {
            return None;
        }
        Some(Seen { light, through: V::all(t), near: first })
    }
    fn shade(&self, _b: &Band, p: V, d: V) -> V {
        V::all((-self.depth(p, d)).exp())
    }
}
pub fn jet_light(thrust: f64, fuel: &str) -> f64 {
    let power = 0.5 * thrust * 2900.0;
    power
        * match fuel {
            "solid" => 1.1e-3,
            "oil" => 7e-4,
            "tar" => 4e-4,
            _ => 3e-5,
        }
        * 60.0
        / 1000.0
}
pub fn jet(p: V, d: V, r: f64, len: f64, T: f64, seed: u64) -> Vec<Puff> {
    let mut q = R::new(seed, 3);
    let n = 34;
    (0..n)
        .map(|i| {
            let k = i as f64 / (n - 1) as f64;
            let w = r * (0.9 + 1.3 * k + 0.7 * (k * 3.1).sin().max(0.0));
            let s = k * len;
            let j = v(q.n(), q.n(), q.n()) * (r * 0.16 * k);
            Puff { p: p + d * s + j, r: w * 1.25, thick: 1.4 / r * (1.0 - k).powf(1.4), hot: mix(T, T * 0.68, k), white: 0.05 }
        })
        .collect()
}
pub struct Within {
    pub air: super::orb::Orb,
    pub fume: Fume,
}
impl Far for Within {
    fn tell(&self) -> Option<Vec<f64>> {
        self.air.tell()
    }
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let all = self.air.look(b, suns, o, d, far, angle, rough, dice);
        let Some(s) = self.fume.look(b, suns, o, d, far, angle, rough, dice) else { return all };
        let front = self.air.look(b, suns, o, d, s.near, angle, rough, dice).unwrap_or(Seen {
            light: V::default(),
            through: V::all(1.0),
            near: 0.0,
        });
        let all = all.unwrap_or(Seen { light: V::default(), through: V::all(1.0), near: 0.0 });
        let back = all.light + front.light * -1.0;
        Some(Seen {
            light: front.light + front.through * s.light + back.map(|x| x.max(0.0)) * s.through,
            through: all.through * s.through,
            near: 0.0,
        })
    }
    fn shade(&self, b: &Band, p: V, d: V) -> V {
        self.air.shade(b, p, d) * self.fume.shade(b, p, d)
    }
}
