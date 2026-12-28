use crate::{
    life::{self, Clim, Cover},
    almagest_math::*,
    rock::Rock,
    shape::Shape,
};
#[derive(Clone, Copy, Debug)]
pub struct Site {
    pub clim: Clim,
    pub lat: f32,
    pub wind: [f32; 2],
    pub fog: [f32; 3],
    pub month: f32,
    pub graze: f32,
    pub spark: f32,
    pub sea: f32,
    pub world: World,
    pub pool: u32,
}
/// source: kinds.tsv (Earth sun and gravity)
#[derive(Clone, Copy, Debug)]
pub struct World {
    pub star: f32,
    pub g: f32,
    pub air: f32,
    pub water: bool,
    pub life: bool,
    pub imagined: bool,
}
impl World {
    pub const EARTH: World = World { star: 5772.0, g: 1.0, air: 1.0, water: true, life: true, imagined: false };
    pub fn known(&self) -> bool {
        self.water && (5000.0..=6600.0).contains(&self.star) && (0.75..=1.3).contains(&self.g) && (0.6..=1.8).contains(&self.air)
    }
    pub fn grows(&self) -> bool {
        self.life && (self.known() || self.imagined)
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Spot {
    pub h: f32,
    pub gx: f32,
    pub gy: f32,
    pub sky: f32,
    pub sun: f32,
    pub cold: f32,
    pub area: f32,
    pub pond: f32,
    pub brim: f32,
    pub lee: f32,
    pub fill: f32,
    pub rock: Rock,
    pub age: f32,
    pub seep: f32,
    pub spray: f32,
    pub near: f32,
    pub below: f32,
    pub roof: f32,
    pub crack: f32,
    pub loose: f32,
    pub shore: f32,
    pub rough: f32,
    pub hid: f32,
    pub n: [f32; 4],
    pub lost: [f32; 4],
    pub fed: f32,
    pub burnt: f32,
    pub fall: f32,
}
impl Spot {
    pub const FLAT: Spot = Spot {
        h: 0.0,
        gx: 0.0,
        gy: 0.0,
        sky: 1.0,
        sun: 1.0,
        cold: 0.0,
        area: 30.0,
        pond: 0.0,
        brim: 1000.0,
        lee: 0.0,
        fill: 0.0,
        rock: Rock {
            ph: 5.6,
            lime: 0.0,
            metal: 0.0,
            gyps: 0.0,
            salt: 0.0,
            food: 0.5,
            sinks: 0.2,
            soil: 1.0,
            refl: [0.25, 0.22, 0.18],
        },
        age: 2e4,
        seep: 0.0,
        spray: 0.0,
        near: 0.0,
        below: 0.0,
        roof: 1.0,
        crack: 0.0,
        loose: 1.0,
        shore: 1e5,
        rough: 0.0,
        hid: 0.0,
        n: [0.0; 4],
        lost: [0.0; 4],
        fed: 0.0,
        burnt: -1.0,
        fall: -1.0,
    };
    pub fn read(s: &Shape, x: f64, y: f64) -> Spot {
        let (gx, gy) = s.slope(x, y);
        Spot {
            h: s.h.at(x, y),
            gx,
            gy,
            sky: s.sky.at(x, y),
            sun: s.sun.at(x, y),
            cold: s.cold.at(x, y),
            area: s.area.at(x, y),
            pond: s.pond.at(x, y),
            brim: s.brim.at(x, y),
            lee: s.lee.at(x, y),
            fill: s.fill.at(x, y),
            fall: s.fall.at(x, y),
            ..Spot::FLAT
        }
    }
}
/// source: Ellenberg indicator scale
#[derive(Clone, Copy, Debug, Default)]
pub struct Place {
    pub t: f32,
    pub cold: f32,
    pub hot: f32,
    pub season: f32,
    pub days: f32,
    pub light: f32,
    pub beam: f32,
    pub f: f32,
    pub pond: f32,
    pub hum: f32,
    pub r: f32,
    pub ph: f32,
    pub n: f32,
    pub s: f32,
    pub metal: f32,
    pub gyps: f32,
    pub soil: f32,
    pub wind: f32,
    pub snow: f32,
    pub fire: f32,
    pub graze: f32,
    pub spray: f32,
    pub seep: f32,
    pub heat: f32,
    pub age: f32,
    pub stage: f32,
    pub rock: f32,
    pub lime: f32,
    pub peat: f32,
    pub npp: f32,
    pub dry: f32,
    pub arid: f32,
    pub slope: f32,
    pub shore: f32,
    pub loose: f32,
    pub refl: [f32; 3],
}
#[inline]
fn sat(x: f32) -> f32 {
    x.clamp(0.0, 1.0)
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Back {
    pub shade: f32,
    pub wood: f32,
    pub needle: f32,
    pub nurse: f32,
    pub sponge: f32,
}
pub fn place(site: &Site, s: &Spot, b: &Back) -> (Place, Cover) {
    let mut c = site.clim;
    let mut o = Place::default();
    let sl = (s.gx * s.gx + s.gy * s.gy).sqrt();
    let wsum = |a: &[f32; 12]| a.iter().sum::<f32>();
    let alt = s.h + site.sea;
    let gust = c.gust;
    let expo = (1.0 - 1.6 * s.lee).clamp(0.12, 1.6);
    o.wind = gust * expo * (1.0 - 0.55 * b.nurse.max(b.wood));
    // source: ESTIMATE, fog net catch 0.2-4.9 l/m2/day
    let fog =
        site.fog[2] * smooth(site.fog[0] - 60.0, site.fog[0] + 60.0, alt) * smooth(site.fog[1] + 60.0, site.fog[1] - 60.0, alt);
    let into = (s.gx * site.wind[0] + s.gy * site.wind[1]).clamp(-0.4, 0.8);
    let catch = fog * (0.45 + 0.75 * into).max(0.05) * expo.min(1.2) * (0.30 + 0.70 * b.wood);
    for i in 0..12 {
        c.t[i] += -0.35 * s.cold;
        c.p[i] += 80.0 * catch;
        c.e[i] *= (1.0 - 0.55 * fog) * (1.0 - 0.30 * smooth(0.0, 0.8, b.wood)) * mix(0.35, 1.0, s.roof);
    }
    let turned = ((1.0 - s.sun) / 0.45).clamp(-1.3, 2.0);
    let sl0 = sl.max(0.02);
    let shade = turned * (1.0 + sl0 * sl0).sqrt() / sl0;
    // source: TOPMODEL, ESTIMATE carrying power 2600 m2/yr
    let extra: f32 = (0..12).map(|i| crate::temperature::above(c.p[i] - c.e[i], 0.25 * c.e[i].min(1.6 * c.p[i]))).sum::<f32>() * 1e-3;
    let holds = 1.0 - 0.985 * s.rock.sinks * (1.0 - s.loose * 0.6);
    let fall = if s.fall < 0.0 { sl } else { s.fall };
    let over = extra * s.area / (2600.0 * (fall.max(0.3 * sl) + 0.03)) * holds * holds;
    let fed0 = sat(0.95 * over / (over + 0.55));
    let arid = smooth(0.55, 0.12, wsum(&c.p) / wsum(&c.e).max(20.0));
    let cool = smooth(17.0, 9.0, wsum(&c.t) / 12.0 - c.lapse * (alt - c.h0) - 273.15);
    let deep = {
        let d = (-s.brim).max(0.0);
        (d - 0.0007
            * s.age.min(1.2e4)
            * cool
            * smooth(0.4, 1.2, wsum(&c.p) / wsum(&c.e).max(20.0))
            * s.loose
            * smooth(2.5, 0.8, d))
        .max(0.0)
    }; // source: ESTIMATE, peat growth 0.5-1 mm/yr
    let still = smooth(0.0, 0.08, deep) * holds;
    let held = smooth(0.35, 1.3, wsum(&c.p) / wsum(&c.e).max(20.0))
        .max(0.9 * smooth(0.04, 0.25, extra))
        .max(0.95 * (1.0 - s.loose) * smooth(50.0, 140.0, c.p.iter().fold(0.0f32, |a, b| a.max(*b))));
    let pan = if s.brim < 900.0 {
        exp(-s.brim.max(0.0) / 0.45) * arid * holds * s.loose * smooth(0.04, 0.30, s.pond.max(s.pond + s.brim))
    } else {
        0.0
    };
    let lake = still * held;
    let run = (s.crack.min(1.0) * 0.30 + 0.35 * s.fill.max(0.0) * (1.0 - s.loose)) * (1.0 - 0.7 * s.rock.sinks);
    let fed = s.fed.max(fed0).max(0.92 * s.seep).max(0.75 * s.spray).max(run * sat(wsum(&c.p) / 400.0)).max(lake);
    let bog = (smooth(0.62, 0.95, fed) * smooth(0.10, 0.012, fall)).max(lake) * holds;
    let mut q = life::Place {
        h: alt,
        slope: sl0,
        shade,
        fed,
        bog,
        shore: s.shore,
        salt: 0.0,
        n: s.n,
        lost: s.lost,
        rough: s.rough,
        hid: s.hid,
        month: site.month,
        burnt: s.burnt,
        graze: site.graze,
        spark: site.spark,
        life: site.world.life,
    };
    q.n[2] = 6.25;
    let probe = life::cover(&c, &q);
    let base = (probe.soil - 1.0).max(0.0) + 0.16 * s.n[2];
    let speed = (probe.npp / 1300.0).clamp(0.12, 1.7);
    let grown = 1.0 - exp(-s.age * speed / mix(2600.0, 260.0, s.loose));
    let rockf = mix(s.rock.soil, 1.0, 0.6 * s.loose); // source: Heimsath et al. 1997 (77 m/Myr max soil production)
    let made = 77e-6 * 1.6 * speed * s.rock.soil * (1.0 - 0.75 * s.rock.lime) * {
        let hold = s.loose.max(smooth(0.0, 0.35, s.fill)).max(smooth(0.02, 0.2, s.crack));
        mix(s.age.min(1500.0) * 0.04, s.age, hold)
    };
    let base = {
        let b = (base * rockf).max(1e-4);
        mix(b * (1.0 - exp(-made / b)), b * grown, s.loose)
    };
    let still_air = smooth(0.0, 0.5, b.nurse);
    let caught = (0.30 * s.fill.max(0.0) + 0.22 * smooth(0.02, 0.5, s.crack)) * (1.0 - exp(-s.age / 60.0));
    let depth = (base * (1.0 + 0.7 * s.fill.min(0.0) * (1.0 - s.loose)) + caught + 0.05 * still_air * grown).clamp(0.0, 5.0)
        * smooth(2.2, 0.9, sl * (1.0 - 0.75 * smooth(0.05, 0.4, s.crack)))
        * smooth(75.0, 40.0, s.below);
    q.n[2] = (depth - (probe.soil - 1.0).max(0.0)) / 0.16;
    let dregs = pan * (0.86 + 0.24 * smooth(0.0, 0.25, deep));
    let brine = arid * s.rock.salt * 0.55;
    let sea = 0.42 * exp(-s.shore / 60.0);
    o.s = 9.0 * dregs.max(brine).max(sea).min(1.08);
    q.salt = (o.s / 9.0 - 0.25).max(0.0) * 1.33;
    let mut v = life::cover(&c, &q);
    let drift = (1.0 + 2.2 * s.lee.clamp(-0.4, 1.0) + 0.8 * s.fill).clamp(0.05, 4.0) * smooth(1.6, 0.9, sl);
    let dt = -c.lapse * (alt - c.h0) - 1.4 * turned.max(0.0);
    let (mut pack, mut flat, mut lies) = (0.0f32, 0.0f32, (0.0f32, 0.0f32));
    let mut months = 0.0;
    for k in 0..24 {
        let i = k % 12;
        let t = c.t[i] + dt - 273.15;
        let f = 1.0 / (1.0 + exp((1.3 * (t - 1.0)).clamp(-20.0, 20.0)));
        pack += c.p[i] * f * drift;
        let melt =
            4.5 * 30.4 * (0.6 * ln(1.0 + exp((t / 1.6).clamp(-20.0, 20.0))) * 1.6) * mix(0.75, 1.25, (s.sun * 0.6).min(1.0));
        pack = (pack - melt).max(0.0).min(9000.0);
        if k >= 12 {
            months += smooth(4.0, 60.0, pack)
        }
        flat = (flat + c.p[i] * f - melt).max(0.0).min(9000.0);
        if k >= 12 {
            let w = (1.0 - (site.month - i as f32 - 0.5).rem_euclid(12.0).min((i as f32 + 0.5 - site.month).rem_euclid(12.0)))
                .max(0.0);
            lies.0 += w * pack;
            lies.1 += w * flat
        }
    }
    o.snow = months;
    let white = |w: f32| w / (w + 23.0);
    v.snow = sat(v.snow + (white(lies.0) - white(lies.1)) * smooth(1.6, 0.9, sl));
    let tm = wsum(&c.t) / 12.0 + dt - 273.15;
    o.t = tm;
    o.cold = c.t.iter().fold(999.0f32, |a, b| a.min(*b)) + dt - 273.15 - 0.45 * s.cold;
    o.hot = c.t.iter().fold(-999.0f32, |a, b| a.max(*b)) + dt - 273.15
        + 9.0 * (s.sun - 0.6).max(0.0) * (1.0 - s.rock.refl[1]) * (1.0 - 0.7 * b.shade);
    o.season = v.season;
    o.days = v.days;
    o.beam = sat(s.sun * s.roof);
    o.light =
        (0.76 * ((s.sun - 0.24 * s.sky) / 0.76).max(0.0) * smooth(0.12, 0.6, s.roof) + 0.24 * s.sky * s.roof).clamp(0.0, 1.35);
    // source: De Frenne et al., woodland understorey up to 4 K cooler
    let dampg = sat((fed + 0.6 * lake).max(s.near).max(0.55 * sat(probe.met - 0.25)));
    let shut = pow(1.0 - s.sky * mix(0.35, 1.0, s.roof), 1.15) * (0.25 + 0.75 * dampg);
    let base_h = sat(c.hum);
    o.hum = 1.0
        - (1.0 - base_h)
            * (1.0 - 0.85 * shut)
            * (1.0 - 0.45 * b.wood * sat(probe.met))
            * (1.0 - 0.9 * s.spray)
            * (1.0 - 0.85 * fog)
            * (1.0 - 0.35 * s.seep);
    let ai = (wsum(&c.p) / wsum(&c.e).max(20.0) + fed).min(4.0);
    let thin = 1.0 - 0.45 * smooth(0.25, 0.03, v.soil) * (1.0 - fed.max(0.7 * o.hum * smooth(0.6, 0.9, o.hum)));
    let w = (0.10
        + 0.29 * pow(sat(v.met), 1.25) * thin
        + 0.17 * sat((ai - 0.75) / 1.6) * thin
        + 0.22 * smooth(0.45, 0.95, fed)
        + 0.05 * smooth(0.72, 0.97, o.hum)
        + 0.03 * b.sponge)
        .min(0.80);
    o.pond = if lake > 0.5 { deep } else { 0.0 };
    o.f = (12.0 * mix(w, 0.84, 0.9 * bog) + if lake > 0.2 { (0.8 + 1.6 * smooth(0.0, 0.5, deep)) * lake } else { 0.0 })
        .clamp(0.6, 12.0);
    let wash = sat((wsum(&c.p) - 0.6 * wsum(&c.e)) / 1300.0) * grown;
    let peat = bog
        * smooth(17.0, 9.0, tm)
        * smooth(0.0, 0.5, held)
        * (1.0 - s.rock.lime * 0.6)
        * (1.0 - 0.8 * lake * smooth(0.3, 1.0, deep));
    let mut ph = s.rock.ph - 0.9 * wash * (1.0 - 0.9 * s.rock.lime) - 1.4 * wash * s.rock.lime * smooth(0.25, 0.9, v.soil)
        + 1.1 * arid * (1.0 - s.rock.metal) * (1.0 - smooth(7.0, 8.0, s.rock.ph));
    ph -= 0.55 * b.needle * b.wood + 0.15 * b.wood;
    o.lime = s.rock.lime * (0.35 + 0.65 * s.seep);
    ph = mix(ph, 8.1, 0.9 * s.seep * s.rock.lime);
    ph = mix(ph, 3.7, (1.2 * peat).min(0.97));
    ph = mix(ph, 8.3, sat(dregs));
    o.ph = ph.clamp(3.3, 9.2);
    o.r = (1.0 + 8.0 * (o.ph - 3.3) / 4.8).clamp(0.6, 9.6);
    let old = smooth(3e4, 1e6, s.age) * wash;
    let fresh = 0.22 + 0.78 * (1.0 - exp(-s.age * speed / 180.0));
    let mut food = (0.75 * s.rock.food
        + 0.24 * sat(v.humus.max(0.4 * grown))
        + 0.18 * fed * (1.0 - s.rock.metal) * s.loose * (1.0 - peat)
        + 0.10 * s.fill.max(0.0))
        * fresh
        * (1.0 - 0.45 * old)
        * mix(0.55, 1.0, sat(v.npp / 900.0))
        * (1.0 - 0.88 * peat)
        * (1.0 - 0.35 * b.needle * b.wood);
    food = food.max(0.30 * s.near * s.loose);
    o.n = (1.0 + 9.5 * food).clamp(1.0, 9.0);
    o.peat = peat;
    o.metal = s.rock.metal;
    o.gyps = s.rock.gyps * mix(0.35, 1.0, arid);
    o.soil = v.soil;
    o.fire = v.fire;
    o.graze = site.graze;
    o.spray = s.spray;
    o.seep = s.seep;
    o.heat = if s.below > 1.0 { tm + s.below } else { 0.0 };
    o.age = s.age;
    o.stage = 1.0 - exp(-s.age * speed / mix(420.0, 200.0, s.loose));
    o.rock = smooth(0.30, 0.02, v.soil) * (1.0 - s.loose * 0.6);
    o.npp = v.npp;
    o.dry = v.dry;
    o.arid = arid;
    o.slope = sl;
    o.shore = s.shore;
    o.loose = s.loose;
    o.refl = s.rock.refl;
    (o, v)
}
/// source: Ellenberg light scale, ESTIMATE
#[inline]
pub fn light_figure(l: f32) -> f32 {
    (9.0 + 4.0 * ln(l.max(1e-4)) / 2.302_585).clamp(-3.0, 9.0)
}
