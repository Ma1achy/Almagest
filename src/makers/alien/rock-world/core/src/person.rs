use super::*;

pub fn person(k: &Kit, open: f32) -> Shot {
    let mut s = Scene::default();
    let l = side_lit(6.0, 0.55);
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 0.95), V(0.0, 4.0, z + 0.50), 44.0, k.w, k.h);
    let px = cam.pix();
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 7);
    let b = Block::new(k.plans[18].clone());
    let (x, y) = (-0.05, 3.7);
    let c = (3.7 * px * 0.9).max(0.0045);
    let _ = open;
    let m = stand(&mut s, &l, b, V(x, y, 0.0), 1.28, 0.16, &[], c, 0.35);
    for (x, y, p, a) in [(3.0f32, 8.0f32, 23usize, 1.0f32), (-3.4, 9.0, 6, 2.0), (1.0, 11.0, 14, 0.1)] {
        rest(&mut s, k, &l, x, y, p, a, px);
    }
    let q = quarry(&mut s, &k.plans[..16], 0.028);
    strew(
        &mut s,
        &l,
        &q,
        25,
        V(0.0, 30.0, 0.0),
        60.0,
        0.35,
        2.2,
        1.8,
        2200,
        &|p, _| p.1 > 9.0,
        cam.eye,
        px,
    );
    strew(
        &mut s,
        &l,
        &q,
        26,
        V(0.0, 5.0, 0.0),
        7.0,
        0.014,
        0.25,
        1.9,
        60000,
        &|p, _| p.1 > 1.2 && (p - V(x, y, 0.0)).len() > 0.9,
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(0.0, 8.0, 0.0), 32.0, 0.35);
    Shot { scene: s, land: l, cam, noises: vec![], notes: vec![format!("worst miss {m:.3} m")], act: None }
}
