use crate::{field::*, kinds::*, lands::*, almagest_math::*, terrain_noise::*, place::*, rule::*, shape::*, tint};
pub struct Out {
    pub lv: Vec<Field>,
    pub water: Vec<Vec<f32>>,
    pub plants: Vec<[f32; 12]>,
    pub site: Site,
    pub shade: Vec<Map>,
}
/// source: ESTIMATE, hc 40-100 W/m2/K with evaporation
include!("scene/springs.rs");
include!("scene/rings.rs");
pub fn keep(s: &Site) -> f32 {
    let c = &s.clim;
    let p: f32 = c.p.iter().sum();
    let e: f32 = c.e.iter().sum();
    let run: f32 = (0..12).map(|i| (c.p[i] - c.e[i]).max(0.0)).sum::<f32>() + 0.05 * p;
    run / (e - p).max(0.03 * e)
}
pub fn build(l: &dyn Land, size: f32) -> Out {
    built(l, size, false)
}
pub fn built(l: &dyn Land, size: f32, slow: bool) -> Out {
    let site = l.site();
    let seed = l.seed();
    let v = l.view();
    let warm = std::array::from_fn(|i| smooth(0.0, 6.0, site.clim.t[i] - 273.15));
    let warm =
        if warm.iter().sum::<f32>() < 0.5 { std::array::from_fn(|i| if (1..7).contains(&i) { 1.0 } else { 0.0 }) } else { warm };
    let sun = suns(site.lat, 23.44, &warm);
    let mut lv: Vec<Field> = vec![];
    let mut water = vec![];
    let mut shade: Vec<Map> = vec![];
    let ls: Vec<Level> = l.levels().into_iter().map(|e| Level { n: (e.n as f32 * size) as usize, dx: e.dx }).collect();
    let count = ls.len();
    let mut trees: Vec<[f32; 12]> = vec![];
    let a0 = v[3].to_radians();
    for (q, e) in ls.iter().enumerate() {
        let w = e.n as f64 * e.dx as f64;
        let ahead = if q == 0 { 0.0 } else { 0.40 * w };
        let (cx, cy) = (v[0] + ahead * a0.cos(), v[1] + ahead * a0.sin());
        let (x0, y0) = (cx - w / 2.0, cy - w / 2.0);
        let mut h = vec![0f32; e.n * e.n];
        {
            for (j, r) in h.chunks_mut(e.n).enumerate() {
                for i in 0..e.n {
                    r[i] = l.h(x0 + (i as f64 + 0.5) * e.dx as f64, y0 + (j as f64 + 0.5) * e.dx as f64, e.dx as f64) as f32
                }
            }
        }
        let shape = Shape::new(Map::new(e.n, e.dx, x0, y0, h), site.wind, &sun, lv.last().map(|f| &f.shape), keep(&site));
        let hw = l.spring().map(|s| hot(&shape, s));
        let grid = Map::new(e.n, e.dx, x0, y0, vec![0.0; e.n * e.n]);
        let (tm, qm) = hw.map(|(a, b)| (Some(grid.like(a)), Some(grid.like(b)))).unwrap_or((None, None));
        let fill = |s: &mut Spot, x: f64, y: f64, fp: f32| {
            l.fill(s, x, y, fp);
            if let (Some(t), Some(q)) = (&tm, &qm) {
                let t = t.at(x, y);
                s.below = t;
                if t > 1.0 {
                    s.fed = 0.9;
                    s.near = 1.0;
                    if q.at(x, y) < 0.5 {
                        if s.brim > -0.04 {
                            s.brim = 1000.0
                        }
                    } else {
                        s.brim = s.brim.min(-s.pond)
                    }
                }
            }
            let z = [900.0f64, 9000.0, 300.0, 6.0];
            for k in 0..4 {
                let seen = smooth(0.5, 1.5, (z[k] / fp as f64) as f32);
                s.n[k] = noise([x / z[k], y / z[k], k as f64 * 3.3], seed + 500 + k as u32) * [0.7, 0.4, 0.5, 0.7][k] * seen;
                s.lost[k] = [0.5, 0.3, 0.35, 0.5][k] * (1.0 - seen)
            }
        };
        let crowns = if q > 0 && !trees.is_empty() {
            let mut g = vec![1f32; e.n * e.n];
            let ks = all();
            for t in &trees {
                let k = &ks[t[0] as usize];
                let r = (k.rad * t[4]) as f64;
                if r < 0.3 {
                    continue;
                }
                let lai = (7.4 - 0.72 * k.l.b).max(0.7);
                let (a, b) = (
                    ((t[1] as f64 - r - x0) / e.dx as f64).floor().max(0.0) as usize,
                    ((t[1] as f64 + r - x0) / e.dx as f64).ceil().min(e.n as f64) as usize,
                );
                let (c, d) = (
                    ((t[2] as f64 - r - y0) / e.dx as f64).floor().max(0.0) as usize,
                    ((t[2] as f64 + r - y0) / e.dx as f64).ceil().min(e.n as f64) as usize,
                );
                if t[1] as f64 + r < x0 || t[2] as f64 + r < y0 {
                    continue;
                }
                for j in c..d {
                    for i in a..b {
                        let u = ((x0 + (i as f64 + 0.5) * e.dx as f64 - t[1] as f64).powi(2)
                            + (y0 + (j as f64 + 0.5) * e.dx as f64 - t[2] as f64).powi(2))
                        .sqrt()
                            / r;
                        g[j * e.n + i] *= mix(1.0, exp(-0.62 * lai), smooth(1.05, 0.6, u as f32))
                    }
                }
            }
            Some(grid.like(g.iter().map(|x| 1.0 - x).collect()).blur(0.6))
        } else {
            None
        };
        let f = Field::solve(
            &site,
            shape,
            &fill,
            seed,
            crowns.as_ref(),
            lv.last(),
            if q + 1 == count && crowns.is_some() { 2 } else { 3 },
        );
        water.push(
            (0..e.n * e.n)
                .map(|k| {
                    let c = &f.cells[k];
                    if !f.level.is_empty() && !f.level[k].is_nan() {
                        f.level[k]
                    } else if c.p.pond > 0.012 {
                        f.shape.h.v[k] + c.p.pond
                    } else {
                        f32::NAN
                    }
                })
                .collect::<Vec<f32>>(),
        );
        let mut f = f;
        if !f.lift.is_empty() {
            let l = std::mem::take(&mut f.lift);
            for k in 0..l.len() {
                f.shape.h.v[k] += l[k]
            }
        }
        for k in 0..f.cells.len() {
            let b = f.shape.brim.v[k];
            if b < -0.012
                && f.cells[k].p.pond <= 0.012
                && f.cells[k].p.heat < 18.0
                && f.cells[k].p.peat > 0.2
                && f.level.is_empty()
            {
                f.shape.h.v[k] -= b
            }
        }
        shade.push(crowns.unwrap_or_else(|| grid.like(f.cells.iter().map(|c| c.cov.tree).collect())));
        lv.push(f);
        if q + 1 == count.max(2) - 1 || count == 1 {
            trees = stand(&site, &lv, seed, &v, true, &shade, slow);
        }
    }
    let mut plants = trees;
    let mut low = stand(&site, &lv, seed, &v, false, &shade, slow);
    plants.append(&mut low);
    Out { lv, water, plants, site, shade }
}
include!("scene/stand.rs");
include!("scene/encode.rs");
