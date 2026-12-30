// source: cloud/planet-clouds-4 clouds.rs, grow.rs. Distances in km, speed in m/s and time in hours.
use super::{sources, streak, warp_};
use crate::{
    field::Cloud,
    grow::{Feet, Seed, Vox},
    kinds::Storm,
    math::smooth,
    noise::{hash, sc},
    shapes::{Roof, Stuff},
    weather::{add, dot, frame, unit, V},
};

#[derive(Default)]
pub struct Nursery(Vec<(Seed, f64, Vox)>);

pub struct Air {
    pub world_km: f32,
    pub base: f32,
    pub top: f32,
    pub radius: f32,
    pub cover: f32,
    pub street: f32,
    pub drift: [f32; 2],
    pub shear: [f32; 2],
    pub freeze: f32,
    pub frozen: f32,
    pub storm: Option<Storm>,
}

fn chain(s: Seed, radius_km: f64) -> Vec<Seed> {
    let mut seeds = vec![s];
    if s.kind == 1 {
        let (e, n) = frame(s.d);
        let [sx, sy] = s.wind;
        let rc = s.rad / 0.82;
        let height = s.base + s.top;
        let count = if rc >= 9.0 { 7 } else if rc >= 7.2 { 5 } else { 3 };
        for i in 1..=count {
            let id = hash(s.id as i32, i, 8, 5);
            let part = (id & 255) as f32 / 255.0;
            let distance = rc * (0.55 + 0.62 * i as f32);
            let angle = 0.55 + 0.9 * part - 0.4;
            let (x, y) = (-distance * angle.cos(), distance * angle.sin());
            let width = rc * (0.62 - 0.045 * i as f32);
            let peak = (height * (0.86 - 0.115 * i as f32 + 0.10 * part).max(0.18)).min(1.0 + 2.6 * width);
            if peak <= s.base { continue; }
            let offset = add(sc(e, (x * sx + y * sy) as f64), n, (x * sy - y * sx) as f64);
            seeds.push(Seed {
                d: unit(add(s.d, offset, 1.0 / radius_km)), rad: width * 0.95, top: peak - s.base, kind: 2, id,
                life: 0.35 + 0.2 * (id >> 9 & 255) as f32 / 255.0, ..s
            });
        }
    }
    seeds
}

impl Nursery {
    fn grown(&mut self, seed: Seed, r: f64, age: f64, half: f64) -> &Vox {
        // source: lamp.rs, 96 samples across the reference hull. Bound the vertical axis by the same budget.
        let top = (seed.top + seed.base + seed.rad) as f64;
        let half = half.max(top / 2.0);
        if let Some(i) = self.0.iter().position(|(s, t, v)| *s == seed && *t == age && v.r == r && v.half == half) {
            return &self.0[i].2;
        }
        let seeds = chain(seed, r);
        let vox = Vox::build(seed.d, r, half, 96, top, &seeds, age);
        // source: two overlapping generations with up to four neighbouring hulls each.
        if self.0.len() == 8 { self.0.remove(0); }
        self.0.push((seed, age, vox));
        &self.0[self.0.len() - 1].2
    }

    pub fn sample(&mut self, air: Air, p: V, z: f32, foot: f32, age: f64, key: u32) -> Stuff {
        let r = air.world_km as f64;
        let p = sc(unit(p), r);
        let (e, n) = frame(sc(p, 1.0 / r));
        let rad = air.radius;
        let depth = air.top - air.base;
        let size = rad as f64 * (std::f64::consts::PI / air.cover as f64).sqrt();
        let [u, v] = air.shear;
        let shear = u.hypot(v);
        let [east, north] = air.drift;
        let speed = east.hypot(north);
        let storm = air.storm.is_some();
        let (gain, limit) = if storm { (0.010, 0.35) } else { (0.022, 0.7) };
        let lean = air.shear.map(|x| (x * gain).clamp(-limit, limit));
        let wind = if shear > 0.0 { [u / shear, v / shear] }
            else if speed > 0.0 { [east / speed, north / speed] } else { [0.0; 2] };
        let half = (if storm { 8.0 } else { 2.0 }) * rad + depth * lean[0].hypot(lean[1]);
        let reach = air.storm.map_or(half, |s| half.max(s.reach + 2.7 * rad));
        let mut amount = [0.0; 4];
        let ice = if air.frozen > air.freeze { smooth(air.freeze, air.frozen, z) }
            else { u8::from(z >= air.freeze) as f32 };
        let point = sc(p, 1.0 + z as f64 / r);
        sources(p, r, size, key, reach as f64 / size, |delta, d, h| {
            let period = if storm { 2.6 } else { 1.0 };
            let clock = age / period + (h >> 4 & 0xffff) as f64 / 65536.0;
            let id = hash(h as i32, clock.floor() as i32, 21, 6);
            if let Some(mut s) = air.storm {
                s.lean = lean;
                s.dir = wind[0].atan2(wind[1]).to_degrees();
                let roof = Roof { s, at: [0.0; 2], age: age as f32, key: h & 0xffff };
                let q = [dot(delta, e) as f32, dot(delta, n) as f32, z];
                let (parts, _) = roof.at(q, foot);
                for i in 0..4 { amount[i] += parts[i]; }
            }
            if dot(delta, delta) > (half as f64).powi(2) { return; }
            let mut radius = rad;
            if air.street > 0.0 && speed > 0.0 {
                let (e, n) = frame(d);
                let along = add(sc(e, (east / speed) as f64), n, (north / speed) as f64);
                let q = warp_(sc(d, r), 2.0, 26.0, 44);
                let rows = 1.49 * streak(q, along, 6.0, 11.0, 1.0, 0.30, 45u32.wrapping_add(key));
                radius *= (0.75 * rows * air.street).exp().min(3.4).sqrt();
            }
            let seed = Seed {
                d, base: air.base, rad: radius, top: depth, life: clock.fract() as f32, lean, wind, id,
                stop: rad * 0.62 / (0.7 + (shear / 20.0).min(1.4)), kind: u8::from(storm),
                feet: Feet { n: 11, out: 0.92, least: 0.20, vary: 0.26 },
            };
            let vox = self.grown(seed, r, age, half as f64);
            if let Some((distance, dry, base)) = vox.read(point) {
                let ext = Cloud::carve(point, vox.cell as f32, foot, distance, dry, z - base, ice);
                amount[0] += ext * (1.0 - ice);
                amount[1] += ext * ice;
            }
        });
        amount
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::field::HOME;

    #[test]
    fn same_hull_as_the_light_reference_along_the_centre_line() {
        let seed = Seed {
            d: HOME, base: 1.0, rad: 0.85, top: 1.9, life: 0.5, lean: [0.12, 0.05],
            wind: [0.9, 0.44], id: 11, stop: 9.0, kind: 0, feet: crate::grow::WHOLE,
        };
        let r = 6371.0;
        let reference = Cloud::grow(r, 3.2, 96, 3.75, &[seed], 0.0);
        let mut nursery = Nursery::default();
        let vox = nursery.grown(seed, r, 0.0, 3.2);
        let mut dense = false;
        for i in 1..48 {
            let z = i as f32 * vox.cell as f32;
            let point = sc(HOME, r + z as f64);
            let (s, dry, base) = vox.read(point).expect("inside the seeded hull grid");
            let ext = Cloud::carve(point, vox.cell as f32, 0.02, s, dry, z - base, 0.0);
            let old = reference.ext([0.0, 0.0, z], 0.02);
            assert!((ext - old).abs() < 0.01, "height {z} km, reference {old} per km, read {ext} per km");
            dense |= ext > 1.0;
        }
        assert!(dense);
        nursery.grown(seed, r, 0.0, 3.2);
        assert_eq!(nursery.0.len(), 1);
        nursery.grown(seed, r, 0.5, 3.2);
        assert_eq!(nursery.0.len(), 2);
    }
}
