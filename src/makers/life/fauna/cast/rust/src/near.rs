use body::vector::V;

pub struct Tree<'a> {
    p: &'a [V],
    ord: Vec<u32>,
}
fn on(v: V, k: usize) -> f32 {
    [v.0, v.1, v.2][k % 3]
}
fn halve(p: &[V], ord: &mut [u32], k: usize) {
    if ord.len() < 2 {
        return;
    }
    let m = ord.len() / 2;
    ord.select_nth_unstable_by(m, |a, b| on(p[*a as usize], k).total_cmp(&on(p[*b as usize], k)));
    let (l, r) = ord.split_at_mut(m);
    halve(p, l, k + 1);
    halve(p, &mut r[1..], k + 1);
}
impl<'a> Tree<'a> {
    pub fn new(p: &'a [V]) -> Tree<'a> {
        let mut ord: Vec<u32> = (0..p.len() as u32).collect();
        halve(p, &mut ord, 0);
        Tree { p, ord }
    }
    pub fn nearest(&self, q: V) -> (usize, f32) {
        self.within(q, f32::INFINITY)
    }
    pub fn within(&self, q: V, far: f32) -> (usize, f32) {
        let mut best = (0, far);
        self.ask(q, 0, self.ord.len(), 0, &mut best);
        best
    }
    fn ask(&self, q: V, a: usize, b: usize, k: usize, best: &mut (usize, f32)) {
        if a >= b {
            return;
        }
        let m = a + (b - a) / 2;
        let i = self.ord[m] as usize;
        let d = self.p[i] - q;
        let r = d.dot(d);
        if r < best.1 {
            *best = (i, r);
        }
        let s = on(q, k) - on(self.p[i], k);
        let (near, rest) = if s < 0.0 { ((a, m), (m + 1, b)) } else { ((m + 1, b), (a, m)) };
        self.ask(q, near.0, near.1, k + 1, best);
        if s * s < best.1 {
            self.ask(q, rest.0, rest.1, k + 1, best);
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn finds_what_a_search_of_all_finds() {
        let u = |i: usize| V((i * 7919 % 1009) as f32, (i * 104729 % 997) as f32, (i * 1299709 % 991) as f32) * 1e-3;
        let p: Vec<V> = (0..700).map(u).collect();
        let t = Tree::new(&p);
        for i in 0..300 {
            let q = u(5000 + 3 * i);
            let w = p
                .iter()
                .map(|x| {
                    let d = *x - q;
                    d.dot(d)
                })
                .fold(f32::INFINITY, f32::min);
            assert_eq!(t.nearest(q).1, w);
        }
    }
}
