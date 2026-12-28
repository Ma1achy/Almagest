use std::f64::consts::TAU;

pub struct Plan {
    swaps: Vec<(usize, usize)>,
    roots: Vec<[f32; 2]>,
}

impl Plan {
    pub fn new(n: usize, inverse: bool) -> Self {
        let bits = n.trailing_zeros();
        let swaps = (1..n).filter_map(|i| {
            let j = i.reverse_bits() >> (usize::BITS - bits);
            (i < j).then_some((i, j))
        }).collect();
        let sign = if inverse { TAU } else { -TAU };
        let roots = (0..n / 2).map(|i| {
            let angle = sign * i as f64 / n as f64;
            [angle.cos() as f32, angle.sin() as f32]
        }).collect();
        Self { swaps, roots }
    }

    // source: Cooley and Tukey (1965), unnormalised radix 2.
    pub fn line<T: Copy + Into<[f32; 2]> + From<[f32; 2]>>(&self, row: &mut [T]) {
        for &(i, j) in &self.swaps {
            row.swap(i, j);
        }
        let mut half = 1;
        while half < row.len() {
            let step = row.len() / (2 * half);
            for group in row.chunks_exact_mut(2 * half) {
                let (left, right) = group.split_at_mut(half);
                for k in 0..half {
                    let [c, s] = self.roots[k * step];
                    let [a, b] = left[k].into();
                    let [x, y] = right[k].into();
                    let re = x * c - y * s;
                    let im = x * s + y * c;
                    left[k] = [a + re, b + im].into();
                    right[k] = [a - re, b - im].into();
                }
            }
            half *= 2;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shifted_impulse_in_both_layouts() {
        let mut pairs = [(0.0_f32, 0.0_f32); 4];
        pairs[1].0 = 1.0;
        Plan::new(4, false).line(&mut pairs);
        assert_eq!(pairs[1].1, -1.0);
        let mut array = pairs.map(|(x, y)| [x, y]);
        Plan::new(4, true).line(&mut array);
        assert_eq!(array[1], [4.0, 0.0]);
    }
}
