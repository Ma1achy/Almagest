use super::super::{
    math::*,
    mats::K,
    mesh::{Mesh, Near, Tri},
    record::J,
};
use super::letters::{lettering, Plane};
use super::read::*;

#[derive(Clone, Copy)]
pub struct Side {
    pub n: V,
    pub d: f64,
}
pub struct Region {
    pub cells: Vec<Vec<Side>>,
    pub facing: Option<V>,
}
fn half(n: V, p: V) -> Side {
    let n = n.norm();
    Side { n, d: n.dot(p) }
}
fn slabs(ring: &[(f64, f64)]) -> Vec<[(f64, f64); 4]> {
    let mut us: Vec<f64> = ring.iter().map(|p| p.0).collect();
    us.sort_by(f64::total_cmp);
    us.dedup_by(|a, b| (*a - *b).abs() < 1e-6);
    let mut out = vec![];
    for w in us.windows(2) {
        let (a, b) = (w[0], w[1]);
        let m = 0.5 * (a + b);
        let mut cross: Vec<(f64, f64, f64)> = (0..ring.len())
            .filter_map(|i| {
                let (p, q) = (ring[i], ring[(i + 1) % ring.len()]);
                let (lo, hi) = if p.0 < q.0 { (p, q) } else { (q, p) };
                if lo.0 >= m || hi.0 <= m {
                    return None;
                }
                let f = |u: f64| mix(lo.1, hi.1, (u - lo.0) / (hi.0 - lo.0));
                Some((f(m), f(a), f(b)))
            })
            .collect();
        cross.sort_by(|p, q| p.0.total_cmp(&q.0));
        for c in cross.chunks_exact(2) {
            out.push([(a, c[0].1), (b, c[0].2), (b, c[1].2), (a, c[1].1)])
        }
    }
    out
}
impl Region {
    pub fn read(j: &J, way: Way) -> Region {
        let facing = Some(point(j, "facing", way)).filter(|f| f.len() > 0.0);
        let (view, span) = (j.s("view", "side"), row(j, "round"));
        let mut cells = vec![];
        if span.len() == 4 {
            let n = j.n("n", 1.0).max(1.0) as usize;
            let (s0, s1) = (way.0 * span[2], way.0 * span[3]);
            for i in 0..n {
                let turn = 360.0 * i as f64 / n as f64;
                let mut c = vec![half(v(0., 0., 1.), v(0., 0., s0.min(s1))), half(v(0., 0., -1.), v(0., 0., s0.max(s1)))];
                if span[1] - span[0] < 359.9 {
                    let (a, b) = ((span[0] + turn).to_radians(), (span[1] + turn).to_radians());
                    c.push(half(v(-a.sin(), a.cos(), 0.), V::default()));
                    c.push(half(v(b.sin(), -b.cos(), 0.), V::default()))
                }
                cells.push(c)
            }
        }
        if j.get("disc").is_some() {
            let (c, n, r) = (point(j, "disc.at", way), point(j, "disc.n", way).norm(), j.n("disc.r", 0.1));
            let (x, y) = frame(n);
            // source: ESTIMATE, sixteen sides and a depth of its own radius for a round opening
            let mut cell = vec![half(n, c - n * r.max(0.1)), half(-n, c + n * r.max(0.1))];
            cell.extend((0..16).map(|i| {
                let a = TAU * i as f64 / 16.0;
                let o = x * a.cos() + y * a.sin();
                half(-o, c + o * r)
            }));
            cells.push(cell);
            return Region { cells, facing: Some(facing.unwrap_or(n)) };
        }
        let ring = pairs(j, "ring");
        if let Some(plane) = Plane::read(j, way) {
            let cells = slabs(&ring).iter().map(|q| plane.cell(q)).collect();
            return Region { cells, facing: Some(plane.eye()) };
        }
        let limits: Vec<Side> = ["x", "y", "s"]
            .iter()
            .enumerate()
            .flat_map(|(i, k)| {
                let l = row(j, &format!("within.{k}"));
                let axis = [v(1., 0., 0.), v(0., 1., 0.), v(0., 0., way.0)][i];
                if l.len() == 2 {
                    vec![Side { n: axis, d: l[0] }, Side { n: -axis, d: -l[1] }]
                } else {
                    vec![]
                }
            })
            .collect();
        for one in j.get("one").map_or(vec![1.0, -1.0], |_| vec![j.n("one", 1.0)]) {
            for q in slabs(&ring) {
                let mid = q.iter().fold((0.0, 0.0), |m, p| (m.0 + p.0 / 4.0, m.1 + p.1 / 4.0));
                let put = |p: (f64, f64)| match view.as_str() {
                    "side" => v(0., p.1, way.0 * p.0),
                    "top" => v(one * p.1, 0., way.0 * p.0),
                    _ => v(one * p.0, p.1, 0.),
                };
                let eye = match view.as_str() {
                    "side" => v(1., 0., 0.),
                    "top" => v(0., 1., 0.),
                    _ => v(0., 0., 1.),
                };
                let mut c = limits.clone();
                for k in 0..4 {
                    let (a, b) = (put(q[k]), put(q[(k + 1) % 4]));
                    if (b - a).len() < 1e-6 {
                        continue;
                    }
                    let s = half(eye.cross(b - a), a);
                    c.push(if s.n.dot(put(mid)) < s.d { Side { n: -s.n, d: -s.d } } else { s })
                }
                cells.push(c)
            }
            if view == "side" {
                break;
            }
        }
        if ring.is_empty() && !limits.is_empty() {
            cells.push(limits)
        }
        Region { cells, facing }
    }
}
fn blend(a: &Tri, w: [[f64; 3]; 3]) -> Tri {
    let three = |q: [[f32; 3]; 3], w: [f64; 3]| [0, 1, 2].map(|k| (0..3).map(|i| q[i][k] as f64 * w[i]).sum::<f64>() as f32);
    let two = |q: [[f32; 2]; 3], w: [f64; 3]| [0, 1].map(|k| (0..3).map(|i| q[i][k] as f64 * w[i]).sum::<f64>() as f32);
    Tri { p: w.map(|w| three(a.p, w)), n: w.map(|w| three(a.n, w)), uv: w.map(|w| two(a.uv, w)), mat: a.mat, near: a.near }
}
fn wide(p: [f32; 3]) -> V {
    v(p[0] as f64, p[1] as f64, p[2] as f64)
}
fn split(t: Tri, s: &Side) -> (Vec<Tri>, Vec<Tri>) {
    // source: ESTIMATE, a tenth of a millimetre keeps a cut along an edge from leaving slivers
    let h = t.p.map(|p| {
        let h = s.n.dot(wide(p)) - s.d;
        if h.abs() < 1e-4 {
            0.0
        } else {
            h
        }
    });
    if h.iter().all(|h| *h >= 0.0) {
        return (vec![t], vec![]);
    }
    if h.iter().all(|h| *h <= 0.0) {
        return (vec![], vec![t]);
    }
    let (mut inside, mut outside): (Vec<[f64; 3]>, Vec<[f64; 3]>) = (vec![], vec![]);
    for i in 0..3 {
        let k = (i + 1) % 3;
        let mut own = [0.0; 3];
        own[i] = 1.0;
        if h[i] >= 0.0 {
            inside.push(own)
        }
        if h[i] <= 0.0 {
            outside.push(own)
        }
        if h[i] * h[k] < 0.0 {
            let first = t.p[i].map(f32::to_bits) < t.p[k].map(f32::to_bits);
            let (a, b) = if first { (i, k) } else { (k, i) };
            let u = h[a] / (h[a] - h[b]);
            let mut w = [0.0; 3];
            w[a] = 1.0 - u;
            w[b] = u;
            inside.push(w);
            outside.push(w)
        }
    }
    let fan = |q: Vec<[f64; 3]>| (1..q.len().saturating_sub(1)).map(|k| blend(&t, [q[0], q[k], q[k + 1]])).collect::<Vec<_>>();
    (fan(inside), fan(outside))
}
impl Region {
    pub fn divide(&self, m: Mesh) -> (Mesh, Mesh) {
        let (mut inside, mut rest) = (Mesh::new(), m);
        for cell in &self.cells {
            let mut left = Vec::with_capacity(rest.t.len());
            for t in rest.t.drain(..) {
                let seen = self.facing.map_or(true, |f| t.n.iter().map(|n| wide(*n)).fold(V::default(), |a, n| a + n).dot(f) > 0.0);
                if !seen || cell.iter().any(|s| t.p.iter().all(|p| s.n.dot(wide(*p)) - s.d < 1e-4)) {
                    left.push(t);
                    continue;
                }
                let (mut kept, mut cut) = (vec![t], vec![]);
                for s in cell {
                    let mut next = vec![];
                    for t in kept {
                        let (a, b) = split(t, s);
                        next.extend(a);
                        cut.extend(b)
                    }
                    kept = next
                }
                if kept.is_empty() {
                    left.push(t)
                } else {
                    left.append(&mut cut);
                    inside.t.append(&mut kept)
                }
            }
            rest.t = left
        }
        (inside, rest)
    }
    pub fn paint(&self, m: Mesh, k: K) -> Mesh {
        let (mut inside, mut rest) = self.divide(m);
        for t in &mut inside.t {
            t.mat = k as u16
        }
        rest.t.append(&mut inside.t);
        rest
    }
}
// source: OURS, two pixels must fit into a mark; below that a wider and weaker one stands for it, and a seam of some centimetres goes into the surface
const WIDER: [f64; 2] = [2.0, 4.0];
const SEAM: f64 = 0.05;
fn thin(p: &J, m: &Mesh, widens: f64) -> Option<(J, f64)> {
    let J::O(all) = p else { return None };
    let numbers = |q: &[f64]| J::L(q.iter().map(|x| J::N(*x)).collect());
    let grown = |a: f64, b: f64| (0.5 * (a + b) - 0.5 * widens * (b - a), 0.5 * (a + b) + 0.5 * widens * (b - a));
    let mut wider = all.clone();
    let (round, ring) = (row(p, "round"), pairs(p, "ring"));
    let wide = if round.len() == 4 {
        let r = m.t.iter().flat_map(|t| t.p).fold(0.0f32, |r, q| r.max(q[0].hypot(q[1]))) as f64;
        let (across, along) = ((round[1] - round[0]).to_radians() * r, (round[3] - round[2]).abs());
        let mut q = round.clone();
        if along < across {
            (q[2], q[3]) = grown(q[2], q[3])
        } else {
            (q[0], q[1]) = grown(q[0], q[1])
        }
        wider.insert("round".into(), numbers(&q));
        across.min(along)
    } else if ring.len() == 4 {
        let ends = |f: fn(&(f64, f64)) -> f64| ring.iter().map(f).fold((f64::MAX, f64::MIN), |e, x| (e.0.min(x), e.1.max(x)));
        let (u, s) = (ends(|q| q.0), ends(|q| q.1));
        let flat = u.1 - u.0 < s.1 - s.0;
        let (mid, least) = if flat { (0.5 * (u.0 + u.1), u.1 - u.0) } else { (0.5 * (s.0 + s.1), s.1 - s.0) };
        let out = |x: f64| mid + (x - mid) * widens;
        wider.insert("ring".into(), J::L(ring.iter().map(|q| numbers(&if flat { [out(q.0), q.1] } else { [q.0, out(q.1)] })).collect()));
        least
    } else {
        return None;
    };
    // source: OURS, the coarsest cut of a craft of some hundred metres seen a few pixels wide
    (wide > 0.0 && wide < 0.12).then(|| (J::O(wider), wide))
}
fn within(m: &Mesh, a: f64, b: f64, over: Option<(u16, f32)>, kin: u16) -> Mesh {
    let near = |t: &Tri| {
        let least = |x: f32, y: f32| if x == 0.0 { y } else if y == 0.0 { x } else { x.min(y) };
        Near { from: (a as f32).max(t.near.from), to: least(b as f32, t.near.to), over: over.or(t.near.over), kin }
    };
    let t = m.t.iter().map(|t| Tri { near: near(t), ..*t }).filter(|t| t.near.to == 0.0 || t.near.from < t.near.to).collect();
    Mesh { t }
}
pub fn mark(p: &J, way: Way, m: Mesh, k: K, kin: u16) -> Mesh {
    let add = |all: &mut Mesh, mut m: Mesh| all.t.append(&mut m.t);
    if let (Some(plane), Some(_)) = (Plane::read(p, way), p.get("text")) {
        let l = lettering(p, &plane);
        let (around, mut rest) = l.line.divide(m);
        add(&mut rest, within(&around, l.high, 0.0, None, kin));
        add(&mut rest, within(&around, l.stroke, l.high, Some((k as u16, l.share as f32)), kin));
        let (mut painted, mut left) = (Mesh::new(), around);
        for (room, strokes) in &l.letters {
            let (own, other) = room.divide(left);
            add(&mut painted, strokes.paint(own, k));
            left = other
        }
        add(&mut painted, left);
        add(&mut rest, within(&painted, 0.0, l.stroke, None, kin));
        return rest;
    }
    let own = Region::read(p, way);
    let Some((_, wide)) = thin(p, &m, 1.0) else { return own.paint(m, k) };
    if wide < SEAM {
        let (inside, mut rest) = own.divide(m);
        add(&mut rest, within(&inside, wide, 0.0, None, kin));
        add(&mut rest, within(&own.paint(inside, k), 0.0, wide, None, kin));
        return rest;
    }
    let region = |w: f64| thin(p, &m, w).map(|t| Region::read(&t.0, way));
    let (Some(half), Some(whole)) = (region(WIDER[0]), region(WIDER[1])) else { return own.paint(m, k) };
    let (around, mut rest) = whole.divide(m);
    let weak = |w: f64| Some((k as u16, (1.0 / w) as f32));
    let (inner, outer) = half.divide(Mesh { t: around.t.clone() });
    add(&mut rest, within(&around, WIDER[1] * wide, 0.0, None, kin));
    add(&mut rest, within(&around, wide, WIDER[1] * wide, weak(WIDER[1]), kin));
    add(&mut rest, within(&outer, 0.5 * wide, wide, None, kin));
    add(&mut rest, within(&inner, 0.5 * wide, wide, weak(WIDER[0]), kin));
    add(&mut rest, within(&own.paint(around, k), 0.0, 0.5 * wide, None, kin));
    rest
}
impl Region {
    fn holds(&self, p: V) -> bool {
        self.cells.iter().any(|c| c.iter().all(|s| s.n.dot(p) >= s.d))
    }
    pub fn sink(&self, mut m: Mesh, deep: f64, wall: K) -> Mesh {
        use std::collections::HashMap;
        let bits = |p: [f32; 3]| p.map(|x| (x + 0.0).to_bits());
        let mut ways: HashMap<[u32; 3], V> = HashMap::new();
        for t in &m.t {
            for k in 0..3 {
                *ways.entry(bits(t.p[k])).or_default() += wide(t.n[k])
            }
        }
        let to = |p: [f32; 3]| wide(p) - ways.get(&bits(p)).map_or(V::default(), |n| n.norm()) * deep;
        let mut round = Mesh::new();
        for t in &m.t {
            let face = (wide(t.p[1]) - wide(t.p[0])).cross(wide(t.p[2]) - wide(t.p[0])).norm();
            for k in 0..3 {
                let (a, b) = (wide(t.p[k]), wide(t.p[(k + 1) % 3]));
                // source: ESTIMATE, two millimetres past the edge tell whether it is a rim
                let past = (a + b) * 0.5 + (b - a).cross(face).norm() * 0.002;
                if (b - a).len() > 1e-4 && !self.holds(past) {
                    round.quad(a, b, to(t.p[(k + 1) % 3]), to(t.p[k]), wall)
                }
            }
        }
        for t in &mut m.t {
            t.p = t.p.map(|p| {
                let q = to(p);
                [q.0 as f32, q.1 as f32, q.2 as f32]
            })
        }
        m.t.append(&mut round.t);
        m
    }
}
