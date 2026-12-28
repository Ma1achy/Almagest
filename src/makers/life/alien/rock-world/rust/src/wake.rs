use super::*;

pub fn wake(k: &Kit) -> Shot {
    let mut s = Scene::default();
    let l = side_lit(6.0, 0.45);
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 1.25), V(0.1, 6.0, z + 0.60), 50.0, k.w, k.h);
    let px = cam.pix();
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 7);
    let at = [
        (2.1f32, 5.6f32, 12usize, 1.9f32),
        (-2.3, 7.0, 6, 4.4),
        (0.9, 9.0, 15, 2.2),
        (4.6, 9.8, 7, 0.9),
        (-5.0, 10.4, 9, 5.1),
        (-1.0, 11.6, 4, 3.3),
        (-0.9, 3.4, 0, 2.7),
    ];
    for (x, y, p, a) in at {
        rest(&mut s, k, &l, x, y, p, a, px);
    }
    let w = V(-0.35, 5.0, 0.0);
    let clear = |p: V, z: f32| {
        at.iter()
            .all(|n| ((p.0 - n.0).powi(2) + (p.1 - n.1).powi(2)).sqrt() > k.plans[n.2].r * 0.85 + z * 0.4)
            && p.1 > 1.3
            && !((p.0 - 0.3).abs() < 1.5 && (p.1 - 4.7).abs() < 1.15 && z > 0.055)
    };
    let q = quarry(&mut s, &k.plans[..16], 0.028);
    strew(
        &mut s,
        &l,
        &q,
        85,
        V(0.0, 30.0, 0.0),
        60.0,
        0.35,
        2.2,
        1.8,
        2000,
        &|p, z| p.1 > 9.0 && clear(p, z),
        cam.eye,
        px,
    );
    strew(
        &mut s,
        &l,
        &q,
        86,
        V(0.0, 7.0, 0.0),
        10.0,
        0.03,
        0.30,
        1.7,
        20000,
        &|p, z| clear(p, z),
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(0.0, 8.0, 0.0), 32.0, 0.35);
    let b = Block::new(k.plans[16].clone());
    let walk = Walk {
        at: V(w.0, w.1, low(&l, w.0, w.1, b.plan.r) - 0.04),
        yaw: 0.6,
        go: V(0.94, -0.34, 0.0),
        stir: 2.2,
        first: 5.6,
        steps: 11,
        beat: 0.48,
        air: 0.42,
        gain: 0.040,
        sole: vec![],
    }
    .shod(&b, &l);
    let n = walk.at(&b, 0.0, &l);
    let pose = b.pose(&n.tips, 0.0);
    let first = s.items.len();
    let bl = s.blocks.len();
    let c = (4.6 * px).max(0.0045);
    dress(&mut s, b, &pose, n.up, c, 0.5);
    Shot { scene: s, land: l, cam, noises: vec![], notes: vec![], act: Some((walk, bl, first)) }
}
