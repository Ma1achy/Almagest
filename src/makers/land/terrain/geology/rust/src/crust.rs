use crate::{globe::*, grid::*, math::*, plates::*, record::*, solve::DIR};

#[path = "vent_heat.rs"]
mod vent_heat;

pub const NODE: usize = 13;

pub const PLATE: usize = 8;

pub const PARTING: f32 = 1.0;
pub const MEETING: f32 = 2.0;
pub const SLIDING: f32 = 3.0;

pub struct Below {
    pub nodes: Vec<f32>,
    pub plates: Vec<f32>,
    pub vents: Vec<f32>,
    pub edges: Vec<f32>,
    pub ages: Vec<f32>,
}

fn node(n: usize, i: usize) -> V {
    let w = n + 1;
    let (f, r) = (i / (w * w), i % (w * w));
    let (u, v) = (2.0 * (r % w) as f32 / n as f32 - 1.0, 2.0 * (r / w) as f32 / n as f32 - 1.0);
    let s = if f & 1 == 1 { -1.0 } else { 1.0 };
    let mut d = [0.0; 3];
    let a = f / 2;
    d[a] = s;
    d[(a + 1) % 3] = u;
    d[(a + 2) % 3] = v;
    unit(d)
}
fn bell(x: f32) -> f32 {
    exp(-x * x)
}

fn floats(t: f32, age: f32) -> f32 {
    let a = age.max(0.0);
    let dp = if a < 20.0 { 2600.0 + 365.0 * a.sqrt() } else { 5651.0 - 2473.0 * exp(-0.0278 * a) };
    mix(-dp + t * 168.0 * smooth(0.0, 4.0, t), (t - 36.0) * 152.0 + 380.0, smooth(7.0, 17.0, t))
}
/// source: Bird & Kagan 2004 (depths/corners ESTIMATE; /yr/km, mm/yr)
fn shocks(kind: f32, land: bool, v: f32) -> f32 {
    let (lock, corner, dip) = match (kind as u32, land) {
        (1, false) => (0.13, 5.86, 2.1),
        (1, true) => (6.8, 7.64, 2.1),
        (2, false) => (18.0, 9.58, 4.2),
        (2, true) => (18.0, 8.46, 3.1),
        (_, false) => (1.9, 6.55, 1.0),
        _ => (8.6, 8.01, 1.05),
    };
    let stiff = if kind == MEETING && !land { 4.9e10f64 } else { 2.8e10 };
    let moment = stiff * lock * 1e3 * dip * v as f64 * 1e-3 * 1e3;
    let size = |m: f64| (1.5 * m + 9.05) * std::f64::consts::LN_10;
    exp((moment.max(1.0).ln() + 0.35f64.ln() - 0.65 * size(5.0) - 0.35 * size(corner) - 0.891f64.ln()) as f32)
}

const SLIVER: usize = 12;
fn whole(cr: &mut Crust) {
    let c = cr.owner.len();
    let mut seen = vec![false; c];
    for i in 0..c {
        if seen[i] {
            continue;
        }
        seen[i] = true;
        let p = cr.owner[i];
        let mut patch = vec![i];
        let mut k = 0;
        let mut round = vec![0u32; cr.plates.len()];
        while k < patch.len() {
            for q in cr.g.nb[patch[k]] {
                let q = q as usize;
                if cr.owner[q] != p {
                    round[cr.owner[q] as usize] += 1
                } else if !seen[q] {
                    seen[q] = true;
                    patch.push(q)
                }
            }
            k += 1
        }
        if patch.len() < SLIVER {
            let to = (0..round.len())
                .max_by_key(|&z| (round[z], std::cmp::Reverse(z)))
                .expect("a patch of cells has plates round it");
            if round[to] > 0 {
                for &z in &patch {
                    cr.owner[z] = to as u16
                }
            }
        }
    }
}

#[cfg(test)]
pub fn below(rc: &Rec, coarse: usize, fine: usize, every: usize) -> Below {
    steps::finish(below_steps(rc, coarse, fine, every))
}
pub async fn below_steps(rc: &Rec, coarse: usize, fine: usize, every: usize) -> Below {
    let mut ages = vec![];
    let w = coarse + 1;
    let mut at = None;
    let cr = evolve(rc, coarse, every, &mut |ago, grid, own, c, plates| {
        let at = at.get_or_insert_with(|| {
            (0..6 * w * w).map(|i| grid.cell(node(coarse, i))).collect::<Vec<_>>()
        });
        let now = c.iter().map(|z| z.born).fold(0.0, f32::max);
        ages.push(ago);
        for p in plates {
            for r in &p.r {
                ages.extend(r.map(|x| x as f32))
            }
        }
        for &i in at.iter() {
            ages.push(own[i] as f32);
            ages.push(floats(c[i].thick, now - c[i].born))
        }
    }).await;
    steps::pause().await;
    let mut cr = cr;
    whole(&mut cr);
    let (mut s, cr, own, nt) = Struct::of(rc, cr, fine).await;
    steps::pause().await;
    let (n, c) = (fine, 6 * fine * fine);
    let km = rc.radius * 1e-3;
    let dx = (rc.radius * 1.5708 / n as f64) as f32;
    if s.lid.plates > 1 {
        for i in 0..c {
            s.float[i] -= 0.15
                * (s.cover[i] - 900.0)
                * smooth(14.0, 30.0, s.thick[i])
                * (1.0 - smooth(3.0, 12.0, s.strain[i]))
        }
    }
    let w = n + 1;
    let cells = 6 * w * w;
    let spots = steps::collect(cells, 2048, |i| {
        let d = node(n, i);
        (d, Spot::at(n, d))
    }).await;
    let relief = steps::collect(cells, 1024, |i| {
        let (d, at) = &spots[i];
        let deformation = s.deformation(at);
        (s.over_float(*d, at, dx, || deformation), deformation)
    }).await;
    // source: Jacobian of central projection from a cube face to the unit sphere; the nodes of an edge stand on two faces
    let share = |i: usize| {
        let (x, y) = (i % w, i / w % w);
        let m = spots[i].0.map(f32::abs).into_iter().fold(0.0, f32::max);
        let half = |x: usize| if x == 0 || x == n { 0.5 } else { 1.0 };
        m * m * m * half(x) * half(y)
    };
    // Rain wears land down to near its sea and no lower: old plains lie some hundred metres over it, wherever that is (the freeboard of continents, Wise 1974). Ranges stand on their roots
    for turn in 0..if s.lid.plates > 1 && rc.rain > 0.0 { 4 } else { 1 } {
        if rc.sea > 0.0 {
            let mut v = steps::collect(cells, 8192, |i| (s.floating(&spots[i].1) + relief[i].0, share(i))).await;
            if let Some(level) = shoreline(&mut v, rc.sea) {
                s.sea = -level;
            }
        }
        if turn == 3 || rc.sea <= 0.0 {
            break;
        }
        steps::pause().await;
        let mut flat: Vec<f32> =
            (0..c).filter(|&i| s.thick[i] > 28.0 && s.strain[i] < 3.0).map(|i| s.float[i] + s.sea).collect();
        if flat.is_empty() {
            break;
        }
        let middle = flat.len() / 2;
        let (_, median, _) = flat.select_nth_unstable_by(middle, f32::total_cmp);
        let over = *median - 320.0;
        if over < 20.0 {
            break;
        }
        for i in 0..c {
            s.float[i] -= over * smooth(14.0, 30.0, s.thick[i]) * (1.0 - 0.7 * smooth(3.0, 14.0, s.strain[i]))
        }
    }
    steps::pause().await;
    let mut edge = vec![[0f32; 3]; c];
    let mut src = vec![];
    if s.lid.plates > 1 {
        let mut pair = vec![[0u16; 2]; c];
        let mut over = vec![[0f32; 3]; c];
        for i in 0..c {
            for q in 0..4 {
                let j = nt.nb[i][q];
                if j == u32::MAX || own[j as usize] == own[i] {
                    continue;
                }
                let (a, b) = (own[i], own[j as usize]);
                let z = [a.min(b) + 1, a.max(b) + 1];
                if pair[i][0] == 0 {
                    pair[i] = z;
                    src.push(i as u32)
                }
                if pair[i] == z {
                    let e = unit(sub(s.dir[j as usize], s.dir[i]));
                    over[i] = mad(over[i], e, if a < b { 1.0 } else { -1.0 })
                }
            }
        }
        let mut was = vec![[0f32; 3]; c];
        for _ in 0..(3e5 / dx).powi(2) as usize {
            steps::pause().await;
            std::mem::swap(&mut was, &mut over);
            for &i in &src {
                let i = i as usize;
                let mut o = was[i];
                for q in 0..8 {
                    let j = nt.nb[i][q];
                    if j != u32::MAX && pair[j as usize] == pair[i] {
                        o = mad(o, was[j as usize], 1.0)
                    }
                }
                over[i] = scale(o, 0.2)
            }
        }
        for &i in &src {
            let i = i as usize;
            let o = mad(over[i], s.dir[i], -dot(over[i], s.dir[i]));
            if len(o) < 1e-9 {
                continue;
            }
            let v = rel(
                &cr.plates[pair[i][0] as usize - 1],
                &cr.plates[pair[i][1] as usize - 1],
                d3(s.dir[i]),
                km,
            );
            let near = ddot(v, d3(unit(o))) as f32;
            let all = ddot(v, v).sqrt() as f32;
            let land =
                s.thick[i] > 14.0 && nt.nb[i].iter().all(|&k| k == u32::MAX || s.thick[k as usize] > 14.0);
            let kind = if near.abs() < 0.5 * all {
                SLIDING
            } else if near > 0.0 {
                MEETING
            } else {
                PARTING
            };
            edge[i] = [kind, all, shocks(kind, land, all)];
        }
    }
    steps::pause().await;
    let mut edges = vec![];
    if s.lid.plates > 1 {
        for i in 0..c {
            let (f, y, x) = (i / (n * n), i / n % n, i % n);
            for q in 0..4 {
                let j = nt.nb[i][q];
                if j == u32::MAX || (j as usize) < i || own[j as usize] == own[i] {
                    continue;
                }
                let (dx, dy) = DIR[q];
                let e = if edge[i][1] >= edge[j as usize][1] { edge[i] } else { edge[j as usize] };
                if e[0] == 0.0 {
                    continue;
                }
                let (mx, my) = (x as f64 + 0.5 + 0.5 * dx as f64, y as f64 + 0.5 + 0.5 * dy as f64);
                let (tx, ty) = (0.5 * dy as f64, 0.5 * dx as f64);
                edges.extend(chart(f, mx - tx, my - ty, n));
                edges.extend(chart(f, mx + tx, my + ty, n));
                edges.extend([e[0], e[1]])
            }
        }
    }
    let far = 1.5e6;
    let (gap, by) = nearest_steps(&nt, &s.dir, rc.radius, &src, far).await;
    // volcanoes warm the ground about them; the floor cools as it ages (Stein and Stein 1992), old land gives less than young (PRIOR); all by the world's own heat
    let hot = rc.heat / 0.09;
    let mut nodes = vec![0f32; cells * NODE];
    let out = P(nodes.as_mut_ptr());
    let vents = vent_heat::active(&s, km, hot);
    steps::rows(6 * w, 4, |r| {
        let row_of = &spots[r * w..(r + 1) * w];
        let directions: Vec<_> = row_of.iter().map(|x| x.0).collect();
        let row = out.slice(r * w * NODE, w * NODE);
        for (i, (d, at)) in row_of.iter().enumerate() {
            let d = *d;
            let k = cell_of(n, d);
            let o = &mut row[i * NODE..][..NODE];
            let e = if by[k] == u32::MAX { [0.0; 3] } else { edge[by[k] as usize] };
            let (height, shape) = relief[r * w + i];
            let [floor, built, fold, distance] = at.channels(|j| [s.floor[j], s.built[j], s.fold[j], gap[j]]);
            let x = distance.max(0.0) * 1e-3;
            o[0] = s.floating(at) + height + s.sea;
            o[1] = shape.thick.max(0.0);
            o[2] = if s.floor[k] < 0.0 { -1.0 } else { floor.max(0.0) };
            o[3] = shape.strain.max(0.0);
            o[4] = built.max(0.0);
            o[5] = own[k] as f32;
            o[6] = e[0];
            o[7] = e[1];
            o[8] = x;

            o[9] = if s.lid.plates > 1 {
                hot * if s.floor[k] >= 0.0 {
                    let a = floor.max(0.5);
                    if a < 55.0 {
                        0.51 / a.sqrt()
                    } else {
                        0.048 + 0.096 * exp(-0.0278 * a)
                    }
                } else {
                    0.05 + 0.03 * exp(-built.max(0.0) / 250.0)
                        + 0.05 * bell(shape.rift / 6e4) * smooth(0.2, 3.0, shape.open)
                }
            } else {
                rc.heat
            };
            let wide = if e[0] == MEETING { 130.0 } else { 45.0 };
            o[10] = if e[0] > 0.0 {
                e[2] * bell(x / wide) / (1.772 * wide) * 1e4
            } else {
                0.0
            };
            o[11] = if s.lid.plates > 1 { uplift_at(shape.strain, built, fold, shape.rift, shape.open) } else { 0.0 };
            o[12] = fold;
        }
        vent_heat::warm(&vents, &directions, row, km as f32);
    }).await;
    steps::pause().await;
    let np = cr.plates.len();
    let mut plates = vec![0f32; np * PLATE];
    let all: f32 = nt.area.iter().sum();
    for i in 0..c {
        let p = &mut plates[own[i] as usize * PLATE..][..PLATE];
        let a = nt.area[i] / all;
        for k in 0..3 {
            p[3 + k] += a * s.dir[i][k]
        }
        p[6] += a;
        if s.floor[i] < 0.0 {
            p[7] += a
        }
    }
    for (k, z) in cr.plates.iter().enumerate() {
        let p = &mut plates[k * PLATE..][..PLATE];
        let m = unit([p[3], p[4], p[5]]);
        for q in 0..3 {
            p[q] = z.w[q] as f32;
            p[3 + q] = m[q]
        }
        p[7] /= p[6].max(1e-9)
    }
    let vents = s
        .vents
        .iter()
        .flat_map(|v| {
            let (r, h) = s.vent_size(v);
            [v.d[0] as f32, v.d[1] as f32, v.d[2] as f32, v.age, v.vol, v.kind as f32, r, h]
        })
        .collect();
    Below { nodes, plates, vents, edges, ages }
}
