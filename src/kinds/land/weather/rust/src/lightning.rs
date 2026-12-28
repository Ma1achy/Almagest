use super::*;

#[derive(Clone, Copy, Debug)]
pub struct Flash {
    pub t: Tick,
    pub at: [f32; 2],
    pub from: f32,
    pub ground: bool,
    pub strokes: u32,
    pub power: f32,
    pub key: u32,
}
pub fn flashes(w: &World, s: &Site, a: Tick, b: Tick, far: f32) -> Vec<Flash> {
    let len = ticks(2.0);
    let mut v = vec![];
    let (n0, n1) = ((a.div_euclid(len)) as i64, (b.div_euclid(len)) as i64);
    let mut had: Option<(i64, Vec<Cell>, Sky)> = None;
    for n in n0..=n1 {
        let min = n.div_euclid(30);
        if had.as_ref().map_or(true, |h| h.0 != min) {
            let at = min as i128 * 30 * len;
            let k = say(w, s, at).1;
            had = Some((min, cells(w, s, at, far), k))
        }
        let (_, cs, k) = had.as_ref().expect("the current minute was filled above");
        if k.storm.on < 0.12 {
            continue;
        }
        for c in cs.iter().filter(|c| c.storm) {
            let r = |q: i32| h01(n, c.key as i32, q, w.seed ^ 0x9d);
            let p = k.storm.flashes * c.on * 2.0 / 60.0;
            if r(0) >= p.min(0.9) {
                continue;
            }
            let t = n as i128 * len + (r(1) * 65536.0) as i128 * (len >> 16);
            if t < a || t >= b {
                continue;
            }
            let (g, h) = (c.wide * 0.9 * r(2).sqrt(), std::f64::consts::TAU * r(3) as f64);
            let ground = r(4) < 0.28;
            v.push(Flash {
                t,
                at: [c.at[0] + g * sin(h + 1.5707963) as f32, c.at[1] + g * sin(h) as f32],
                from: k.storm.base + mix(0.35, 0.65, r(5)) * (k.storm.top - k.storm.base),
                ground,
                strokes: if ground { 1 + (r(6) * r(6) * 7.0) as u32 } else { 1 + (r(6) * 3.0) as u32 },
                power: exp(1.1 * (r(7) - 0.5)) * if ground { 1.0 } else { 0.5 },
                key: (n as u32) ^ (c.key << 12),
            })
        }
    }
    v.sort_by_key(|f| (f.t, f.key));
    v
}
impl Flash {
    pub fn light(&self, t: Tick) -> f32 {
        let s = ((t - self.t) as f64 / SEC as f64) as f32;
        if s < 0.0 || s > 1.2 {
            return 0.0;
        }
        let mut v = 0.0;
        let mut at = 0.0;
        for k in 0..self.strokes {
            let r = h01(self.key as i64, k as i32, 5, 3);
            let d = s - at;
            if d >= 0.0 {
                v += self.power
                    * if k == 0 { 1.0 } else { 0.35 + 0.5 * r }
                    * (exp(-d / 0.0009) + 0.06 * exp(-d / 0.04))
            }
            at += 0.03 + 0.06 * r
        }
        v
    }

    pub fn thunder(&self, w: &World, warm: f32) -> Option<(f32, f32, f32)> {
        let c = sound(w, warm);
        let d = (self.at[0] * self.at[0] + self.at[1] * self.at[1]).sqrt();
        if d > 25.0 * w.deep() {
            return None;
        }
        let low = if self.ground { 0.0 } else { self.from - 0.8 };
        let near = (d * d + low * low).sqrt();
        let far = ((d + 1.2) * (d + 1.2) + (self.from + 0.8) * (self.from + 0.8)).sqrt();
        Some((near * 1e3 / c, far * 1e3 / c, self.power / near.max(0.05)))
    }
}

pub fn sound(w: &World, t: f32) -> f32 {
    (w.cp / (w.cp - w.gas) * w.gas * t).sqrt()
}
