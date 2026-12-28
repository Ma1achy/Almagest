use super::*;

pub fn hill(k: &Kit) -> Shot {
    let mut s = Scene::default();
    let mut l = side_lit(14.0, 0.3);
    l.mounds.truncate(1);
    l.hill = Some((V(9.0, 24.0, 0.0), 19.0, 11.0));
    l.pour(
        &[
            (-3.0, 40.0, 1.3),
            (-7.0, 28.0, 1.2),
            (-8.0, 18.0, 1.2),
            (-7.0, 11.0, 1.1),
            (-7.0, 6.0, 1.1),
            (-7.0, 1.0, 1.7),
            (-7.4, -3.0, 2.0),
            (-10.5, -6.0, 2.0),
            (-15.0, -5.5, 1.8),
        ],
        0.0,
    );
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 1.6), V(5.5, 16.0, z + 4.0), 60.0, k.w, k.h);
    let px = cam.pix();
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 7);
    let who: Vec<Plan> = (0..32)
        .map(|i| {
            let mut p = k.plans[i].clone();
            p.worn = (p.worn + 0.12).min(1.0);
            p
        })
        .collect();
    let q = quarry(&mut s, &who, 0.018);
    let mut g = Rng::new(3, 9);
    let mut n = 0;
    for j in -40..40 {
        for i in -40..40 {
            let (x, y) = (
                9.0 + (i as f32 + 0.8 * (g.u() - 0.5)) * 0.62,
                24.0 + (j as f32 + 0.8 * (g.u() - 0.5)) * 0.62,
            );
            let d = ((x - 9.0).powi(2) + (y - 24.0).powi(2)).sqrt() / 19.0;
            if d > 1.0 + 0.1 * g.u() || g.u() < smooth(0.65, 1.1, d) {
                continue;
            }
            let u = up_at(&l, x, y, 0.6);
            let (sh, bl, r, h) = q[(g.u() * q.len() as f32) as usize % q.len()];
            let sc = 0.62 + 0.62 * g.u();
            let t = V(-u.1, u.0, 0.0) * 0.8 + V(g.u() - 0.5, g.u() - 0.5, 0.0) * 0.5;
            let p = V(x, y, l.height(x, y, 0.2) - h * sc * (0.15 + 0.45 * g.u()));
            let mut it = Item::new(sh, place(p, g.u() * 6.283, t, sc), Mat::Stone(bl));
            it.size = sc;
            it.luck = g.u();
            it.dust = 0.4 + 0.5 * g.u();
            s.items.push(it);
            n += 1;
            let _ = r;
        }
    }
    let f = quarry(&mut s, &k.plans[..16], 0.03);
    strew(
        &mut s,
        &l,
        &f,
        56,
        V(0.0, 9.0, 0.0),
        16.0,
        0.05,
        0.9,
        1.7,
        12000,
        &|p, _| p.1 > 1.8,
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(-4.0, 18.0, 0.0), 32.0, 0.35);
    Shot {
        scene: s,
        land: l,
        cam,
        noises: vec![],
        notes: vec![format!("{n} of the dead in the skin of the hill")],
        act: None,
    }
}
