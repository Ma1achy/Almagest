use body::Who;
use crate::kit::Beast;

const BODY: &str = "body test cell=.02\nbone root - from=0,0,0 len=.5 dir=0 r=.14\nskin * edge=.04\n";

#[test]
fn share_rest_skin_only_for_the_same_fitted_shape_and_detail() {
    let first = Beast::of(BODY, 3.0, 4);
    let other = Beast::of(&BODY.replace("r=.14", "r=.12"), 3.0, 4);
    let finer = Beast::of(BODY, 2.5, 4);
    let second = Beast::of(BODY, 3.0, 12);
    assert!(!first.skin.m.p.is_empty());
    assert!(std::ptr::eq(&first.skin.m, &second.skin.m));
    assert_eq!(second.body.who.seed, 12);
    assert!(!std::ptr::eq(&first.skin.m, &other.skin.m));
    assert!(!std::ptr::eq(&first.skin.m, &finer.skin.m));
}

#[test]
fn share_rest_skin_respects_veins_and_variation() {
    let veined = format!("{BODY}vein side root .2 : root .8 r=.02\n");
    let first = Beast::of(&veined, 3.0, 4);
    let other = Beast::of(&veined, 3.0, 12);
    let lean = Beast::raise(&veined, 3.0, Who { seed: 4, cond: 0.5, ..Default::default() });
    assert!(!std::ptr::eq(&first.skin.m, &other.skin.m));
    assert!(!std::ptr::eq(&first.skin.m, &lean.skin.m));
    let varied = format!("{BODY}vary root len .1 +\n");
    let first = Beast::of(&varied, 3.0, 4);
    let second = Beast::of(&varied, 3.0, 12);
    assert_ne!(first.body.bones.b[0].len, second.body.bones.b[0].len);
    assert!(!std::ptr::eq(&first.skin.m, &second.skin.m));
}
