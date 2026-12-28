use super::*;

pub fn build(k: &Kit) -> Shot {
    let mut s = Scene::default();
    let l = side_lit(6.0, 0.25);
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 1.75), V(0.2, 7.5, z + 0.95), 56.0, k.w, k.h);
    let px = cam.pix();
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 7);
    let flat: Vec<Plan> = (0..12)
        .map(|i| {
            let mut p = k.plans[i].clone();
            p.arms.clear();
            p.open = 0.0;
            p.r = 0.30;
            p.h = 0.20 + 0.012 * (i % 4) as f32;
            p.faces = 9;
            p.worn = 0.12;
            p.odd = 0.45;
            p.scars = (i % 3 == 0) as usize;
            p
        })
        .collect();
    let q = quarry(&mut s, &flat, 0.028);
    let mut g = Rng::new(8, 16);
    let (mid, rad) = (V(1.2, 12.6, 0.0), 5.6f32);
    let mut top = vec![];
    for c in 0..10 {
        let set = rad - c as f32 * 0.024;
        let mut a = 3.75f32 + 0.05 * (c % 2) as f32;
        while a < 5.65 {
            let h = 0.165;
            let wide = 0.40 + 0.34 * g.u();
            let am = a + wide * 0.5 / set;
            let done = 10.0 - 7.5 * smooth(4.55, 5.5, am) + 1.2 * noise(V(am * 3.0, 0.0, 1.0));
            for skin in 0..2 {
                let r = set + if skin == 0 { -0.02 } else { 0.40 - c as f32 * 0.03 };
                let (x, y) = (mid.0 + am.cos() * r, mid.1 + am.sin() * r);
                if c as f32 > done {
                    continue;
                }
                let gz = l.broad(x, y).max(l.height(x, y, 0.3));
                let foot = l.height(mid.0 + am.cos() * rad, mid.1 + am.sin() * rad, 0.3);
                let (sh, bl, pr, ph) = q[(g.u() * 12.0) as usize % 12];
                let sc = wide / (2.0 * pr) * 1.06;
                let _ = gz;
                let zz = foot - 0.12 + c as f32 * h;
                let up = h / (ph * 0.9) * 1.02;
                let mut m = place(
                    V(x, y, zz),
                    am + 1.571 + 0.08 * (g.u() - 0.5),
                    V(g.u() - 0.5, g.u() - 0.5, 0.0) * 0.07,
                    1.0,
                );
                for r in 0..3 {
                    m.0[r * 4] *= sc;
                    m.0[r * 4 + 1] *= 0.72;
                    m.0[r * 4 + 2] *= up;
                }
                let mut it = Item::new(sh, m, Mat::Stone(bl));
                it.size = sc.max(0.7);
                it.luck = g.u();
                it.dust = 0.25;
                s.items.push(it);
                if skin == 0 {
                    top.push((am, V(x, y, zz + h)));
                }
            }
            a += wide / set * 1.0;
        }
    }
    let lay = |s: &mut Scene, p: V, yaw: f32, i: usize| {
        let (sh, bl, ..) = q[i];
        let mut it = Item::new(sh, place(p, yaw, V(0.05, 0.02, 0.0), 1.05), Mat::Stone(bl));
        it.dust = 0.1;
        s.items.push(it);
    };
    let mut notes = vec![];
    let near = |b: &Block, yaw: f32, to: V, at: V| -> Vec<usize> {
        let w = (to.1 - at.1).atan2(to.0 - at.0);
        let mut v: Vec<usize> = (0..b.plan.arms.len()).collect();
        v.sort_by(|i, j| {
            let d = |i: usize| (b.plan.arms[i].a + yaw - w).cos();
            d(*j).total_cmp(&d(*i))
        });
        v
    };
    for (plan, x, y, yaw, high, hold) in [
        (18usize, 2.05f32, 5.75f32, 0.78f32, 0.17f32, Some((V(2.35, 6.75, 0.0), 0.62f32))),
        (22, -1.55, 5.9, 1.0, 0.16, Some((V(-0.85, 5.35, 0.0), 0.50))),
        (31, 0.35, 6.25, 2.0, 0.12, None),
    ] {
        let b = Block::new(k.plans[plan].clone());
        let at = V(x, y, 0.0);
        let cell = (at.len() * px).max(0.007);
        let mut hands = vec![];
        if let Some((p, up)) = hold {
            let p = V(p.0, p.1, l.height(p.0, p.1, 0.1) + up);
            let o = near(&b, yaw, p, at);
            let side = V(-(p.1 - y), p.0 - x, 0.0).unit();
            let a = V((b.plan.arms[o[0]].a + yaw).cos(), (b.plan.arms[o[0]].a + yaw).sin(), 0.0);
            let s0 = if a.dot(side) > 0.0 { 1.0 } else { -1.0 };
            hands = vec![
                (o[0], p + side * (0.27 * s0) + V(0.0, 0.0, 0.05)),
                (o[1], p - side * (0.27 * s0) + V(0.0, 0.0, 0.05)),
            ];
            lay(&mut s, p, side.1.atan2(side.0), 4 + plan % 5);
        }
        let m = stand(&mut s, &l, b, at, yaw, high, &hands, cell, 0.4);
        notes.push(format!("{plan}: worst miss {m:.3} m"));
    }
    for i in 0..9 {
        let a = i as f32 * 2.4;
        let r = 0.30 * (i as f32).sqrt();
        let (x, y) = (-0.6 + a.cos() * r, 4.3 + 0.6 * a.sin() * r);
        lay(&mut s, V(x, y, l.height(x, y, 0.1) - 0.03), a, i);
    }
    let f = quarry(&mut s, &k.plans[..16], 0.03);
    let free = |p: V| {
        (p - V(2.05, 5.75, 0.0)).len() > 1.0
            && (p - V(-1.55, 5.9, 0.0)).len() > 0.9
            && (p - V(0.35, 6.25, 0.0)).len() > 0.9
    };
    strew(
        &mut s,
        &l,
        &f,
        66,
        V(0.0, 30.0, 0.0),
        60.0,
        0.35,
        2.2,
        1.8,
        1500,
        &|p, _| p.1 > 13.0,
        cam.eye,
        px,
    );
    strew(
        &mut s,
        &l,
        &f,
        67,
        V(0.0, 9.0, 0.0),
        14.0,
        0.03,
        0.18,
        1.7,
        14000,
        &|p, _| p.1 > 1.5 && free(p) && ((p - mid).len() - rad).abs() > 0.7,
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(0.0, 8.0, 0.0), 32.0, 0.35);
    Shot { scene: s, land: l, cam, noises: vec![], notes, act: None }
}
