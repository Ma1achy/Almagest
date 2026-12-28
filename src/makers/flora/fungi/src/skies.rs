#[derive(Clone, Copy, Default)]
struct Corner {
    p: V,
    n: V,
    a: [f32; 4],
    m: u32,
}
type Cell = (i32, i32, i32, u8);
fn side(n: V) -> u8 {
    let a = [n.0.abs(), n.1.abs(), n.2.abs()];
    let k = if a[0] >= a[1] && a[0] >= a[2] {
        0
    } else if a[1] >= a[2] {
        1
    } else {
        2
    };
    2 * k as u8 + (n.get(k) < 0.0) as u8
}
fn cell_of(v: &Corner, c: f32) -> Cell {
    let q = |x: f32| (x / c).floor() as i32;
    (q(v.p.0), q(v.p.1), q(v.p.2), side(v.n))
}
struct Skies {
    cell: f32,
    at: HashMap<Cell, (f32, f32)>,
}
fn skies(h: &Held, p: &Part, c: &[Corner]) -> Skies {
    let m = &h.v.sc.mesh[p.mesh];
    let cell = (p.hi - p.lo).max() / 36.0;
    let mut s: std::collections::BTreeMap<Cell, (V, f32)> = Default::default();
    for v in c {
        let e = s.entry(cell_of(v, cell)).or_default();
        e.0 += v.p;
        e.1 += 1.0
    }
    let mut near: std::collections::BTreeMap<Cell, (f32, u32)> = Default::default();
    for (i, v) in c.iter().enumerate() {
        let k = cell_of(v, cell);
        let q = &s[&k];
        let d = (v.p - q.0 * (1.0 / q.1)).len();
        let e = near.entry(k).or_insert((1e30, 0));
        if d < e.0 {
            *e = (d, i as u32)
        }
    }
    Skies {
        cell,
        at: near
            .into_iter()
            .enumerate()
            .map(|(i, (k, (_, j)))| {
                let v = &c[j as usize];
                let mat = &h.v.sc.mats[p.mats[v.m as usize] as usize];
                let o = match p.once {
                    Some(j) => {
                        let g = &h.v.sc.inst[j].m;
                        let n = g.d(v.n).unit();
                        sky_over(&h.v.sc, g.p(v.p) + n * (0.02 + 0.03 * cell), n, 32, i as f32)
                    }
                    None => 1.0,
                };
                let t = if mat.kind == Kind::Flesh { m.ray::<false>(v.p, -v.n, 0.02, 1e6).map_or(100.0, |r| r.0) } else { 0.0 };
                (k, (o, t))
            })
            .collect(),
    }
}
impl Skies {
    fn of(&self, v: &Corner) -> (f32, f32) {
        let q = v.p * (1.0 / self.cell) - V::all(0.5);
        let b = (q.0.floor(), q.1.floor(), q.2.floor());
        let s = side(v.n);
        let mut o = (0.0, 0.0, 0.0);
        for d in 0..8 {
            let e = [(d & 1) as f32, (d >> 1 & 1) as f32, (d >> 2) as f32];
            let w = |x: f32, e: f32| if e > 0.5 { x } else { 1.0 - x };
            let w = w(q.0 - b.0, e[0]) * w(q.1 - b.1, e[1]) * w(q.2 - b.2, e[2]) + 1e-4;
            if let Some(k) = self.at.get(&((b.0 + e[0]) as i32, (b.1 + e[1]) as i32, (b.2 + e[2]) as i32, s)) {
                o.0 += w * k.0;
                o.1 += w * k.1;
                o.2 += w
            }
        }
        if o.2 > 0.0 {
            (o.0 / o.2, o.1 / o.2)
        } else {
            (1.0, 0.0)
        }
    }
}

pub const MAT: usize = 5 + 3 * 8;
