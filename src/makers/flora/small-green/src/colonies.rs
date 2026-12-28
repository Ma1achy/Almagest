#[derive(Clone, Copy, Debug)]
pub struct Colony {
    pub at: V,
    pub kind: u16,
    pub id: u32,
    pub born: Time,
    pub fit: f32,
    pub r: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Hold {
    pub kind: u16,
    pub id: u32,
    pub age: f32,
    pub d: f32,
    pub r: f32,
    pub edge: f32,
    pub foe: f32,
    pub way: V,
    pub high: f32,
    pub fit: f32,
}
const CELL: f32 = 60.0;
const SLOTS: i32 = 3;
const WINDOW: f64 = 5.0;
pub fn chance(a: i32, b: i32, d: i32, c: i64, s: u32, k: u32) -> u32 {
    let mut h = (a as u32).wrapping_mul(0x8da6b343)
        ^ (b as u32).wrapping_mul(0xd8163841)
        ^ (d as u32).wrapping_mul(0xf1a2c3b5)
        ^ (c as u32).wrapping_mul(0xcb1ab31f)
        ^ ((c >> 32) as u32).wrapping_mul(0x165667b1)
        ^ s.wrapping_mul(0x9e3779b1)
        ^ k.wrapping_mul(0x85ebca6b);
    h ^= h >> 15;
    h = h.wrapping_mul(0x2c1b3c6d);
    h ^= h >> 12;
    h = h.wrapping_mul(0x297a2d39);
    h ^ (h >> 15)
}
pub fn unit(h: u32) -> f32 {
    (h >> 8) as f32 / 16777216.0
}
fn cell(p: V, s: f32) -> (i32, i32, i32) {
    ((p.0 / s).floor() as i32, (p.1 / s).floor() as i32, (p.2 / s).floor() as i32)
}

pub type Solid<'a> = &'a (dyn Fn(V) -> f32 + Sync);
pub fn facing(f: Solid, p: V, e: f32) -> V {
    let (a, b, c, d) = (V(1.0, -1.0, -1.0), V(-1.0, -1.0, 1.0), V(-1.0, 1.0, -1.0), V(1.0, 1.0, 1.0));
    (a * f(p + a * e) + b * f(p + b * e) + c * f(p + c * e) + d * f(p + d * e)).unit()
}
pub fn land(f: Solid, mut p: V) -> V {
    for _ in 0..4 {
        let d = f(p);
        if d.abs() < 0.02 {
            break;
        }
        p = p - facing(f, p, 0.5) * d
    }
    p
}
pub struct Patch {
    pub kinds: Vec<Kind>,
    pub now: Time,
    pub col: Vec<Colony>,
    bins: HashMap<(i32, i32, i32), Vec<u32>>,
}
impl Patch {
    pub fn new(kinds: &[Kind], seed: u32, lo: V, hi: V, now: Time, solid: Solid, here: &(dyn Fn(V, V) -> Here + Sync)) -> Patch {
        let far = kinds.iter().map(|k| k.rmax).fold(0.0, f32::max);
        let (a, b) = (cell(lo - V::all(far), CELL), cell(hi + V::all(far), CELL));
        let long = Time::years(WINDOW).0;
        let most: f32 = kinds.iter().map(|k| k.seed).sum();
        let per = CELL * CELL * 1e-6 * WINDOW as f32 / SLOTS as f32;
        let rows = par((a.2..=b.2).flat_map(|k| (a.1..=b.1).map(move |j| (j, k))).collect(), |(j, k)| {
            let mut col: Vec<Colony> = vec![];
            let mut skin = vec![];
            for i in a.0..=b.0 {
                let mid = V(i as f32 + 0.5, j as f32 + 0.5, k as f32 + 0.5) * CELL;
                if solid(mid).abs() > CELL * 1.37 {
                    continue;
                }
                if solid(mid).abs() <= CELL {
                    skin.push((i, j, k))
                }
                let ground = land(solid, mid);
                let old = now.since(here(ground, facing(solid, ground, 1.0)).bare).min(1500.0) + 30.0;
                let (w1, _) = now.window(long);
                let w0 = Time(now.0 - Time::years(old).0).window(long).0 - 1;
                for w in w0..=w1 {
                    for s in 0..SLOTS {
                        let h = |n: u32| unit(chance(i, j, k, w, seed, n + 16 * s as u32));
                        let q = h(3) / per;
                        if q > most {
                            continue;
                        }
                        let born = Time(w as i128 * long + ((h(2) * 65536.0) as i128) * (long >> 16));
                        if born >= now {
                            continue;
                        }
                        let p = V(i as f32 + h(0), j as f32 + h(1), k as f32 + h(4)) * CELL;
                        let d = solid(p);
                        if d.abs() > CELL * 0.5 {
                            continue;
                        }
                        let p = land(solid, p);
                        let at = here(p, facing(solid, p, 1.0));
                        if born < at.bare {
                            continue;
                        }
                        let mut sum = 0.0;
                        let mut pick = None;
                        for (n, k) in kinds.iter().enumerate() {
                            let f = k.fit(&at);
                            sum += k.seed * f;
                            if q < sum {
                                pick = Some((n, f));
                                break;
                            }
                        }
                        let Some((n, f)) = pick else { continue };
                        let kd = &kinds[n];
                        let y = now.since(born) as f32 - kd.lag;
                        let r = kd.radius(f, y).min(kd.rmax * 0.995);
                        if r <= 0.0 {
                            continue;
                        }
                        if kd.span > 0.0 && y - kd.reach(f, kd.rmax * 0.994) > kd.span * 1.31 {
                            continue;
                        }
                        let out = |v: f32, a: f32, b: f32| (a - v).max(v - b).max(0.0);
                        let (x, y, z) = (out(p.0, lo.0, hi.0), out(p.1, lo.1, hi.1), out(p.2, lo.2, hi.2));
                        if x * x + y * y + z * z > r * r {
                            continue;
                        }
                        col.push(Colony { at: p, kind: n as u16, id: chance(i, j, k, w, seed, 900 + s as u32), born, fit: f, r })
                    }
                }
            }
            (col, skin)
        });
        let mut col: Vec<Colony> = vec![];
        let mut colm: HashMap<(i32, i32), Vec<i32>> = HashMap::new();
        for (c, s) in rows {
            col.extend(c);
            for (i, j, k) in s {
                colm.entry((i, j)).or_default().push(k)
            }
        }
        col.sort_by_key(|c| (c.born, c.id));
        let mut bins: HashMap<(i32, i32, i32), (Vec<u32>, Vec<(f32, f32)>)> = HashMap::new();
        let half = V::all(CELL * 0.5);
        for (q, c) in col.iter().enumerate() {
            let (a, b) = (
                cell(V(c.at.0.max(lo.0 + c.r) - c.r, c.at.1.max(lo.1 + c.r) - c.r, c.at.2.max(lo.2 + c.r) - c.r), CELL),
                cell(V(c.at.0.min(hi.0 - c.r) + c.r, c.at.1.min(hi.1 - c.r) + c.r, c.at.2.min(hi.2 - c.r) + c.r), CELL),
            );
            let kd = &kinds[c.kind as usize];
            let age = now.since(c.born) as f32 - kd.lag;
            for j in a.1..=b.1 {
                for i in a.0..=b.0 {
                    let Some(ks) = colm.get(&(i, j)) else { continue };
                    for &k in ks {
                        if k < a.2 || k > b.2 {
                            continue;
                        }
                        let m = V(i as f32, j as f32, k as f32) * CELL + half;
                        let w = m - c.at;
                        let w = V(w.0.abs(), w.1.abs(), w.2.abs());
                        let near = V((w.0 - half.0).max(0.0), (w.1 - half.1).max(0.0), (w.2 - half.2).max(0.0)).len();
                        if near > c.r {
                            continue;
                        }
                        let far = (w + half).len();
                        let e = bins.entry((i, j, k)).or_default();
                        let first = age - kd.reach(c.fit, near);
                        if e.1.iter().any(|(t, s)| *t > first + 30.0 && kd.strong <= 1.25 * s) {
                            continue;
                        }
                        e.0.push(q as u32);
                        if kd.span <= 0.0 && far < c.r {
                            e.1.push((age - kd.reach(c.fit, far), kd.strong))
                        }
                    }
                }
            }
        }
        let bins = bins.into_iter().map(|(k, v)| (k, v.0)).collect();
        Patch { kinds: kinds.to_vec(), now, col, bins }
    }
    pub fn at(&self, p: V) -> Option<Hold> {
        let mut a: Vec<(f32, u32, f32)> = vec![];
        for &q in self.bins.get(&cell(p, CELL))? {
            let c = &self.col[q as usize];
            let k = &self.kinds[c.kind as usize];
            let w = p - c.at;
            let d2 = w.dot(w);
            if d2 >= c.r * c.r {
                continue;
            }
            let d = d2.sqrt();
            let been = self.now.since(c.born) as f32 - k.lag - k.reach(c.fit, d);
            if been > 0.0 && !(k.span > 0.0 && been > k.span * (0.7 + 0.6 * unit(c.id))) {
                a.push((been, q, d))
            }
        }
        a.sort_unstable_by(|p, q| q.0.total_cmp(&p.0).then(self.col[p.1 as usize].id.cmp(&self.col[q.1 as usize].id)));
        let kind = |n: usize| &self.kinds[self.col[a[n].1 as usize].kind as usize];
        let mut top = 0;
        for n in 1..a.len() {
            if kind(n).strong > 1.25 * kind(top).strong {
                top = n
            }
        }
        let (been, q, d) = *a.get(top)?;
        let c = &self.col[q as usize];
        let k = kind(top);
        let v = k.speed(c.fit) * (1.0 - d / k.rmax).max(0.02);
        let mut foe = f32::MAX;
        for (n, x) in a.iter().enumerate() {
            let ko = kind(n);
            if n == top || k.strong > 1.25 * ko.strong || ko.strong > 1.25 * k.strong {
                continue;
            }
            let vo = ko.speed(self.col[x.1 as usize].fit) * (1.0 - x.2 / ko.rmax).max(0.02);
            foe = foe.min((been - x.0).abs() / (1.0 / v + 1.0 / vo))
        }
        let e = (c.r - d).min(foe);
        let full = 1.0 - exp(-been / k.tau);
        let high = match k.form {
            Form::Cushion => {
                let b = c.r;
                (1.0 - (d / b) * (d / b)).max(0.0).sqrt() * b.min(k.high * 1.2) * 0.8 * smooth(0.0, 2.0, foe)
            }
            Form::Carpet | Form::Frond | Form::Turf => k.high * full * smooth(-0.1, 1.0, e / (k.high * 1.5)),
            _ => k.high * full,
        };
        Some(Hold { kind: c.kind, id: c.id, age: been, d, r: c.r, edge: e, foe, way: p - c.at, high, fit: c.fit })
    }
}
