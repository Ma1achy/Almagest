use crate::vector::*;
pub fn settle(
    mut p: Vec<V>,
    rad: &[f32],
    step: f32,
    ground: &dyn Fn(f32, f32) -> f32,
    hold: &dyn Fn(usize) -> Option<V>,
    turns: usize,
) -> Vec<V> {
    let n = p.len();
    let mut old = p.clone();
    let far = |i: usize| (rad[i] * 2.4 / step).ceil() as usize + 2;
    for t in 0..turns {
        let slow = 0.90;
        let g = 0.09 * (1.0 - t as f32 / turns as f32) + 0.01;
        for i in 0..n {
            let v = (p[i] - old[i]) * slow;
            old[i] = p[i];
            p[i] = p[i] + v * (1.0f32).min(1.0 / v.len().max(1e-6)) - V(0.0, 0.0, g);
        }
        for _ in 0..4 {
            for i in 0..n - 1 {
                let d = p[i + 1] - p[i];
                let l = d.len().max(1e-6);
                let c = d * (0.5 * (l - step) / l);
                p[i] += c;
                p[i + 1] = p[i + 1] - c;
            }
            for i in 1..n - 1 {
                let m = (p[i - 1] + p[i + 1]) * 0.5 - p[i];
                let r = m.len();
                let most = step * step / (2.0 * 1.9 * rad[i] * 2.0);
                let k = if r > most { 0.35 } else { 0.004 };
                p[i] += m * (k * 0.5);
                p[i - 1] = p[i - 1] - m * (k * 0.25);
                p[i + 1] = p[i + 1] - m * (k * 0.25);
            }
            for i in 0..n {
                let mut j = i + far(i);
                while j < n {
                    let d = p[j] - p[i];
                    let want = (rad[i] + rad[j]) * 0.97;
                    let l2 = d.dot(d);
                    if l2 < want * want {
                        let l = l2.sqrt().max(1e-5);
                        let c = d * (0.5 * (want - l) / l);
                        p[i] = p[i] - c;
                        p[j] += c;
                        j += 1;
                    } else {
                        j += (((l2.sqrt() - want) / step) as usize).max(1);
                    }
                }
            }
            for i in 0..n {
                let z = ground(p[i].0, p[i].1) + rad[i] * 0.84;
                if p[i].2 < z {
                    p[i].2 = z;
                    old[i].0 += (p[i].0 - old[i].0) * 0.6;
                    old[i].1 += (p[i].1 - old[i].1) * 0.6;
                }
                if let Some(q) = hold(i) {
                    p[i] = mix(p[i], q, 0.2);
                }
            }
        }
    }
    p
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_dropped_coil_rests_without_sinking_in() {
        let n = 160;
        let rad = vec![9.0; n];
        let step = 4.0;
        let mut p = vec![];
        let mut a = 0.0f32;
        let mut z = 9.0;
        for _ in 0..n {
            let r = 45.0 - a;
            p.push(V(r * a.cos(), r * a.sin(), z));
            a += step / r;
            z += 0.35;
        }
        let q = settle(p, &rad, step, &|_, _| 0.0, &|_| None, 700);
        for i in 0..n {
            assert!(q[i].2 > 7.0);
            for j in i + 12..n {
                assert!((q[i] - q[j]).len() > 14.5, "{i} {j} {}", (q[i] - q[j]).len());
            }
        }
        let long: f32 = q.windows(2).map(|w| (w[1] - w[0]).len()).sum();
        assert!((long / (step * (n - 1) as f32) - 1.0).abs() < 0.03);
    }
}
