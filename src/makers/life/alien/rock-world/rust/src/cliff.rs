use super::*;

pub fn cliff(k: &Kit) -> Shot {
    let mut s = Scene::default();
    let mut l = side_lit(12.0, 0.4);
    l.cliff = Some((V(5.0, 8.0, 0.0), V(0.62, 0.78, 0.0), 15.0));
    l.pour(
        &[
            (-3.5, 12.5, 0.9),
            (-7.0, 11.0, 1.0),
            (-7.0, 6.0, 1.1),
            (-7.0, 1.0, 1.7),
            (-7.4, -3.0, 2.0),
            (-10.5, -6.0, 2.0),
            (-15.0, -5.5, 1.8),
        ],
        0.0,
    );
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 1.6), V(5.0, 10.0, z + 4.6), 58.0, k.w, k.h);
    let px = cam.pix();
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 7);
    let mut g = Rng::new(12, 4);
    let mut kinds: Vec<Vec<usize>> = vec![];
    for t in 0..4 {
        kinds.push((0..4).map(|i| s.add(reef(t, i * 9 + t as u64, 0.022))).collect());
    }
    for i in 0..15000 {
        let (x, y) = (-12.0 + 34.0 * g.u(), 4.0 + 26.0 * g.u());
        let n = up_at(&l, x, y, 0.5);
        let steep = smooth(0.90, 0.55, n.2);
        if g.u() > steep || l.bank(x, y) < 0.6 {
            continue;
        }
        let patch = noise(V(x * 0.35, y * 0.35, 2.0)) + 0.6 * noise(V(x * 1.1, y * 1.1, 5.0));
        if patch < -0.62 || (patch < -0.3 && g.u() < 0.6) {
            continue;
        }
        let h = l.height(x, y, 0.1);
        let zone = h * 0.22 + 1.2 * noise(V(x * 0.25, y * 0.25, 30.0));
        let t = if zone > 2.0 {
            0
        } else if g.u() < 0.35 {
            3
        } else if patch > 0.25 {
            1
        } else if zone > 1.0 {
            0
        } else {
            2
        };
        let size = (0.16 + 0.95 * g.u().powi(4) + 0.35 * patch.max(0.0)) * [1.0, 0.7, 0.8, 0.9][t];
        let out = if t == 0 {
            V(n.0, n.1, 0.12 * n.2 + 0.05 * (g.u() - 0.5))
        } else {
            n + around_all(&mut g) * 0.3 + V(0.0, 0.0, 0.2)
        };
        let mut it = Item::new(
            kinds[t][i % 4],
            grown_on(V(x, y, h), out, size),
            Mat::Reef([0, 2, 1, 0][t] + if g.u() < 0.1 { 1 } else { 0 }),
        );
        it.size = size;
        it.warm = 1.5;
        it.dust = 0.5;
        it.luck = g.u();
        s.items.push(it);
    }
    let q = quarry(&mut s, &k.plans[..16], 0.03);
    strew(
        &mut s,
        &l,
        &q,
        46,
        V(0.0, 9.0, 0.0),
        16.0,
        0.05,
        0.9,
        1.7,
        9000,
        &|p, _| p.1 > 1.8 && up_at(&l, p.0, p.1, 0.5).2 > 0.85,
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(0.0, 8.0, 0.0), 32.0, 0.35);
    Shot { scene: s, land: l, cam, noises: vec![], notes: vec![], act: None }
}
