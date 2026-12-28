//! source: ESTIMATE, biophysical constants from memory
#[path = "../../../../../../../core/physics/matter/vapour.gen.rs"]
mod vapour;
use crate::vector::*;
#[derive(Clone, Copy, Debug)]
pub struct Place {
    pub air: f32,
    pub sun: f32,
    pub sky: f32,
    pub high: f32,
    pub wind: f32,
    pub damp: f32,
    pub ground: f32,
    pub water: f32,
    pub shore: f32,
    pub cover: f32,
    pub stones: f32,
    pub season: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct Hide {
    pub size: f32,
    pub takes: f32,
    pub shown: f32,
    pub pressed: f32,
    pub wet: f32,
}
pub const LIZARD: Hide = Hide { size: 0.020, takes: 0.82, shown: 0.30, pressed: 0.18, wet: 0.0 };
pub const FLAT_LIZARD: Hide = Hide { shown: 0.42, pressed: 0.30, ..LIZARD };
pub const SNAKE: Hide = Hide { size: 0.022, takes: 0.80, shown: 0.32, pressed: 0.22, wet: 0.0 };
pub const FROG: Hide = Hide { size: 0.030, takes: 0.75, shown: 0.30, pressed: 0.25, wet: 0.95 };
const SB: f32 = crate::constants::STEFAN_WM2_K4 as f32;
pub fn vapour(t: f32) -> f32 {
    vapour::water_pa(t as f64 + 273.15, false) as f32
}

pub fn balance(p: &Place, h: &Hide, t: f32) -> f32 {
    let k = |c: f32| (c + 273.15).powi(4);
    let free = 1.0 - h.pressed;
    let blow = 7.0 * (p.wind.max(0.1) / h.size.max(0.002)).sqrt() * 0.60; // source: ESTIMATE, forced convection (W/m2/K)
    let sky = p.air - 14.0 + 10.0 * p.damp;
    let sun = h.takes * (p.sun * h.shown + 0.5 * p.sky * free);
    let glow = 0.96 * SB * free * (0.5 * k(sky) + 0.5 * k(p.ground) - k(t));
    let air = blow * free * (p.air - t);
    let floor = 55.0 * h.pressed * (p.ground - t);
    let dry = h.wet * free * blow * 0.0165 * (vapour(t) - p.damp * vapour(p.air)).max(0.0);
    sun + glow + air + floor - dry
}

pub fn settles(p: &Place, h: &Hide) -> f32 {
    let (mut a, mut b) = (-40.0f32, 90.0f32);
    for _ in 0..40 {
        let m = 0.5 * (a + b);
        if balance(p, h, m) > 0.0 {
            a = m
        } else {
            b = m
        }
    }
    0.5 * (a + b)
}
pub fn slowness(p: &Place, h: &Hide, grams: f32) -> f32 {
    let area = 0.0011 * grams.powf(0.667);
    let t = settles(p, h);
    let g = balance(p, h, t - 0.5) - balance(p, h, t + 0.5);
    3.6 * grams / (g * area) / 60.0
}
pub fn shade(p: &Place) -> Place {
    Place { sun: 0.0, sky: 0.35 * p.sky, ground: mix(V::all(p.ground), V::all(p.air), 0.8).0, ..*p }
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Doing {
    Hidden,
    BaskFlat,
    Bask,
    Hunt,
    Shade,
    Sit,
    Swim,
    Call,
    Winter,
}
/// source: ESTIMATE, lizard 33-36 C, grass snake ~30 C (C)
pub const LIKES_LIZARD: [f32; 3] = [30.0, 35.0, 41.0];
pub const LIKES_SNAKE: [f32; 3] = [24.0, 30.0, 37.0];
pub fn sunlover(p: &Place, flat: &Hide, stand: &Hide, likes: [f32; 3], warm_now: f32) -> (Doing, f32) {
    if p.season < 7.0 {
        return (Doing::Winter, p.season.max(3.0));
    }
    let (tf, ts, th) = (settles(p, flat), settles(p, stand), settles(&shade(p), stand));
    if p.high <= 0.0 {
        return (Doing::Hidden, p.air);
    }
    if th > likes[2] - 3.0 {
        return (Doing::Hidden, th);
    }
    if tf < likes[0] - 6.0 {
        return (Doing::Hidden, th);
    }
    if warm_now < likes[0] {
        return if warm_now < likes[0] - 5.0 { (Doing::BaskFlat, tf) } else { (Doing::Bask, 0.5 * (tf + ts)) };
    }
    if ts > likes[2] - 2.0 {
        if th > likes[0] - 4.0 {
            return (Doing::Shade, th);
        }
    }
    (Doing::Hunt, ts.min(likes[2] - 2.0).max(th))
}
/// source: frog spawning threshold 5-7 C
pub fn frog(p: &Place) -> (Doing, f32) {
    let t = settles(p, &FROG);
    if p.season < 3.0 {
        return (Doing::Winter, p.water);
    }
    if p.season < 9.0 && p.water >= 5.0 && p.shore < 40.0 {
        return (Doing::Call, p.water);
    }
    if p.shore > 400.0 && p.damp < 0.7 {
        return (Doing::Hidden, p.air);
    }
    if p.sun > 350.0 && p.air > 24.0 {
        return (Doing::Swim, p.water);
    }
    (Doing::Sit, t)
}
pub fn suits(kind: &str, p: &Place, summer: f32) -> f32 {
    let bell = |x: f32, m: f32, w: f32| (-((x - m) / w).powi(2)).exp();
    match kind {
        "lizard" => smooth(14.0, 20.0, summer) * bell(p.cover, 0.45, 0.35) * smooth(0.02, 0.25, p.stones),
        "snake" => smooth(13.0, 18.0, summer) * smooth(0.2, 0.5, p.cover) * smooth(900.0, 100.0, p.shore),
        "frog" => {
            smooth(5.0, 11.0, summer) * smooth(30.0, 22.0, summer) * smooth(700.0, 60.0, p.shore) * smooth(0.2, 0.6, p.cover)
        }
        _ => 0.0,
    }
}

pub fn rock(p: &Place) -> (f32, f32) {
    let s = Hide { size: 0.4, takes: 0.72, shown: p.high.to_radians().sin().max(0.0), pressed: 0.0, wet: 0.0 };
    let q = Place { ground: p.air, ..*p };
    let hold = |x: &Place, h: &Hide| {
        let deep = p.season + 4.0;
        let (mut a, mut b) = (-40.0f32, 90.0f32);
        for _ in 0..40 {
            let m = 0.5 * (a + b);
            if balance(x, h, m) + 9.0 * (deep - m) > 0.0 {
                a = m
            } else {
                b = m
            }
        }
        0.5 * (a + b)
    };
    (hold(&q, &s), hold(&shade(&q), &s))
}
pub fn summer_morning(high: f32) -> Place {
    let air = 15.0 + 9.0 * smooth(0.0, 60.0, high);
    let m = 1.0 / (high.to_radians().sin().max(0.02));
    let sun = 1361.0 * 0.72f32.powf(m.powf(0.678));
    let mut p = Place {
        air,
        sun: if high > 0.0 { sun } else { 0.0 },
        sky: 25.0 + 90.0 * smooth(0.0, 40.0, high),
        high,
        wind: 0.4,
        damp: 0.6,
        ground: air,
        water: 17.0,
        shore: 60.0,
        cover: 0.5,
        stones: 0.4,
        season: 17.0,
    };
    p.ground = rock(&p).0;
    p
}
pub fn table() {
    println!("| sun height | air | rock in sun, shade | lizard | snake | frog |\n|---|---|---|---|---|---|");
    let (mut tl, mut ts) = (17.0f32, 17.0f32);
    for high in [2.0, 8.0, 17.0, 25.0, 35.0, 45.0, 55.0, 63.0] {
        let p = summer_morning(high);
        let r = rock(&p);
        for _ in 0..30 {
            let l = sunlover(&p, &FLAT_LIZARD, &LIZARD, LIKES_LIZARD, tl);
            tl += (l.1 - tl) * (1.0 - (-1.0 / slowness(&p, &LIZARD, 35.0)).exp());
            let s = sunlover(&p, &SNAKE, &SNAKE, LIKES_SNAKE, ts);
            ts += (s.1 - ts) * (1.0 - (-1.0 / slowness(&p, &SNAKE, 200.0)).exp());
        }
        let (l, s, f) =
            (sunlover(&p, &FLAT_LIZARD, &LIZARD, LIKES_LIZARD, tl), sunlover(&p, &SNAKE, &SNAKE, LIKES_SNAKE, ts), frog(&p));
        println!(
            "| {high:.0} | {:.0} | {:.0}, {:.0} | {:?} {:.0} | {:?} {:.0} | {:?} {:.0} |",
            p.air, r.0, r.1, l.0, tl, s.0, ts, f.0, f.1
        );
    }
    for (season, water) in [(2.0, 3.0), (5.0, 4.0), (6.0, 6.5), (11.0, 10.0)] {
        let p = Place { season, water, air: season + 3.0, shore: 5.0, ..summer_morning(20.0) };
        println!(
            "season {season} C, pool {water} C: frog {:?}, lizard {:?}",
            frog(&p).0,
            sunlover(&p, &FLAT_LIZARD, &LIZARD, LIKES_LIZARD, season).0
        );
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    const DAY: Place = Place {
        air: 20.0,
        sun: 700.0,
        sky: 90.0,
        high: 35.0,
        wind: 0.4,
        damp: 0.6,
        ground: 28.0,
        water: 16.0,
        shore: 50.0,
        cover: 0.5,
        stones: 0.4,
        season: 16.0,
    };
    #[test]
    fn at_rest_heat_in_is_heat_out() {
        for h in [LIZARD, FLAT_LIZARD, SNAKE, FROG] {
            let t = settles(&DAY, &h);
            assert!(balance(&DAY, &h, t).abs() < 0.5);
        }
    }
    #[test]
    fn in_an_even_dark_room_a_dry_body_takes_the_room() {
        let p = Place { sun: 0.0, sky: 0.0, air: 25.0, ground: 25.0, damp: 1.4, ..DAY };
        assert!((settles(&p, &LIZARD) - 25.0).abs() < 0.2);
    }
    #[test]
    fn lying_flat_warms_and_wet_skin_cools() {
        assert!(settles(&DAY, &FLAT_LIZARD) > settles(&DAY, &LIZARD) + 0.5);
        let dry = Hide { wet: 0.0, ..FROG };
        assert!(settles(&DAY, &FROG) < settles(&DAY, &dry) - 5.0);
        assert!(settles(&shade(&DAY), &FROG) < DAY.air);
    }
    #[test]
    fn the_day_has_its_order() {
        let cold = sunlover(&DAY, &FLAT_LIZARD, &LIZARD, LIKES_LIZARD, 15.0).0;
        let warm = sunlover(&DAY, &FLAT_LIZARD, &LIZARD, LIKES_LIZARD, 34.0).0;
        assert_eq!((cold, warm), (Doing::BaskFlat, Doing::Hunt));
        let hot = Place { air: 34.0, sun: 950.0, ground: 58.0, high: 65.0, ..DAY };
        assert!(matches!(sunlover(&hot, &FLAT_LIZARD, &LIZARD, LIKES_LIZARD, 36.0).0, Doing::Shade | Doing::Hidden));
        assert_eq!(sunlover(&Place { season: 2.0, ..DAY }, &FLAT_LIZARD, &LIZARD, LIKES_LIZARD, 5.0).0, Doing::Winter);
    }
    #[test]
    fn water_starts_the_frogs_not_the_date() {
        let p = Place { season: 6.0, water: 4.0, shore: 5.0, sun: 100.0, air: 8.0, ..DAY };
        assert_ne!(frog(&p).0, Doing::Call);
        assert_eq!(frog(&Place { water: 6.0, ..p }).0, Doing::Call);
    }
    #[test]
    fn a_missing_need_bars_a_kind() {
        assert_eq!(suits("lizard", &Place { stones: 0.0, ..DAY }, 20.0), 0.0);
        assert_eq!(suits("frog", &Place { shore: 2000.0, ..DAY }, 16.0), 0.0);
        assert!(suits("snake", &DAY, 19.0) > 0.5);
    }
}
