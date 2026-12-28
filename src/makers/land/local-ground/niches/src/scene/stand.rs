pub fn stand(site: &Site, lv: &[Field], seed: u32, v: &[f64; 8], woody: bool, shade: &[Map], slow: bool) -> Vec<[f32; 12]> {
    let ks = all();
    let a = v[3].to_radians();
    let half = (v[5].to_radians() * 0.5).tan().atan() + 0.10;
    let e = (v[0], v[1]);
    let high = v[2];
    let seen = |x: f64, y: f64, r: f64| {
        let (dx, dy) = (x - e.0, y - e.1);
        let d = dx.hypot(dy);
        d < r * 1.5 || {
            let c = (dx * a.cos() + dy * a.sin()) / d;
            c > (half + (r / d).min(1.0)).min(3.1).cos()
        }
    };
    let at = |x: f64, y: f64| -> (usize, &Cell) {
        for q in (0..lv.len()).rev() {
            let h = &lv[q].shape.h;
            if q == 0 || h.holds(x, y, 0.004) {
                let n = h.n;
                let i = (((x - h.x0) / h.dx as f64) as isize).clamp(0, n as isize - 1) as usize;
                let j = (((y - h.y0) / h.dx as f64) as isize).clamp(0, n as isize - 1) as usize;
                return (q, &lv[q].cells[j * n + i]);
            }
        }
        unreachable!()
    };
    let layers: &[Layer] =
        if woody { &[Layer::Tree] } else { &[Layer::Shrub, Layer::Herb, Layer::Moss, Layer::Litter, Layer::Fungus] };
    let mut out: Vec<[f32; 12]> = vec![];
    let world = lv[0].shape.h.n as f64 * lv[0].shape.h.dx as f64 * 0.49;
    for (li, l) in layers.iter().enumerate() {
        let mut cls: Vec<(f64, Vec<usize>)> = vec![];
        for (i, k) in ks.iter().enumerate() {
            if k.layer != *l || k.on == On::Hot && k.layer == Layer::Film {
                continue;
            }
            let c = (k.rad.max(0.04) as f64).log2().floor();
            match cls.iter_mut().find(|q| q.0 == c) {
                Some(q) => q.1.push(i),
                None => cls.push((c, vec![i])),
            }
        }
        cls.sort_by(|a, b| b.0.total_cmp(&a.0));
        for (ci, (c, set)) in cls.iter().enumerate() {
            let r = 2f64.powf(*c + 0.5);
            let g0 = r * if woody { 0.95 } else { 1.15 };
            let young = if woody { 2 } else { 1 };
            for yg in 0..young {
                let reach = if woody {
                    ((r * 420.0).min(world)).max(60.0) * if yg == 1 { 0.12 } else { 1.0 }
                } else {
                    (r * 190.0).clamp(9.0, 260.0)
                };
                if !woody && reach < 1.6 * high {
                    continue;
                }
                let bands: Vec<(f64, f64, f64)> = if woody {
                    vec![(0.0, reach, 1.0)]
                } else {
                    let q = (16.0 * r).max(2.4 + 0.6 * high);
                    vec![(0.0, q * 2.0, 1.0), (q * 2.0, q * 5.0, 1.7), (q * 5.0, reach.max(q * 5.0), 2.9)]
                };
                for (bi, (r0, r1, f)) in bands.iter().enumerate() {
                    let turf = *l == Layer::Herb && r < 0.2 && bi < 2;
                    let more = if turf { 2.4 / 3.0 } else { 1.0 };
                    let g = g0 * f;
                    let m = (r1 / g).ceil() as i64;
                    let (ci0, cj0) = ((e.0 / g).floor() as i64, (e.1 / g).floor() as i64);
                    for j in cj0 - m..=cj0 + m {
                        for i in ci0 - m..=ci0 + m {
                            let mut rep = 0;
                            let mut reps = 1;
                            while rep < reps {
                                let hh = hash(
                                    i as i32,
                                    j as i32,
                                    (li * 100 + ci * 10 + yg) as i32 + 1000 * bi as i32 + 100000 * rep,
                                    seed + 9000,
                                );
                                rep += 1;
                                let x = (i as f64 + 0.08 + 0.84 * h01(hh, 1)) * g;
                                let y = (j as f64 + 0.08 + 0.84 * h01(hh, 2)) * g;
                                let d = (x - e.0).hypot(y - e.1);
                                if d < *r0 || d >= *r1 || !seen(x, y, if woody { 45.0 } else { 0.4 + r }) {
                                    continue;
                                }
                                let (q, c) = at(x, y);
                                if rep == 1 && !woody && c.p.slope > 1.0 {
                                    reps = (1.0 + c.p.slope * c.p.slope).sqrt().min(9.0) as i32
                                }
                                if rep == 1 && turf {
                                    reps *= 3
                                }
                                let crown = shade[q].at(x, y);
                                let l0 = if woody {
                                    if yg == 1 {
                                        mix(1.0, c.floor / c.p.light.max(1e-3), crown.min(1.0))
                                    } else {
                                        1.0
                                    }
                                } else {
                                    (1.0 - crown).max(c.floor / c.p.light.max(1e-3) * 0.6).min(1.0)
                                };
                                let open = (1.0 - c.cov.tree).max(0.04);
                                let under = smooth(0.15, 0.85, 1.0 - l0);
                                let share = match l {
                                    Layer::Tree => {
                                        if yg == 1 {
                                            0.14 * c.cov.tree * smooth(0.02, 0.3, c.cov.tree)
                                        } else {
                                            c.cov.tree
                                        }
                                    }
                                    Layer::Shrub => mix(c.cov.shrub / open, c.under[0], under),
                                    Layer::Herb => mix(c.cov.herb / open, c.under[1], under),
                                    Layer::Moss => mix(c.cov.moss / open, c.under[2] * (1.0 - 0.6 * c.under[1]), under),
                                    Layer::Litter => 0.8 * under * smooth(0.0, 0.05, c.p.soil),
                                    _ => 1.0,
                                }
                                .clamp(0.0, 0.97);
                                if share < 0.002 {
                                    continue;
                                }
                                if !woody && c.cov.snow > 0.55 && *l != Layer::Shrub {
                                    continue;
                                }
                                let (lush, starved, front) =
                                    if site.world.known() && *l != Layer::Tree { ring(x, y, seed) } else { (0.0, 0.0, 0.0) };
                                let mut p = c.p;
                                let rk = ks
                                    .iter()
                                    .position(|k| k.layer == Layer::Fungus && k.on == On::Soil && k.life > 20.0)
                                    .expect("kinds.tsv includes a perennial soil fungus");
                                let suits = smooth(0.08, 0.35, fit(&ks[rk], &p, p.light * l0)) * smooth(0.3, 0.6, c.cov.herb);
                                p.n = (p.n + 2.6 * lush * suits).min(9.0);
                                {
                                    let t = &c.top[*l as usize];
                                    let (mut a, mut b) = (0f32, 0f32);
                                    for z in t {
                                        if z.1 > 0.0 {
                                            a += z.1;
                                            if set.contains(&(z.0 as usize)) {
                                                b += z.1
                                            }
                                        }
                                    }
                                    let part = if *l == Layer::Litter { 1.0 } else { (b + 1.6 * (1.0 - a)).max(0.03).min(1.0) };
                                    let rm = r / 1.414 * f * if woody { 0.5 } else { 0.45 };
                                    let most = if *l == Layer::Fungus {
                                        (9.0 * front).max(0.4) as f64 * g * g
                                    } else if yg == 1 {
                                        share as f64 * g * g / 9.0
                                    } else {
                                        -ln((1.0 - share.min(0.95)).max(1e-3)) as f64 * part as f64 * g * g / (3.1416 * rm * rm)
                                            * more
                                    };
                                    if !slow && h01(hh, 5) > most || slow && most < 1e-3 {
                                        continue;
                                    }
                                }
                                let mx = compete(site, &p, &c.cov, l0, &|z| clump(z, x, y, seed, 0.3), Some(*l));
                                let sum: f32 = set.iter().map(|k| mx.share[*k]).sum();
                                if sum <= 1e-4 && *l != Layer::Litter {
                                    continue;
                                }
                                if slow && *l != Layer::Litter && *l != Layer::Fungus {
                                    for z in set {
                                        let sh = mx.share[*z];
                                        if sh < 1e-3 {
                                            continue;
                                        }
                                        let k = &ks[*z];
                                        let hk = hash(hh as i32, *z as i32, 5, seed + 77);
                                        let size = if woody {
                                            if yg == 1 {
                                                0.10 + 0.22 * h01(hk, 4)
                                            } else {
                                                0.72 + 0.42 * h01(hk, 4)
                                            }
                                        } else {
                                            0.72 + 0.5 * h01(hk, 4)
                                        };
                                        let rad = (k.rad as f64 * size * f).max(0.02);
                                        let per = if yg == 1 {
                                            share as f64 * sh as f64 * g * g / 9.0
                                        } else {
                                            -ln((1.0 - share.min(0.95)).max(1e-3)) as f64 * sh as f64 * g * g
                                                / (3.1416 * rad * rad)
                                                * if *l == Layer::Herb { more } else { 1.0 }
                                        };
                                        let up = smooth(0.0, 1.0, ((1.15 * per - h01(hk, 5)) / (0.35 * per + 0.02)) as f32);
                                        if up < 0.04 {
                                            continue;
                                        }
                                        let (x, y) = (x + (h01(hk, 1) - 0.5) * g * 0.7, y + (h01(hk, 2) - 0.5) * g * 0.7);
                                        let (q, c) = at(x, y);
                                        if c.p.pond > 0.05 {
                                            continue;
                                        }
                                        let s = &lv[q].shape;
                                        let (gx, gy) = s.slope(x, y);
                                        let old = size as f32 * up;
                                        out.push([
                                            *z as f32,
                                            x as f32,
                                            y as f32,
                                            s.h.at(x, y),
                                            old * if woody { 1.0 } else { *f as f32 },
                                            (h01(hk, 6) * std::f64::consts::TAU) as f32,
                                            gx,
                                            gy,
                                            0.0,
                                            (hk >> 9) as f32,
                                            c.p.t,
                                            c.sit,
                                        ])
                                    }
                                    continue;
                                }
                                let mut u = h01(hh, 3) as f32 * sum;
                                let mut pick = set[set.len() - 1];
                                if *l == Layer::Litter {
                                    let ne: f32 = c.top[0]
                                        .iter()
                                        .filter(|t| t.1 > 0.0)
                                        .map(|t| {
                                            if ks[t.0 as usize].cold < -8.0
                                                && ks[t.0 as usize].r.b < 5.2
                                                && ks[t.0 as usize].l.b != 7.0
                                            {
                                                t.1
                                            } else {
                                                0.0
                                            }
                                        })
                                        .sum();
                                    let nm = if (h01(hh, 3) as f32) < ne { "needles" } else { "twigs" };
                                    pick = id(nm);
                                    if !set.contains(&pick) {
                                        continue;
                                    }
                                } else {
                                    for k in set {
                                        u -= mx.share[*k];
                                        if u <= 0.0 {
                                            pick = *k;
                                            break;
                                        }
                                    }
                                }
                                let k = &ks[pick];
                                let part = if *l == Layer::Litter { 0.6 } else { sum };
                                let old = if woody {
                                    if yg == 1 {
                                        0.10 + 0.22 * h01(hh, 4)
                                    } else {
                                        (0.72 + 0.42 * h01(hh, 4))
                                            * mix(0.35, 1.0, smooth(0.1, 0.85, p.stage)) as f64
                                            * mix(0.45, 1.0, smooth(6.0, 9.0, p.season)) as f64
                                            * mix(0.62, 1.0, smooth(0.15, 0.9, p.soil)) as f64
                                    }
                                } else {
                                    (0.72 + 0.5 * h01(hh, 4))
                                        * mix(0.8, 1.35, lush * suits) as f64
                                        * (1.0 - 0.45 * starved * suits) as f64
                                };
                                let rad = (k.rad as f64 * if woody { old.powf(0.8) } else { old } * f).max(0.02);
                                let mut per = -ln((1.0 - share.min(0.95) * if *l == Layer::Tree { 1.0 } else { 1.0 }).max(1e-3))
                                    as f64
                                    * part as f64
                                    * g
                                    * g
                                    / (3.1416 * rad * rad);
                                if *l == Layer::Herb && k.h > 0.0 {
                                    per *= (1.0 - 0.7 * starved * suits) as f64 * if k.rad < 0.12 { 0.75 } else { 0.9 } * more
                                }
                                if *l == Layer::Fungus {
                                    let ring = if pick == rk { front * suits * 9.0 } else { 0.35 * mx.fungi };
                                    per = (ring * part) as f64 * g * g * if *f > 1.0 { 1.0 } else { 1.0 }
                                }
                                if yg == 1 {
                                    per = share as f64 * g * g / 9.0
                                }
                                if h01(hh, 5) > per {
                                    continue;
                                }
                                let s = &lv[q].shape;
                                let water = c.p.pond > 0.05;
                                if water && !(k.on == On::Water || k.f.b > 9.9 || c.p.pond < 0.25 * k.h) {
                                    continue;
                                }
                                let float = k.on == On::Water && k.h < 0.1;
                                let z = if float && !lv[q].level.is_empty() {
                                    let h = &s.h;
                                    let k = (((y - h.y0) / h.dx as f64) as usize).min(h.n - 1) * h.n
                                        + (((x - h.x0) / h.dx as f64) as usize).min(h.n - 1);
                                    if lv[q].level[k].is_nan() {
                                        continue;
                                    }
                                    lv[q].level[k]
                                } else {
                                    s.h.at(x, y) + if float { c.p.pond } else { 0.0 }
                                };
                                let (gx, gy) = if float { (0.0, 0.0) } else { s.slope(x, y) };
                                out.push([
                                    pick as f32,
                                    x as f32,
                                    y as f32,
                                    z,
                                    old as f32 * if woody { 1.0 } else { *f as f32 },
                                    (h01(hh, 6) * std::f64::consts::TAU) as f32,
                                    gx,
                                    gy,
                                    if woody { smooth(0.35, 0.95, c.cov.tree) } else { 0.0 },
                                    (hh >> 9) as f32,
                                    c.p.t,
                                    c.sit,
                                ])
                            }
                        }
                    }
                }
            }
        }
    }
    if woody && !slow {
        out.sort_by(|a, b| (ks[b[0] as usize].rad * b[4]).total_cmp(&(ks[a[0] as usize].rad * a[4])).then(a[1].total_cmp(&b[1])));
        let g = 6.0f32;
        let mut grid: std::collections::HashMap<(i32, i32), Vec<(f32, f32, f32)>> = Default::default();
        out.retain(|t| {
            let r = ks[t[0] as usize].rad * t[4];
            let c = ((t[1] / g).floor() as i32, (t[2] / g).floor() as i32);
            let w = (r / g).ceil() as i32 + 3;
            for j in -w..=w {
                for i in -w..=w {
                    if let Some(l) = grid.get(&(c.0 + i, c.1 + j)) {
                        for o in l {
                            let d = (o.0 - t[1]).hypot(o.1 - t[2]);
                            if d < 0.52 * (o.2 + r) && r > 0.3 * o.2 || d < 0.35 + 0.05 * o.2 {
                                return false;
                            }
                        }
                    }
                }
            }
            grid.entry(c).or_default().push((t[1], t[2], r));
            true
        })
    }
    out
}
