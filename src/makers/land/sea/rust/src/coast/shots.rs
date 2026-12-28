use super::{vector::V, map::*, site::*};
use crate::core::*;
#[derive(Clone, Debug)]
pub struct Shot {
    pub site: u8,
    pub hs: f32,
    pub period: f32,
    pub way: f32,
    pub u: f32,
    pub wind: f32,
    pub fetch: f32,
    pub tide: f32,
    pub n: usize,
    pub cx: f32,
    pub cy: f32,
    pub half: f32,
    pub at: [f32; 2],
    pub z: f32,
    pub az: f32,
    pub pitch: f32,
    pub fov: f32,
    pub el: f32,
    pub az_sun: f32,
    pub sky: &'static str,
    pub base: f32,
    pub range: f32,
    pub chl: f32,
    pub t: f64,
    pub nets: Option<[f32; 3]>,
    pub tn: usize,
    pub th: f32,
    pub dense: f32,
    pub mist: f32,
    pub linger: f32,
    pub seed: u32,
    pub deep: f32,
    pub meet: [f32; 3],
}
pub fn shot(name: &str) -> Option<Shot> {
    let d = Shot {
        site: 0,
        hs: 1.6,
        period: 13.0,
        way: 184.0,
        u: 3.5,
        wind: 20.0,
        fetch: 2e4,
        tide: 0.0,
        n: 640,
        cx: 220.0,
        cy: 60.0,
        half: 300.0,
        at: [-9.0, 0.0],
        z: 2.3,
        az: 62.0,
        pitch: -5.0,
        fov: 58.0,
        el: 9.0,
        az_sun: 40.0,
        sky: "gold",
        base: 1000.0,
        range: 30.0,
        chl: 0.5,
        t: 4000.0,
        nets: None,
        tn: 700,
        th: 90.0,
        dense: 1.0,
        mist: 1.0,
        linger: 1.0,
        seed: 4,
        deep: 8.0,
        meet: [98.0, 60.0, -0.4],
    };
    Some(match name {
        "strand" => Shot {
            hs: 1.9,
            at: [-16.0, 0.0],
            z: 3.0,
            az: 47.0,
            pitch: -3.5,
            fov: 50.0,
            az_sun: 118.0,
            meet: [60.0, 90.0, 0.0],
            ..d
        },
        "strand-low" => Shot { z: 1.3, at: [-3.0, 0.0], az: 40.0, pitch: -3.0, fov: 50.0, ..d },
        "strand-air" => Shot {
            z: 300.0,
            at: [60.0, -180.0],
            az: 78.0,
            pitch: -38.0,
            fov: 60.0,
            n: 900,
            half: 420.0,
            cy: 150.0,
            el: 38.0,
            sky: "fair",
            ..d
        },
        "stack" => Shot {
            site: 1,
            hs: 4.2,
            period: 14.0,
            way: 187.0,
            u: 9.0,
            wind: 200.0,
            fetch: 8e4,
            n: 700,
            cx: 10.0,
            cy: 0.0,
            half: 190.0,
            deep: 9.5,
            meet: [13.0, -12.0, -1.0],
            at: [-16.0, -104.0],
            z: 8.0,
            az: 82.0,
            pitch: 2.0,
            fov: 46.0,
            el: 9.0,
            az_sun: 158.0,
            chl: 0.7,
            tn: 900,
            th: 120.0,
            seed: 11,
            ..d
        },
        "storm" => Shot {
            site: 2,
            hs: 5.2,
            period: 13.5,
            way: 180.0,
            u: 17.0,
            wind: 190.0,
            fetch: 3e5,
            n: 760,
            cx: 95.0,
            cy: 60.0,
            half: 230.0,
            deep: 17.0,
            meet: [20.0, 0.0, -1.2],
            at: [34.0, -128.0],
            z: 24.0,
            az: 97.0,
            pitch: -5.0,
            fov: 56.0,
            el: 14.0,
            az_sun: 28.0,
            sky: "storm",
            range: 22.0,
            chl: 1.0,
            tn: 1000,
            th: 260.0,
            mist: 0.7,
            seed: 13,
            ..d
        },
        "shingle" => Shot {
            site: 3,
            hs: 1.1,
            period: 8.5,
            way: 176.0,
            u: 5.0,
            wind: 10.0,
            n: 700,
            cx: 60.0,
            cy: 20.0,
            half: 95.0,
            deep: 5.0,
            meet: [5.0, 9.0, 0.0],
            at: [-7.0, 0.0],
            z: 2.35,
            az: 58.0,
            pitch: -14.0,
            fov: 58.0,
            el: 9.0,
            az_sun: 62.0,
            seed: 15,
            ..d
        },
        "pass" => Shot {
            site: 4,
            hs: 1.8,
            period: 12.5,
            way: 183.0,
            u: 5.0,
            wind: 200.0,
            n: 1100,
            cx: 30.0,
            cy: 20.0,
            half: 430.0,
            deep: 24.0,
            meet: [40.0, 80.0, 0.0],
            at: [-60.0, -230.0],
            z: 330.0,
            az: 82.0,
            pitch: -52.0,
            fov: 62.0,
            el: 38.0,
            az_sun: 200.0,
            sky: "fair",
            range: 45.0,
            chl: 0.12,
            linger: 0.38,
            seed: 6,
            ..d
        },
        "cove" => Shot {
            site: 5,
            hs: 0.075,
            period: 5.0,
            way: 180.0,
            u: 2.2,
            wind: 170.0,
            fetch: 4e3,
            n: 460,
            cx: 26.0,
            cy: 0.0,
            half: 46.0,
            deep: 5.0,
            meet: [6.0, 0.0, 0.0],
            at: [-3.5, -5.0],
            z: 1.9,
            az: 24.0,
            pitch: -13.0,
            fov: 62.0,
            el: 38.0,
            az_sun: 118.0,
            sky: "fair",
            range: 45.0,
            chl: 0.12,
            nets: Some([8.0, 14.0, 4.0]),
            tn: 1100,
            th: 60.0,
            mist: 0.2,
            seed: 17,
            ..d
        },
        "pool" => Shot {
            site: 6,
            hs: 0.7,
            period: 9.0,
            way: 180.0,
            u: 3.5,
            wind: 185.0,
            fetch: 1e4,
            tide: -0.45,
            n: 460,
            cx: 22.0,
            cy: 0.0,
            half: 40.0,
            deep: 6.0,
            meet: [6.0, 1.0, -0.6],
            at: [-3.7, -2.5],
            z: 2.25,
            az: 44.0,
            pitch: -25.0,
            fov: 62.0,
            el: 9.0,
            az_sun: 66.0,
            nets: Some([3.5, 6.0, 3.0]),
            tn: 1400,
            th: 26.0,
            mist: 0.5,
            seed: 19,
            ..d
        },
        "isle" => Shot {
            site: 7,
            hs: 2.0,
            period: 11.0,
            way: 180.0,
            u: 6.0,
            wind: 190.0,
            fetch: 5e4,
            n: 1200,
            cx: 0.0,
            cy: 0.0,
            half: 620.0,
            deep: 16.0,
            meet: [120.0, 0.0, 0.0],
            at: [-560.0, -520.0],
            z: 520.0,
            az: 44.0,
            pitch: -34.0,
            fov: 60.0,
            el: 38.0,
            az_sun: 100.0,
            sky: "fair",
            range: 45.0,
            chl: 0.2,
            tn: 900,
            th: 760.0,
            seed: 21,
            ..d
        },
        "far" => Shot {
            z: 2600.0,
            at: [900.0, -2600.0],
            az: 100.0,
            pitch: -36.0,
            fov: 50.0,
            n: 1200,
            half: 700.0,
            cx: 500.0,
            el: 38.0,
            sky: "fair",
            range: 60.0,
            ..d
        },
        _ => return None,
    })
}
pub fn solve(v: &Shot, site: &Site) -> Map {
    let half = v.half;
    let tx = 2.0 * half / v.n as f32;
    let top = if site.rock.is_empty() { None } else { Some(site.tops((v.n / 2).max(200), v.cx, v.cy, half)) };
    let _ = tx;
    let mid = |x: f32, y: f32| -> (f32, f32) {
        let b = site.sand(x, y, tx).z;
        let mut z = b;
        let mut hard = 0.0;
        if let Some(t) = &top {
            let r = t.read(x.clamp(v.cx - half, v.cx + half), y.clamp(v.cy - half, v.cy + half));
            if r[1] > 0.5 && r[0] > b {
                z = r[0];
                hard = 1.0;
                if r[0] > v.tide + 0.4 {
                    let a = site.solid(V(x, y, v.tide - 0.2));
                    if a.0 < 0.0 {
                        z = z.min(v.tide - 1.0).max(b);
                    }
                }
            }
        }
        if hard > 0.5 && z - v.tide > -(0.12 + 0.25 * v.hs) {
            z = z.max(v.tide + 0.2);
        }
        (z - v.tide, hard)
    };
    let mut pg: Page<2> = Page::new(v.n, v.cx, v.cy, half);
    {
        let q = Page::<1> { n: v.n, cx: v.cx, cy: v.cy, half, d: vec![] };
        par(&mut pg.d, v.n, |j, r| {
            for (i, o) in r.iter_mut().enumerate() {
                let (x, y) = q.place(i, j);
                let (a, b) = mid(x, y);
                *o = [a, b];
            }
        });
    }
    let bed = |x: f32, y: f32| pg.read(x, y)[0];
    let hard = |x: f32, y: f32| if pg.read(x, y)[1] > 0.5 { 1.0 } else { 0.0 };
    Map::solve(&Input {
        n: v.n,
        cx: v.cx,
        cy: v.cy,
        half,
        swell: super::map::Swell { hs: v.hs, period: v.period, dir: v.way.to_radians() },
        bed: &bed,
        hard: &hard,
        g: 9.81,
    })
}
