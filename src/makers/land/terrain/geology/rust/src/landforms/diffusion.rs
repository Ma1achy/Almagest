use crate::grid::Grid;

pub(super) struct Spread {
    side: usize,
    seams: Vec<(usize, [u32; 4])>,
    scratch: Vec<f32>,
}

impl Spread {
    pub fn new(grid: &Grid) -> Self {
        let side = grid.n;
        let seams = grid
            .nb
            .iter()
            .copied()
            .enumerate()
            .filter(|&(i, row)| {
                i < side
                    || i + side >= grid.c
                    || row.map(|j| j as usize) != [i - 1, i + 1, i - side, i + side]
            })
            .collect();
        Self {
            side,
            seams,
            scratch: vec![0.0; grid.c],
        }
    }

    #[inline]
    fn step<T: Copy>(&self, input: &[T], output: &mut [T], spread: impl Fn(T, T, T, T, T) -> T) {
        let side = self.side;
        let end = input.len() - side;
        let middle = &mut output[side..end];
        let left = &input[side - 1..end - 1];
        let right = &input[side + 1..end + 1];
        let above = &input[..end - side];
        let below = &input[2 * side..];
        let centre = &input[side..end];
        for i in 0..middle.len() {
            middle[i] = spread(centre[i], left[i], right[i], above[i], below[i]);
        }
        for &(i, row) in &self.seams {
            let [a, b, c, d] = row.map(|j| input[j as usize]);
            output[i] = spread(input[i], a, b, c, d);
        }
    }

    pub fn reach(&self, input: &[u64], output: &mut [u64]) {
        self.step(input, output, |z, a, b, c, d| z | a | b | c | d);
    }

    pub fn apply(&mut self, field: &mut Vec<f32>, steps: usize) {
        // source: Cortial plate solver grid.blurs, centre and four adjacent cells in grid order
        let spread = |z, a, b, c, d| 0.4 * z + 0.15 * (a + b + c + d);
        let mut next = std::mem::take(&mut self.scratch);
        for _ in 0..steps {
            self.step(field, &mut next, spread);
            std::mem::swap(field, &mut next);
        }
        self.scratch = next;
    }
}

#[test]
fn charter_diffusion_reuses_columns_across_the_seams() {
    let grid = Grid::new(9);
    let mut spread = Spread::new(&grid);
    assert!(spread.seams.len() < grid.c / 2);
    let mut field = vec![0.0; grid.c];
    field[0] = 1.0;
    let original = field.as_ptr();
    let scratch = spread.scratch.as_ptr();
    spread.apply(&mut field, 1);
    assert_eq!(field.as_ptr(), scratch);
    for j in grid.nb[0] {
        assert_eq!(field[j as usize], 0.15);
    }
    spread.apply(&mut field, 3);
    assert_eq!(field.as_ptr(), original);
    assert!((field.iter().sum::<f32>() - 1.0).abs() < 1e-6);
}

#[test]
fn charter_reach_uses_every_grid_neighbour_even_at_cube_corners() {
    for n in [4, 9, 64] {
        let grid = Grid::new(n);
        let spread = Spread::new(&grid);
        let masks: Vec<_> = (0..grid.c).map(|i| 1u64 << (i % 61)).collect();
        let mut out = vec![0; grid.c];
        spread.reach(&masks, &mut out);
        for (i, row) in grid.nb.iter().enumerate() {
            assert_eq!(out[i], row.iter().fold(masks[i], |bits, &j| bits | masks[j as usize]));
        }
    }
}
