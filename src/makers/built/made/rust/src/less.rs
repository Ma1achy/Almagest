use std::collections::{HashMap, HashSet};
pub type Tri = ([[f32; 3]; 3], [[f32; 3]; 3], [[f32; 2]; 3], u16);
fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn area(p: &[[f32; 3]; 3]) -> f32 {
    let c = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    0.5 * dot(c, c).sqrt()
}
fn chance(i: usize, k: u32) -> f32 {
    let mut h = (i as u32).wrapping_mul(0x9e3779b1) ^ k.wrapping_mul(0x85ebca6b);
    h ^= h >> 15;
    h = h.wrapping_mul(0xc2b2ae35);
    h ^= h >> 13;
    h = h.wrapping_mul(0x27d4eb2f);
    h ^= h >> 16;
    h as f32 / 4294967296.0
}
pub fn less(all: Vec<Tri>, cell: f32) -> Vec<Tri> {
    let at = |p: [f32; 3], c: f32| -> [i32; 3] { p.map(|x| (x / c).floor() as i32) };
    let mut sums: HashMap<[i32; 3], ([f64; 3], f64)> = HashMap::new();
    for t in &all {
        for p in t.0 {
            let e = sums.entry(at(p, cell)).or_default();
            for k in 0..3 {
                e.0[k] += p[k] as f64
            }
            e.1 += 1.0
        }
    }
    let mut best: HashMap<[i32; 3], ([f32; 3], f32)> = HashMap::new();
    for t in &all {
        for p in t.0 {
            let c = at(p, cell);
            let s = &sums[&c];
            let m = [0, 1, 2].map(|k| (s.0[k] / s.1) as f32);
            let q = sub(p, m);
            let d = dot(q, q);
            let e = best.entry(c).or_insert((p, d));
            if d < e.1 {
                *e = (p, d)
            }
        }
    }
    let mut seen: HashSet<[[i32; 3]; 3]> = HashSet::new();
    let mut out = vec![];
    let mut lost = vec![];
    let wide = 3.0 * cell;
    let mut owed: HashMap<([i32; 3], u16), f32> = HashMap::new();
    for (i, t) in all.iter().enumerate() {
        let c = t.0.map(|p| at(p, cell));
        let mid = [0, 1, 2].map(|k| (t.0[0][k] + t.0[1][k] + t.0[2][k]) / 3.0);
        let home = (at(mid, wide), t.3);
        let was = area(&t.0);
        let long = [0, 1, 2]
            .map(|k| {
                let e = sub(t.0[(k + 1) % 3], t.0[k]);
                dot(e, e)
            })
            .into_iter()
            .fold(0f32, f32::max)
            .sqrt();
        if long <= 0.0 {
            continue;
        }
        let thin = 2.0 * was / long < 0.5 * cell;
        let same = c[0] == c[1] || c[1] == c[2] || c[0] == c[2];
        if !same && !(thin && long > 2.0 * cell) {
            let mut key = c;
            let r = (0..3).min_by_key(|&k| c[k]).expect("each triangle has three corners");
            key.rotate_left(r);
            let p = c.map(|c| best[&c].0);
            let now = area(&p);
            *owed.entry(home).or_default() += was;
            if seen.insert(key) {
                *owed.entry(home).or_default() -= now;
                out.push((p, t.1, t.2, t.3))
            }
        } else {
            *owed.entry(home).or_default() += was;
            lost.push((i, home, was, long))
        }
    }
    let mut sum: HashMap<([i32; 3], u16), f32> = HashMap::new();
    for l in &lost {
        *sum.entry(l.1).or_default() += l.2
    }
    for (i, home, was, long) in lost {
        let share = (owed[&home] / sum[&home]).clamp(0.0, 1.0);
        let t = &all[i];
        let high = 2.0 * was / long;
        let up = (0.7 * cell / high.max(1e-12)).max(1.0);
        let along = (cell / long).max(1.0);
        let grow = up * along;
        if chance(i, 7) * grow >= share {
            continue;
        }
        let k = (0..3)
            .max_by(|&a, &b| {
                let l = |k: usize| {
                    let e = sub(t.0[(k + 1) % 3], t.0[k]);
                    dot(e, e)
                };
                l(a).total_cmp(&l(b))
            })
            .expect("each triangle has three edges");
        let e = sub(t.0[(k + 1) % 3], t.0[k]);
        let x = e.map(|q| q / long);
        let mid = [0, 1, 2].map(|k| (t.0[0][k] + t.0[1][k] + t.0[2][k]) / 3.0);
        let p = t.0.map(|p| {
            let q = sub(p, mid);
            let a = dot(q, x);
            let r = [0, 1, 2].map(|k| q[k] - a * x[k]);
            [0, 1, 2].map(|k| mid[k] + along * a * x[k] + up * r[k])
        });
        out.push((p, t.1, t.2, t.3))
    }
    out
}
