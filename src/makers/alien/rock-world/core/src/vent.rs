use super::*;

pub fn vent(k: &Kit) -> Shot {
    let mut s = Scene::default();
    let mut l = side_lit(9.0, 0.3);
    let at = [
        (V(0.8, 11.0, 0.0), 3.4f32),
        (V(-2.6, 13.5, 0.0), 2.6),
        (V(3.9, 14.0, 0.0), 4.4),
        (V(-0.6, 8.6, 0.0), 1.3),
    ];
    l.vents = at.iter().map(|(p, h)| (*p, 0.5 * h, 160.0)).collect();
    for (p, h) in &at {
        l.mounds.push((*p, 1.5 * h, 0.35 * h));
    }
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 1.5), V(0.5, 10.0, z + 1.9), 54.0, k.w, k.h);
    let px = cam.pix();
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 7);
    let ch: Vec<usize> = (0..at.len()).map(|i| s.add(chimney(i as u64 + 3, 0.011))).collect();
    let mut g = Rng::new(4, 4);
    for (i, (p, h)) in at.iter().enumerate() {
        let q = V(p.0, p.1, l.height(p.0, p.1, 0.1) - 0.05 * h);
        let mut it = Item::new(ch[i], place(q, g.u() * 6.0, V::default(), *h), Mat::Reef(2));
        it.size = *h;
        it.warm = 60.0;
        it.dust = 0.2;
        s.items.push(it);
        let t = 1080.0;
        s.lamps.push(Lamp {
            p: q + V(0.0, 0.0, 0.80 * h),
            n: V(0.0, 0.0, 1.0),
            area: 0.006 * h * h,
            half: 0.03 * h,
            l: glow(t),
            hot: planck(HEAT[0], t),
        });
    }
    let cs: Vec<usize> = (0..14).map(|i| s.add(crystal(i))).collect();
    for (vi, (c, h)) in at.iter().enumerate() {
        for i in 0..(150.0 * h) as usize {
            let a = g.u() * 6.283;
            let r = h * (0.30 + 1.25 * g.u().powf(1.3));
            let (x, y) = (c.0 + a.cos() * r, c.1 + a.sin() * r);
            if noise(V(x * 1.3, y * 1.3, vi as f32)) < 0.02 || l.bank(x, y) < 0.5 {
                continue;
            }
            let n = up_at(&l, x, y, 0.25);
            let big =
                h * 0.30 * (-(r / h - 0.55).powi(2) * 2.5).exp() * (-1.1 * g.u().max(1e-3).ln()).min(3.2);
            let lean = V(a.cos(), a.sin(), 0.0) * 0.35;
            for j in 0..4 + (g.u() * 9.0) as usize {
                let d = (n + lean + around_all(&mut g) * 0.75).unit();
                if d.2 < 0.15 {
                    continue;
                }
                let size = (big * (0.25 + 0.85 * g.u() * g.u())).max(0.03);
                let q = V(x + (g.u() - 0.5) * 0.25 * big, y + (g.u() - 0.5) * 0.25 * big, 0.0);
                let q = V(q.0, q.1, l.height(q.0, q.1, 0.1) - 0.02 * size);
                let mut it = Item::new(
                    cs[(i * 7 + j) % cs.len()],
                    grown_on(q, d, size),
                    Mat::Crystal(if noise(V(x * 0.6, y * 0.6, 8.0)) > 0.12 {
                        1
                    } else if g.u() < 0.12 {
                        2
                    } else {
                        0
                    }),
                );
                it.size = size;
                it.warm = 30.0;
                it.dust = 0.5;
                s.items.push(it);
            }
        }
    }
    if k.plans.len() > 37 {
        for (i, (x, y, up)) in [
            (-0.55f32, 3.3f32, true),
            (0.35, 3.0, false),
            (0.75, 3.9, true),
            (-1.3, 4.2, false),
            (0.05, 4.5, true),
            (1.5, 4.4, false),
        ]
        .iter()
        .enumerate()
        {
            let b = Block::new(k.plans[32 + i].clone());
            let c = (0.012 * b.plan.r).max(y * px * 0.8);
            if *up {
                stand(&mut s, &l, b, V(*x, *y, 0.0), i as f32 * 1.7, 0.16, &[], c, 0.3);
            } else {
                let z = low(&l, *x, *y, b.plan.r);
                body(&mut s, b, place(V(*x, *y, z), i as f32, V::default(), 1.0), 0.0, c, 0.5);
            }
        }
    }
    let q = quarry(&mut s, &k.plans[..16], 0.03);
    strew(
        &mut s,
        &l,
        &q,
        36,
        V(0.0, 9.0, 0.0),
        16.0,
        0.04,
        0.5,
        1.7,
        14000,
        &|p, _| p.1 > 1.5 && at.iter().all(|(c, h)| (p - *c).len() > 0.5 * h),
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(0.0, 8.0, 0.0), 32.0, 0.35);
    Shot { scene: s, land: l, cam, noises: vec![], notes: vec![], act: None }
}
