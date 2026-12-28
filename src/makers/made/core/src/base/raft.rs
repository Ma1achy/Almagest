use super::{
    country::boat,
    globe::*,
    homes::*,
    math::*,
    mats::*,
    mesh::*,
    parts::*,
    record::*,
    scenes::{cam, g, sun, O},
    trace::*,
};
pub struct Thick {
    pub floor: f64,
    pub deep: f64,
    pub sun: Sun,
    pub beta: V,
    pub scale: f64,
    pub night: V,
    pub seed: u32,
    pub much: f64,
}
impl Thick {
    fn mass(mu: f64) -> f64 {
        let z = mu.clamp(-0.10, 1.0).acos().to_degrees();
        if mu >= -0.10 {
            1.0 / (mu.max(-0.02) + 0.14 * (96.5 - z.min(94.0)).powf(-1.05)).max(0.021)
        } else {
            60.0
        }
    }
    fn sunlight(&self, b: &Band, h: f64) -> V {
        let (sd, _, e) = self.sun.see(V::default(), b);
        let m = Thick::mass(sd.2);
        let k = (-h.max(-3000.0) / self.scale).exp();
        let dusk = step(-0.09, 0.0, sd.2);
        e * self.beta.map(|x| (-x * 0.30 * self.scale * k * m).exp()) * dusk
    }
    fn sky(&self, b: &Band, d: V) -> V {
        let sd = self.sun.at.norm();
        let e = self.sunlight(b, 0.0);
        let c = d.dot(sd);
        let m = Thick::mass(d.2.max(0.0));
        let od = self.beta * (self.scale * m);
        let g = |g: f64| (1.0 - g * g) / (4.0 * PI * (1.0 + g * g - 2.0 * g * c).powf(1.5));
        let k = od.map(|x| 1.0 - (-x).exp());
        let (_, _, raw) = self.sun.see(V::default(), b);
        let high = raw * self.beta.map(|x| (-x * self.scale * 0.9).exp()) * (0.17 * step(-0.18, 0.35, sd.2));
        k * (e * (0.55 * g(0.72) + 0.12 * g(0.93) + 0.33 * g(0.1)) * 1.0 + high * (0.30 + 0.25 * c.max(0.0))) + self.night
    }
    fn dens(&self, p: V, foot: f64, oct: u32) -> f64 {
        let s = 3300.0;
        let q = v(p.0 / s, p.1 / s, 0.3);
        let w = v(noise(q * 0.7, self.seed + 9), noise(q * 0.7 + V::all(5.0), self.seed + 9), 0.0);
        let big = fbm(q + w * 0.6, 3, 0.5, foot / s, self.seed);
        let top = self.floor + 420.0 * big + 500.0 * step(0.25, 0.75, big + self.much);
        let x = (top - p.2) / 260.0;
        if x < -1.2 {
            return 0.0;
        }
        let n = fbm(p / 420.0, oct, 0.55, foot / 420.0, self.seed + 3);
        (x + 1.15 * n).clamp(0.0, 1.0)
    }
}
impl Far for Thick {
    fn look(&self, b: &Band, _s: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        if b.kind == BandKind::Thermal {
            return None;
        }
        let mut light = V::default();
        let mut tr = V::all(1.0);
        let sky = self.sky(b, d);
        let hazy = |t: f64| self.beta.map(|x| (-x * t * 1.0).exp());
        let end = far.min(90e3);
        let hi = self.floor + 1100.0;
        let (mut a, mut e) = (0.0, end);
        if d.2.abs() > 1e-6 {
            let t = (hi - o.2) / d.2;
            if o.2 > hi {
                if d.2 >= 0.0 {
                    a = 1e30
                } else {
                    a = t
                }
            } else if d.2 > 0.0 {
                e = e.min(t)
            }
        } else if o.2 > hi {
            a = 1e30
        }
        if a < e {
            let e2 = sd3(self, b);
            let n = if rough { 14 } else { 92 };
            let mut t = a;
            let mut cloud = 1.0;
            for i in 0..n {
                let dt = ((t - a) * 0.055 + 26.0) * if rough { 5.0 } else { 1.0 };
                let q = o + d * (t + dt * dice);
                if t > e {
                    break;
                }
                let k = self.dens(q, angle * t + dt * 0.2, if rough { 2 } else { 6 });
                if k > 0.0 {
                    let sd = self.sun.at.norm();
                    let mut od = 0.0;
                    for (h, w) in [(40.0f64, 70.0f64), (140.0, 130.0), (380.0, 330.0)] {
                        od += self.dens(q + sd * h, 60.0, 3) * w * 0.011
                    }
                    let c = d.dot(sd);
                    let g = |g: f64| (1.0 - g * g) / (4.0 * PI * (1.0 + g * g - 2.0 * g * c).powf(1.5));
                    let depth = ((self.floor - q.2) / 900.0).max(0.0);
                    let l = e2
                        * ((-od).exp() * (0.7 * g(0.7) + 0.3 * g(0.0))
                            + 0.5 * (-od * 0.22).exp() * g(0.25)
                            + 0.14 * (-od * 0.05).exp() * g(0.0))
                        + self.sky(b, v(0.3 * d.0, 0.3 * d.1, 0.95)) * (0.55 * (-depth * 1.5).exp());
                    let x = (-k * 0.011 * dt).exp();
                    let hz = hazy(t);
                    light += (l * V(1.0, 0.95, 0.80) * hz + sky * (V::all(1.0) - hz)) * (cloud * (1.0 - x));
                    cloud *= x;
                    if cloud < 0.01 {
                        cloud = 0.0;
                        break;
                    }
                }
                t += dt;
                let _ = i;
            }
            tr = V::all(cloud)
        }
        if far < 89e3 {
            let hz = hazy(far);
            light += tr * sky * (V::all(1.0) - hz);
            tr = tr * hz
        } else {
            light += tr * if d.2 < 0.0 { self.sky(b, v(d.0, d.1, 0.004)) } else { sky };
            let sd = self.sun.at.norm();
            let off = d.cross(sd).len();
            let ang = self.sun.rad / self.sun.at.len();
            if !rough && d.dot(sd) > 0.0 && off < ang {
                light += tr * self.sunlight(b, 0.0) * (1.0 / (PI * ang * ang))
            }
            tr = V::default()
        }
        Some(Seen { light, through: tr, near: 0.0 })
    }
    fn shade(&self, b: &Band, p: V, d: V) -> V {
        let _ = d;
        let (_, _, e) = self.sun.see(V::default(), b);
        let s = self.sunlight(b, p.2);
        v(s.0 / e.0, s.1 / e.1, s.2 / e.2)
    }
}
fn sd3(t: &Thick, b: &Band) -> V {
    t.sunlight(b, t.floor)
}
pub fn airship(m: &mut Mesh, t: &T, len: f64, seed: u64) {
    let mut q = R::new(seed, 9);
    let n = 40;
    let r = len * 0.13;
    let f = |u: f64| r * (4.0 * u.powf(0.72) * (1.0 - u).powf(0.9) * 0.86).max(0.0);
    let pr: Vec<(f64, f64)> = (0..=n)
        .map(|i| {
            let u = i as f64 / n as f64;
            (f(u), (0.5 - u) * len)
        })
        .rev()
        .collect();
    let ht = T::new(M(t.m.2, t.m.1 * -1.0, t.m.0), t.p);
    let k = [K::LINEN, K::COPPER, K::AWNR][q.i(3)];
    for (i, w) in pr.windows(2).enumerate() {
        m.turned(&ht, w, 28, 0.0, TAU, 1.2, if (30..34).contains(&i) { k } else { K::WHITE })
    }
    for i in 0..14 {
        let u = 0.06 + 0.065 * i as f64;
        m.torus(&T::new(ht.m, t.ap(v((0.5 - u) * len, 0., 0.))), f(u) * 1.004, 0.10, 48, 6, K::ALU)
    }
    for i in 0..4 {
        let a = PI * 0.25 + PI * 0.5 * i as f64;
        let e = v(0., a.cos(), a.sin());
        let p = |x: f64, h: f64| t.ap(v(x * len, 0., 0.) + e * h);
        let o = [p(-0.30, r * 0.62), p(-0.46, r * 0.20), p(-0.50, r * 1.15), p(-0.40, r * 1.25)];
        m.quad(o[0], o[1], o[2], o[3], k);
        m.quad(o[3], o[2], o[1], o[0], k)
    }
    let c = T::new(t.m, t.ap(v(len * 0.10, 0., -r * 1.10)));
    m.block(&c, v(len * 0.20, r * 0.42, r * 0.34), 0.5, K::WHITE);
    for sg in [-1.0, 1.0] {
        m.slab(&T::new(c.m, c.ap(v(0., sg * r * 0.215, r * 0.04))), v(len * 0.18, 0.05, r * 0.13), K::ROOM);
        let p = t.ap(v(-len * 0.12, sg * r * 0.95, -r * 0.55));
        m.rod(p, p + t.m.0 * (len * 0.05), r * 0.10, 14, K::COPPER);
        for b in 0..3 {
            let a = TAU * b as f64 / 3.0 + seed as f64;
            let e = t.m.1 * a.cos() + t.m.2 * a.sin();
            m.beam(p, p + e * (r * 0.38), 0.35, 0.08, t.m.0, K::DARK)
        }
    }
}
include!("raft_shell.rs");
pub fn scene(o: &O) -> (Scene, Cam) {
    let r = Rec::load("cloud-raft");
    let mut s = Scene::new();
    let night = g(o, "night", 0.0) > 0.0;
    let el = g(o, "sunup", 9.0).to_radians();
    let az = g(o, "sunaz", 25.0).to_radians();
    let sn =
        Sun { share: 1.9 * if night { 2e-6 } else { 1.0 }, ..sun(v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin()), 1.0) };
    s.suns.push(sn);
    s.stars = 0.0;
    let an = g(o, "ea", 180.0).to_radians();
    let er = g(o, "er", 330.0);
    let eye = v(er * an.cos(), er * an.sin(), g(o, "ez", -202.0));
    let lamps = build(&mut s, &r, night, eye);
    let mut lamps = lamps;
    if g(o, "corner", 0.0) > 0.0 {
        let mut m = Mesh::new();
        let a = an + PI + g(o, "turn", 0.0);
        lamps.extend(corner(&mut m, &T::new(M::rot(v(0., 0., 1.), a), eye), r.height, night, 4, 0));
        s.place(m, T::ONE)
    }
    if night {
        for p in lamps {
            s.lamp(p, 0.12, 2.6, 2500.0)
        }
    }
    s.far.push(Box::new(Thick {
        floor: g(o, "floor", -1100.0),
        deep: 900.0,
        sun: sn,
        beta: v(1.5e-5, 2.1e-5, 3.9e-5) * g(o, "haze", 1.0),
        scale: 9000.0,
        night: if night { v(3.0e-4, 3.2e-4, 4.5e-4) } else { V::default() },
        seed: 71,
        much: g(o, "much", 0.1),
    }));
    let look = v(g(o, "lx", 0.0), g(o, "ly", 0.0), g(o, "lz", -190.0));
    (s, cam(eye, look, v(0., 0., 1.), 24.0))
}
