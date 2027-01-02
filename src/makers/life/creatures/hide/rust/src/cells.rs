use crate::skin::{dot, lerp, mad, sub, unit, Body, Hit, Near, Seg, REC, V};
use std::collections::{HashMap, HashSet};

type At = [i32; 3];
const GROUP: i32 = 6;
// source: ESTIMATE, a point moves no farther from its cell than a little over half the cell's width
const ASTRAY: f32 = 0.6;
const HALF_DIAGONAL: f32 = 0.866_03;
// source: ESTIMATE, the field of a flattened part may say nearly twice the true distance
const OVERSAID: f32 = 1.9;
const JOIN_BULGE: f32 = 0.2;
// source: over a round surface of radius R the mean of a cell's corners lies off its middle by the square of half its width over R; within an eighth of a small cell the wide one shows no corner
const FLAT: f32 = 0.125;
// source: ESTIMATE, neighbours in a wide block that turn by more than a third of a radian hold a fold
const TURN_COS: f32 = 0.94;

#[derive(Clone, Copy, PartialEq)]
pub enum Net { Outside, Inside, Whole }
pub struct Balls<'a> {
    pub list: &'a [(V, f32)],
    pub net: Net,
}
impl Balls<'_> {
    fn near(&self, p: V, more: f32) -> bool {
        self.list.iter().any(|(c, r)| { let q = sub(p, *c); dot(q, q).sqrt() < r + more })
    }
    fn wants(&self, c: V, size: f32) -> bool {
        match self.net { Net::Inside => self.near(c, size), Net::Outside => !self.near(c, -size), Net::Whole => true }
    }
    fn drops(&self, corners: &[V]) -> bool {
        match self.net { Net::Inside => !corners.iter().any(|&p| self.near(p, 0.0)), Net::Outside => !self.list.is_empty() && corners.iter().all(|&p| self.near(p, 0.0)), Net::Whole => false }
    }
    fn least(&self, c: V) -> i32 { if self.net == Net::Whole && !self.near(c, 0.0) { 2 } else { 1 } }
    fn part(&self) -> i32 { if self.net == Net::Whole { 8 } else { 4 } }
}

pub struct Mesh {
    pub pts: Vec<f32>,
    pub tri: Vec<u32>,
    pub slack: Vec<f32>,
    pub lost: usize,
}

struct Patch<'a> {
    org: At,
    near: Near<'a>,
    part: i32,
    least: i32,
    step: i32,
    values: Vec<f32>,
}
impl Patch<'_> {
    fn side(&self) -> i32 { self.part / self.step }
    fn value(&self, c: At) -> f32 {
        let n = self.side() + 1;
        self.values[((c[0] * n + c[1]) * n + c[2]) as usize]
    }
    fn fill(&mut self, cell: f32, step: i32) -> bool {
        self.step = step;
        let n = self.side() + 1;
        let (near, org) = (&self.near, self.org);
        self.values = (0..n * n * n).map(|i| near.field(place(plus(org, [i / (n * n), i / n % n, i % n].map(|v| v * step)), cell))).collect();
        self.values.iter().any(|&d| d < 0.0) && self.values.iter().any(|&d| d >= 0.0)
    }
    fn corners(&self, c: At) -> [f32; 8] { std::array::from_fn(|k| self.value(plus(c, corner(k as i32)))) }
    fn cells(&self) -> impl Iterator<Item = At> {
        let n = self.side();
        (0..n * n * n).map(move |i| [i / (n * n), i / n % n, i % n])
    }
    fn flat(&self, cell: f32) -> bool {
        let wide = cell * self.step as f32;
        let mut first: Option<V> = None;
        for c in self.cells() {
            let d = self.corners(c);
            if !crossed(&d) { continue; }
            let middle = mad(place(plus(self.org, c.map(|v| v * self.step)), cell), [1.0; 3], 0.5 * wide);
            if !((d.iter().sum::<f32>() / 8.0 - self.near.field(middle)).abs() < FLAT * cell * self.least as f32) { return false; }
            let way = unit(slope(&d));
            if !(dot(*first.get_or_insert(way), way) > TURN_COS) { return false; }
        }
        true
    }
}

fn crossed(d: &[f32; 8]) -> bool { let inside = d.iter().filter(|&&v| v < 0.0).count(); inside > 0 && inside < 8 }
fn slope(d: &[f32; 8]) -> V { [0, 1, 2].map(|axis| (0..8).map(|k| if k >> axis & 1 == 1 { d[k] } else { -d[k] }).sum::<f32>() * 0.25) }
fn plus(a: At, b: At) -> At { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
fn sub_at(a: At, b: At) -> At { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn place(a: At, cell: f32) -> V { a.map(|v| v as f32 * cell) }
fn corner(k: i32) -> At { [k & 1, k >> 1 & 1, k >> 2 & 1] }
fn home(a: At, part: i32) -> At { a.map(|v| v.div_euclid(part)) }

fn patches<'a>(body: &'a Body, segs: &[Seg], cell: f32, balls: &Balls) -> Vec<Patch<'a>> {
    let part = balls.part();
    let size = cell * (2 * part) as f32;
    let (half, spare) = (size * HALF_DIAGONAL, (ASTRAY * part as f32 / 2.0 + 0.5) * cell);
    let mut keys: HashSet<At> = HashSet::new();
    for s in segs.iter().filter(|s| !body.strand[s.c as usize].carve) {
        let r = s.r + body.far[s.c as usize] * 0.4 + cell;
        let (lo, hi) = (s.m.map(|v| ((v - r) / size).floor() as i32), s.m.map(|v| ((v + r) / size).floor() as i32));
        for x in lo[0]..=hi[0] { for y in lo[1]..=hi[1] { for z in lo[2]..=hi[2] { keys.insert([x, y, z]); } } }
    }
    let middle = |k: At, n: i32| k.map(|v| (v as f32 + 0.5) * size * n as f32);
    let mut keys: Vec<At> = keys.into_iter().filter(|&k| balls.wants(middle(k, 1), size)).collect();
    keys.sort_by_key(|k| (k.map(|v| v.div_euclid(GROUP)), *k));
    let all: Vec<u32> = (0..segs.len() as u32).collect();
    let (mut made, mut group, mut held) = (vec![], [i32::MAX; 3], vec![]);
    for key in keys {
        let of = key.map(|v| v.div_euclid(GROUP));
        if of != group {
            let (m, r) = (middle(of, GROUP), half * GROUP as f32 + spare);
            held = all.iter().cloned().filter(|&k| { let s = &segs[k as usize]; let q = sub(s.m, m); dot(q, q).sqrt() - s.r < r + body.far[s.c as usize] * 1.02 }).collect();
            group = of;
        }
        let c = middle(key, 1);
        let near = Near::new(body, segs, &held, c, half + spare);
        if near.by.is_empty() || near.field(c).abs() > half * OVERSAID + body.kmax * JOIN_BULGE { continue; }
        for k in 0..8 {
            let org = plus(key.map(|v| v * 2 * part), corner(k).map(|v| v * part));
            let c = org.map(|o| (o as f32 + 0.5 * part as f32) * cell);
            let least = balls.least(c);
            let near = near.within(c, reach(part, least, cell));
            if near.by.is_empty() || near.field(c).abs() > 0.5 * half * OVERSAID + body.kmax * JOIN_BULGE { continue; }
            made.push(Patch { org, near, part, least, step: least, values: vec![] });
        }
    }
    made
}

fn point(near: &Near, at: At, step: i32, corners: [f32; 8], cell: f32, fine: f32) -> Option<([f32; REC], f32)> {
    let wide = cell * step as f32;
    let (mut sum, mut n) = ([0f32; 3], 0.0);
    for axis in 0..3 {
        for k in (0..8i32).filter(|k| k >> axis & 1 == 0) {
            let j = k | 1 << axis;
            let (a, b) = (corners[k as usize], corners[j as usize]);
            if (a < 0.0) == (b < 0.0) { continue; }
            let of = |k: i32| place(plus(at, corner(k).map(|v| v * step)), cell);
            sum = mad(sum, lerp(of(k), of(j), a / (a - b)), 1.0);
            n += 1.0;
        }
    }
    let start = sum.map(|v| v / n);
    let slope = slope(&corners);
    let size = dot(slope, slope) / (wide * wide);
    let mut p = start;
    if size > 0.04 && size.is_finite() {
        for _ in 0..3 {
            let by = (near.field(p) / size).clamp(-0.5 * wide, 0.5 * wide);
            p = mad(p, slope, -by / wide);
            if by.abs() < 0.004 * wide { break; }
        }
    }
    let off = sub(p, start);
    if !(dot(off, off) <= (ASTRAY * wide).powi(2)) { p = start; }
    bound(near, p, fine).or_else(|| bound(near, start, fine))
}

fn bound(near: &Near, p: V, cell: f32) -> Option<([f32; REC], f32)> {
    let body = near.body;
    let normal = unit(near.slope(p, cell * 0.35));
    let flesh = near.by.iter().filter(|(c, _)| !body.strand[*c].carve);
    let nearest = flesh.fold(9e9, |best, (c, l)| near.one(*c, l, p, best).map_or(best, |h| h.d.min(best)));
    let mut hits: Vec<(usize, Hit)> = near.hits(p, nearest, cell).filter(|h| !body.strand[h.0].carve).collect();
    hits.sort_by(|a, b| a.1.d.total_cmp(&b.1.d));
    let (first, d0) = hits.first().map(|h| (h.0, h.1.d))?;
    let lead = body.strand[first].limb;
    let weight = |h: &(usize, Hit)| {
        let limb = body.strand[h.0].limb;
        if limb != lead && limb != 0 && lead != 0 { return 0.0; }
        let x = (1.0 - (h.1.d - d0) / (0.8 * body.strand[h.0].k.max(body.limbk[limb]).max(cell))).max(0.0);
        x * x * x
    };
    let all: f32 = hits.iter().map(weight).sum();
    let slack = hits.iter().map(|h| weight(h) * body.strand[h.0].slack).sum::<f32>() / all;
    let mut rec = [0f32; REC];
    rec[..3].copy_from_slice(&p);
    rec[3..6].copy_from_slice(&normal);
    let (mut run, mut bones): (V, Vec<(f32, f32)>) = ([0.0; 3], vec![]);
    for (j, h) in hits.iter().enumerate() {
        let w = weight(h) / all;
        if w <= 0.0 { break; }
        let s = &body.strand[h.0];
        let (a, b) = (&s.st[h.1.i as usize], &s.st[h.1.i as usize + 1]);
        if j < 3 { rec[9 + 5 * j..14 + 5 * j].copy_from_slice(&[h.0 as f32, w, (h.1.i as f32 + h.1.t) / (s.st.len() - 1) as f32, h.1.x, h.1.y]); }
        run = mad(run, unit(sub(b.p, a.p)), w);
        for (st, share) in [(a, 1.0 - h.1.t), (b, h.1.t)] {
            for (bone, part) in [(st.b[0], 1.0 - st.bw), (st.b[1], st.bw)] {
                let q = w * share * part;
                if q <= 0.0 { continue; }
                match bones.iter_mut().find(|e| e.0 == bone) { Some(e) => e.1 += q, None => bones.push((bone, q)) }
            }
        }
    }
    rec[6..9].copy_from_slice(&unit(mad(run, normal, -dot(run, normal))));
    bones.sort_by(|a, b| b.1.total_cmp(&a.1));
    bones.truncate(4);
    let held: f32 = bones.iter().map(|b| b.1).sum();
    for (j, b) in bones.iter().enumerate() {
        rec[24 + 2 * j] = b.0;
        rec[25 + 2 * j] = b.1 / held;
    }
    Some((rec, slack))
}

pub fn surface(body: &Body, segs: &[Seg], cell: f32, balls: &Balls) -> Mesh {
    let mut list = patches(body, segs, cell, balls);
    list.retain_mut(|p| {
        p.fill(cell, 2 * p.least) && p.flat(cell) || p.fill(cell, p.least)
    });
    let part = balls.part();
    let all: Vec<u32> = (0..segs.len() as u32).collect();
    loop {
        let at: HashMap<At, usize> = list.iter().enumerate().map(|(i, p)| (home(p.org, part), i)).collect();
        let (mesh, missed, absent) = woven(&list, &at, cell, balls);
        if missed.is_empty() && absent.is_empty() { return mesh; }
        for i in missed { let step = list[i].step / 2; list[i].fill(cell, step); }
        // source: a quick test of distance leaves out some patches that the surface does reach: the faces that lack them bring them in
        for h in absent {
            let org = h.map(|v| v * part);
            let c = org.map(|o| (o as f32 + 0.5 * part as f32) * cell);
            let least = balls.least(c);
            let mut made = Patch { org, near: Near::new(body, segs, &all, c, reach(part, least, cell)), part, least, step: least, values: vec![] };
            made.fill(cell, least);
            list.push(made);
        }
    }
}
fn reach(part: i32, least: i32, cell: f32) -> f32 { (part as f32 * HALF_DIAGONAL + ASTRAY * (2 * least) as f32 + 0.5) * cell }

fn told(list: &[Patch], at: &HashMap<At, usize>, spot: At, part: i32) -> Option<f32> {
    (0..8).find_map(|k| {
        let q = &list[*at.get(&home(plus(spot, corner(k).map(|v| -v)), part))?];
        let c = sub_at(spot, q.org);
        c.iter().all(|v| v % q.step == 0).then(|| q.value(c.map(|v| v / q.step)))
    })
}
fn woven(list: &[Patch], at: &HashMap<At, usize>, cell: f32, balls: &Balls) -> (Mesh, HashSet<usize>, HashSet<At>) {
    let (mut name, mut pts, mut slack): (HashMap<At, u32>, Vec<f32>, Vec<f32>) = (HashMap::new(), vec![], vec![]);
    for p in list {
        for c in p.cells() {
            let corners = p.corners(c);
            if !crossed(&corners) { continue; }
            let low = plus(p.org, c.map(|v| v * p.step));
            let Some((rec, room)) = point(&p.near, low, p.step, corners, cell, cell * p.least as f32) else { continue };
            let id = slack.len() as u32;
            for k in 0..p.step * p.step * p.step { name.insert(plus(low, [k / (p.step * p.step), k / p.step % p.step, k % p.step]), id); }
            pts.extend_from_slice(&rec);
            slack.push(room);
        }
    }
    let part = balls.part();
    let spot = |i: u32| -> V { std::array::from_fn(|k| pts[i as usize * REC + k]) };
    let (mut tri, mut missed, mut absent, mut lost) = (vec![], HashSet::new(), HashSet::new(), 0);
    let mut face = |base: At, axis: usize, out: bool| {
        let (u, w) = ((axis + 1) % 3, (axis + 2) % 3);
        let cells = [(1, 1), (0, 1), (0, 0), (1, 0)].map(|(i, j)| { let mut q = base; q[u] -= i; q[w] -= j; q });
        let mut ids: Vec<u32> = vec![];
        for q in cells {
            match (name.get(&q), at.get(&home(q, part))) {
                (Some(&id), _) => if ids.last() != Some(&id) { ids.push(id) },
                (None, Some(&i)) if list[i].step > 1 => { missed.insert(i); }
                (None, None) if balls.net == Net::Whole || balls.list.is_empty() => { absent.insert(home(q, part)); }
                _ => lost += 1,
            }
        }
        if ids.len() > 1 && ids.first() == ids.last() { ids.pop(); }
        if ids.len() < 3 || (0..ids.len()).any(|i| ids[..i].contains(&ids[i])) { return; }
        if !out { ids.reverse(); }
        let l: Vec<V> = ids.iter().map(|&i| spot(i)).collect();
        if balls.drops(&l) { return; }
        if ids.len() == 3 { tri.extend(&ids); return; }
        let (a, b) = (sub(l[0], l[2]), sub(l[1], l[3]));
        tri.extend(if dot(a, a) < dot(b, b) { [0, 1, 2, 0, 2, 3] } else { [1, 2, 3, 1, 3, 0] }.map(|j| ids[j]));
    };
    let finest = |low: At, axis: usize| [(0, 1), (1, 0), (1, 1)].iter().filter_map(|&(i, j)| {
        let mut q = low;
        q[(axis + 1) % 3] -= i;
        q[(axis + 2) % 3] -= j;
        at.get(&home(q, part)).map(|&k| list[k].step)
    }).min().unwrap_or(i32::MAX);
    let inside = |p: &Patch, spot: At| told(list, at, spot, part).unwrap_or_else(|| p.near.field(place(spot, cell))) < 0.0;
    for p in list {
        for c in p.cells() {
            let low = plus(p.org, c.map(|v| v * p.step));
            for axis in 0..3 {
                let mut next = c;
                next[axis] += 1;
                let (a, b) = (p.value(c) < 0.0, p.value(next) < 0.0);
                if a != b && finest(low, axis) >= p.step { face(low, axis, a); }
            }
        }
        let beside = (1..8).any(|k| at.get(&plus(home(p.org, part), corner(k).map(|v| -v))).is_some_and(|&i| list[i].step < p.step));
        if !beside { continue; }
        for i in 0..part * part * part {
            let c = [i / (part * part), i / part % part, i % part];
            for axis in 0..3 {
                if c[(axis + 1) % 3] > 0 && c[(axis + 2) % 3] > 0 { continue; }
                let low = plus(p.org, c);
                let step = finest(low, axis);
                if step >= p.step || c.iter().any(|v| v % step != 0) { continue; }
                let mut next = low;
                next[axis] += step;
                let (a, b) = (inside(p, low), inside(p, next));
                if a != b { face(low, axis, a); }
            }
        }
    }
    if balls.net != Net::Whole && !balls.list.is_empty() { lost = 0; }
    (Mesh { pts, tri, slack, lost }, missed, absent)
}
