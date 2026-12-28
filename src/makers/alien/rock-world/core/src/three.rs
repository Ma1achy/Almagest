use super::*;

pub fn three(k: &Kit) -> Shot {
    let mut s = Scene::default();
    let l = side_lit(5.0, 0.42);
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 1.45), V(0.5, 8.0, z + 0.55), 50.0, k.w, k.h);
    let px = cam.pix();
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 7);
    let at = [
        (-1.9f32, 5.6f32, 18usize, 0.3f32),
        (0.45, 6.7, 12, 1.9),
        (2.5, 6.1, 27, 4.4),
        (-0.7, 9.2, 15, 2.2),
        (4.6, 9.4, 21, 0.9),
        (-4.6, 9.8, 9, 5.1),
        (1.9, 10.8, 6, 3.3),
        (1.3, 4.5, 0, 2.7),
    ];
    for (x, y, p, a) in at {
        rest(&mut s, k, &l, x, y, p, a, px);
    }
    let q = quarry(&mut s, &k.plans[..16], 0.028);
    let clear = |p: V, z: f32| {
        at.iter()
            .all(|n| ((p.0 - n.0).powi(2) + (p.1 - n.1).powi(2)).sqrt() > k.plans[n.2].r * 0.85 + z * 0.4)
    };
    strew(
        &mut s,
        &l,
        &q,
        15,
        V(0.0, 30.0, 0.0),
        60.0,
        0.35,
        2.2,
        1.8,
        2200,
        &|p, z| p.1 > 9.0 && clear(p, z),
        cam.eye,
        px,
    );
    strew(
        &mut s,
        &l,
        &q,
        16,
        V(0.0, 9.0, 0.0),
        14.0,
        0.035,
        0.30,
        1.7,
        26000,
        &|p, z| p.1 > 1.5 && clear(p, z),
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(0.0, 8.0, 0.0), 32.0, 0.35);
    Shot { scene: s, land: l, cam, noises: vec![], notes: vec![], act: None }
}
