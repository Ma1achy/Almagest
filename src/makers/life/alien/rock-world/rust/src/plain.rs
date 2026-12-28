use super::*;

pub fn plain(k: &Kit) -> Shot {
    let mut s = Scene::default();
    let mut l = side_lit(11.0, 0.95);
    l.mounds.push((V(-70.0, 150.0, 0.0), 80.0, 30.0));
    l.swell = (0.9, 90.0);
    l.map = None;
    l.pour(
        &[
            (90.0, 120.0, 3.5),
            (50.0, 100.0, 3.0),
            (18.0, 90.0, 3.0),
            (-8.0, 70.0, 2.4),
            (-14.0, 46.0, 2.0),
            (-10.0, 28.0, 1.6),
            (-8.0, 14.0, 1.4),
            (-7.4, 1.0, 1.7),
            (-7.4, -3.0, 2.0),
            (-10.5, -6.0, 2.0),
            (-15.0, -5.5, 1.8),
        ],
        0.0,
    );
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 2.1), V(0.6, 16.0, z + 0.9), 60.0, k.w, k.h);
    let px = cam.pix();
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 8);
    rest(&mut s, k, &l, 3.6, 9.5, 13, 0.7, px);
    rest(&mut s, k, &l, -3.4, 13.0, 0, 0.2, px);
    let q = quarry(&mut s, &k.plans[..16], 0.028);
    strew(
        &mut s,
        &l,
        &q,
        75,
        V(0.0, 60.0, 0.0),
        120.0,
        0.3,
        2.6,
        2.0,
        1700,
        &|p, _| p.1 > 9.0,
        cam.eye,
        px,
    );
    strew(
        &mut s,
        &l,
        &q,
        76,
        V(0.0, 11.0, 0.0),
        15.0,
        0.04,
        0.3,
        2.0,
        3500,
        &|p, _| p.1 > 1.8,
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(20.0, 55.0, 0.0), 80.0, 0.5);
    Shot { scene: s, land: l, cam, noises: vec![], notes: vec![], act: None }
}
