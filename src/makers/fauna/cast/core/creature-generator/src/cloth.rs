fn cloth(w: &World, l: &Lot, warm: bool, shell: f64) -> Cloth {
    let cold = w.t < 8.0;
    let hide = if shell > 0.3 {
        [Hide::Plates, Hide::Scales][l.pick(1, &[1.0, 0.3])]
    } else if warm {
        [Hide::Fur, Hide::Down, Hide::Bare][l.pick(1, &[1.0 + cold as u8 as f64, 0.5, 0.45 * (!cold) as u8 as f64])]
    } else {
        [Hide::Scales, Hide::Bare][l.pick(1, &[1.0, 0.8])]
    };
    let g = w.ground;
    let q = l.r(2, 0.55, 1.05);
    let red = sat((4600.0 - w.star) / 1600.0);
    let k = 1.0 - 0.45 * red;
    let warmth = l.r(3, 0.0, 1.0);
    let mixc = |a: [f64; 3], b: [f64; 3], t: f64| [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    let tint =
        [[0.36, 0.17, 0.06], [0.30, 0.22, 0.10], [0.17, 0.19, 0.12], [0.13, 0.16, 0.20], [0.27, 0.10, 0.09], [0.40, 0.30, 0.17]]
            [l.pick(4, &[1.0, 1.0, 0.7, 0.8, 0.5, 0.8])];
    let warmc = mixc(g, tint, 0.45 + 0.4 * warmth).map(|x| x * q * k);
    let dark = mixc([0.030, 0.026, 0.024], warmc, 0.12).map(|x| x * (1.0 + 0.5 * (1.0 - red)));
    let pale = mixc([0.52, 0.47, 0.38], g, 0.25).map(|x| x * (0.75 + 0.25 * k));
    let sign = if red > 0.5 {
        [[0.62, 0.20, 0.05], [0.60, 0.46, 0.18], [0.50, 0.07, 0.06]][l.pick(5, &[1.0, 0.8, 0.8])]
    } else {
        [[0.62, 0.17, 0.05], [0.06, 0.24, 0.42], [0.58, 0.42, 0.05], [0.42, 0.05, 0.10], [0.05, 0.34, 0.27]]
            [l.pick(5, &[1.0, 0.9, 0.9, 0.7, 0.7])]
    };
    Cloth {
        hide,
        mark: [Mark::Plain, Mark::Bars, Mark::Spots, Mark::Net, Mark::Saddle, Mark::Bands]
            [l.pick(6, &[0.6, 1.0, 0.8, 0.6, 1.0, 0.6])],
        dark,
        warm: warmc,
        pale,
        sign,
        shine: match hide {
            Hide::Fur | Hide::Down => 0.05,
            Hide::Bare => 0.35,
            Hide::Scales => 0.4,
            Hide::Plates => 0.6,
        },
        glow: 0.0,
    }
}
fn own_cloth(f: &Family, life: Life, l: &Lot, m: f64) -> Cloth {
    let c = f.cloth;
    let k = match life {
        Life::Chaser | Life::Lurker | Life::Climber => 0.42,
        Life::Grazer | Life::Leaper => 0.10,
        Life::Giant | Life::Tank => 0.25,
        Life::Swimmer | Life::Wader => 0.30,
        _ => 0.20,
    } + 0.16 * l.n(40).clamp(-1.6, 1.6);
    let mixc = |a: [f64; 3], b: [f64; 3], t: f64| [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    let warm = if k > 0.0 { mixc(c.warm, c.dark, k.min(0.7)) } else { mixc(c.warm, c.pale, (-k).min(0.4)) };
    let warm = mixc(warm, c.sign, 0.16 * l.u(41).powi(2));
    let mark = if l.yes(42, 0.40) && m < 1500.0 {
        [Mark::Bars, Mark::Spots, Mark::Net, Mark::Saddle, Mark::Bands][l.pick(43, &[1.0, 1.0, 0.7, 0.8, 0.7])]
    } else {
        c.mark
    };
    Cloth { warm, mark, ..c }
}
#[derive(Clone, Debug)]
pub struct Kind {
    pub life: Life,
    pub mass: f64,
    pub crowd: f64,
    pub form: Form,
    pub why: Vec<String>,
    pub cloth: Cloth,
    pub fam: u64,
    pub bold: &'static str,
}
pub fn species(f: &Family, p: &Place, seed: u64) -> Kind {
    let mut best: Option<(f64, Kind)> = None;
    for (ease, lose) in [(1.0, 0), (0.6, 0), (0.3, 0), (0.8, 1), (0.4, 1), (0.6, 2)] {
        if lose >= f.pairs.max(1) {
            continue;
        }
        let k = drawn(f, p, seed, ease, lose);
        let c = crate::taste::clear(&k, f.world.g);
        if c <= 0.07 {
            return k;
        }
        if best.as_ref().is_none_or(|b| c < b.0 - 0.05) {
            best = Some((c, k));
        }
    }
    best.expect("the first candidate loses zero leg pairs").1
}
