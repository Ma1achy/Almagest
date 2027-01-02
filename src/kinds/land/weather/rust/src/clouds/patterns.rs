use super::*;

pub(super) fn warp(point: V, scale: f64, length: f64, seed: u32) -> V {
    let q = sc(point, 1.0 / length);
    std::array::from_fn(|i| point[i] + scale * noise(q, seed + i as u32) as f64)
}

pub(super) fn hourly<const N: usize>(
    ages: &[Gen; 2],
    mut sample: impl FnMut(f64, u32) -> [f32; N],
) -> [f32; N] {
    let mut sum = [0.0; N];
    for g in ages {
        if g.w > 0.01 {
            let values = sample(g.age - 3.0, ((g.id - 15) * 1013) as u32);
            for i in 0..N {
                sum[i] += g.w * values[i];
            }
        }
    }
    sum
}

pub(super) fn cells(q: V, size: f64, seed: u32) -> [f32; 2] {
    let q = warp(warp(q, size * 0.17, size * 1.6, 31), size * 0.065, size * 0.30, 34);
    let (a, b, c) = worley3(sc(q, 1.0 / size), 5u32.wrapping_add(seed));
    [b - a, c - a]
}

#[test]
fn one_cell_sample_per_live_generation_gives_both_distances() {
    for (hours, expected) in [(48.0, 1), (49.5, 2)] {
        let ages = generations(hours, 6.0);
        let mut calls = 0;
        let sample = |age, seed| cells([age, 10.0, 20.0], 32.0, seed);
        let pair = hourly(&ages, |age, seed| {
            calls += 1;
            sample(age, seed)
        });
        assert_eq!(calls, expected);
        for i in 0..2 {
            assert_eq!(pair[i], hourly(&ages, |age, seed| [sample(age, seed)[i]])[0]);
        }
    }
}

#[test]
fn clouds_and_thermals_warp_each_axis_with_the_next_seed() {
    let point = [-34.625, 0.01, 418.875];
    for (scale, length, seed) in [(2.0, 26.0, 44), (90.0, 500.0, 61), (3.0, 13.0, 412)] {
        let moved = super::warp(point, scale, length, seed);
        for i in 0..3 {
            let offset = noise(sc(point, 1.0 / length), seed + i as u32);
            assert_eq!(moved[i], point[i] + scale * offset as f64);
        }
    }
}
