use crate::{
    math::{exp, ln, mix, smooth},
    state::*,
};

#[derive(Clone, Copy, Debug, Default)]
pub struct Sheet {
    pub base: f32,
    pub top: f32,
    pub cover: f32,
    pub ext: f32,
    pub ice: f32,
    pub cell: f32,
    pub lumpy: f32,
    pub rolls: f32,
    pub dir: f32,
    pub turrets: f32,
    pub fray: f32,
    pub fall: f32,
    pub trail: [f32; 2],
    pub threads: f32,
    pub holes: f32,
    pub breaking: [f32; 2],
    pub pouches: f32,
    pub drift: [f32; 2],
    pub key: u32,
    pub pits: f32,
    pub hill: [f32; 5],
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Heaps {
    pub base: f32,
    pub deep: f32,
    pub cover: f32,
    pub wide: f32,
    pub vigour: f32,
    pub lean: [f32; 2],
    pub street: f32,
    pub dir: f32,
    pub torn: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Storm {
    pub base: f32,
    pub top: f32,
    pub on: f32,
    pub wide: f32,
    pub ice_from: f32,
    pub roof: f32,
    pub reach: f32,
    pub rise: f32,
    pub shear: f32,
    pub turn: f32,
    pub wall: f32,
    pub funnel: f32,
    pub gust: f32,
    pub shelf: f32,
    pub roll: f32,
    pub pouches: f32,
    pub cap: f32,
    pub rain: f32,
    pub hail: f32,
    pub flashes: f32,
    pub apart: f32,
    pub lean: [f32; 2],
    pub dir: f32,
}
#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub enum Fall {
    #[default]
    None,
    Drizzle,
    Rain,
    Freezing,
    Sleet,
    Snow,
    Hail,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Rain {
    pub kind: Fall,
    pub rate: f32,
    pub lands: f32,
    pub from: f32,
    pub showers: f32,
    pub fork: f32,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Fog {
    pub deep: f32,
    pub ext: f32,
    pub night: f32,
    pub sea: f32,
    pub steam: f32,
    pub slope: f32,
    pub ice: f32,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Upper {
    pub pearl: f32,
    pub shining: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Plume {
    pub base: f32,
    pub top: f32,
    pub wide: f32,
    pub on: f32,
    pub lean: [f32; 2],
    pub smoke: f32,
    pub heat: f32,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Low {
    pub dew: f32,
    pub frost: f32,
    pub dust: f32,
    pub wall: f32,
    pub devils: f32,
    pub sight: f32,
}
#[derive(Clone, Debug, Default)]
pub struct Sky {
    pub sheets: Vec<Sheet>,
    pub heaps: Heaps,
    pub storm: Storm,
    pub rain: Rain,
    pub fog: Fog,
    pub upper: Upper,
    pub low: Low,
    pub plume: Plume,
    pub lift: Lift,
    pub trail: f32,
}

fn thickness(w: &World, a: &Air) -> f32 {
    a.p[0] / (w.gas * a.t[0]) / 1.2
}
fn load(w: &World, a: &Air, z: f32) -> f32 {
    let (t, p) = (a.read(&a.t, z), a.read(&a.p, z));
    w.qs(t, p) * p / (w.gas * t) / 0.0094 * (WATER.rho / w.vap.rho).min(3.0)
}
fn rh_cover(rh: f32) -> f32 {
    smooth(0.80, 1.06, rh)
}

fn water(w: &World, a: &Air, z: f32, h: f32, um: f32) -> f32 {
    let t = a.read(&a.t, z);
    let p = a.read(&a.p, z);
    let g = w.dry() - w.moist(t, p);
    let dq = g * w.cp / w.vap.l;
    let rho = p / (w.gas * t);
    let lwc = 0.66 * dq * h * rho * 1e3;
    (1.5 * lwc / (um * w.vap.rho * 1e-3) * 1e3).clamp(0.0, 90.0)
}
fn crystals(w: &World, t: f32, p: f32) -> f32 {
    let q = w.qs(t, p);
    let rho = p / (w.gas * t);
    (1.5 * 0.05 * q * rho * 1e3 / 40.0 * 1e3).clamp(0.02, 6.0)
}
pub(crate) fn fibres(ice: f32, lifted: f32, shear: f32) -> f32 {
    ice * mix(0.9, 0.55, lifted) * smooth(0.3e-3, 2.2e-3, shear).max(0.35)
}

pub(crate) fn fall_trail(ice: f32, below: [f32; 2], far: f32, deep: f32) -> [f32; 2] {
    let fall_v = if ice > 0.5 { 0.8 } else { 0.35 };
    below.map(|v| (v / fall_v * far / (0.8 * deep).max(0.2) * 0.5).clamp(-9.0, 9.0))
}

fn layer(w: &World, a: &Air, damp: f32, z0: f32, z1: f32, lifted: f32, key: u32) -> Sheet {
    let deep = w.deep();
    let zm = 0.5 * (z0 + z1);
    let (t, p) = (a.read(&a.t, zm), a.read(&a.p, zm));
    let tc = t - w.vap.t0 as f32;
    let ice = smooth(-19.0, -33.0, tc);
    let thick = (z1 - z0).max(0.05);
    let n2 = a.stiff(w, zm, 0.3 * deep);
    let (sh, sdir) = a.shear(zm, 0.35 * deep);
    let ri = n2 / (sh * sh).max(1e-8);
    // source: Rayleigh-Benard cell aspect ratio (~3x depth)
    let turn = (1.0 - lifted) * smooth(1.1e-4, 0.4e-4, n2.max(0.0) * 0.5);
    let turn = turn.max((1.0 - lifted) * 0.55);
    let above = a.stiff(w, z1 + 0.35 * deep, 0.3 * deep);
    let ml = {
        let g = w.moist(t, p);
        w.g / t * (w.dry() - g) * 1e-3
    };
    let loose = smooth(1.25, 0.88, above / ml.max(1e-6));
    let cell = (3.1 * thick.min(0.55 * deep)).clamp(0.10, 2.4) * mix(1.0, 0.55, ice);
    let wind = [a.read(&a.u, zm), a.read(&a.v, zm)];
    let under = a.read(&a.rh, z0 - 0.5 * deep);
    let below = [a.read(&a.u, z0 - 0.8 * deep) - wind[0], a.read(&a.v, z0 - 0.8 * deep) - wind[1]];
    let cold = smooth(-6.0, -14.0, tc);
    let far = cold
        * mix(0.10, 1.9, smooth(0.30, 0.85, under))
        * smooth(0.10, 0.45, thick / deep).max(0.75 * ice)
        * deep;
    let threads = fibres(ice, lifted, sh);
    let rolls = smooth(0.0016, 0.0050, sh) * (1.0 - 0.5 * loose);
    let cover = rh_cover(damp);
    let sink = a.read(&a.w, zm);
    let holes =
        (1.0 - lifted) * (1.0 - ice) * smooth(-0.15, -0.75, sink) * smooth(0.40, 0.75, cover) * (1.0 - rolls);
    let ext = mix(
        water(w, a, z0, 0.55 * thick, 8.0).max(6.0 * smooth(0.002, 0.02, load(w, a, z0))),
        crystals(w, t, p) * mix(1.0, 1.7, smooth(0.5, 3.0, thick)),
        ice,
    );
    let billow = if ri < 0.55 && thick > 0.06 {
        let l = (7.2 * 0.30 * deep * (sh / 0.012).clamp(0.4, 1.5)).clamp(0.6, 6.0);
        [l, 0.34 * l * smooth(0.55, 0.22, ri)]
    } else {
        [0.0; 2]
    };
    let ext = ext * (1.0 + 5.0 * turn * ice * smooth(0.6, 0.25, thick / deep));
    Sheet {
        base: z0,
        top: z1,
        cover,
        ext,
        ice,
        cell,
        lumpy: (turn * (1.0 - 0.45 * ice)).clamp(0.0, 1.0),
        rolls,
        dir: if threads > 0.4 { 57.29578 * wind[0].atan2(wind[1]) } else { sdir + 90.0 },
        turrets: loose * (1.0 - lifted),
        fray: mix(0.25, 0.8, smooth(0.8, 0.35, under)).max(0.7 * ice),
        fall: far,
        pits: (1.0 - ice)
            * smooth(-11.0, -16.0, tc)
            * smooth(0.55, 0.9, cover)
            * smooth(0.7, 0.35, thick / deep)
            * (1.0 - lifted),
        trail: fall_trail(ice, below, far, deep),
        threads,
        holes,
        breaking: billow,
        pouches: 0.0,
        drift: [wind[0] * 3.6, wind[1] * 3.6],
        key,
        hill: [0.0; 5],
    }
}

pub fn read(w: &World, a: &Air) -> Sky {
    let c = &a.c;
    let deep = w.deep();
    let mut o = Sky::default();
    let warm = 0.4 + 0.004 * c.flux.clamp(0.0, 350.0);
    let l = lift(w, a, 0.0, warm);
    o.lift = l;
    let base = if l.lcl > 0.0 { l.lcl } else { 99.0 };
    let near = a.read(&a.rh, c.mixed * 0.95).max(a.read(&a.rh, c.mixed * 0.8));
    let sheet_base = base.min(c.mixed);
    let (sh, sdir) = a.shear(0.5 * c.mixed + 0.1, 0.4 * c.mixed + 0.1);
    let capped = smooth(1.5, 5.0, c.jump);
    let deck =
        smooth(0.97, 1.05, near) * smooth(0.03, 0.14, (c.mixed - sheet_base) / deep) * mix(0.55, 1.0, capped);
    let day_break = 1.0 - 0.75 * smooth(60.0, 260.0, c.flux_ago) * (1.0 - 0.6 * capped);
    let foot = a.at(sheet_base);
    let wind = [a.u[foot], a.v[foot]];
    let speed = (wind[0] * wind[0] + wind[1] * wind[1]).sqrt();
    if deck > 0.02 && sheet_base < 3.0 * deep {
        let thick = (c.mixed - sheet_base).clamp(0.06, 1.3 * deep);
        let plain = smooth(0.42, 0.14, sheet_base / deep)
            * smooth(0.55, 0.2, thick / deep)
            * smooth(160.0, 40.0, c.flux.max(0.0));
        let rolls = smooth(6.0, 13.0, speed) * smooth(0.001, 0.006, sh);
        let cover = (deck * day_break).clamp(0.0, 1.0);
        let cell = (3.4 * thick).clamp(0.35, 5.0);
        let ext = water(w, a, sheet_base, 0.6 * thick, 9.0);
        let holds0 = smooth(0.004, 0.05, load(w, a, sheet_base));
        o.sheets.push(Sheet {
            base: sheet_base,
            top: sheet_base + thick,
            cover,
            ext: ext.max(8.0 * holds0),
            ice: 0.0,
            cell,
            lumpy: 1.0 - plain,
            rolls: rolls * (1.0 - plain),
            dir: 57.29578 * wind[0].atan2(wind[1]),
            turrets: 0.25 * smooth(0.0, 40.0, l.cape),
            fray: mix(0.25, 0.75, plain),
            fall: 0.0,
            trail: [0.0; 2],
            threads: 0.0,
            holes: 0.0,
            pits: 0.0,
            breaking: {
                let n2 = a.stiff(w, sheet_base + thick, 0.12 * deep);
                let (s2, _) = a.shear(sheet_base + thick, 0.15 * deep);
                let ri = n2 / (s2 * s2).max(1e-8);
                if ri < 0.30 {
                    [1.6, 0.4 * smooth(0.30, 0.12, ri)]
                } else {
                    [0.0; 2]
                }
            },
            pouches: 0.0,
            drift: [wind[0] * 3.6, wind[1] * 3.6],
            key: 1,
            hill: [0.0; 5],
        });
    }
    let live = (0.55 * c.flux_ago.max(0.0) + 0.45 * c.flux.max(0.0)).max(0.0);
    let over = (c.mixed * 1.18 - base) / deep;
    let force = smooth(-0.05, 0.35, over) * smooth(12.0, 90.0, live);
    let float = if l.el > base { (l.el - base).max(0.0) } else { 0.0 };
    let (lid_z, cap) = (c.lid, smooth(1.0, 6.0, c.jump));
    let free = l.cape > 25.0 && l.cin < 12.0 + 0.10 * live + 60.0 * smooth(25.0, 0.0, c.cold.abs()) * c.low;
    let mut high = (0.10 * deep + 0.55 * over.max(0.0) * deep).max(if free {
        0.75 * float
    } else {
        0.35 * float.min(1.2 * deep)
    });
    if lid_z > base {
        high = mix(high, high.min(lid_z - base + 0.18 * deep), cap)
    }
    let filled = o.sheets.first().map_or(0.0, |s| s.cover);
    let holds = smooth(0.004, 0.05, load(w, a, base.min(6.0 * deep)));
    let cover = holds
        * force
        * (0.12 + 0.40 * smooth(0.55, 0.92, a.read(&a.rh, base.min(c.mixed))))
        * (1.0 - 0.7 * filled);
    let k = a.at(base.min(12.0) + 0.5 * high);
    let lean = [(a.u[k] - wind[0]) * 0.035, (a.v[k] - wind[1]) * 0.035].map(|x| x.clamp(-0.6, 0.6));
    let torn = smooth(6.0, 13.0, c.wind) * smooth(0.6, 0.25, high / deep);
    if cover > 0.01 && base < 6.0 * deep {
        o.heaps = Heaps { base, deep: high.min(5.5 * deep), cover, wide: /* source: ESTIMATE, thermal width ~ boundary-layer depth */ (0.30 * base.min(2.2 * deep) + 0.26 * high).min(1.7 * deep), vigour: smooth(-0.6, 0.6, (c.flux + 25.0) / (c.flux_ago + 20.0) - 0.75), lean, street: smooth(5.0, 11.0, c.wind) * smooth(20.0, 4.0, l.cape / 40.0), dir: c.toward, torn };
    }
    let push = smooth(120.0, 900.0, l.cape)
        * smooth(3.0, 5.5, (l.el - base) / deep)
        * smooth(
            0.0,
            1.0,
            (10.0 + 0.25 * live + 130.0 * c.low * smooth(60.0, 0.0, c.cold.abs()) + 60.0 * c.stir - l.cin)
                / 40.0,
        )
        * (1.0 - cap * smooth(base + 0.2, base + 1.2, c.lid) * smooth(4.0, 8.0, c.jump));
    let hour = smooth(20.0, 130.0, live)
        .max(c.low * smooth(80.0, 0.0, c.cold.abs()))
        .max(if c.over > 1.0 && c.flux > 60.0 { 0.5 } else { 0.0 });
    let push = push * holds;
    if push * hour > 0.03 {
        let rise = 0.55 * (2.0 * l.cape).sqrt();
        let (u0, v0) = (a.u[0], a.v[0]);
        let z6 = 6.0 * deep;
        let s6 = ((a.read(&a.u, z6) - u0).powi(2) + (a.read(&a.v, z6) - v0).powi(2)).sqrt();
        let turn = smooth(14.0, 26.0, s6) * smooth(700.0, 1800.0, l.cape);
        let dry = 1.0 - a.read(&a.rh, 4.0 * deep);
        let gust = 26.0 * push * (0.35 + dry) * smooth(300.0, 2200.0, l.cape).max(0.25);
        let top = (l.el + 1e-4 * rise * rise).min(c.tropo + 1.5 * deep);
        let it = a.at(0.92 * l.el);
        let roof = smooth(0.0, 1.0, (l.el - l.glaze.max(l.freeze + 1.0)) / (1.2 * deep))
            * if l.freeze > 0.0 { 1.0 } else { 0.0 };
        let below = a.read(&a.rh, 0.72 * l.el);
        let stable = c.chill > 1.2 || c.breeze > 0.0 || c.jump > 3.0;
        let shelf = smooth(12.0, 20.0, gust) * smooth(0.55, 0.8, a.rh[0]);
        let pre = 14.0
            * push
            * ln(1.0 + l.cape / 300.0)
            * (w.qs(l.t_base, a.p[a.at(base)]) / 0.012 * thickness(w, a)).clamp(0.0, 6.0);
        o.storm = Storm {
            base,
            top,
            on: push * hour,
            wide: (0.24 * (top - base)).clamp(0.8, 4.2),
            ice_from: l.freeze.max(base) + 3.2 * deep,
            roof,
            reach: (a.u[it].powi(2) + a.v[it].powi(2)).sqrt() * 1.9 + 8.0,
            rise,
            shear: s6,
            turn,
            wall: turn * smooth(1.6, 0.8, base / deep),
            funnel: turn
                * smooth(1.3, 0.6, base / deep)
                * smooth(1500.0, 2600.0, l.cape)
                * smooth(16.0, 28.0, s6),
            gust,
            shelf,
            roll: smooth(9.0, 15.0, gust) * if stable { 1.0 - shelf } else { 0.0 },
            pouches: roof * smooth(0.65, 0.35, below) * smooth(500.0, 1600.0, l.cape),
            cap: smooth(0.70, 0.92, a.read(&a.rh, base + 0.55 * (top - base))) * smooth(8.0, 20.0, rise),
            rain: pre.min(180.0),
            hail: smooth(18.0, 34.0, rise) * smooth(5.2, 2.8, l.freeze / deep),
            flashes: 2.0 * push * (rise / 20.0).powi(2) * roof,
            apart: mix(95.0, 38.0, push * hour),
            lean: [(a.u[it] - u0) * 0.011, (a.v[it] - v0) * 0.011].map(|x| x.clamp(-0.55, 0.55)),
            dir: 57.29578 * a.u[it].atan2(a.v[it]),
        };
    }
    if c.mass[0] > 0.03 {
        let (z0, z1) = (c.mass[1], c.mass[2]);
        let mut s = layer(w, a, 0.80 + 0.26 * c.mass[0], z0, z1, 1.0, 5);
        let thick = z1 - z0;
        let tm = a.read(&a.t, z0) - w.vap.t0 as f32;
        let wet = 1.0 - smooth(-10.0, -28.0, tm);
        s.ext = mix(
            crystals(w, a.read(&a.t, z0), a.read(&a.p, z0)),
            /* source: ESTIMATE, ~80 total optical depth */ (80.0 / thick.max(0.5)).min(24.0),
            wet * smooth(1.5, 5.0, thick / deep),
        );
        s.ice = 1.0 - wet;
        s.lumpy = 0.12;
        s.cell = 5.0;
        s.turrets = 0.0;
        s.fray = 0.6;
        s.threads = s.ice * smooth(3.0, 1.0, thick / deep) * 0.8;
        s.breaking = [0.0; 2];
        s.ext *= smooth(0.02, 0.55, c.mass[0]);
        s.cover = s.cover.max(smooth(0.03, 0.35, c.mass[0]));
        o.sheets.push(s);
        let rate =
            4.5 * c.mass[0] * smooth(2.6, 6.5, thick / deep) * smooth(3.4, 1.0, z0 / deep) * (c.w_rain(w, a));
        if rate > 0.02 {
            let rh = a.read(&a.rh, 0.4 * z0);
            let l_ =
                rate * (1.0 - (1.6 * (1.0 - rh) * z0 / deep / (rate.max(0.05)).powf(0.42)).min(1.0)).max(0.0);
            o.rain = Rain { kind: Fall::Rain, rate, lands: l_, from: z0, showers: 0.15, fork: 0.0 };
            if l_ > 0.05 {
                o.sheets.push(Sheet {
                    base: 0.22 * deep,
                    top: 0.42 * deep,
                    cover: 0.45 * smooth(0.1, 1.5, l_),
                    ext: 14.0,
                    cell: 0.7,
                    lumpy: 0.6,
                    fray: 1.0,
                    rolls: 0.2,
                    dir: c.toward,
                    drift: [a.u[4] * 3.6, a.v[4] * 3.6],
                    key: 6,
                    ..Default::default()
                })
            }
        }
    }
    for (q, key) in [(c.mid, 2u32), (c.high, 3)] {
        let cover = rh_cover(q[0]);
        if cover > 0.03
            && !(c.mass[0] > 0.5 && q[1] + q[2] > c.mass[1] - 0.2 && q[1] < c.mass[2])
            && q[1] > c.mixed + 0.25
            && q[1] + q[2] < 1.02 * c.tropo + 0.5
        {
            o.sheets.push(layer(w, a, q[0], q[1], q[1] + q[2], smooth(1.6, 4.0, q[2] / deep) * 0.7, key))
        }
    }
    if c.wave > 0.12 {
        let mut seen = 0;
        for (q, key) in [
            (c.mid, 12u32),
            (c.high, 13),
            ([a.read(&a.rh, c.ridge + 0.25 * deep), c.ridge * 0.9, 0.35 * deep], 14),
        ] {
            let lack = 0.42 * (1.0 - q[0].min(1.0)) * 4.0 * deep / 2.0;
            if q[0] < 0.62 || lack > 0.72 * c.wave {
                continue;
            }
            let zm = q[1] + 0.5 * q[2].min(0.6 * deep);
            let t = a.read(&a.t, zm);
            let ice = smooth(-30.0, -40.0, t - w.vap.t0 as f32);
            seen += 1;
            o.sheets.push(Sheet {
                base: q[1],
                top: q[1] + q[2].min(0.75 * deep),
                cover: 1.0,
                ext: mix(water(w, a, zm, 0.4 * c.wave, 7.0).max(12.0), 3.0, ice),
                ice,
                key,
                dir: 90.0,
                hill: [c.wave, c.length, c.past, c.half, lack],
                drift: [0.0; 2],
                ..Default::default()
            })
        }
        let _ = seen;
    }
    if o.storm.on > 0.15 {
        let rh = a.read(&a.rh, 0.4 * o.storm.base);
        let r = o.storm.rain;
        let dry = (1.6 * (1.0 - rh) * o.storm.base / deep / r.max(0.1).powf(0.42)).min(1.0);
        o.rain = Rain {
            kind: if o.storm.hail > 0.5 { Fall::Hail } else { Fall::Rain },
            rate: r,
            lands: r * (1.0 - dry).max(0.0),
            from: o.storm.base,
            showers: 1.0,
            fork: o.storm.flashes,
        }
    } else if o.rain.rate <= 0.0 {
        if o.heaps.cover > 0.05 && o.heaps.deep > 2.6 * deep {
            let r = 2.2 * (o.heaps.deep / deep - 2.4);
            o.rain = Rain { kind: Fall::Rain, rate: r, lands: 0.6 * r, from: base, showers: 1.0, fork: 0.0 }
        } else if let Some(s) = o.sheets.iter().find(|s| s.key == 1) {
            let d = (s.top - s.base) / deep;
            if s.cover > 0.6 && d > 0.38 {
                let r = 0.5 * smooth(0.38, 0.9, d) * smooth(0.002, 0.1, load(w, a, s.base));
                o.rain = Rain {
                    kind: Fall::Drizzle,
                    rate: r,
                    lands: r * smooth(0.9, 0.3, s.base / deep),
                    from: s.base,
                    showers: 0.3,
                    fork: 0.0,
                }
            }
        }
    }
    if o.rain.lands > 0.0 && o.rain.kind != Fall::Hail {
        let f = w.vap.t0 as f32;
        let (mut melt, mut froze) = (0f32, 0f32);
        let top = o.rain.from;
        for k in 1..N {
            if a.z[k] > top {
                break;
            }
            let d = (a.t[k] - f) * (a.z[k] - a.z[k - 1]);
            if d > 0.0 {
                melt += d
            } else {
                froze -= d
            }
        }
        let start_ice = a.read(&a.t, top + 0.8 * deep) < f - 6.0;
        let g = a.t[0] - f;
        let old = o.rain.kind;
        o.rain.kind = if !start_ice {
            if g < -0.3 {
                Fall::Freezing
            } else {
                old
            }
        } else if melt < 0.35 && g < 1.4 {
            Fall::Snow
        } else if g > 0.0 {
            if melt < 0.9 {
                Fall::Sleet
            } else {
                old
            }
        } else if froze > 0.9 {
            Fall::Sleet
        } else {
            Fall::Freezing
        }
    }
    let q0 = a.q[0];
    let need = |t: f32| q0 / w.qs(t, a.p[0]).max(1e-12);
    let still = smooth(6.5, 2.0, c.wind) * smooth(0.0, 0.8, c.wind + 0.4);
    let night = smooth(0.985, 1.045, need(c.t)) * still * smooth(0.8, 3.0, c.chill);
    let sea = if c.over < -1.2 {
        smooth(0.96, 1.05, q0 * 1.02 / w.qs(c.t + 0.45 * c.over, a.p[0]))
            * smooth(14.0, 8.0, c.wind)
            * smooth(1.5, 4.0, c.wind)
    } else {
        0.0
    };
    let steam = if c.over > 9.0 { smooth(9.0, 18.0, c.over) * smooth(12.0, 4.0, c.wind) } else { 0.0 };
    let slope = if c.ridge > 0.0 && c.past < 0.0 {
        let lift_ = c.ridge * exp(-(c.past / c.half.max(0.5)).powi(2));
        smooth(base - 0.15, base + 0.1, lift_) * smooth(2.0, 5.0, c.cross)
    } else {
        0.0
    };
    let f = night.max(sea).max(steam).max(slope);
    if f > 0.03 {
        let ice = smooth(-14.0, -30.0, c.t - w.vap.t0 as f32);
        o.fog = Fog {
            deep: mix(
                mix((0.018 + 0.75 * c.pool) * night.max(0.3), 0.32 * deep, sea),
                0.022 + 0.02 * steam * c.over / 12.0,
                if steam >= f { 1.0 } else { 0.0 },
            ),
            ext: mix(30.0, 8.0, ice) * f * mix(1.0, 0.45, if steam >= f { 1.0 } else { 0.0 }),
            night,
            sea,
            steam,
            slope,
            ice,
        }
    }
    let cold20 = smooth(
        196.0,
        187.0,
        212.0 - 0.30 * (c.season * -1.0).max(0.0) * 95.0 * smooth(52.0, 72.0, c.tropo_lat()),
    );
    let _ = cold20;
    if w.vap.rv == WATER.rv && w.warm < 306.0 && w.warm > 285.0 {
        let pole = smooth(52.0, 66.0, c.lat());
        let winter = smooth(0.55, 0.95, -c.season);
        o.upper.pearl = pole * winter * smooth(0.3, 0.9, c.wave);
        let summer =
            smooth(0.62, 0.95, c.season) * smooth(48.0, 58.0, c.lat()) * smooth(74.0, 66.0, c.lat()).max(0.5);
        o.upper.shining = summer * smooth(-5.5, -7.5, c.el) * smooth(-17.0, -14.0, c.el)
    }
    let cool = if c.chill > 0.8 {
        smooth(0.0, 3.0, c.dew - (c.ground - 1.6)) * smooth(7.0, 2.0, c.wind)
    } else {
        0.0
    };
    if c.ground < w.vap.t0 as f32 {
        o.low.frost = cool
    } else {
        o.low.dew = cool
    }
    let thr = 9.5 * (w.p0 / 101325.0).max(1e-4).powf(-0.5).min(3.0) /* once grains hop in thin air they go on hopping in a weaker wind (Kok 2010, PRIOR) */ * (w.g / 9.81).sqrt().max(0.35);
    let conv = (w.g / a.t[0] * (c.flux.max(0.0) / (a.p[0] / (w.gas * a.t[0]) * w.cp)) * c.mixed * 1e3)
        .max(0.0)
        .powf(1.0 / 3.0);
    let blow = c.wind + 0.9 * (conv - 1.5).max(0.0);
    let dry = smooth(0.30, 0.08, c.wet) * w.dust.max(0.75 * smooth(0.25, 0.05, c.wet));
    o.low.dust = dry * smooth(0.8 * thr, 1.8 * thr, blow);
    o.low.wall = dry.sqrt() * smooth(10.0, 20.0, o.storm.gust);
    o.low.devils = dry * smooth(180.0, 320.0, c.flux) * smooth(0.55 * thr, 0.2 * thr, c.wind);
    let rh = a.rh[0].min(0.97);
    o.low.sight = (3.9 / (0.045 * (1.0 - rh).powf(-0.6) + 0.02 + 6.0 * o.low.dust)).min(260.0);
    // source: Schmidt-Appleman contrail criterion
    let zc = 0.93 * c.tropo;
    let t = a.read(&a.t, zc);
    let ri = a.read(&a.rh, zc) * w.sat(t) / w.sat_ice(t);
    if t < w.vap.t0 as f32 - 39.0 {
        o.trail = 0.02 + smooth(0.93, 1.12, ri)
    }
    if c.fire > 0.0 {
        // source: Morton-Taylor-Turner plume, Briggs final rise
        let heat = c.fire * 2000.0;
        let f = w.g * 0.5 * heat * 1e6 / (std::f32::consts::PI * w.cp * a.p[0] / (w.gas * a.t[0]) * a.t[0]);
        let n2 = a.stiff(w, 2.0 * deep, 1.5 * deep).max(2e-5);
        let u = (a.read(&a.u, 1.5 * deep).powi(2) + a.read(&a.v, 1.5 * deep).powi(2)).sqrt().max(1.5);
        let rise =
            (2.6 * (f / (u * n2)).powf(1.0 / 3.0)).min(5.0 * f.powf(0.25) * n2.powf(-0.375)) * 1e-3 + c.mixed;
        let lo = base * 1.15;
        let k = a.at((lo + 1.0).min(12.0));
        let lean = [a.u[k] - a.u[0], a.v[k] - a.v[0]].map(|x| (0.09 * x).clamp(-1.1, 1.1));
        let wet = smooth(lo, lo + 0.6 * deep, rise);
        let top = rise
            .max(if wet > 0.0 && l.cape > 20.0 { rise + wet * 0.8 * (l.el - lo).max(0.0) } else { rise })
            .min(c.tropo + 1.0);
        o.plume = Plume {
            base: lo,
            top: top.max(lo + 0.4),
            wide: (0.35 + 0.17 * (top - lo).max(0.0)).min(3.2),
            on: wet,
            lean,
            smoke: rise.min(lo + 0.5 * (top - lo).max(0.0)).max(0.3),
            heat,
        };
    }
    o
}
impl Cause {
    fn w_rain(&self, w: &World, a: &Air) -> f32 {
        let x = load(w, a, 1.5).clamp(0.0, 5.0);
        x.sqrt().min(x * 4.0) * smooth(0.002, 0.05, x) * w.budget()
    }
    fn lat(&self) -> f32 {
        self.at_lat
    }
    fn tropo_lat(&self) -> f32 {
        self.at_lat
    }
}
