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

#[test]
fn a_single_layer_has_the_same_competitors_without_sampling_other_layers() {
    for name in crate::lands::NAMES {
        let land = crate::lands::named(name).unwrap();
        let site = land.site();
        let mut spot = Spot::FLAT;
        land.fill(&mut spot, 2.0, 3.0, 0.3);
        let (p, cover) = place(&site, &spot, &Back::default());
        let patch = |i| clump(i, 2.0, 3.0, land.seed(), 0.3);
        let full = grow(&site, &p, &cover, 0.8, &patch);
        for layer in [Layer::Tree, Layer::Shrub, Layer::Herb, Layer::Moss, Layer::Fungus, Layer::Litter] {
            let one = compete(&site, &p, &cover, 0.8, &|i| {
                assert_eq!(all()[i].layer, layer, "Only sample patches in the requested layer");
                patch(i)
            }, Some(layer));
            for &i in of(layer) {
                assert_eq!(one.share[i].to_bits(), full.share[i].to_bits(), "Keep every competitor in {name}");
            }
            if layer == Layer::Fungus {
                assert_eq!(one.fungi.to_bits(), full.fungi.to_bits());
            }
            if layer == Layer::Tree {
                for (a, b) in [(one.cov.tree, full.cov.tree), (one.cov.shrub, full.cov.shrub),
                               (one.cov.herb, full.cov.herb), (one.cov.moss, full.cov.moss)] {
                    assert_eq!(a.to_bits(), b.to_bits(), "Preserve cover for the next field pass");
                }
            }
        }
    }
}
