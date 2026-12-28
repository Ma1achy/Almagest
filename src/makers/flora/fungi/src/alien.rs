use crate::{body::*, mesh::*};
#[derive(Clone, Copy, Default)]
pub struct Setting {
    pub imagined_life: bool,
}
pub fn allowed(s: Setting) -> &'static [&'static str] {
    if s.imagined_life {
        &KEPT
    } else {
        &[]
    }
}
pub const KEPT: [&str; 6] = ["vault", "comber", "drifter", "caller", "copper-weir", "inn"];
fn airy(k: f32, sa: B5) -> Mat {
    let mut m = Mat::flesh([0.034 * k, 0.030 * k, 0.027 * k, 0.025 * k, 0.020 * k], sa, 0.55)
        .bump(0.10, 3.0)
        .pig(0, BROWN)
        .pig(1, DIRT)
        .pig(2, OCHRE);
    m.warm = -1.0;
    m
}
pub fn kind(n: &str) -> Rec {
    named(n).expect("internal fruit bodies use registered records")
}
pub fn named(n: &str) -> Option<Rec> {
    let d = Rec::default();
    Some(match n {
        "vault" => Rec {
            name: "vault",
            r: 4300.0,
            h: 11_500.0,
            sr: 520.0,
            bulb: (0.9, 0.05),
            taper: 0.42,
            lean: 0.05,
            turn: [165.0, 38.0, 16.0],
            pow: 1.9,
            umbo: 0.0,
            flare: 2.4,
            flesh: 72.0,
            edge: 9.0,
            keep: 0.6,
            wave: (0.05, 3.0),
            under: Under::Gills { full: 88, gap: 95.0, thick: 11.0, deep: 520.0, down: 0.0, free: 0.0 },
            skin: [0.15, 0.0, 0.10],
            streak: 0.6,
            pale_rim: 0.5,
            stem: [0.35, 0.05, 0.25],
            fibre: 22.0,
            flute: (7.0, 0.24),
            cap_mat: airy(1.0, [0.004, 0.0006, 0.00020, 0.00008, 0.0001]).pig(0, [1.2, 1.0, 0.75, 0.40, 0.05]),
            gill_mat: airy(1.0, [0.004, 0.0006, 0.00018, 0.00006, 0.0001]),
            stem_mat: airy(14.0, [0.02, 0.004, 0.0016, 0.0007, 0.001]).bump(0.22, 6.0),
            dirt: 0.4,
            ..d
        },
        "comber" => Rec {
            name: "comber",
            r: 118.0,
            h: 0.0,
            sr: 5.0,
            turn: [30.0, 30.0, 50.0],
            pow: 2.2,
            flesh: 12.0,
            edge: 2.4,
            keep: 1.0,
            fan: 0.8,
            wave: (0.11, 4.0),
            under: Under::Teeth { gap: 6.5, long: 44.0 },
            skin: [0.6, 0.0, 0.2],
            streak: 0.7,
            pale_rim: -0.8,
            shine: 0.45,
            cap_mat: Mat::flesh([0.6, 0.5, 0.45, 0.4, 0.3], [0.04, 0.02, 0.008, 0.005, 0.004], 0.35)
                .bump(0.08, 0.6)
                .pig(0, [1.6, 0.9, 1.5, 0.75, 0.05])
                .pig(1, DIRT)
                .pig(2, YOLK),
            gill_mat: Mat::flesh([0.6, 0.5, 0.45, 0.4, 0.3], [0.04, 0.02, 0.008, 0.005, 0.004], 0.35)
                .pig(0, BROWN)
                .pig(1, DIRT)
                .pig(2, YOLK),
            dirt: 0.2,
            ..d
        },
        "drifter" => Rec {
            name: "drifter",
            r: 640.0,
            h: 0.0,
            sr: 10.0,
            turn: [170.0, 150.0, 140.0],
            pow: 0.95,
            tall: 0.92,
            flesh: 11.0,
            edge: 7.0,
            keep: 3.0,
            wave: (0.02, 3.0),
            under: Under::Teeth { gap: 105.0, long: 1350.0 },
            skin: [0.14, 0.0, 0.05],
            streak: 0.6,
            pale_rim: 0.95,
            shine: 0.2,
            grooves: 34.0,
            flute: (16.0, 0.0),
            cap_mat: airy(1.6, [0.03, 0.002, 0.0008, 0.0004, 0.0004]).pig(0, [1.4, 1.1, 1.3, 0.55, 0.04]),
            gill_mat: airy(9.0, [0.03, 0.004, 0.002, 0.001, 0.001]),
            dirt: 0.05,
            ..d
        },
        "caller" => Rec {
            name: "caller",
            r: 62.0,
            h: 210.0,
            sr: 5.0,
            bulb: (0.9, 0.05),
            taper: 0.25,
            lean: 0.22,
            turn: [-150.0, -52.0, 10.0],
            pow: 0.8,
            flesh: 5.0,
            edge: 0.7,
            keep: 0.7,
            wave: (0.10, 5.0),
            under: Under::Smooth,
            skin: [0.85, 0.0, 0.1],
            streak: 1.5,
            shine: 0.4,
            stem: [0.9, 0.1, 0.1],
            fibre: 0.12,
            cap_mat: Mat::flesh([0.5, 0.42, 0.38, 0.34, 0.3], [0.03, 0.006, 0.003, 0.004, 0.003], 0.4)
                .bump(0.06, 0.4)
                .pig(0, [1.4, 0.5, 0.7, 1.3, 0.1])
                .pig(1, DIRT)
                .pig(2, OCHRE),
            dirt: 0.15,
            ..d
        },
        "copper-weir" => Rec {
            name: "copper-weir",
            r: 230.0,
            h: 0.0,
            sr: 12.0,
            turn: [-6.0, -10.0, -4.0],
            pow: 2.0,
            flesh: 42.0,
            edge: 7.0,
            keep: 1.0,
            fan: 1.0,
            wave: (0.02, 4.0),
            under: Under::Teeth { gap: 9.0, long: 34.0 },
            skin: [0.9, 0.0, 0.2],
            streak: 0.35,
            zones: 9.0,
            shine: 0.55,
            cap_mat: Mat::flesh([1.2, 1.1, 1.0, 0.9, 0.7], [0.1, 0.012, 0.010, 0.05, 0.08], 0.32)
                .bump(0.14, 1.2)
                .pig(0, [0.9, 0.35, 0.28, 1.5, 1.2])
                .pig(1, [1.6, 1.4, 0.75, 0.30, 0.1])
                .pig(2, [1.4, 0.9, 0.25, 0.5, 0.3]),
            gill_mat: Mat::flesh([1.2, 1.1, 1.0, 0.9, 0.7], [0.1, 0.012, 0.010, 0.04, 0.06], 0.3)
                .pig(0, BROWN)
                .pig(1, DIRT)
                .pig(2, [1.4, 0.9, 0.25, 0.5, 0.3]),
            dirt: 0.2,
            ..d
        },
        "inn" => Rec {
            name: "inn",
            r: 1500.0,
            h: 520.0,
            sr: 170.0,
            bulb: (0.5, 0.2),
            taper: 0.10,
            lean: 0.03,
            turn: [128.0, 116.0, 112.0],
            pow: 0.55,
            tall: 1.35,
            flesh: 260.0,
            edge: 40.0,
            keep: 3.0,
            under: Under::Smooth,
            pits: (150.0, 95.0),
            skin: [0.75, 0.0, 0.5],
            streak: 0.3,
            stem: [0.2, 0.1, 0.2],
            fibre: 9.0,
            flute: (6.0, 0.15),
            cap_mat: airy(18.0, [0.03, 0.007, 0.003, 0.0012, 0.001]),
            stem_mat: airy(18.0, [0.03, 0.007, 0.003, 0.0012, 0.001]),
            dirt: 0.5,
            ..d
        },
        _ => return None,
    })
}
pub fn thirty() -> Vec<(&'static str, &'static str, Rec)> {
    let d = Rec::default();
    let k = kind;
    let mut o: Vec<(&'static str, &'static str, Rec)> = vec![
        ("vault", "warm ground", k("vault")),
        ("comber", "litter, creeping", k("comber")),
        ("drifter", "fog in thick air", k("drifter")),
        ("caller", "deep shade, fliers", k("caller")),
        ("copper-weir", "copper springs", k("copper-weir")),
        ("inn", "its guests' dung", k("inn")),
    ];
    let c = || Mat::solid([0.0; 5], 1.0);
    let _ = c;
    let mut a = |n, w, r: Rec| o.push((n, w, r));
    a("needle", "dew on a dry plain", Rec { r: 12.0, h: 300.0, sr: 5.0, lean: 0.01, turn: [160.0, 120.0, 90.0], ..d.clone() });
    a("parasol", "rain", Rec { r: 120.0, h: 130.0, sr: 4.0, turn: [120.0, 14.0, 0.0], flesh: 4.0, ..d.clone() });
    a(
        "double bowl",
        "rain held for weeks",
        Rec { r: 90.0, h: 60.0, sr: 14.0, turn: [-90.0, -70.0, -50.0], flesh: 8.0, ..d.clone() },
    );
    a("trumpet", "wind", Rec { r: 95.0, h: 150.0, sr: 7.0, turn: [-80.0, -62.0, -40.0], pow: 0.5, taper: -0.8, ..d.clone() });
    a(
        "bristle ball",
        "grazers' fear",
        Rec { r: 90.0, h: 0.0, turn: [176.0, 165.0, 160.0], under: Under::Smooth, spines: (400, 26.0), flesh: 9.0, ..d.clone() },
    );
    a("coral tree", "old wood", Rec { h: 220.0, sr: 14.0, branch: (7, 2, 30.0, 0.8, 0.72), under: Under::Smooth, ..d.clone() });
    a(
        "weeping comb",
        "hanging dead boughs",
        Rec {
            h: 200.0,
            sr: 9.0,
            fan: 1.0,
            branch: (5, 2, 50.0, 0.75, 0.7),
            under: Under::Teeth { gap: 4.0, long: 50.0 },
            ..d.clone()
        },
    );
    a(
        "bell",
        "falling insects",
        Rec { r: 95.0, h: 190.0, sr: 5.0, turn: [150.0, 108.0, 90.0], pow: 0.5, tall: 1.3, flesh: 4.0, ..d.clone() },
    );
    a(
        "anvil",
        "heat of rock",
        Rec {
            r: 100.0,
            h: 40.0,
            sr: 45.0,
            bulb: (0.6, 0.3),
            taper: 0.4,
            turn: [60.0, 10.0, 8.0],
            flesh: 30.0,
            edge: 12.0,
            ..d.clone()
        },
    );
    a(
        "pebble",
        "bare stone",
        Rec { r: 60.0, h: 0.0, turn: [140.0, 125.0, 120.0], tall: 0.7, under: Under::Smooth, flesh: 10.0, ..d.clone() },
    );
    a(
        "brain",
        "salt pools",
        Rec { r: 80.0, h: 0.0, turn: [120.0, 120.0, 110.0], under: Under::Smooth, folds: (26.0, 20.0), flesh: 12.0, ..d.clone() },
    );
    a(
        "candle",
        "oil in shale",
        Rec { r: 60.0, h: 160.0, sr: 13.0, turn: [178.0, 172.0, 165.0], pow: 0.3, tall: 2.0, under: Under::Smooth, ..d.clone() },
    );
    a(
        "ladder",
        "light through a gap",
        Rec { r: 60.0, h: 260.0, sr: 9.0, shag: 9.0, ring: (0.6, 60.0), turn: [150.0, 80.0, 40.0], ..d.clone() },
    );
    a(
        "skirt",
        "beetles that climb",
        Rec { r: 40.0, h: 150.0, sr: 9.0, turn: [150.0, 118.0, 100.0], pow: 0.6, ring: (0.9, 110.0), ..d.clone() },
    );
    a(
        "ruff",
        "still wet air",
        Rec { r: 95.0, h: 80.0, sr: 9.0, turn: [100.0, 5.0, -10.0], wave: (0.35, 7.0), flesh: 3.0, ..d.clone() },
    );
    a(
        "thick stool",
        "a buried carcass",
        Rec { r: 90.0, h: 70.0, sr: 34.0, bulb: (0.5, 0.3), turn: [120.0, 95.0, 60.0], flesh: 40.0, ..d.clone() },
    );
    a("whip", "passing flanks", Rec { h: 260.0, sr: 5.0, branch: (3, 1, 10.0, 0.9, 0.7), under: Under::Smooth, ..d.clone() });
    a("leaning lamp", "a bank's edge", Rec { r: 50.0, h: 200.0, sr: 5.0, lean: 0.9, turn: [150.0, 75.0, 30.0], ..d.clone() });
    a("saucer", "melting snow", Rec { r: 120.0, h: 12.0, sr: 16.0, turn: [-30.0, -20.0, -10.0], flesh: 5.0, ..d.clone() });
    a(
        "urn",
        "drowned flies",
        Rec { r: 120.0, h: 20.0, sr: 14.0, turn: [-175.0, -150.0, -130.0], pow: 0.9, tall: 1.5, flesh: 5.0, ..d.clone() },
    );
    a("hedge", "leaf fall", Rec { h: 120.0, sr: 12.0, branch: (6, 3, 40.0, 0.78, 0.66), under: Under::Smooth, ..d.clone() });
    a("horned cap", "sun on snow", Rec { r: 70.0, h: 110.0, sr: 9.0, umbo: 1.4, turn: [150.0, 60.0, 30.0], ..d.clone() });
    a(
        "honey tower",
        "a hive below",
        Rec {
            r: 160.0,
            h: 60.0,
            sr: 14.0,
            turn: [128.0, 116.0, 112.0],
            pow: 0.55,
            tall: 1.8,
            under: Under::Smooth,
            pits: (14.0, 14.0),
            flesh: 25.0,
            ..d.clone()
        },
    );
    a(
        "wart cap",
        "bark of giants",
        Rec { r: 80.0, h: 90.0, sr: 13.0, warts: (60, 12.0, 14.0), turn: [170.0, 70.0, 40.0], ..d.clone() },
    );
    o
}
