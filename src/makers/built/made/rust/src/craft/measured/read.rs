use super::super::{math::*, record::J};

pub fn list(j: &J, path: &str) -> Vec<J> {
    match j.get(path) {
        Some(J::L(l)) => l.clone(),
        _ => vec![],
    }
}
pub fn numbers(j: &J) -> Vec<f64> {
    match j {
        J::L(l) => l.iter().filter_map(|x| if let J::N(x) = x { Some(*x) } else { None }).collect(),
        _ => vec![],
    }
}
pub fn row(j: &J, path: &str) -> Vec<f64> {
    j.get(path).map(numbers).unwrap_or_default()
}
pub fn rows(j: &J, path: &str) -> Vec<Vec<f64>> {
    list(j, path).iter().map(numbers).collect()
}
pub fn pairs(j: &J, path: &str) -> Vec<(f64, f64)> {
    rows(j, path).iter().filter(|p| p.len() >= 2).map(|p| (p[0], p[1])).collect()
}
#[derive(Clone, Copy)]
pub struct Way(pub f64);
impl Way {
    pub fn point(self, q: &[f64]) -> V {
        let at = |i: usize| q.get(i).copied().unwrap_or(0.0);
        v(at(0), at(1), self.0 * at(2))
    }
}
pub fn point(j: &J, path: &str, way: Way) -> V {
    way.point(&row(j, path))
}
pub fn along(table: &[(f64, f64)], x: f64) -> f64 {
    let Some(last) = table.last() else { return 0.0 };
    match table.iter().position(|p| p.0 >= x) {
        Some(0) => table[0].1,
        Some(i) => {
            let (a, b) = (table[i - 1], table[i]);
            mix(a.1, b.1, (x - a.0) / (b.0 - a.0).max(1e-12))
        }
        None => last.1,
    }
}
