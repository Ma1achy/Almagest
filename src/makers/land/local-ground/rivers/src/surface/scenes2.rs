use crate::planet_water::Record;
use crate::{
    course::*, draw::*, heaven::*, hydro::*, land::G, vector::*, paint::*, pat::*, scenes::Put, stretch::*,
};
pub const EARTH: (f32, f32) = (9.81, 7.4e-5);
pub const CLEAR: Record =
    Record { name: "mountain", chl: 0.25, silt: 0.25, cdom: 0.06, chalk: 0.0, ..crate::planet_water::RIVER };
pub const FLOUR: Record =
    Record { name: "glacial", chl: 0.0, silt: 6.0, cdom: 0.02, chalk: 45.0, ..crate::planet_water::RIVER };
pub const BROWN: Record =
    Record { name: "silty", chl: 1.5, silt: 160.0, cdom: 1.0, chalk: 0.0, ..crate::planet_water::RIVER };
pub const PEAT: Record =
    Record { name: "peat", chl: 0.4, silt: 0.6, cdom: 5.5, chalk: 0.0, ..crate::planet_water::RIVER };
pub const LOWLAND: Record =
    Record { name: "lowland", chl: 7.0, silt: 9.0, cdom: 1.3, chalk: 0.0, ..crate::planet_water::RIVER };
const NORTH: &[(&str, f32, f32)] = &[
    ("granite", 1.0, 0.75),
    ("gneiss", 0.9, 0.75),
    ("veined greywacke", 0.9, 0.8),
    ("vein quartz", 0.22, 0.85),
    ("sandstone", 0.35, 0.9),
    ("basalt", 0.5, 0.75),
    ("garnet schist", 0.3, 0.6),
    ("limestone", 0.25, 0.9),
];
pub fn stuff() -> Stuff {
    Stuff {
        bank: 0.9,
        bar: 0.9,
        riffle: 0.35,
        steps: (0.0, 1.0),
        mid: 0.05,
        big: (0.6, 0.05),
        rocks: NORTH.to_vec(),
        sand: V(0.30, 0.255, 0.195),
        dark: V(0.20, 0.165, 0.12),
        green: 1.0,
        turf: V(0.070, 0.088, 0.030),
        hills: 0.5,
        weed: 0.3,
        moss: 0.0,
        lichen: 0.05,
    }
}
pub fn line(
    len: f32,
    w: f32,
    q: f32,
    slope: f32,
    wind: f32,
    grow: usize,
    seed: u32,
) -> (Vec<[f32; 4]>, Vec<Vec<[f32; 4]>>) {
    let n = (len / w * 1.6) as usize;
    let p: Vec<[f32; 4]> = (0..=n)
        .map(|i| {
            let x = (i as f32 / n as f32 - 0.5) * len;
            [
                x,
                wind * w * (1.6 * g2(x / (7.0 * w), 0.5, seed) + 0.7 * g2(x / (2.9 * w), 0.5, seed + 1)),
                0.0,
                q,
            ]
        })
        .collect();
    let (mut p, lakes) = if grow > 0 {
        grown(seed).unwrap_or_else(|| bends(p, w, grow, 0.3, &|_, _| 1.0, seed))
    } else {
        let mut p = space(&p, 0.4 * w);
        ease(&mut p, 4);
        (p, vec![])
    };
    let mut s = vec![0.0; p.len()];
    for i in 1..p.len() {
        s[i] = s[i - 1] + (p[i][0] - p[i - 1][0]).hypot(p[i][1] - p[i - 1][1]);
    }
    let m = p
        .iter()
        .enumerate()
        .min_by(|a, b| (a.1[0].abs()).total_cmp(&b.1[0].abs()))
        .expect("the river line includes both endpoints")
        .0;
    for i in 0..p.len() {
        p[i][2] = -(s[i] - s[m]) * slope;
    }
    (p, lakes)
}
fn grown(seed: u32) -> Option<(Vec<[f32; 4]>, Vec<Vec<[f32; 4]>>)> {
    static D: &[u8] = include_bytes!("../grown.bin");
    let u = |k: usize| u32::from_le_bytes(D.as_chunks::<4>().0[k]) as usize;
    let mut k = 0;
    while 4 * k < D.len() {
        let (of, lines) = (u(k), u(k + 1));
        k += 2;
        let mut all = vec![];
        for _ in 0..lines {
            let n = u(k);
            k += 1;
            all.push(
                (0..n)
                    .map(|i| [0, 1, 2, 3].map(|c| f32::from_bits(u(k + 4 * i + c) as u32)))
                    .collect::<Vec<_>>(),
            );
            k += 4 * n;
        }
        if of == seed as usize {
            let first = all.remove(0);
            return Some((first, all));
        }
    }
    None
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keeps_the_grown_lines() {
        let mut out: Vec<u32> = vec![];
        for (len, w, q, slope, wind, grow, seed) in [
            (3600.0f32, 31.0f32, 60.0f32, 0.00025f32, 1.2f32, 230usize, 41u32),
            (1500.0, 40.0, 80.0, 0.004, 1.4, 60, 171),
        ] {
            let _ = slope;
            let n = (len / w * 1.6) as usize;
            let p: Vec<[f32; 4]> = (0..=n)
                .map(|i| {
                    let x = (i as f32 / n as f32 - 0.5) * len;
                    [
                        x,
                        wind * w
                            * (1.6 * g2(x / (7.0 * w), 0.5, seed) + 0.7 * g2(x / (2.9 * w), 0.5, seed + 1)),
                        0.0,
                        q,
                    ]
                })
                .collect();
            let (a, l) = bends(p, w, grow, 0.3, &|_, _| 1.0, seed);
            println!("{seed}: {} points, {} loops", a.len(), l.len());
            out.extend([seed, 1 + l.len() as u32]);
            for v in std::iter::once(&a).chain(&l) {
                out.push(v.len() as u32);
                out.extend(v.iter().flatten().map(|x| x.to_bits()));
            }
        }
        let b: Vec<u8> = out.iter().flat_map(|x| x.to_le_bytes()).collect();
        if std::env::var("RIVERS_GROW").is_ok() {
            std::fs::write("src/grown.bin", &b).unwrap();
        } else {
            println!("the same bytes here: {}", b == include_bytes!("../grown.bin"));
        }
    }
}
pub struct Args(pub &'static [(&'static str, f32)]);
impl Args {
    pub fn f(&self, key: &str, default: f32) -> f32 {
        self.0.iter().find(|(name, _)| *name == key).map_or(default, |(_, value)| *value)
    }
}
pub fn sky(a: &Args, az: f32, el: f32, haze: f32, cover: f32) -> Heaven {
    let (az, el, haze, cover) = (a.f("az", az), a.f("el", el), a.f("haze", haze), a.f("cloud", cover));
    let mut h = Heaven::earth(az, el, haze, cover.min(0.6), a.f("cs", 9.0));
    if cover > 0.8 {
        let m = h.e.lum() * h.sun.2 * 0.10 + h.mean.lum() * 0.55;
        h = Heaven::other(
            az,
            el,
            V::all(m * 1e-3),
            Dome::Dusty {
                top: V(0.97, 1.0, 1.05) * (1.15 * m),
                low: V(0.92, 0.95, 1.0) * (0.55 * m),
                glow: V::all(0.0),
                haze: 0.00012,
                hue: V(0.9, 1.0, 1.15),
            },
            0.0056,
        );
    }
    h
}
pub struct Kind {
    pub s: &'static Stretch,
    pub water: Record,
    pub rough: f32,
    pub wind: f32,
    pub paws: f32,
    pub foam: f32,
    pub life: f32,
    pub liquid: (f32, f32),
    pub spots: Vec<(&'static str, V, V, f32, (f32, f32), f32)>,
    pub light: (f32, f32, f32, f32),
    pub heaven: Option<Box<dyn Fn(&Args) -> Heaven>>,
    pub paint: Option<Box<dyn Fn(f32, f32, f32, &mut G) + Sync>>,
    pub over: Option<Box<dyn Fn(f32, f32, f32, f32, &mut G) + Sync>>,
    pub spray: Vec<Spray>,
    pub set: Vec<Put>,
    pub ice: Option<Record>,
    pub far: f32,
    pub stain: V,
    pub cliff: Option<Face>,
    pub drops: Vec<crate::waters::Drop>,
    pub drift: V,
    pub weather: Weather,
    pub churn: Option<Box<dyn Fn(f32, f32) -> (f32, f32) + Sync>>,
}
pub fn kind(name: &str, a: &Args) -> Kind {
    let hold = |c: (Vec<[f32; 4]>, Vec<Vec<[f32; 4]>>),
                st: Stuff,
                d84: f32,
                g: f32,
                seed: u32,
                plain: f32,
                land: Box<dyn Fn(f32, f32) -> f32 + Sync>|
     -> &'static Stretch {
        let size = move |q: f32, s: f32| Hydro::new(q, s, d84, g);
        let lakes = c.1.iter().filter(|l| l.len() > 8).map(|l| Course::new(l, &size)).collect();
        Box::leak(Box::new(Stretch {
            c: Course::new(&c.0, &size),
            st,
            seed,
            g,
            land,
            plain,
            lakes,
            r: 1e5,
            free: None,
            stage: 0.0,
        }))
    };
    let hills = |amp: f32, len: f32, seed: u32| -> Box<dyn Fn(f32, f32) -> f32 + Sync> {
        Box::new(move |x, y| {
            amp * (0.6 + g2(x / len, y / len, seed) + 0.5 * g2(x / len * 2.3, y / len * 2.3, seed + 1))
        })
    };
    let k = Kind {
        s: Box::leak(Box::new(Stretch {
            c: Course::new(&[[0.0, 0.0, 0.0, 1.0], [1.0, 0.0, 0.0, 1.0], [2.0, 0.0, 0.0, 1.0]], &|q, s| {
                Hydro::new(q, s, 0.1, 9.81)
            }),
            st: stuff(),
            seed: 1,
            g: 9.81,
            land: Box::new(|_, _| 0.0),
            plain: 1.0,
            lakes: vec![],
            r: 1e5,
            free: None,
            stage: 0.0,
        })),
        water: CLEAR,
        rough: 1.0,
        wind: 0.0,
        paws: 1.0,
        foam: 1.0,
        life: 3.0,
        liquid: EARTH,
        spots: vec![],
        light: (115.0, 42.0, 0.12, 0.28),
        heaven: None,
        paint: None,
        over: None,
        spray: vec![],
        set: vec![],
        ice: None,
        far: 700.0,
        stain: V::all(1.0),
        cliff: None,
        drops: vec![],
        drift: V::default(),
        weather: DRY,
        churn: None,
    };
    match name {
        "gravel" => {
            let q = a.f("q", 9.0);
            let c = line(420.0, 12.0, q, 0.0045, 1.6, 0, 21);
            Kind { s: hold(c, stuff(), 0.11, 9.81, 21, 3.0, hills(3.0, 60.0, 5)), ..k }
        }
        "torrent" => {
            let q = a.f("q", 5.0);
            let c = line(260.0, 9.0, q, 0.045, 0.9, 0, 33);
            let st = Stuff {
                bank: 1.3,
                bar: 0.3,
                riffle: 0.3,
                steps: (0.85, 1.1),
                mid: 0.16,
                big: (2.2, 0.26),
                green: 0.9,
                hills: 1.6,
                moss: 0.35,
                lichen: 0.35,
                weed: 0.2,
                rocks: vec![
                    ("granite", 1.0, 0.36),
                    ("gneiss", 0.7, 0.32),
                    ("veined greywacke", 0.3, 0.4),
                    ("vein quartz", 0.05, 0.7),
                ],
                ..stuff()
            };
            Kind {
                s: hold(
                    c,
                    st,
                    0.75,
                    9.81,
                    33,
                    2.0,
                    Box::new(|x, y| -0.045 * x + 0.35 * y.abs() + 3.0 * g2(x / 30.0, y / 30.0, 7)),
                ),
                foam: 1.3,
                rough: 1.3,
                life: 1.6,
                ..k
            }
        }
        "planet" => {
            let (_, s) = planet();
            Kind { s, water: Record { silt: 2.5, chl: 0.6, ..CLEAR }, ..k }
        }
        _ => crate::waters::kind(name, a, k),
    }
}
pub static LAND: std::sync::OnceLock<(&'static crate::planet::Planet, &'static Stretch)> =
    std::sync::OnceLock::new();
fn planet() -> (&'static crate::planet::Planet, &'static Stretch) {
    *LAND.get().expect("the planet loader supplies the decoded land before asking for a site")
}
pub struct Asked {
    pub s: &'static Stretch,
    pub shot: Shot,
    pub drops: Vec<crate::waters::Drop>,
    pub drift: V,
    pub air: bool,
}
pub fn ask(name: &str, a: &Args) -> Asked {
    set_now(a.f("t", 5.0));
    let scale = a.f("scale", 1.0);
    let (k, spot) = name.split_once('-').unwrap_or((name, "bank"));
    let world = k == "planet";
    let mut k = kind(k, a);
    let s = k.s;
    let m = s.c.at(if world {
        s.c.near(0.0, 0.0, 1e6).expect("the planet river runs through the origin of its map").s
    } else {
        s.c.len() * 0.5
    } + a.f("along", 0.0));
    let (tx, ty) = (m.tx, m.ty);
    let w = m.v.w;
    let on = |f: f32, l: f32| (m.v.x + tx * f * w - ty * l * w, m.v.y + ty * f * w + tx * l * w);
    let top = |p: (f32, f32), h: f32| V(p.0, p.1, s.base(p.0, p.1).max(s.level(p.0, p.1)) + h);
    let given = k.spots.iter().find(|q| q.0 == spot).map(|q| (q.1, q.2, q.3, q.4, q.5));
    let (e, l, fov, about, cell) = if let Some(q) = given {
        q
    } else {
        match spot {
            "bank" => {
                (top(on(-0.9, -0.62), 1.65), top(on(1.6, 0.10), 0.0), 62.0, (0.35, 0.0), 2.6 * w / 512.0)
            }
            "low" => {
                (top(on(-0.6, -0.42), 0.55), top(on(1.0, 0.05), 0.12), 58.0, (0.2, 0.0), 2.2 * w / 512.0)
            }
            "hand" => {
                let mut l = -0.56;
                while l < -0.05 && {
                    let p = on(0.15 / w, l + 0.12 / w);
                    s.level(p.0, p.1) - s.base(p.0, p.1) < a.f("deep", 0.20)
                } {
                    l += 0.04 / w;
                }
                (top(on(0.0, l), 0.42), top(on(0.30 / w, l + 0.22 / w), 0.0), 46.0, (0.0, l), 0.012)
            }
            "over" => {
                (top(on(-2.4, -0.4), 2.2 * w), top(on(0.8, 0.0), 0.0), 58.0, (0.2, 0.0), 5.0 * w / 768.0)
            }
            "drone" | "hill" | "plane" | "high" | "orbit" => {
                let (h, back, fov) = match spot {
                    "drone" => (90.0, 170.0, 60.0),
                    "hill" => (420.0, 900.0, 58.0),
                    "plane" => (3200.0, 5200.0, 55.0),
                    "high" => (22000.0, 19000.0, 50.0),
                    _ => (260000.0, 90000.0, 27.0),
                };
                let h = a.f("high", h);
                let back = a.f("back", back);
                let p = on(0.0, 0.0);
                let (cx, cy) = (
                    tx * a.f("turn", 0.0).to_radians().cos() - ty * a.f("turn", 0.0).to_radians().sin(),
                    tx * a.f("turn", 0.0).to_radians().sin() + ty * a.f("turn", 0.0).to_radians().cos(),
                );
                let t = V(p.0, p.1, m.v.z);
                (t + V(-cx * back, -cy * back, h), t, fov, (0.0, 0.0), 0.6)
            }
            _ => unreachable!("the river site table supplies only named spots: {spot}"),
        }
    };
    let far = e.2 - m.v.z;
    let air = matches!(spot, "drone" | "hill" | "plane" | "high" | "orbit");
    let turn = if air { 0.0 } else { a.f("turn", 0.0).to_radians() };
    let d = l - e;
    let l = e + V(
        d.0 * turn.cos() - d.1 * turn.sin(),
        d.0 * turn.sin() + d.1 * turn.cos(),
        d.2 + a.f("tilt", 0.0),
    );
    let e = e + V(0.0, 0.0, a.f("rise", 0.0));
    let n = if a.f("quick", 0.0) > 0.0 { 256 } else { 512 };
    let cell = cell * 512.0 / n as f32;
    let ab = if given.is_some() { about } else { on(about.0, about.1) };
    let cam = view(e, l, a.f("fov", fov), scale);
    let az = ty.atan2(tx).to_degrees();
    let paint: Option<Box<dyn Fn(f32, f32, f32, &mut G) + Sync>> = if world {
        let (p, s) = planet();
        let (ex, ey) = (e.0, e.1);
        let own = a.f("own", 0.0);
        Some(Box::new(move |x: f32, y: f32, fp: f32, g: &mut G| {
            let n = s.c.near(x, y, 400.0).map_or(6.0, |a| (2.0 * a.n / a.v.w).abs() - 1.0);
            let bar =
                s.c.near(x, y, 400.0)
                    .map_or(0.0, |a| 0.5 * smooth(-0.1, 0.7, a.v.k * a.v.w * 3.0 * a.n.signum()))
                    * (1.0 - smooth(0.2, 1.4, n));
            let far = (smooth(0.02, 0.3, fp) * smooth(0.5, 1.6, n))
                .max(smooth(8.0, 40.0, fp) * (1.0 - bar * smooth(200.0, 40.0, fp)));
            if far > 0.0 {
                let mut q = *g;
                p.cover(
                    x,
                    y,
                    fp,
                    0.5 * n - 0.4,
                    if own > 0.0 { smooth(0.85 * own, own, (x - ex).hypot(y - ey)) } else { 1.0 },
                    &mut q,
                );
                g.c = mix(g.c, q.c, far);
                g.z += (q.z - g.z) * far;
            }
        }))
    } else {
        k.paint.take()
    };
    let small: Option<Box<dyn Fn(f32, f32, f32) -> f32 + Sync>> = if world {
        let (p, _) = planet();
        Some(Box::new(move |x, y, fp| if fp > 1.0 { p.small.share(x, y, fp) } else { 0.0 }))
    } else {
        None
    };
    let reach = if air {
        (far * 9.0).clamp(4000.0, 900000.0)
    } else if world {
        30000.0
    } else if spot == "over" {
        k.far.max(1500.0)
    } else {
        k.far
    };
    let (drops, drift) = (std::mem::take(&mut k.drops), k.drift);
    Asked {
        s,
        air,
        drops,
        drift,
        shot: Shot {
            cam,
            sky: match &k.heaven {
                Some(f) => f(a),
                None => sky(
                    a,
                    az + if a.f("glint", 0.0) > 0.0 {
                        0.0
                    } else if air {
                        70.0
                    } else {
                        k.light.0
                    },
                    if air { 38.0 } else { k.light.1 },
                    if air { 0.05 } else { k.light.2 },
                    k.light.3,
                ),
            },
            water: k.water,
            time: a.f("t", 5.0),
            rough: a.f("rough", k.rough),
            wind: a.f("wind", k.wind),
            paws: k.paws,
            foam: a.f("foam", k.foam),
            life: k.life,
            about: ab,
            cell,
            n,
            weather: k.weather,
            far: a.f("far", reach),
            fine: 1.0,
            liquid: k.liquid,
            paint,
            small,
            over: k.over.take(),
            spray: std::mem::take(&mut k.spray),
            set: std::mem::take(&mut k.set),
            ice: k.ice.take(),
            churn: k.churn.take(),
            care: a.f("care", 0.0) as u8,
            stain: k.stain,
            cliff: k.cliff.take(),
            veil: a.f(
                "veil",
                if spot == "orbit" {
                    0.3
                } else if spot == "high" || spot == "plane" {
                    0.55
                } else {
                    1.0
                },
            ),
            warp: 0.0,
        },
    }
}
