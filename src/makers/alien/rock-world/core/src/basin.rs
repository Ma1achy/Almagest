use super::*;

pub fn basin(k: &Kit) -> Shot {
    let mut s = Scene::default();
    let mut notes = vec![];
    let mut l = Land {
        seed: 3.0,
        swell: (1.4, 70.0),
        bare: 0.62,
        joint: (0.7, 0.13),
        open: 0.2,
        plate: 1.1,
        mounds: vec![
            (V(-31.0, 21.0, 0.0), 24.0, 13.0),
            (V(58.0, 84.0, 0.0), 46.0, 19.0),
            (V(-50.0, 120.0, 0.0), 50.0, 24.0),
        ],
        ..Default::default()
    };
    l.pour(
        &[
            (19.0, 32.0, 2.4),
            (11.0, 28.0, 1.7),
            (3.0, 23.5, 1.3),
            (-4.0, 19.0, 1.2),
            (-9.5, 16.0, 1.1),
            (-13.0, 15.5, 0.9),
            (-16.5, 13.8, 0.8),
            (-21.0, 14.5, 0.8),
            (-24.5, 16.5, 0.7),
            (-29.0, 18.0, 0.8),
        ],
        0.0,
    );
    let z = l.height(0.0, 0.0, 0.1);
    let cam = Cam::new(V(0.0, 0.0, z + 2.0), V(-4.0, 16.0, z + 1.2), 66.0, k.w, k.h);
    if k.only {
        return Shot::bare(l, cam);
    }
    ground(&mut s, &l, &cam, k.fine, 7);
    let q = quarry(&mut s, &k.plans[..16], 0.028);
    let px = cam.pix();
    let near = [
        (2.3f32, 5.6f32, 17usize, 0.4f32),
        (4.4, 7.4, 6, 2.0),
        (-2.9, 7.6, 16, 1.1),
        (0.2, 11.0, 22, 3.0),
        (6.6, 12.5, 12, 0.2),
        (-5.4, 12.0, 23, 5.0),
        (3.2, 15.5, 9, 4.0),
    ];
    for (x, y, p, a) in near {
        let b = Block::new(k.plans[p].clone());
        let r = b.plan.r;
        let mut g = 1e9f32;
        for (a, c) in [(0.0, 0.0), (0.6, 0.0), (-0.6, 0.0), (0.0, 0.6), (0.0, -0.6)] {
            g = g.min(l.height(x + a * r, y + c * r, 0.09));
        }
        let c = (V(x, y, 0.0).len() * px * 1.1).max(0.006 * r);
        body(
            &mut s,
            b,
            place(V(x, y, g - 0.05 * r), a, V(0.06 * a.sin(), 0.05 * a.cos(), 0.0), 1.0),
            0.0,
            c,
            0.7,
        );
    }
    strew(
        &mut s,
        &l,
        &q,
        5,
        V(0.0, 40.0, 0.0),
        90.0,
        0.35,
        2.8,
        1.7,
        5200,
        &|p, s| {
            near.iter()
                .all(|n| ((p.0 - n.0).powi(2) + (p.1 - n.1).powi(2)).sqrt() > k.plans[n.2].r * 0.9 + s * 0.5)
                && (p.0 * p.0 + p.1 * p.1).sqrt() > 3.4 + 2.2 * s
                && !(p.1 > 0.0 && p.1 < 9.0 && s > 0.8 && p.0.abs() < 0.3 * p.1 + s)
        },
        cam.eye,
        px,
    );
    strew(
        &mut s,
        &l,
        &q,
        6,
        V(0.0, 14.0, 0.0),
        20.0,
        0.07,
        0.35,
        1.9,
        16000,
        &|p, _| p.len() > 1.2,
        cam.eye,
        px,
    );
    lamps(&mut s, &l, V(10.0, 32.0, 0.0), 62.0, 0.5);
    notes.push(format!("{} blocks", s.items.len()));
    let noises = if k.far {
        vec![
            Noise {
                p: V(-3.4, 12.0, l.height(-3.4, 12.0, 0.1) + 0.7),
                t: 0.5,
                e: [6.0, 2.4, 1.0],
                steady: false,
            },
            Noise { p: V(0.4, 0.3, z + 0.3), t: 2.9, e: [0.5, 0.4, 0.3], steady: false },
            Noise {
                p: V(24.0, 52.0, l.height(24.0, 52.0, 0.1) + 2.0),
                t: 4.1,
                e: [30.0, 8.0, 2.0],
                steady: false,
            },
        ]
    } else {
        vec![
            Noise { p: V(0.4, 0.3, z + 0.3), t: 0.02, e: [0.10, 0.12, 0.16], steady: false },
            Noise {
                p: V(5.2, 8.5, l.height(5.2, 8.5, 0.1) + 0.5),
                t: 0.0,
                e: [1.0, 1.0, 1.0],
                steady: false,
            },
            Noise {
                p: V(-9.0, 27.0, l.height(-9.0, 27.0, 0.1) + 0.8),
                t: -0.75,
                e: [2.0, 0.8, 0.4],
                steady: false,
            },
            Noise {
                p: V(26.0, 60.0, l.height(26.0, 60.0, 0.1) + 2.0),
                t: -1.6,
                e: [9.0, 2.5, 0.5],
                steady: false,
            },
        ]
    };
    Shot { scene: s, land: l, cam, noises, notes, act: None }
}
