pub(crate) fn shoreline(mut heights: &mut [(f32, f32)], sea: f32) -> Option<f32> {
    let area = |rows: &[(f32, f32)]| rows.iter().map(|row| row.1 as f64).sum::<f64>();
    let target = area(heights) * sea as f64;
    let mut below = 0.0;
    while !heights.is_empty() {
        let middle = heights.len() / 2;
        let (low, pivot, high) = heights.select_nth_unstable_by(middle, |a, b| a.0.total_cmp(&b.0));
        let left = below + area(low);
        if left >= target && !low.is_empty() {
            heights = low;
        } else if left + pivot.1 as f64 >= target {
            return Some(pivot.0);
        } else {
            below = left + pivot.1 as f64;
            heights = high;
        }
    }
    None
}

#[test]
fn charter_shoreline_keeps_the_lower_height_at_an_exact_area_boundary() {
    let mut heights = [(3.0, 0.25), (-2.0, 0.5), (1.0, 1.0), (1.0, 0.25)];
    assert_eq!(shoreline(&mut heights, 0.25), Some(-2.0));
    assert_eq!(shoreline(&mut heights, 0.25f32.next_up()), Some(1.0));
    assert_eq!(shoreline(&mut heights, 0.875), Some(1.0));
    assert_eq!(shoreline(&mut heights, 1.0), Some(3.0));
}
