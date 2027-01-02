use std::collections::{HashMap, HashSet};
pub const HAS_BACK_SKIN: u16 = 1 << 15;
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
// source: OURS, a cell with more is foliage or gravel, where no layer lies on another
const MOST_FACES: usize = 24;
struct Face {
    body: u32,
    way: [f32; 3],
    sum: [f32; 3],
    many: f32,
}
impl Face {
    fn high(&self, way: [f32; 3]) -> f32 {
        dot(way, self.sum) / self.many
    }
}
fn facing(t: &Tri) -> [f32; 3] {
    let n = [0, 1, 2].map(|k| t.1[0][k] + t.1[1][k] + t.1[2][k]);
    let l = dot(n, n).sqrt().max(1e-30);
    n.map(|x| x / l)
}
fn bodies(all: &[Tri]) -> Vec<u32> {
    let mut points: HashMap<[u32; 3], u32> = HashMap::new();
    let mut root: Vec<u32> = vec![];
    fn top(root: &mut [u32], mut i: u32) -> u32 {
        while root[i as usize] != i {
            root[i as usize] = root[root[i as usize] as usize];
            i = root[i as usize]
        }
        i
    }
    let mut first = Vec::with_capacity(all.len());
    for t in all {
        let c = t.0.map(|p| {
            *points.entry(p.map(|x| (x + 0.0).to_bits())).or_insert_with(|| {
                root.push(root.len() as u32);
                root.len() as u32 - 1
            })
        });
        for k in 1..3 {
            let (a, b) = (top(&mut root, c[0]), top(&mut root, c[k]));
            root[a.max(b) as usize] = a.min(b)
        }
        first.push(c[0])
    }
    first.into_iter().map(|c| top(&mut root, c)).collect()
}
fn open_corners(all: &[Tri]) -> HashSet<[u32; 3]> {
    let bits = |p: [f32; 3]| p.map(|x| (x + 0.0).to_bits());
    let mut edges: HashMap<[[u32; 3]; 2], i32> = HashMap::new();
    for t in all {
        for k in 0..3 {
            let (a, b) = (bits(t.0[k]), bits(t.0[(k + 1) % 3]));
            *edges.entry(if a < b { [a, b] } else { [b, a] }).or_default() += if a < b { 1 } else { -1 }
        }
    }
    edges.into_iter().filter(|(_, n)| *n != 0).flat_map(|(e, _)| e).collect()
}
// source: OURS, a stuff that fills less than this share of a cell gives way to the one that fills most of it
const LEAST_SHARE: f32 = 0.4;
struct Stuffs {
    cell: f32,
    skin: HashMap<([i32; 3], u8), Vec<(u16, f32)>>,
}
impl Stuffs {
    fn key(&self, p: [f32; 3], n: [f32; 3]) -> ([i32; 3], u8) {
        let k = (0..3).fold(0, |a, b| if n[b].abs() > n[a].abs() { b } else { a });
        (p.map(|x| (x / self.cell).floor() as i32), 2 * k as u8 + u8::from(n[k] < 0.0))
    }
    fn of(all: &[Tri], cell: f32) -> Stuffs {
        let mut out = Stuffs { cell, skin: HashMap::new() };
        for t in all {
            let long = [[0, 1], [1, 2], [2, 0]].map(|[a, b]| dot(sub(t.0[a], t.0[b]), sub(t.0[a], t.0[b]))).into_iter().fold(0.0, f32::max).sqrt();
            // source: OURS, a piece of the triangle is at most half a cell long; 64 to a side is as fine as the coarsest cut needs
            let n = (2.0 * long / cell).ceil().clamp(1.0, 64.0) as usize;
            let (part, way) = (area(&t.0) / (n * n) as f32, facing(t));
            for i in 0..n {
                for j in 0..2 * (n - i) - 1 {
                    let third = if j % 2 == 0 { 1.0 / 3.0 } else { 2.0 / 3.0 };
                    let (a, b) = ((i as f32 + third) / n as f32, ((j / 2) as f32 + third) / n as f32);
                    let p = [0, 1, 2].map(|k| t.0[0][k] + a * (t.0[1][k] - t.0[0][k]) + b * (t.0[2][k] - t.0[0][k]));
                    let held = out.skin.entry(out.key(p, way)).or_default();
                    match held.iter_mut().find(|(stuff, _)| *stuff == t.3) {
                        Some(one) => one.1 += part,
                        None => held.push((t.3, part)),
                    }
                }
            }
        }
        out
    }
    fn shown(&self, p: &[[f32; 3]; 3], n: [f32; 3], own: u16) -> u16 {
        let middle = [0, 1, 2].map(|k| (p[0][k] + p[1][k] + p[2][k]) / 3.0);
        let Some(held) = self.skin.get(&self.key(middle, n)) else { return own };
        let (all, mine) = held.iter().fold((0.0, 0.0), |(all, mine), (stuff, skin)| (all + skin, if *stuff == own { mine + skin } else { mine }));
        if mine >= LEAST_SHARE * all {
            return own;
        }
        held.iter().fold((own, mine), |best, one| if one.1 > best.1 { *one } else { best }).0
    }
}
pub fn less(all: Vec<Tri>, asked: f32) -> Vec<Tri> {
    // source: OURS, runs cut from one surface at nearly one size share the grid, so that they meet
    let cell = asked.log2().floor().exp2();
    let open = open_corners(&all);
    let is_open = |p: [f32; 3]| open.contains(&p.map(|x| (x + 0.0).to_bits()));
    let at = |p: [f32; 3], c: f32| -> [i32; 3] { p.map(|x| (x / c).floor() as i32) };
    let edged: HashSet<[i32; 3]> = all.iter().flat_map(|t| t.0).filter(|p| is_open(*p)).map(|p| at(p, cell)).collect();
    let speaks = |p: [f32; 3], c: &[i32; 3]| !edged.contains(c) || is_open(p);
    let mut sums: HashMap<[i32; 3], ([f64; 3], f64)> = HashMap::new();
    let mut met: HashSet<[u32; 3]> = HashSet::new();
    for p in all.iter().flat_map(|t| t.0) {
        let c = at(p, cell);
        if speaks(p, &c) && met.insert(p.map(f32::to_bits)) {
            let e = sums.entry(c).or_default();
            for k in 0..3 {
                e.0[k] += p[k] as f64
            }
            e.1 += 1.0
        }
    }
    let mut best: HashMap<[i32; 3], ([f32; 3], f32)> = HashMap::new();
    for p in all.iter().flat_map(|t| t.0) {
        let c = at(p, cell);
        if speaks(p, &c) {
            let s = &sums[&c];
            let q = sub(p, [0, 1, 2].map(|k| (s.0[k] / s.1) as f32));
            let d = dot(q, q);
            let e = best.entry(c).or_insert((p, d));
            if d < e.1 || d == e.1 && p < e.0 {
                *e = (p, d)
            }
        }
    }
    let (body, stuffs) = (bodies(&all), Stuffs::of(&all, cell));
    let flat = |c: &[[i32; 3]; 3]| c[0] == c[1] || c[1] == c[2] || c[0] == c[2];
    let mut size: HashMap<u32, ([f32; 3], [f32; 3], f32, f32)> = HashMap::new();
    for (t, b) in all.iter().zip(&body) {
        let (low, high, skin, many) = size.entry(*b).or_insert((t.0[0], t.0[0], 0.0, 0.0));
        *skin += area(&t.0);
        *many += 1.0;
        for p in t.0 {
            for k in 0..3 {
                low[k] = low[k].min(p[k]);
                high[k] = high[k].max(p[k])
            }
        }
    }
    let mut faces: HashMap<[i32; 3], Vec<Face>> = HashMap::new();
    for (t, b) in all.iter().zip(&body) {
        let (key, n) = (t.0.map(|p| at(p, cell)), facing(t));
        if !flat(&key) {
            for (c, p) in key.iter().zip(t.0) {
                let held = faces.entry(*c).or_default();
                let full = held.len() >= MOST_FACES;
                match held.iter_mut().find(|f| f.body == *b && dot(f.way, n) > 0.7) {
                    Some(f) => {
                        f.sum = [0, 1, 2].map(|k| f.sum[k] + p[k]);
                        f.many += 1.0
                    }
                    None if full => {}
                    None => held.push(Face { body: *b, way: n, sum: p, many: 1.0 }),
                }
            }
        }
    }
    let under = |key: &[[i32; 3]; 3], b: u32, n: [f32; 3]| {
        let over = |c: &[i32; 3], other: u32| {
            let own = faces[c].iter().find(|f| f.body == b && dot(f.way, n) > 0.5).map(|f| f.high(n));
            own.is_some_and(|own| faces[c].iter().any(|f| f.body == other && dot(f.way, n) > 0.5 && f.high(n) > own))
        };
        faces[&key[0]].iter().any(|f| f.body != b && key.iter().all(|c| over(c, f.body)))
    };
    let mut seen: HashMap<[[i32; 3]; 3], Vec<(usize, [f32; 3], f32)>> = HashMap::new();
    let mut out: Vec<Tri> = vec![];
    for (t, b) in all.into_iter().zip(body) {
        let (low, high, skin, many) = size[&b];
        let long = dot(sub(high, low), sub(high, low)).sqrt();
        // source: OURS, a strut less than three cells round would break up, so it stays as it was made while it is longer than two
        if long > 2.0 * cell && skin < 3.0 * cell * long && many * cell < 64.0 * long {
            out.push(t);
            continue;
        }
        let mut key = t.0.map(|p| at(p, cell));
        if flat(&key) {
            continue;
        }
        let p = key.map(|c| best[&c].0);
        let n = facing(&t);
        // source: OURS, of two layers that lie on each other the outer one shows
        if under(&key, b, n) {
            continue;
        }
        let twin = key.iter().any(|c| faces[c].iter().any(|f| dot(f.way, n) < -0.5));
        let out_by = dot(n, [0, 1, 2].map(|k| (t.0[0][k] + t.0[1][k] + t.0[2][k]) / 3.0));
        let stuff = stuffs.shown(&p, n, t.3);
        let made = (p, t.1, t.2, if twin { stuff | HAS_BACK_SKIN } else { stuff });
        key.sort();
        let held = seen.entry(key).or_default();
        match held.iter_mut().find(|old| dot(old.1, n) > 0.0) {
            None => {
                held.push((out.len(), n, out_by));
                out.push(made)
            }
            Some(old) if out_by > old.2 => {
                (old.1, old.2) = (n, out_by);
                out[old.0] = made
            }
            Some(_) => {}
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tube(sides: usize, rings: usize, radius: f32, high: f32) -> Vec<Tri> {
        let at = |i: usize, j: usize| {
            let a = std::f32::consts::TAU * (i % sides) as f32 / sides as f32;
            [radius * a.cos(), radius * a.sin(), high * j as f32 / rings as f32]
        };
        let mut out = vec![];
        for j in 0..rings {
            for i in 0..sides {
                for p in [[at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]] {
                    out.push((p, [[0.0, 0.0, 1.0]; 3], [[0.0; 2]; 3], 0))
                }
            }
        }
        out
    }

    fn open_edges(all: &[Tri]) -> usize {
        let mut edges: HashMap<[[u32; 3]; 2], i32> = HashMap::new();
        for t in all {
            let p = t.0.map(|p| p.map(f32::to_bits));
            for k in 0..3 {
                let (a, b) = (p[k], p[(k + 1) % 3]);
                *edges.entry(if a < b { [a, b] } else { [b, a] }).or_default() += if a < b { 1 } else { -1 }
            }
        }
        edges.iter().filter(|(e, n)| **n != 0 && e.iter().all(|p| (0.2..0.8).contains(&f32::from_bits(p[2])))).count()
    }

    #[test]
    fn a_coarse_hull_stays_closed_and_within_a_cell() {
        let whole = tube(96, 48, 0.5, 1.0);
        let slivers = tube(400, 4, 0.5, 1.0);
        for (whole, cell) in [(&whole, 0.02), (&whole, 0.05), (&whole, 0.11), (&slivers, 0.05), (&slivers, 0.11)] {
            let few = less(whole.clone(), cell);
            assert!(!few.is_empty() && few.len() <= whole.len(), "{cell}: {}", few.len());
            assert_eq!(open_edges(&few), 0, "{cell}");
            for p in few.iter().flat_map(|t| t.0) {
                assert!(p[0].hypot(p[1]) < 0.5 + 1e-4 && (-1e-4..1.0001).contains(&p[2]), "{cell}: {p:?}")
            }
        }
    }

    #[test]
    fn two_halves_of_a_hull_meet_when_each_is_coarsened_alone() {
        let whole = tube(96, 48, 0.5, 1.0);
        for cell in [0.03, 0.07] {
            let half = whole.len() / 2;
            let mut both = less(whole[..half].to_vec(), cell);
            both.extend(less(whole[half..].to_vec(), cell * 1.02));
            assert_eq!(open_edges(&both), 0, "{cell}")
        }
    }

    fn skins(radius: f32, outward: f32, stuff: u16) -> Vec<Tri> {
        tube(96, 48, radius, 1.0)
            .into_iter()
            .map(|t| (t.0, t.0.map(|p| [outward * p[0] / radius, outward * p[1] / radius, 0.0]), t.2, stuff))
            .collect()
    }

    #[test]
    fn thin_layers_of_a_hull_know_which_side_shows() {
        let mut hull = skins(0.46, -1.0, 0);
        hull.extend(skins(0.465, 1.0, 1));
        hull.extend(skins(0.47, 1.0, 2));
        let few = less(hull.clone(), 0.13);
        let (twins, single): (Vec<&Tri>, Vec<&Tri>) = few.iter().partition(|t| t.3 & HAS_BACK_SKIN != 0);
        assert!(single.len() * 20 < twins.len(), "{} {}", single.len(), twins.len());
        for side in [0, 2] {
            assert!(twins.iter().any(|t| t.3 & !HAS_BACK_SKIN == side), "{side}")
        }
        assert!(!twins.iter().any(|t| t.3 & !HAS_BACK_SKIN == 1), "the layer under the tiles shows");
        assert!(less(hull, 0.004).iter().all(|t| t.3 & HAS_BACK_SKIN == 0));
    }

    #[test]
    fn a_rivet_takes_nothing_from_the_hull_under_it() {
        let mut hull = skins(0.47, 1.0, 0);
        let bare = less(hull.clone(), 0.13).iter().filter(|t| t.3 & !HAS_BACK_SKIN == 0).count();
        hull.extend(skins(0.01, 1.0, 1).into_iter().map(|t| (t.0.map(|p| [p[0] + 0.48, p[1], p[2] * 0.01 + 0.5]), t.1, t.2, t.3)));
        assert_eq!(less(hull, 0.13).iter().filter(|t| t.3 & !HAS_BACK_SKIN == 0).count(), bare)
    }

    #[test]
    fn a_thin_ring_of_paint_does_not_grow_into_a_band() {
        let ring = |t: Tri| {
            let z = t.0.map(|p| p[2]);
            (t.0, t.0.map(|p| [p[0] / 0.5, p[1] / 0.5, 0.0]), t.2, u16::from(z.iter().all(|z| (0.49..0.511).contains(z))))
        };
        let hull: Vec<Tri> = tube(96, 100, 0.5, 1.0).into_iter().map(ring).collect();
        let dark = |all: &[Tri]| all.iter().filter(|t| t.3 & !HAS_BACK_SKIN == 1).map(|t| area(&t.0)).sum::<f32>();
        let real = dark(&hull);
        assert!(real > 0.0);
        for cell in [0.05, 0.11, 0.26] {
            let few = dark(&less(hull.clone(), cell));
            assert!(few <= 2.5 * real, "{cell}: {few} of {real}")
        }
    }

    #[test]
    fn a_strip_of_ground_is_no_strut() {
        let mut strip = vec![];
        for i in 0..600 {
            for j in 0..10 {
                let at = |i: usize, j: usize| [i as f32 * 0.002, j as f32 * 0.002, 0.0];
                strip.push(([at(i, j), at(i + 1, j), at(i, j + 1)], [[0.0, 0.0, 1.0]; 3], [[0.0; 2]; 3], 0))
            }
        }
        assert!(less(strip.clone(), 0.1).len() < strip.len() / 20)
    }

    #[test]
    fn a_thin_strut_is_kept_as_it_was_made() {
        let strut = tube(6, 1, 0.002, 1.0);
        assert_eq!(less(strut.clone(), 0.05).len(), strut.len());
    }
}
