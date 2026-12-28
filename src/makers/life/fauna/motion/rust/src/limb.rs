use crate::math::*;
#[derive(Clone, Debug)]
pub struct Limb {
    pub l: Vec<f64>,
    d0: V,
    turn: Vec<(V, f64)>,
    pub rest: V,
    pub full: f64,
}
impl Limb {
    pub fn new(j: &[V], pole: V) -> Limb {
        let n = j.len() - 1;
        let l: Vec<f64> = (0..n).map(|i| (j[i + 1] - j[i]).len()).collect();
        let d: Vec<V> = (0..n).map(|i| (j[i + 1] - j[i]).unit()).collect();
        let mut turn = vec![];
        let mut f = R::ONE;
        for i in 1..n {
            let k = d[i - 1].cross(d[i]);
            let s = k.len();
            let (ax, a) = if s < 0.05 {
                let side = pole.cross(d[i - 1]);
                (if side.len() > 1e-6 { side.unit() * if i % 2 == 1 { 1.0 } else { -1.0 } } else { Y }, 0.05)
            } else {
                (k * (1.0 / s), s.atan2(d[i - 1].dot(d[i])))
            };
            turn.push((f.back(ax), a));
            f = R::about(ax, a).then(f);
        }
        Limb { full: l.iter().sum(), l, d0: d[0], turn, rest: j[n] - j[0] }
    }
    fn walk(&self, k: f64, more: &[f64], out: &mut Vec<V>) {
        out.clear();
        out.push(O);
        let mut p = O;
        let mut f = R::ONE;
        let mut d = self.d0;
        p += d * self.l[0];
        out.push(p);
        for (i, (ax, a)) in self.turn.iter().enumerate() {
            let w = f.of(*ax);
            let b = (k * a + a.signum() * more.get(i).copied().unwrap_or(0.0)).clamp(-2.75, 2.75);
            let r = R::about(w, b);
            d = r.of(d);
            f = r.then(f);
            p += d * self.l[i + 1];
            out.push(p);
        }
    }
    pub fn reach(&self, root: V, end: V, axes: R, more: &[f64]) -> (Vec<V>, f64) {
        let to = axes.back(end - root);
        let want = to.len();
        let mut c = Vec::with_capacity(self.l.len() + 1);
        let top = self.turn.iter().map(|t| 2.7 / t.1.abs().max(1e-3)).fold(1e9, f64::min).max(1.0);
        let (mut lo, mut hi) = (0.0, top);
        self.walk(lo, more, &mut c);
        let far = c[c.len() - 1].len();
        if want >= far {
            hi = 0.0;
        } else {
            for _ in 0..30 {
                let mid = 0.5 * (lo + hi);
                self.walk(mid, more, &mut c);
                if c[c.len() - 1].len() > want {
                    lo = mid
                } else {
                    hi = mid
                }
            }
        }
        self.walk(hi, more, &mut c);
        let e = c[c.len() - 1];
        let short = (want - e.len()).max(0.0);
        let r = R::arc(e, to);
        (c.iter().map(|p| root + axes.of(r.of(*p))).collect(), short)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_limb_reaches_and_never_jumps() {
        let l = Limb::new(&[O, V(0.1, 0.0, -0.3), V(-0.05, 0.0, -0.6), V(0.02, 0.0, -0.9)], X);
        let mut was: Option<Vec<V>> = None;
        for i in 0..400 {
            let a = i as f64 * 0.015;
            let end = V(0.4 * a.cos(), 0.05, -0.62 + 0.2 * a.sin());
            let (j, short) = l.reach(O, end, R::ONE, &[]);
            assert!(short < 1e-6, "{short}");
            assert!((j[3] - end).len() < 1e-6);
            for k in 0..3 {
                assert!(((j[k + 1] - j[k]).len() - l.l[k]).abs() < 1e-9);
            }
            if let Some(w) = was {
                for k in 0..4 {
                    assert!((w[k] - j[k]).len() < 0.03, "{i} {k}");
                }
            }
            was = Some(j);
        }
    }
    #[test]
    fn out_of_reach_is_said() {
        let l = Limb::new(&[O, V(0.1, 0.0, -0.3), V(0.0, 0.0, -0.6)], X);
        let (_, s) = l.reach(O, V(0.0, 0.0, -1.0), R::ONE, &[]);
        assert!((s - (1.0 - l.full)).abs() < 1e-6);
    }
}
