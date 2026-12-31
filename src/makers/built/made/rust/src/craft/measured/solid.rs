use super::super::{kit::*, math::*, mats::K, mesh::*, record::J};
use super::{curve::*, read::*};

pub fn outward(mut m: Mesh) -> Mesh {
    let at = |p: [f32; 3]| v(p[0] as f64, p[1] as f64, p[2] as f64);
    let volume: f64 = m.t.iter().map(|t| at(t.p[0]).dot(at(t.p[1]).cross(at(t.p[2])))).sum();
    if volume < 0.0 {
        turn_over(&mut m)
    }
    m
}
pub fn turn_over(m: &mut Mesh) {
    for t in &mut m.t {
        t.p.swap(1, 2);
        t.n.swap(1, 2);
        t.uv.swap(1, 2);
        t.n = t.n.map(|n| n.map(|x| -x))
    }
}
pub fn mirrored(m: &Mesh) -> Mesh {
    let mut o = Mesh { t: m.t.clone() };
    for t in &mut o.t {
        for k in 0..3 {
            t.p[k][0] = -t.p[k][0];
            t.n[k][0] = -t.n[k][0]
        }
        t.p.swap(1, 2);
        t.n.swap(1, 2);
        t.uv.swap(1, 2)
    }
    o
}
pub fn line_of(j: &J, way: Way) -> Vec<(f64, f64)> {
    let p: Vec<V> = pairs(j, "line").iter().map(|p| v(p.1, 0.0, way.0 * p.0)).collect();
    let steps = j.n("soft", 0.0) as usize;
    let p = if steps > 0 { smooth(&p, steps, &|i| (p[i] - p[i.saturating_sub(1)]).len() < 1e-6 && i > 0) } else { p };
    let mut o: Vec<(f64, f64)> = p.iter().map(|p| (p.0.max(0.0), p.2)).collect();
    if way.0 < 0.0 {
        o.reverse()
    }
    o
}
pub fn turned(j: &J, way: Way, k: K, kin: u16) -> Mesh {
    let mut m = Mesh::new();
    let line = line_of(j, way);
    let at = tt(point(j, "at", way));
    let seg = j.n("sides", 96.0) as usize;
    let span = row(j, "span");
    let (a0, a1) = if span.len() == 2 { (span[0].to_radians(), span[1].to_radians()) } else { (0.0, TAU) };
    let ribs = j.n("ribs.n", 0.0) as usize;
    if ribs == 0 {
        m.turned(&at, &line, seg, a0, a1, j.n("crease", 0.35), k);
        return m;
    }
    let (high, share) = (j.n("ribs.high", 0.04), j.n("ribs.share", 0.45));
    let edge = 0.5 * share;
    let shape = [(-0.5, 0.0), (-edge - 0.06, 0.0), (-edge + 0.06, 1.0), (edge - 0.06, 1.0), (edge + 0.06, 0.0)];
    let turn = |i: usize| ((i / shape.len()) as f64 + shape[i % shape.len()].0) / ribs as f64;
    let ring = |p: (f64, f64)| -> Vec<V> {
        (0..=ribs * shape.len()).map(|i| round(TAU * turn(i)) * (p.0 + high * shape[i % shape.len()].1) + v(0., 0., p.1)).collect()
    };
    let mut even = Mesh::new();
    // source: src/makers/built/made/rust/src/craft/mats.rs, the pitch of the ribbed skins; one rib of the pattern lies on each rib of the form
    let pitch = 0.19;
    let mut run = 0.0;
    for q in line.windows(2) {
        let (a, b) = (ring(q[0]), ring(q[1]));
        let slope = v(q[1].1 - q[0].1, 0., q[0].0 - q[1].0).norm();
        let long = ((q[1].0 - q[0].0).powi(2) + (q[1].1 - q[0].1).powi(2)).sqrt();
        for i in 0..ribs * shape.len() {
            let along = |i: usize| turn(i) * ribs as f64 * pitch;
            let out = |i: usize| round(TAU * turn(i)) * slope.0 + v(0., 0., slope.2);
            m.quadn(
                [a[i], a[i + 1], b[i + 1], b[i]].map(|p| at.ap(p)),
                [out(i), out(i + 1), out(i + 1), out(i)],
                [(along(i), run), (along(i + 1), run), (along(i + 1), run + long), (along(i), run + long)],
                k,
            )
        }
        let step = TAU / seg as f64;
        let on = |i: usize, q: (f64, f64)| at.ap(round(step * i as f64) * (q.0 + high) + v(0., 0., q.1));
        let out = |i: usize| round(step * i as f64) * slope.0 + v(0., 0., slope.2);
        let along = |i: usize| i as f64 / seg as f64 * ribs as f64 * pitch;
        for i in 0..seg {
            even.quadn(
                [on(i, q[0]), on(i + 1, q[0]), on(i + 1, q[1]), on(i, q[1])],
                [out(i), out(i + 1), out(i + 1), out(i)],
                [(along(i), run), (along(i + 1), run), (along(i + 1), run + long), (along(i), run + long)],
                k,
            )
        }
        run += long
    }
    let wide = TAU * line.iter().fold(0.0f64, |a, p| a.max(p.0)) / ribs as f64 * share;
    m.t.iter_mut().for_each(|t| (t.near.to, t.near.kin) = (wide as f32, kin));
    even.t.iter_mut().for_each(|t| (t.near.from, t.near.kin) = (wide as f32, kin));
    m.t.extend(even.t);
    m
}
struct Ring {
    p: Vec<V>,
    sharp: bool,
}
fn ring(j: &J, way: Way, angles: &[f64]) -> Ring {
    let (s, lean) = (j.n("s", 0.0), j.n("lean", 0.0));
    let half: Vec<(f64, f64)> = if j.get("p").is_some() {
        pairs(j, "p")
    } else {
        let (top, low, wide, mid, e) = (j.n("top", 1.0), j.n("low", -1.0), j.n("wide", 1.0), j.n("mid", 0.0), j.n("square", 2.0));
        angles
            .iter()
            .map(|a| {
                let (x, y) = (a.to_radians().sin().max(0.0).powf(2.0 / e), a.to_radians().cos());
                let up = y.signum() * y.abs().powf(2.0 / e);
                (wide * x, mid + up * if up > 0.0 { top - mid } else { mid - low })
            })
            .collect()
    };
    Ring { p: half.iter().map(|q| v(q.0, q.1, way.0 * (s + lean * q.1))).collect(), sharp: j.n("sharp", 0.0) > 0.0 }
}
pub fn hull(j: &J, way: Way, k: K) -> Mesh {
    let angles = row(j, "angles");
    let rings: Vec<Ring> = list(j, "rings").iter().map(|r| ring(r, way, &angles)).collect();
    let (across, step) = (j.n("across", 4.0) as usize, j.n("step", 0.5));
    let whole = j.n("whole", 0.0) > 0.0;
    let corner = row(j, "corners");
    let is_corner = |i: usize| corner.iter().any(|c| *c as usize == i);
    let mut full: Vec<Vec<V>> = vec![];
    let n = rings.len();
    let long_ways: Vec<Vec<V>> = (0..rings[0].p.len()).map(|c| rings.iter().map(|r| r.p[c]).collect()).collect();
    for i in 0..n {
        let long = if i + 1 < n { (0..rings[i].p.len()).map(|c| (rings[i + 1].p[c] - rings[i].p[c]).len()).fold(0.0, f64::max) } else { 0.0 };
        let count = if i + 1 < n { (long / step).ceil().max(1.0) as usize } else { 1 };
        for u in 0..count {
            let half: Vec<V> = (0..rings[i].p.len())
                .map(|c| {
                    let l = &long_ways[c];
                    if i + 1 < n { at(l, i, u as f64 / count as f64, &|q| rings[q].sharp) } else { l[i] }
                })
                .collect();
            let edge = if whole {
                let mut c = half.clone();
                c.push(half[0]);
                let mut o = smooth(&c, across, &|q| is_corner(q % half.len()));
                o.pop();
                o
            } else {
                let flip = |p: V| v(-p.0, p.1, p.2);
                let mut c = vec![flip(half[1])];
                c.extend(&half);
                c.push(flip(half[half.len() - 2]));
                let s = smooth(&c, across, &|q| q > 0 && is_corner(q - 1));
                let mut o = s[across..s.len() - across].to_vec();
                let back: Vec<V> = o[1..o.len() - 1].iter().rev().map(|p| flip(*p)).collect();
                o.extend(back);
                o
            };
            full.push(edge)
        }
    }
    let mut m = Mesh::new();
    let soft = j.n("crease", 0.6);
    let shift = tt(point(j, "at", way));
    let l = full.len() - 1;
    loft(&mut m, &shift, &full, true, soft, &|_, _| Some(k));
    let caps = row(j, "caps");
    for (e, turn) in [(0, true), (l, false)] {
        if caps.get(usize::from(e > 0)).copied().unwrap_or(1.0) <= 0.0 {
            continue;
        }
        lid(&mut m, &shift, &full[e], turn, k)
    }
    outward(m)
}
fn lid(m: &mut Mesh, t: &T, r: &[V], turn: bool, k: K) {
    let n = r.len();
    for i in 0..n / 2 {
        let q = [r[i], r[i + 1], r[(n - i - 1) % n], r[(n - i) % n]].map(|p| t.ap(p));
        for (a, b, c) in [(q[0], q[1], q[2]), (q[0], q[2], q[3])] {
            if (b - a).cross(c - a).len() < 1e-9 {
                continue;
            }
            if turn {
                m.tri(a, c, b, None, k)
            } else {
                m.tri(a, b, c, None, k)
            }
        }
    }
}
pub fn wing(j: &J, way: Way, k: K) -> Mesh {
    let upright = j.s("grows", "side") == "up";
    let stations = rows(j, "stations");
    let (over, under) = (pairs(j, "over"), pairs(j, "under"));
    let (from, to) = (pairs(j, "from"), pairs(j, "to"));
    let step = j.n("step", 0.6);
    let n = j.n("along", 22.0) as usize;
    let mut g: Vec<Vec<V>> = vec![];
    let mut sizes = vec![];
    for w in 0..stations.len() {
        let last = w + 1 == stations.len();
        let count = if last { 1 } else { ((stations[w + 1][0] - stations[w][0]).abs() / step).ceil().max(1.0) as usize };
        for u in 0..count {
            let q: Vec<f64> =
                if last { stations[w].clone() } else { stations[w].iter().zip(&stations[w + 1]).map(|(a, b)| mix(*a, *b, u as f64 / count as f64)).collect() };
            sizes.push(q)
        }
    }
    for q in &sizes {
        let (b, s0, s1) = (q[0], q[1], q[2]);
        let c = if (s1 - s0).abs() < 1e-6 { 1e-6 } else { s1 - s0 };
        let u0 = if from.is_empty() { 0.0 } else { ((along(&from, b) - s0) / c).clamp(0.0, 1.0) };
        let u1 = if to.is_empty() { 1.0 } else { ((along(&to, b) - s0) / c).clamp(0.0, 1.0) };
        let us: Vec<f64> = (0..=n)
            .map(|i| {
                let x = i as f64 / n as f64;
                let x = if from.is_empty() { x.powf(1.8) } else { x };
                u0 + (u1 - u0) * x
            })
            .collect();
        let put = |u: f64, rise: f64| {
            let s = way.0 * (s0 + c * u);
            let h = mix(q[3], q[4], u) + rise;
            if upright {
                v(h, b, s)
            } else {
                v(b, h, s)
            }
        };
        let top = |u: f64| put(u, q[5] * along(&over, u));
        let low = |u: f64| put(u, -q[6] * along(&under, u));
        let mut r: Vec<V> = us.iter().map(|u| top(*u)).collect();
        r.extend(us.iter().rev().map(|u| low(*u)));
        g.push(r)
    }
    let mut m = Mesh::new();
    loft(&mut m, &tt(point(j, "at", way)), &g, true, j.n("crease", 0.5), &|_, _| Some(k));
    let at = tt(point(j, "at", way));
    let w = g[0].len();
    for (e, turn) in [(0, true), (g.len() - 1, false)] {
        for i in 0..w / 2 - 1 {
            let q = [g[e][i], g[e][i + 1], g[e][w - 2 - i], g[e][w - 1 - i]].map(|p| at.ap(p));
            if turn {
                m.quad(q[3], q[2], q[1], q[0], k)
            } else {
                m.quad(q[0], q[1], q[2], q[3], k)
            }
        }
    }
    outward(m)
}
pub fn plate(j: &J, way: Way, k: K) -> Mesh {
    let p: Vec<V> = rows(j, "ring").iter().map(|q| way.point(q)).collect();
    let mut m = Mesh::new();
    if p.len() < 3 {
        return m;
    }
    let n = (0..p.len()).fold(V::default(), |a, i| a + (p[i] - p[0]).cross(p[(i + 1) % p.len()] - p[0])).norm();
    let h = n * (0.5 * j.n("thick", 0.03));
    let c = p.iter().fold(V::default(), |a, b| a + *b) / p.len() as f64;
    for i in 0..p.len() {
        let (a, b) = (p[i], p[(i + 1) % p.len()]);
        m.tri(c + h, a + h, b + h, None, k);
        m.tri(c - h, b - h, a - h, None, k);
        m.quad(a - h, b - h, b + h, a + h, k)
    }
    m
}
pub fn tunnel(j: &J, way: Way, k: K) -> Mesh {
    let mut m = Mesh::new();
    let (w, h) = (j.n("wide", 0.3), j.n("high", 0.15));
    let a = j.n("a", 0.0).to_radians();
    let (out, side) = (round(a), v(-a.sin(), a.cos(), 0.0));
    let shape = [(-0.5, -0.2), (-0.5, 0.55), (-0.3, 1.0), (0.3, 1.0), (0.5, 0.55), (0.5, -0.2)];
    let line = line_of(j, way);
    let g: Vec<Vec<V>> = line.iter().map(|p| shape.iter().map(|s| out * (p.0 + h * s.1) + side * (w * s.0) + v(0., 0., p.1)).collect()).collect();
    let at = tt(point(j, "at", way));
    loft(&mut m, &at, &g, true, 0.5, &|_, _| Some(k));
    for (e, turn) in [(0, true), (g.len() - 1, false)] {
        let r: Vec<V> = g[e].iter().map(|p| at.ap(*p)).collect();
        for i in 1..5 {
            if turn {
                m.tri(r[0], r[i + 1], r[i], None, k)
            } else {
                m.tri(r[0], r[i], r[i + 1], None, k)
            }
        }
    }
    outward(m)
}
fn within(ring: &[(f64, f64)], from: (f64, f64), way: (f64, f64)) -> Option<(f64, f64)> {
    let turn: f64 = (0..ring.len())
        .map(|i| {
            let (a, b) = (ring[i], ring[(i + 1) % ring.len()]);
            a.0 * b.1 - b.0 * a.1
        })
        .sum();
    let (mut low, mut high) = (-1e9f64, 1e9f64);
    for i in 0..ring.len() {
        let (a, b) = (ring[i], ring[(i + 1) % ring.len()]);
        let n = ((a.1 - b.1) * turn.signum(), (b.0 - a.0) * turn.signum());
        let (gap, slope) = (n.0 * (from.0 - a.0) + n.1 * (from.1 - a.1), n.0 * way.0 + n.1 * way.1);
        if slope.abs() < 1e-9 {
            if gap < 0.0 {
                return None;
            }
        } else if slope > 0.0 {
            low = low.max(-gap / slope)
        } else {
            high = high.min(-gap / slope)
        }
    }
    (high - low > 1e-3).then_some((low, high))
}
pub fn lattice(j: &J, way: Way, k: K) -> Mesh {
    let mut m = Mesh::new();
    let ring = pairs(j, "ring");
    let at = T::new(M::look(point(j, "n", way), point(j, "x", way)), point(j, "at", way));
    let (pitch, deep, thin, rim) = (j.n("pitch", 0.3), j.n("deep", 0.3), j.n("thin", 0.02), j.n("rim", 0.04));
    let place = |p: (f64, f64)| at.ap(v(p.0, p.1, 0.0));
    for i in 0..ring.len() {
        m.beam(place(ring[i]), place(ring[(i + 1) % ring.len()]), rim, deep, at.m.2, k)
    }
    let far = ring.iter().map(|p| p.0.abs() + p.1.abs()).fold(0.0, f64::max);
    let half = 0.5f64.sqrt();
    let count = (far / pitch).ceil() as i64;
    for lean in [1.0, -1.0] {
        for i in -count..=count {
            let off = i as f64 * pitch;
            let (from, along) = ((off * half, -off * half * lean), (half, half * lean));
            if let Some((a, b)) = within(&ring, from, along) {
                let p = |t: f64| place((from.0 + along.0 * t, from.1 + along.1 * t));
                m.beam(p(a), p(b), thin, deep * 0.96, at.m.2, k)
            }
        }
    }
    m
}
