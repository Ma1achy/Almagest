use crate::{life::Clim, almagest_math::*, terrain_noise::*, place::*, rock::Rock};
pub struct Level {
    pub n: usize,
    pub dx: f32,
}
pub trait Land: Sync {
    fn site(&self) -> Site;
    fn h(&self, x: f64, y: f64, fp: f64) -> f64;
    fn fill(&self, _s: &mut Spot, _x: f64, _y: f64, _fp: f32) {}
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 320, dx: 8.0 }, Level { n: 384, dx: 0.8 }, Level { n: 448, dx: 0.1 }]
    }
    fn view(&self) -> [f64; 8] {
        [0.0, 0.0, 1.6, 90.0, -4.0, 58.0, 200.0, 42.0]
    }
    fn seed(&self) -> u32 {
        41
    }
    fn ceiling(&self, _x: f64, _y: f64) -> Option<f64> {
        None
    }
    fn spring(&self) -> Option<[f64; 4]> {
        None
    }
}
pub fn clim(t: f32, sw: f32, p: f32, e: f32, hum: f32, one: f32, peak: f32, gust: f32) -> Clim {
    let mut c = Clim { t: [0.0; 12], p: [0.0; 12], e: [0.0; 12], hum, gust, h0: 0.0, lapse: 0.0065, ice: 0.0 };
    for i in 0..12 {
        let a = (i as f64 + 0.5) / 12.0 * std::f64::consts::TAU;
        c.t[i] = 273.15 + t + sw * sin(a) as f32;
        c.p[i] = p / 12.0 * (1.0 + one * cos(a - peak as f64 / 12.0 * std::f64::consts::TAU) as f32);
        c.e[i] = e / 12.0 * (1.0 + (0.75f32).min(sw / 14.0) * sin(a) as f32).max(0.05)
    }
    c
}
fn at(clim: Clim, lat: f32) -> Site {
    Site {
        clim,
        lat,
        wind: [0.94, 0.34],
        fog: [0.0; 3],
        month: 3.6,
        graze: 0.4,
        spark: 1.0,
        sea: 0.0,
        world: World::EARTH,
        pool: 0,
    }
}
fn f(x: f64, y: f64, long: f64, short: f64, fp: f64, h: f64, s: u32) -> f64 {
    fbm([x, y, 0.37 * long], long, short, fp, h, s).0 as f64
}
fn sm(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn joints(x: f64, y: f64, a: f64, b: f64, s: u32) -> (f64, u32) {
    let (u, v) = (
        0.94 * x + 0.34 * y + 0.35 * f(x, y, 9.0, 1.0, 0.1, 0.6, s + 1),
        -0.28 * x + 0.96 * y + 0.35 * f(x, y, 7.0, 1.0, 0.1, 0.6, s + 2),
    );
    let (d1, d2, id) = worley([u / a, v / b, 0.5], s);
    (((d2 - d1) as f64) * 0.5 * a.min(b), id)
}
fn beds(z: f64, x: f64, y: f64, t: f64, fp: f64, s: u32) -> f64 {
    let see = sm(0.9, 0.3, fp);
    let q = z / t + 0.55 * f(x, y, 38.0, 3.0, fp, 0.7, s) + 0.10 * f(x, y, 2.2, 0.3, fp, 0.6, s + 1);
    let i = q.floor();
    let u = (hash(i as i32, 5, 1, s) & 255) as f64 / 255.0;
    let a = 0.30 + 0.45 * u;
    let g = q - i;
    z + see * t * (i + sm(a, 1.0, g) * 1.0 - q) * 0.93
}
pub struct Pavement;
impl Land for Pavement {
    fn site(&self) -> Site {
        Site { graze: 0.7, ..at(clim(8.8, 5.6, 1450.0, 560.0, 0.80, 0.2, 9.0, 0.6), 54.0) }
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let base = 0.035 * y + 1.6 * f(x, y, 140.0, 8.0, fp, 0.8, 3);
        let step = {
            let q = base / 1.5 + 0.2 * f(x, y, 30.0, 2.0, fp, 0.6, 4);
            let i = q.floor();
            1.5 * (i + sm(0.80, 0.97, q - i))
        };
        let (d, id) = joints(x, y, 2.3, 1.25, 11);
        let u = (id >> 8 & 255) as f64 / 255.0;
        let wide = 0.05 + 0.11 * (id >> 16 & 255) as f64 / 255.0 + 0.05 * f(x, y, 3.0, 0.5, fp, 0.6, 7).max(-0.5);
        let runnel = 0.03 * f(x * 2.2, y, 1.1, 0.12, fp, 0.5, 9);
        let see = sm(0.6, 0.15, fp);
        step + 0.05 * (u - 0.5) + runnel - see * (0.55 + 0.9 * u) * sm(wide + 0.045, wide * 0.55, d)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, fp: f32) {
        s.rock = Rock::named("limestone");
        s.age = 12500.0;
        s.loose = 0.0;
        let d = self.h(x, y, 0.8).max(0.5 * (self.h(x + 0.5, y, 0.05) + self.h(x - 0.5, y, 0.05))) - self.h(x, y, 0.05);
        s.crack = if fp < 0.6 { smooth(0.12, 0.5, d as f32) * d as f32 } else { 0.0 };
        s.gx *= 1.0 - 0.9 * smooth(0.1, 0.4, s.crack);
        s.gy *= 1.0 - 0.9 * smooth(0.1, 0.4, s.crack);
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -6.0, 1.5, 78.0, -16.0, 60.0, 150.0, 40.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 320, dx: 8.0 }, Level { n: 384, dx: 0.8 }, Level { n: 576, dx: 0.045 }]
    }
}
pub struct Rocks;
impl Rocks {
    pub const W: f64 = 90.0;
    fn mixed(&self, x: f64, y: f64) -> Rock {
        let q = x + 9.0 * f(x, y, 60.0, 3.0, 0.5, 0.7, 21);
        let r = ["granite", "limestone", "serpentine", "basalt"].map(Rock::named);
        let t = |a: f64| sm(a - 4.0, a + 4.0, q) as f32;
        let w = Self::W;
        let a = Rock::mix(&r[0], &r[1], t(-w));
        let b = Rock::mix(&a, &r[2], t(0.0));
        Rock::mix(&b, &r[3], t(w))
    }
}
impl Land for Rocks {
    fn site(&self) -> Site {
        at(clim(11.0, 7.5, 760.0, 720.0, 0.72, 0.25, 9.0, 0.5), 44.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        0.36 * y + 9.0 * f(x, y, 420.0, 12.0, fp, 0.9, 5) + 0.5 * f(x, y, 12.0, 0.3, fp, 0.8, 6)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        s.rock = self.mixed(x, y);
        s.age = 15000.0;
        s.loose = 0.25;
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -260.0, 26.0, 90.0, 3.0, 62.0, 215.0, 40.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 320, dx: 8.0 }, Level { n: 512, dx: 1.2 }, Level { n: 320, dx: 0.15 }]
    }
}
pub struct Pan;
impl Land for Pan {
    fn site(&self) -> Site {
        at(clim(17.0, 10.0, 210.0, 1700.0, 0.35, 0.3, 9.0, 0.55), 36.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let (u, v) = (x / 1.25, y - 150.0);
        let r = (u * u + v * v).sqrt() + 34.0 * f(x, y, 220.0, 12.0, fp, 0.8, 5);
        let bowl = 0.9 * sm(60.0, 190.0, r) + 0.035 * (r - 190.0).max(0.0);
        let far = 520.0 * sm(900.0, 3600.0, r) * (0.6 + 0.8 * f(x, y, 1500.0, 20.0, fp, 0.95, 6)).max(0.0);
        bowl + far + 0.10 * f(x, y, 9.0, 0.3, fp, 0.7, 7) * sm(70.0, 200.0, r) + 0.012 * f(x, y, 2.0, 0.2, fp, 0.7, 8)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        let silt = Rock::named("silt");
        let r = (x * x + y * y).sqrt();
        s.rock = Rock::mix(&silt, &Rock::named("granite"), sm(500.0, 1100.0, r) as f32);
        s.age = 9000.0;
        s.loose = 1.0 - sm(900.0, 1500.0, r) as f32;
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -12.0, 17.0, 90.0, -13.0, 62.0, 205.0, 32.0]
    }
}
pub struct Seep {
    pub wet: bool,
}
impl Seep {
    fn floor(x: f64) -> f64 {
        7.0 * sin(x / 41.0) + 3.0 * sin(x / 17.0 + 1.0)
    }
}
impl Land for Seep {
    fn site(&self) -> Site {
        if self.wet {
            at(clim(9.5, 7.0, 1150.0, 640.0, 0.78, 0.15, 9.0, 0.45), 47.0)
        } else {
            at(clim(14.0, 10.5, 270.0, 1450.0, 0.38, 0.35, 5.0, 0.45), 37.0)
        }
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let d = (y - Self::floor(x)).abs() + 2.6 * f(x, y, 24.0, 1.2, fp, 0.65, 12);
        let z = 34.0
            * (0.27 * sm(4.2, 8.6, d)
                + 0.07 * sm(8.6, 11.0, d)
                + 0.46 * sm(10.6, 17.5, d)
                + 0.08 * sm(17.0, 22.0, d)
                + 0.12 * sm(21.5, 25.0, d))
            + 0.10 * (d - 25.0).max(0.0);
        beds(z, x, y, 1.45, fp, 14) + 0.10 * f(x, y, 1.3, 0.08, fp, 0.85, 15) - 0.006 * x
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        let z = s.h as f64 + 0.006 * x;
        s.rock = Rock::mix(&Rock::named("slate"), &Rock::named("sandstone"), sm(7.0, 8.2, z) as f32);
        s.rock.lime = s.rock.lime.max(0.35);
        s.rock.ph = s.rock.ph.max(6.4);
        s.age = 4000.0;
        s.loose = (sm(2.2, 0.3, z) * 0.9) as f32;
        s.rock.refl = s.rock.refl.map(|c| {
            c * (1.0 + 0.16 * noise([0.3, 0.7, z / 0.9 + 0.3 * f(x, y, 30.0, 4.0, 0.2, 0.7, 14)], 18))
                * (1.0 + 0.10 * noise([x / 14.0, y / 14.0, z / 0.23], 19))
        });
        let line = 8.2 + 0.5 * f(x, y, 25.0, 2.0, 0.1, 0.7, 16);
        let feed = (0.55 + 1.1 * f(x, 3.0, 23.0, 2.0, 0.1, 0.8, 17)).clamp(0.0, 1.0);
        s.seep = (feed
            * sm(line + 0.5, line, z)
            * sm(line - 5.5, line - 0.8, z)
            * sm(0.25, 0.8, (s.gx * s.gx + s.gy * s.gy).sqrt() as f64)) as f32;
        let d = (y - Self::floor(x)).abs();
        s.near = sm(16.0, 3.0, d) as f32;
        if d < 3.6 {
            s.fed = sm(3.6, 2.2, d) as f32
        }
    }
    fn view(&self) -> [f64; 8] {
        if self.wet {
            [-34.0, -7.4, 19.0, 8.0, -10.0, 78.0, 235.0, 56.0]
        } else {
            [2.0, 0.6, 1.7, 62.0, 22.0, 66.0, 262.0, 50.0]
        }
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 320, dx: 4.0 }, Level { n: 448, dx: 0.5 }, Level { n: 512, dx: 0.09 }]
    }
}
pub struct Sink;
impl Land for Sink {
    fn site(&self) -> Site {
        at(clim(23.5, 4.0, 980.0, 1500.0, 0.66, 0.85, 4.0, 0.45), 17.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let r = (x * x + (y * 1.12).powi(2)).sqrt() + 7.0 * f(x, y, 60.0, 2.5, fp, 0.7, 31);
        let wall = 58.0 * sm(42.0, 54.0, r);
        let floor = 9.0 * (r / 43.0).min(1.0).powi(2) + 1.3 * f(x, y, 14.0, 0.8, fp, 0.75, 32);
        (if wall > 0.3 && wall < 57.5 { beds(floor + wall, x, y, 2.3, fp, 35) } else { floor + wall })
            + 5.0 * f(x, y, 300.0, 6.0, fp, 0.8, 33) * sm(40.0, 90.0, r)
            + 0.35 * f(x, y, 5.0, 0.2, fp, 0.8, 34)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        s.rock = Rock::named("limestone");
        let r = (x * x + (y * 1.12).powi(2)).sqrt();
        let fl = sm(43.0, 36.0, r) as f32;
        let top = sm(52.0, 58.0, r) as f32;
        s.age = mix(9000.0, 3e5, top);
        s.loose = (0.9 * fl).max(0.28 * top);
        s.near = sm(46.0, 20.0, r) as f32;
        s.fed = 0.42 * sm(46.0, 26.0, r) as f32;
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -57.0, 9.0, 90.0, -31.0, 72.0, 215.0, 62.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 320, dx: 6.0 }, Level { n: 448, dx: 0.6 }, Level { n: 384, dx: 0.12 }]
    }
}
pub struct FogCoast;
impl Land for FogCoast {
    fn site(&self) -> Site {
        Site { fog: [520.0, 860.0, 0.62], wind: [0.0, 1.0], ..at(clim(18.0, 2.6, 6.0, 1150.0, 0.66, 0.4, 9.0, 0.6), -21.0) }
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let r = 0.42 * (y + 1500.0) + 150.0 * f(x, y, 1500.0, 14.0, fp, 0.95, 41);
        (r.max(4.0) * sm(3600.0, 700.0, r)).max(3.0) + 1.0 * f(x, y, 9.0, 0.3, fp, 0.8, 42)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        let _ = (x, y);
        s.rock = Rock::named("granite");
        s.age = 60000.0;
        s.loose = 0.55;
        s.shore = 1500.0;
    }
    fn view(&self) -> [f64; 8] {
        [0.0, 0.0, 3.0, 62.0, 13.0, 62.0, 140.0, 48.0]
    }
}
pub struct Dome;
impl Land for Dome {
    fn site(&self) -> Site {
        at(clim(25.0, 2.6, 1050.0, 1650.0, 0.66, 0.9, 4.0, 0.5), 8.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let r = ((x / 1.3).powi(2) + (y - 20.0).powi(2)).sqrt() + 10.0 * f(x, y, 120.0, 10.0, fp, 0.7, 51);
        let dome = 62.0 * (1.0 - (r / 135.0).powi(2)).max(0.0).powf(0.75);
        let mut pit = 0.0;
        let (d1, _, id) = worley([x / 7.5, y / 7.5, 0.5], 55);
        if id & 3 != 0 {
            let q = 0.13 + 0.17 * (id >> 8 & 255) as f64 / 255.0;
            pit = -0.34 * sm(q, q * 0.62, d1 as f64 + 0.05 * f(x, y, 1.6, 0.2, fp, 0.7, 56))
        }
        dome + pit * sm(1.5, 0.4, fp) * sm(130.0, 90.0, r)
            + 2.0 * f(x, y, 500.0, 10.0, fp, 0.8, 52)
            + 0.05 * f(x, y, 2.0, 0.1, fp, 0.8, 53)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, fp: f32) {
        s.rock = Rock::named("granite");
        let r = ((x / 1.3).powi(2) + (y - 20.0).powi(2)).sqrt() + 10.0 * f(x, y, 120.0, 10.0, 0.5, 0.7, 51);
        let on = sm(140.0, 128.0, r) as f32;
        s.age = mix(5e5, 7000.0, on);
        s.loose = 1.0 - on;
        if on > 0.5 {
            s.rock.sinks = 0.0;
            if fp < 1.0 {
                s.crack = 0.6 * s.pond.min(0.3)
            }
        }
    }
    fn view(&self) -> [f64; 8] {
        [4.0, -4.0, 1.5, 68.0, -13.0, 62.0, 205.0, 38.0]
    }
}
pub struct Springs;
impl Land for Springs {
    fn site(&self) -> Site {
        at(clim(1.5, 11.0, 560.0, 560.0, 0.62, 0.1, 3.0, 0.5), 44.5)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let r = (x * x + y * y).sqrt() + 1.4 * f(x, y, 9.0, 0.8, fp, 0.7, 61);
        let rim = 0.06 * exp(-(((r - 7.0) / 0.7).powi(2) as f32)) as f64;
        2.3 * (exp(-((r / 30.0).powi(2) as f32)) as f64) + rim - 3.2 * sm(6.6, 1.0, r) - 0.012 * y
            + 0.006 * f(x, y, 1.3, 0.12, fp, 0.8, 62) * sm(6.8, 7.4, r)
            + 1.6 * f(x, y, 160.0, 8.0, fp, 0.8, 63) * sm(45.0, 110.0, r)
            + 60.0 * sm(300.0, 1600.0, r) * (1.0 + f(x, y, 700.0, 10.0, fp, 0.9, 64))
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        let r = (x * x + y * y).sqrt() + 5.0 * f(x, y, 30.0, 2.0, 0.2, 0.7, 65);
        let t = sm(26.0, 44.0, r) as f32;
        s.rock = Rock::mix(&Rock::named("sinter"), &Rock::named("till"), t);
        s.age = mix(300.0, 12000.0, t);
        s.loose = t;
    }
    fn spring(&self) -> Option<[f64; 4]> {
        Some([0.0, 0.0, 85.0, 0.017])
    }
    fn view(&self) -> [f64; 8] {
        [2.0, -21.0, 5.2, 93.0, -19.0, 64.0, 140.0, 46.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 320, dx: 6.0 }, Level { n: 448, dx: 0.25 }, Level { n: 448, dx: 0.10 }]
    }
}
pub struct Cave;
impl Cave {
    fn inside(x: f64, y: f64) -> f64 {
        let w = 6.5 + 1.0 * f(x, y, 7.0, 0.8, 0.1, 0.7, 72);
        (y - 3.0 + 0.8 * f(x, 1.0, 5.0, 0.5, 0.1, 0.7, 73)) * sm(w + 0.6, w - 0.6, x.abs())
    }
}
impl Land for Cave {
    fn site(&self) -> Site {
        at(clim(10.0, 6.5, 1300.0, 620.0, 0.80, 0.2, 9.0, 0.4), 46.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let w = 6.5 + 1.0 * f(x, y, 7.0, 0.8, 0.1, 0.7, 72);
        let side = 5.2 * sm(w - 0.9, w + 1.7, x.abs()) * sm(1.8, 4.0, y);
        side + 0.05 * y.min(3.0) - 0.05 * (y - 3.0).max(0.0)
            + 0.30 * f(x, y, 7.0, 0.2, fp, 0.8, 71)
            + 0.35 * sm(0.55, 0.9, f(x, y, 2.4, 0.6, fp, 0.5, 74))
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        s.rock = Rock::named("limestone");
        s.age = 8000.0;
        s.loose = 0.35;
        let d = Self::inside(x, y);
        let open = 4.2;
        s.sky = 0.5 * s.sky;
        s.sun *= 0.75;
        if d > 0.0 {
            let slit = (open / (d + 0.4)).atan() / 1.5708;
            let side = (6.0 / (d + 0.4)).atan() / 1.5708;
            s.roof = (0.9 * slit * side) as f32;
            s.sun *= sm(5.0, 1.0, d) as f32;
            s.near = 0.9;
            s.lee = 0.6;
            s.fed = 0.25
        } else {
            s.near = 0.6
        }
    }
    fn ceiling(&self, x: f64, y: f64) -> Option<f64> {
        let lip = 2.6 + 0.8 * f(x, 1.0, 5.0, 0.5, 0.1, 0.7, 73);
        if y < lip || y > 24.0 || x.abs() > 10.0 {
            return None;
        }
        let q = (x / 7.6).clamp(-1.0, 1.0);
        Some(
            1.2 + 3.2 * (1.0 - q * q).max(0.0).sqrt() * sm(26.0, 9.0, y)
                + 0.35 * f(x, y, 4.0, 0.15, 0.05, 0.7, 75)
                + 0.25 * f(x * 2.5, y, 9.0, 0.6, 0.05, 0.6, 76),
        )
    }
    fn view(&self) -> [f64; 8] {
        [1.2, 12.0, 1.6, 266.0, 1.0, 74.0, 300.0, 34.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 256, dx: 2.0 }, Level { n: 320, dx: 0.4 }, Level { n: 448, dx: 0.07 }]
    }
}
pub struct Pasture;
impl Land for Pasture {
    fn site(&self) -> Site {
        Site { graze: 0.9, spark: 0.1, ..at(clim(10.0, 7.0, 560.0, 720.0, 0.70, 0.1, 3.0, 0.5), 51.0) }
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        0.035 * y + 7.0 * f(x, y, 400.0, 20.0, fp, 0.9, 81) + 0.08 * f(x, y, 5.0, 0.3, fp, 0.8, 82)
    }
    fn fill(&self, s: &mut Spot, _x: f64, _y: f64, _fp: f32) {
        s.rock = Rock::named("till");
        s.age = 11000.0;
        s.burnt = -1.0
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -14.0, 5.5, 90.0, -17.0, 58.0, 160.0, 35.0]
    }
}
pub struct Line;
impl Land for Line {
    fn site(&self) -> Site {
        let mut s = at(clim(1.2, 8.2, 1250.0, 460.0, 0.74, 0.2, 9.0, 0.95), 46.5);
        s.wind = [1.0, 0.0];
        s
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        0.30 * y
            + 26.0 * f(x, y, 620.0, 14.0, fp, 0.9, 91)
            + 0.6 * f(x, y, 11.0, 0.3, fp, 0.85, 92)
            + 240.0 * sm(500.0, 1800.0, y) * (1.0 + 1.3 * f(x, y, 900.0, 10.0, fp, 0.95, 93)).max(0.0)
    }
    fn fill(&self, s: &mut Spot, _x: f64, _y: f64, _fp: f32) {
        s.rock = Rock::named("granite");
        s.age = 11000.0;
        s.loose = 0.35
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -150.0, 38.0, 88.0, -9.0, 58.0, 200.0, 33.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 384, dx: 10.0 }, Level { n: 512, dx: 1.0 }, Level { n: 384, dx: 0.12 }]
    }
}
pub struct Bog;
impl Land for Bog {
    fn site(&self) -> Site {
        at(clim(4.5, 9.0, 1050.0, 430.0, 0.82, 0.15, 5.0, 0.6), 57.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        0.0045 * y
            + 0.35 * f(x, y, 500.0, 40.0, fp, 0.9, 101)
            + 0.06 * f(x, y, 4.0, 0.3, fp, 0.7, 102)
            + 55.0 * sm(450.0, 1700.0, y.abs().max(x.abs())) * (1.0 + 1.1 * f(x, y, 800.0, 10.0, fp, 0.9, 103))
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        s.rock = Rock::named("till");
        s.rock.sinks = 0.0;
        s.rock.lime = 0.0;
        s.age = 10000.0;
        let e = sm(280.0, 460.0, x.abs().max(y.abs()));
        s.fed = (0.9 * (1.0 - e)) as f32;
        s.loose = 1.0
    }
    fn view(&self) -> [f64; 8] {
        [3.0, 2.0, 2.4, 78.0, -11.0, 60.0, 150.0, 26.0]
    }
}
pub struct Tufa;
impl Tufa {
    fn mid(y: f64) -> f64 {
        2.2 * sin(y / 9.0)
    }
}
impl Land for Tufa {
    fn site(&self) -> Site {
        at(clim(10.0, 7.0, 1000.0, 660.0, 0.78, 0.1, 9.0, 0.4), 47.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let z = 0.42 * y + 1.5 * f(x, y, 40.0, 2.0, fp, 0.8, 111);
        let d = (x - Self::mid(y)).abs();
        let q = z / 0.85 + 0.35 * f(x, y, 3.5, 0.4, fp, 0.7, 112);
        let i = q.floor();
        let step = 0.85 * (i + sm(0.62, 0.98, q - i)) - 0.10 * sm(0.0, 0.35, q - i) * sm(0.62, 0.4, q - i);
        let w = sm(7.5, 4.5, d + 1.5 * f(x, y, 9.0, 1.0, fp, 0.7, 113));
        z * (1.0 - w) + (step + 0.10) * w + 0.05 * f(x, y, 1.2, 0.1, fp, 0.8, 114) + 0.05 * d.min(30.0)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        s.rock = Rock::named("limestone");
        let d = (x - Self::mid(y)).abs() + 1.5 * f(x, y, 9.0, 1.0, 0.1, 0.7, 113);
        let w = sm(7.0, 4.0, d) as f32;
        s.seep = w * (0.75 + 0.35 * f(x, y, 2.0, 0.3, 0.1, 0.6, 115) as f32).clamp(0.2, 1.0);
        s.near = sm(16.0, 5.0, d) as f32;
        s.spray = 0.35 * w;
        s.age = mix(9000.0, 60.0, w);
        s.loose = 0.45 * (1.0 - w)
    }
    fn view(&self) -> [f64; 8] {
        [0.6, -9.0, 1.6, 90.0, 9.0, 62.0, 230.0, 52.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 256, dx: 4.0 }, Level { n: 384, dx: 0.5 }, Level { n: 448, dx: 0.08 }]
    }
}
pub struct Boulders;
impl Boulders {
    fn all(x: f64, y: f64) -> f64 {
        let mut best = 0.0f64;
        for (g, s) in [(4.6, 121u32), (2.1, 122), (0.9, 123)] {
            let (i, j) = ((x / g).floor() as i32, (y / g).floor() as i32);
            for b in -1..=1 {
                for a in -1..=1 {
                    let k = hash(i + a, j + b, 3, s);
                    let u = |q: u32| (k >> q & 255) as f64 / 255.0;
                    if u(0) > 0.45 {
                        continue;
                    }
                    let r = g * (0.20 + 0.26 * u(8));
                    let (cx, cy) = (((i + a) as f64 + 0.25 + 0.5 * u(16)) * g, ((j + b) as f64 + 0.25 + 0.5 * u(24)) * g);
                    let (dx, dy) = (x - cx, y - cy);
                    let w = u(4) * 3.1416;
                    let (p, q) = ((dx * cos(w) + dy * sin(w)) / r, (dy * cos(w) - dx * sin(w)) / (r * (0.68 + 0.3 * u(12))));
                    let e = (p.abs().powf(2.7) + q.abs().powf(2.7))
                        * (1.0 + 0.42 * f(x, y, r * 1.6, 0.05, 0.02, 0.8, s + 9)).max(0.45);
                    if e < 1.0 {
                        best = best.max(r * (0.75 + 0.35 * u(20)) * (1.0 - e).powf(0.36))
                    }
                }
            }
        }
        best
    }
}
impl Land for Boulders {
    fn site(&self) -> Site {
        at(clim(17.5, 10.0, 170.0, 1750.0, 0.36, 0.2, 9.0, 0.5), 35.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        0.02 * y
            + 0.3 * f(x, y, 60.0, 3.0, fp, 0.8, 124)
            + 0.03 * f(x, y, 0.8, 0.05, fp, 0.8, 125)
            + if fp < 0.5 { Self::all(x, y) } else { 0.0 }
            + 260.0 * sm(700.0, 2600.0, y) * (1.0 + 1.2 * f(x, y, 900.0, 8.0, fp, 0.95, 126)).max(0.0)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, fp: f32) {
        let b = if fp < 0.5 { sm(0.04, 0.12, Self::all(x, y)) } else { 0.0 } as f32;
        s.rock = Rock::named("granite");
        s.age = mix(12000.0, 45000.0, b);
        s.loose = 0.85 * (1.0 - b);
        if b > 0.5 {
            s.crack = 0.0
        }
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -7.0, 1.7, 90.0, -10.0, 58.0, 20.0, 36.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 320, dx: 8.0 }, Level { n: 384, dx: 0.8 }, Level { n: 512, dx: 0.06 }]
    }
}
pub struct Drifts;
impl Land for Drifts {
    fn site(&self) -> Site {
        let mut s = at(clim(-1.8, 8.0, 2100.0, 380.0, 0.74, 0.35, 9.0, 0.85), 46.0);
        s.month = 1.42;
        s.wind = [0.3, 0.954];
        s
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let r = 0.16 * y + 16.0 * f(x, y, 150.0, 6.0, fp, 0.85, 131) + 0.5 * f(x, y, 8.0, 0.2, fp, 0.85, 132);
        r + 300.0 * sm(300.0, 1500.0, y) * (1.0 + 1.3 * f(x, y, 800.0, 10.0, fp, 0.95, 133)).max(0.0)
    }
    fn fill(&self, s: &mut Spot, _x: f64, _y: f64, _fp: f32) {
        s.rock = Rock::named("slate");
        s.age = 9000.0;
        s.loose = 0.5
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -30.0, 4.0, 90.0, -5.0, 60.0, 210.0, 44.0]
    }
}
pub struct Flows;
impl Flows {
    pub fn age(x: f64, y: f64) -> f64 {
        let q = (x + 14.0 * f(x, y, 70.0, 2.0, 0.5, 0.75, 141) + 220.0) / 440.0;
        exp((0.0 + 9.3 * q.clamp(0.0, 1.0)) as f32) as f64
    }
}
impl Land for Flows {
    fn site(&self) -> Site {
        at(clim(19.0, 2.0, 2600.0, 1150.0, 0.83, 0.15, 9.0, 0.5), 19.5)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let worn = 1.0 - 0.8 * sm(5.0, 9.0, ln(Self::age(x, y) as f32) as f64);
        0.12 * y
            + 8.0 * f(x, y, 500.0, 14.0, fp, 0.9, 142)
            + worn * (0.9 * f(x, y, 9.0, 0.3, fp, 0.75, 143) + 0.35 * f(x, y, 1.7, 0.1, fp, 0.8, 144).abs())
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        s.rock = Rock::named("basalt");
        s.age = Self::age(x, y) as f32;
        s.loose = 0.45
    }
    fn view(&self) -> [f64; 8] {
        [0.0, -300.0, 62.0, 90.0, -8.0, 74.0, 215.0, 44.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 320, dx: 8.0 }, Level { n: 512, dx: 1.0 }, Level { n: 384, dx: 0.12 }]
    }
}
pub struct Change {
    pub rain: f32,
    pub warm: f32,
}
impl Land for Change {
    fn site(&self) -> Site {
        at(clim(self.warm, 7.0, self.rain, 1050.0, 0.42 + 0.26 * smooth(200.0, 1300.0, self.rain), 0.35, 5.0, 0.45), 38.0)
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        let d = (x - 14.0 * sin(y / 38.0) - 10.0).abs();
        0.05 * y
            + 5.0 * sm(4.0, 60.0, d)
            + 14.0 * f(x, y, 260.0, 10.0, fp, 0.9, 171)
            + 0.25 * f(x, y, 6.0, 0.3, fp, 0.8, 172)
            + 120.0 * sm(200.0, 900.0, y) * (1.0 + 1.1 * f(x, y, 500.0, 10.0, fp, 0.95, 173)).max(0.0)
    }
    fn fill(&self, s: &mut Spot, x: f64, y: f64, _fp: f32) {
        let z = s.h as f64 + 0.05 * x + 8.0 * f(x, y, 200.0, 10.0, 0.5, 0.7, 174);
        s.rock = Rock::mix(&Rock::named("sandstone"), &Rock::named("limestone"), sm(24.0, 30.0, z) as f32);
        s.age = 14000.0;
        s.loose = 0.6
    }
    fn view(&self) -> [f64; 8] {
        [-14.0, -34.0, 13.0, 78.0, -10.0, 62.0, 205.0, 38.0]
    }
    fn levels(&self) -> Vec<Level> {
        vec![Level { n: 256, dx: 8.0 }, Level { n: 288, dx: 0.6 }]
    }
}
pub struct Clouds;
impl Land for Clouds {
    fn site(&self) -> Site {
        Site { fog: [-200.0, 900.0, 0.5], ..at(clim(17.0, 1.0, 2500.0, 850.0, 0.86, 0.15, 3.0, 0.45), 6.0) }
    }
    fn h(&self, x: f64, y: f64, fp: f64) -> f64 {
        0.33 * y + 22.0 * f(x, y, 260.0, 8.0, fp, 0.9, 151) + 0.4 * f(x, y, 6.0, 0.2, fp, 0.85, 152)
    }
    fn fill(&self, s: &mut Spot, _x: f64, _y: f64, _fp: f32) {
        s.rock = Rock::named("basalt");
        s.age = 3e5;
        s.loose = 0.6
    }
    fn view(&self) -> [f64; 8] {
        [0.0, 0.0, 1.7, 40.0, 14.0, 66.0, 120.0, 58.0]
    }
}
pub fn named(n: &str) -> Option<Box<dyn Land>> {
    Some(match n {
        "pavement" => Box::new(Pavement),
        "rocks" => Box::new(Rocks),
        "pan" => Box::new(Pan),
        "seep" => Box::new(Seep { wet: false }),
        "gorge" => Box::new(Seep { wet: true }),
        "sink" => Box::new(Sink),
        "fog" => Box::new(FogCoast),
        "dome" => Box::new(Dome),
        "springs" => Box::new(Springs),
        "cave" => Box::new(Cave),
        "pasture" => Box::new(Pasture),
        "line" => Box::new(Line),
        "bog" => Box::new(Bog),
        "tufa" => Box::new(Tufa),
        "boulders" => Box::new(Boulders),
        "drifts" => Box::new(Drifts),
        "flows" => Box::new(Flows),
        "clouds" => Box::new(Clouds),
        _ => return None,
    })
}
pub const NAMES: [&str; 18] = [
    "pavement", "rocks", "pan", "seep", "gorge", "sink", "fog", "dome", "springs", "cave", "pasture", "line", "bog", "tufa",
    "boulders", "drifts", "flows", "clouds",
];
