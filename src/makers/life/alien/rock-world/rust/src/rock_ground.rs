use super::*;

pub fn grown(s: &mut Scene, p: &Plan, cell: f32) -> (usize, usize) {
    let b = Block::new(p.clone());
    let m = b.mesh(None, cell);
    let k = s.add(m);
    s.blocks.push(b);
    (k, s.blocks.len() - 1)
}
pub fn lamps(s: &mut Scene, l: &Land, mid: V, r: f32, cell: f32) {
    let n = (2.0 * r / cell) as usize;
    let rows = par(n, |j| {
        let mut o = vec![];
        for i in 0..n {
            let (x, y) = (mid.0 - r + (i as f32 + 0.5) * cell, mid.1 - r + (j as f32 + 0.5) * cell);
            if l.bank(x, y) > cell {
                continue;
            }
            let mut e = V::default();
            let mut hot = 0.0;
            const K: usize = 6;
            for a in 0..K {
                for b in 0..K {
                    let (u, v) = (
                        x + ((a as f32 + 0.5) / K as f32 - 0.5) * cell,
                        y + ((b as f32 + 0.5) / K as f32 - 0.5) * cell,
                    );
                    if l.on_melt(u, v) {
                        let t = l.heat(u, v);
                        e += glow(t);
                        hot += planck(HEAT[0], t);
                    }
                }
            }
            let e = e * (0.92 / (K * K) as f32);
            if e.lum() > 1e-6 {
                o.push(Lamp {
                    p: V(x, y, l.top(x, y) + 0.05),
                    n: {
                        let e = 0.6;
                        V(l.top(x - e, y) - l.top(x + e, y), l.top(x, y - e) - l.top(x, y + e), 2.0 * e)
                            .unit()
                    },
                    area: cell * cell,
                    half: cell * 0.5,
                    l: e,
                    hot: hot * 0.9 / (K * K) as f32,
                });
            }
        }
        o
    })
    .concat();
    s.lamps.extend(rows);
}
pub fn strew(
    s: &mut Scene,
    l: &Land,
    kinds: &[(usize, usize, f32, f32)],
    seed: u64,
    mid: V,
    r: f32,
    lo: f32,
    hi: f32,
    pow: f32,
    n: usize,
    keep: &(dyn Fn(V, f32) -> bool + Sync),
    eye: V,
    px: f32,
) {
    let g = par(n, |i| {
        let mut g = Rng::new(seed, i as u64);
        let x = mid.0 + (g.u() * 2.0 - 1.0) * r;
        let y = mid.1 + (g.u() * 2.0 - 1.0) * r;
        let size = lo * (1.0 - g.u() * (1.0 - (lo / hi).powf(pow))).powf(-1.0 / pow);
        let p = V(x, y, 0.0);
        if (x - mid.0).powi(2) + (y - mid.1).powi(2) > r * r || !keep(p, size) {
            return None;
        }
        let d = (V(x, y, l.level + 1.0) - eye).len();
        if size / d < px * 1.6 {
            return None;
        }
        let clump = noise(V(x * 0.11, y * 0.11, seed as f32 * 0.37)) + 0.5 * noise(V(x * 0.5, y * 0.5, 4.0));
        if g.u() > 0.42 + 0.9 * clump {
            return None;
        }
        if l.melt.len() > 1 && l.bank(x, y) < 0.25 + size {
            return None;
        }
        let mut h = 1e9f32;
        for (a, b) in [(0.0, 0.0), (1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)] {
            h = h.min(l.height(x + a * size * 0.35, y + b * size * 0.35, 0.09));
        }
        let k = (g.u() * kinds.len() as f32) as usize % kinds.len();
        let (sh, bl, rad, tall) = kinds[k];
        let sc = size * 0.5 / rad;
        let sink = tall * sc * (0.06 + 0.30 * g.u() * g.u());
        let tilt = V(g.u() - 0.5, g.u() - 0.5, 0.0) * 0.7;
        let mut it = Item::new(sh, place(V(x, y, h - sink), g.u() * 6.283, tilt, sc), Mat::Stone(bl));
        it.size = sc;
        it.luck = g.u();
        it.dust = 0.25 + 0.75 * l.dust * g.u();
        it.warm = 0.8 * (g.u() - 0.5);
        Some(it)
    });
    s.items.extend(g.into_iter().flatten());
}
pub fn ground(s: &mut Scene, l: &Land, cam: &Cam, fine: f32, rings: usize) {
    let half = (cam.tan.atan() * 1.25 + 0.12).min(3.0);
    for m in l.mesh(cam.eye, cam.f, half.cos(), 4.0, rings, fine) {
        if m.t.is_empty() {
            continue;
        }
        let k = s.add(m);
        s.items.push(Item::new(
            k,
            M([1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0]),
            Mat::Land,
        ));
    }
}
pub fn quarry(s: &mut Scene, plans: &[Plan], cells: f32) -> Vec<(usize, usize, f32, f32)> {
    let bs: Vec<Block> = plans.iter().map(|p| Block::new(p.clone())).collect();
    bs.into_iter()
        .map(|b| {
            let c = b.plan.r * cells;
            let (r, h) = (b.plan.r, b.plan.h);
            let k = s.add(b.mesh(None, c));
            s.blocks.push(b);
            (k, s.blocks.len() - 1, r, h)
        })
        .collect()
}
