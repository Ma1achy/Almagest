use super::*;

#[derive(Clone, Copy, Debug)]
pub struct Cell {
    pub at: [f32; 2],
    pub age: f32,
    pub on: f32,
    pub key: u32,
    pub speed: [f32; 2],
    pub storm: bool,
    pub wide: f32,
    pub rain: f32,
}

pub fn cells(w: &World, s: &Site, t: Tick, far: f32) -> Vec<Cell> {
    let deep = w.deep();
    let gap = 24.0 * deep;
    let life = ticks(5400.0 * (deep as f64).sqrt());
    let mut v = vec![];
    let km = w.radius as f64 / 57.29578;
    let (x0, y0) = (s.lon as f64 * km * crate::math::cos(s.lat as f64 / 57.29578), s.lat as f64 * km);
    for o in 0..2i32 {
        let off = life / 2 * o as i128;
        let (n, f) = window(t, life, off);
        let mid = n as i128 * life + off + life / 2;
        let (a, k) = say(w, s, mid);
        let storm = k.storm.on > 0.12;
        let on = if storm {
            k.storm.on
        } else if k.rain.showers > 0.9 {
            0.6
        } else {
            0.0
        };
        if on < 0.05 {
            continue;
        }
        let z = a.at(3.0 * deep);
        let speed = [a.u[z] * 3.6 * 0.8, a.v[z] * 3.6 * 0.8];
        let hours = (f - 0.5) * life as f64 / SEC as f64 / 3600.0;
        let (dx, dy) = (speed[0] as f64 * hours, speed[1] as f64 * hours);
        let g = gap as f64;
        let (i0, j0) = (((x0 - dx) / g).floor() as i64, ((y0 - dy) / g).floor() as i64);
        let m = (far / gap).ceil() as i64 + 1;
        for j in j0 - m..=j0 + m {
            for i in i0 - m..=i0 + m {
                let id = i.wrapping_mul(73856093) ^ j.wrapping_mul(19349663) ^ n.wrapping_mul(83492791);
                let r = |c: i32| h01(id, c, o, w.seed ^ 0x3c);
                if r(0) > 0.12 + 0.45 * on {
                    continue;
                }
                let x = ((i as f64 + 0.15 + 0.7 * r(1) as f64) * g + dx - x0) as f32;
                let y = ((j as f64 + 0.15 + 0.7 * r(2) as f64) * g + dy - y0) as f32;
                if x * x + y * y > far * far {
                    continue;
                }
                let env = smooth(0.0, 0.25, f as f32) * smooth(1.0, 0.72, f as f32);
                let on = on * (0.6 + 0.4 * r(3)) * env;
                if on < 0.02 {
                    continue;
                }
                v.push(Cell {
                    at: [x, y],
                    age: f as f32,
                    on,
                    key: (id & 0xffff) as u32,
                    speed,
                    storm,
                    wide: if storm { k.storm.wide } else { (0.8 * k.heaps.wide).max(0.6) },
                    rain: if storm { k.rain.lands } else { 3.0 * k.rain.lands }
                        * smooth(0.12, 0.45, f as f32),
                })
            }
        }
    }
    v.sort_by_key(|c| (c.key, c.storm));
    v
}

// source: ESTIMATE, gust spread (2.3 u* + 0.6 w*)
pub struct Wind {
    mean: [f32; 2],
    rough: f32,
    sig: f32,
    mixed: f32,
    cells: Vec<Cell>,
    gust: f32,
    seed: u32,
    secs: f64,
}
impl Wind {
    pub fn new(w: &World, s: &Site, a: &Air, k: &Sky, cells: &[Cell], t: Tick) -> Wind {
        let rough = if s.sea { 2e-4 } else { mix(0.01, 0.06, s.wet) };
        let star = 0.4 * a.c.wind / ln(10.0 / rough);
        let rho = a.p[0] / (w.gas * a.t[0]);
        let conv =
            (w.g / a.t[0] * (a.c.flux.max(0.0) / (rho * w.cp)) * a.c.mixed * 1e3).max(0.0).powf(1.0 / 3.0);
        Wind {
            mean: [a.u[0], a.v[0]],
            rough,
            sig: ((2.3 * star).powi(2) + (0.6 * conv).powi(2)).sqrt(),
            mixed: a.c.mixed.max(0.1),
            cells: cells.iter().filter(|c| c.storm && c.on > 0.1).cloned().collect(),
            gust: k.storm.gust,
            seed: w.seed,
            secs: (t.rem_euclid(ticks(86400.0 * 64.0)) >> 16) as f64 / 65536.0,
        }
    }
    pub fn at(&self, x: f32, y: f32, z: f32) -> [f32; 3] {
        let m = self.mean;
        let speed = (m[0] * m[0] + m[1] * m[1]).sqrt().max(0.3);
        let up = (ln(z.max(2.0 * self.rough) / self.rough) / ln(10.0 / self.rough)).max(0.0);
        let (dx, dy) = (m[0] / speed, m[1] / speed);
        let mut g = [0f32; 3];
        let go = 1.25 * speed as f64 * self.secs * 1e-3;
        let (al, ac) = ((x * dx + y * dy) as f64 - go, (y * dx - x * dy) as f64);
        let mut l = 0.7 * self.mixed as f64;
        let mut k = 0.80f32;
        let mut o = 0;
        while l > 0.006 && o < 8 {
            let old = self.secs * 1e-3 * (0.25 * speed.max(1.0)) as f64 / l;
            for c in 0..3u32 {
                g[c as usize] += k
                    * 2.2
                    * noise([al / (2.4 * l), ac / l, old + 7.7 * c as f64], self.seed ^ (900 + 10 * o + c))
            }
            l *= 0.42;
            k *= 0.70;
            o += 1
        }
        let s = self.sig;
        let mut v = [
            m[0] * up + s * (g[0] * dx - 0.7 * g[1] * dy),
            m[1] * up + s * (g[0] * dy + 0.7 * g[1] * dx),
            0.5 * s * g[2] * smooth(0.0, 30.0, z),
        ];
        for c in &self.cells {
            let (rx, ry) = (x - c.at[0], y - c.at[1]);
            let r = (rx * rx + ry * ry).sqrt().max(0.1);
            let front = c.wide * 1.9 + 2.0 + 12.0 * c.age;
            let q = self.gust
                * c.on
                * smooth(front + 0.4, front - 0.5, r)
                * smooth(0.0, 1.5 * c.wide, r)
                * (front * 0.5 / r.max(front * 0.5)).min(1.0)
                * up.min(1.1);
            v[0] += q * rx / r;
            v[1] += q * ry / r
        }
        v
    }
}
