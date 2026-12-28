use super::*;

#[test]
fn the_strength_table_tracks_each_kind_in_order() {
    assert_eq!(STRENGTHS.len(), all().len());
    for (i, kind) in all().iter().enumerate() {
        assert_eq!(STRENGTHS[i].to_bits(), strength(kind).to_bits(), "Use the catalogue order for {}", kind.name);
    }
}

#[test]
fn noise_is_sampled_only_for_visible_patches() {
    let mut samples = 0;
    for length in [0.5, 1.0, 2.0, 4.0] {
        let (value, seen) = visible_patch(length, 1.0, || {
            samples += 1;
            -0.25
        });
        assert_eq!(value, -0.25 * seen);
    }
    assert_eq!(samples, 2, "Skip patch noise when visibility is exactly zero");
}
