//! Places in a company, m from its middle, x along its way. They keep the wanted room apart: two places nearer than that give two ways to sort out who stands where, and a group remembers which one it took.
use rosse_motion::m::*;
/// On the ground: a sunflower, longer than wide.
pub fn on_ground(i: usize, gap: f64) -> V {
    let r = 0.66 * gap * (i as f64 + 0.5).sqrt();
    let a = TAU * frac((i as f64 + 0.5) * 0.6180339887498949);
    V(1.25 * r * a.dcos(), 0.85 * r * a.dsin(), 0.0)
}
/// In air or water: the first n points of a close packing (each has twelve neighbours at one distance), nearest the middle first, flattened by asking for them inside an egg.
pub fn in_the_open(n: usize, gap: f64, flat: f64) -> Vec<V> {
    let mut p = vec![];
    for x in -9i64..=9 { for y in -9i64..=9 { for z in -9i64..=9 { if (x + y + z) & 1 == 0 {
        let q = V(x as f64, y as f64, z as f64) * std::f64::consts::FRAC_1_SQRT_2;
        // turned a little, so that no row lies along the way of travel
        let q = R(V(0.86, 0.43, 0.275), V(-0.47, 0.88, 0.07), V(-0.212, -0.189, 0.959)).of(q);
        p.push((q.0 * q.0 / 1.7 + q.1 * q.1 + q.2 * q.2 / (flat * flat), x, y, z, q));
    } } } }
    p.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap().then((a.1, a.2, a.3).cmp(&(b.1, b.2, b.3))));
    p.truncate(n);
    let c = p.iter().fold(O, |s, q| s + q.4) * (1.0 / n as f64);
    p.iter().map(|q| (q.4 - c) * gap).collect()
}
/// Errands: slow waves that pass through a company from place to place, so that neighbours stray together (they do in real groups) and nobody has to remember anything. In units of the gap.
pub fn errand(place: V, gap: f64, t: f64, seed: u64) -> V {
    let f = |c: V, d: u64| wander(t * 0.25 + c.dot(place) * (0.22 / gap), seed ^ d);
    V(f(V(1.0, 0.6, 0.3), 11), f(V(-0.7, 1.0, 0.2), 12), 0.5 * f(V(0.5, -0.8, 0.6), 13))
}
