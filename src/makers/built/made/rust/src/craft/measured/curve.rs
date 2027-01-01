use super::super::math::*;

// source: Catmull & Rom (1974), from memory; extract of a web search for centripetal Catmull-Rom curves: knots at the square root of the chord, no loops within a span
fn between(p: [V; 4], u: f64) -> V {
    let gap = |a: V, b: V| (b - a).len().sqrt().max(1e-9);
    let (d0, d1, d2) = (gap(p[0], p[1]), gap(p[1], p[2]), gap(p[2], p[3]));
    let slope = |a: V, b: V, c: V, da: f64, db: f64| (b - a) / da - (c - a) / (da + db) + (c - b) / db;
    let ends = |x: V| x.len() < 1e-9;
    let m1 = if ends(p[1] - p[0]) { p[2] - p[1] } else { slope(p[0], p[1], p[2], d0, d1) * d1 };
    let m2 = if ends(p[3] - p[2]) { p[2] - p[1] } else { slope(p[1], p[2], p[3], d1, d2) * d1 };
    let (u2, u3) = (u * u, u * u * u);
    p[1] * (2.0 * u3 - 3.0 * u2 + 1.0) + m1 * (u3 - 2.0 * u2 + u) + p[2] * (3.0 * u2 - 2.0 * u3) + m2 * (u3 - u2)
}
pub fn at(p: &[V], i: usize, u: f64, sharp: &dyn Fn(usize) -> bool) -> V {
    let before = if i == 0 || sharp(i) { p[i] } else { p[i - 1] };
    let after = if i + 2 >= p.len() || sharp(i + 1) { p[i + 1] } else { p[i + 2] };
    between([before, p[i], p[i + 1], after], u)
}
pub fn smooth(p: &[V], steps: usize, sharp: &dyn Fn(usize) -> bool) -> Vec<V> {
    let mut o = vec![];
    for i in 0..p.len().saturating_sub(1) {
        let n = if (p[i + 1] - p[i]).len() < 1e-6 { 0 } else { steps.max(1) };
        o.extend((0..n).map(|k| at(p, i, k as f64 / n as f64, sharp)))
    }
    o.extend(p.last().copied());
    o
}
