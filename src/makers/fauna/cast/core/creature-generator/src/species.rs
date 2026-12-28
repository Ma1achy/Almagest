pub fn species(f: &Flora, role: Role, seed: u64) -> Green {
    let l = Lot(hash(f.seed, hash(seed, role as u64 + 77)));
    let w = &f.world;
    let g = w.g;
    let mut why = vec![];
    let wet = sat(w.rain / 1.4);
    let big = w.tall.max(0.6);
    let tall = match role {
        Role::Canopy => big * l.r(1, 0.75, 1.1),
        Role::Under => big * l.r(1, 0.12, 0.35),
        Role::Herb => l.r(1, 0.15, 0.8) * (9.81 / g).powf(0.3),
        Role::Reed => l.r(1, 1.0, 3.5),
        Role::Store => l.r(1, 0.4, 5.0) * (9.81 / g).powf(0.5),
        Role::Sail => l.r(1, 1.5, 6.0),
        Role::Cup => l.r(1, 0.3, 1.6),
        Role::Lamp => l.r(1, 0.4, 3.0),
        Role::Float => l.r(1, 4.0, 14.0),
    }
    .max(0.12);
    let d = girth(tall, g)
        * match role {
            Role::Store => 5.0,
            Role::Under => 1.2,
            Role::Herb | Role::Cup | Role::Lamp => 3.2,
            Role::Reed => 1.8,
            Role::Float => 0.25,
            _ => 1.0,
        }
        + 0.004 * tall;
    why.push(format!("{tall:.1} m high on a stem {:.2} m wide: pull {g:.1}", d));
    let warm = smooth(4.0, 25.0, w.t);
    let leaf = 0.030 * (2.9 * wet * mix(0.55, 1.0, warm)).exp() * (w.air / 1.2).powf(0.25) * (6.0 / w.wind.max(2.0)).powf(0.5);
    let shape = f.organ;
    let ring = shape.wrap > 0.9;
    let mut o = shape;
    let mut habit = f.habit;
    if matches!(role, Role::Herb | Role::Reed | Role::Float)
        && !matches!(habit, Habit::Globe | Habit::Whips | Habit::Fan | Habit::Spiral)
    {
        habit = [Habit::Globe, Habit::Whips, Habit::Tiers][l.pick(2, &[1.0, 1.0, 0.6])];
    }
    if role == Role::Store {
        habit = if l.yes(3, 0.5) { Habit::Barrel } else { Habit::Arms };
    }
    let ax = |l: f64, r: f64, taper: f64, up: f64, crook: f64, n: usize, angle: f64, from: f64| Axis {
        l,
        r,
        taper,
        up,
        crook,
        coil: 0.0,
        n,
        phi: f.phi,
        angle,
        from,
        swell: 0.0,
    };
    let slim = 0.5 * d / tall;
    let c = l.r(4, 0.05, 0.45);
    let mut stems = 1;
    let mut along = 0;
    let u = |k: u64, a: f64, b: f64| l.r(k, a, b);
    let axes = match habit {
        Habit::Umbrella => vec![
            ax(1.0, slim, 0.6, 0.6, c, 0, 0.0, 0.0),
            ax(u(5, 0.45, 0.70), 0.45, 0.45, 0.15, 0.3, 7 + (l.u(6) * 6.0) as usize, u(7, 0.9, 1.25), 0.78),
            ax(0.42, 0.5, 0.4, 0.5, 0.4, 4, 0.7, 0.45),
        ],
        Habit::Arms => vec![
            ax(1.0, slim * 1.3, 0.75, 0.8, c * 0.5, 0, 0.0, 0.0),
            ax(u(5, 0.45, 0.62), 0.75, 0.7, 2.2, 0.1, 4 + (l.u(6) * 5.0) as usize, u(7, 1.0, 1.35), u(8, 0.2, 0.45)),
        ],
        Habit::Spiral => vec![
            Axis { coil: u(5, 0.7, 1.8), ..ax(1.25, slim * 1.3, 0.35, 0.5, 0.05, 0, 0.0, 0.0) },
            ax(u(6, 0.14, 0.30), 0.4, 0.4, 0.3, 0.2, 14, 1.2, 0.30),
        ],
        Habit::Stilts => {
            stems = 4 + (l.u(9) * 4.0) as usize;
            vec![
                ax(0.55, slim * 0.55, 0.9, 0.0, 0.1, 0, 0.0, 0.0),
                ax(0.75, 0.9, 0.5, 0.5, 0.3, 2, 0.5, 0.96),
                ax(0.5, 0.5, 0.4, 0.2, 0.4, 5, 1.0, 0.35),
            ]
        }
        Habit::Tiers => vec![
            ax(1.0, slim * 1.1, 0.35, 0.9, c * 0.4, 0, 0.0, 0.0),
            ax(u(5, 0.28, 0.45), 0.35, 0.5, u(6, -0.3, 0.3), 0.1, 18 + (l.u(6) * 10.0) as usize, 1.45, u(8, 0.2, 0.45)),
        ],
        Habit::Cage => {
            stems = 5 + (l.u(9) * 5.0) as usize;
            vec![ax(1.08, slim * 0.6, 0.5, 0.0, 0.05, 0, 0.0, 0.0), ax(0.25, 0.5, 0.4, 0.2, 0.3, 6, 1.1, 0.45)]
        }
        Habit::Fan => vec![
            ax(0.55, slim * 1.2, 0.8, 0.7, c * 0.4, 0, 0.0, 0.0),
            ax(u(5, 0.8, 1.1), 0.6, 0.35, 0.35, 0.1, 9 + (l.u(6) * 6.0) as usize, u(7, 0.9, 1.4), 0.55),
            ax(0.30, 0.4, 0.4, 0.3, 0.2, 5, 0.6, 0.35),
        ],
        Habit::Whips => {
            stems = 3 + (l.u(9) * 7.0) as usize;
            vec![ax(1.35, slim * 0.8, 0.2, -0.55, 0.10, 0, 0.0, 0.0)]
        }
        Habit::Globe => {
            stems = if tall < 1.5 { 1 + (l.u(9) * 5.0) as usize } else { 1 };
            vec![ax(1.0, slim, 0.6, 0.6, c * 0.7, 0, 0.0, 0.0), ax(u(5, 0.22, 0.38), 0.45, 0.5, 0.0, 0.05, 22, 1.7, 0.93)]
        }
        Habit::Barrel => vec![
            Axis { swell: u(6, 0.8, 1.6), ..ax(0.75, slim * 1.4, 0.55, 0.9, 0.05, 0, 0.0, 0.0) },
            ax(u(5, 0.35, 0.6), 0.35, 0.4, 0.9, 0.4, 8, 0.8, 0.90),
        ],
    };
    let mut axes = axes;
    for (i, a) in axes.iter_mut().enumerate().skip(1) {
        let k = mix(0.32, 1.0, f.many) * if habit == Habit::Tiers || i == 1 { 1.0 } else { 0.8 };
        a.n =
            ((a.n as f64 * if habit == Habit::Tiers { k.max(0.7) } else { k }).round() as usize).max(if i == 1 { 3 } else { 1 });
        a.r = (a.r * mix(1.35, 1.0, f.many)).min(0.95);
    }
    let tips: usize = stems * axes[1..].iter().map(|a| a.n).product::<usize>().max(1);
    let spread = tall * axes.get(1).map(|a| a.l).unwrap_or(0.4).max(0.2);
    let crown = PI * spread * spread;
    let lai = mix(0.8, 3.5, wet);
    if habit == Habit::Whips || !ring && axes.len() < 3 {
        along = 9;
    }
    let sheets = (tips * (o.count + along)).clamp(1, 2600) as f64;
    let each_area = crown * lai / sheets;
    let len = (each_area / (0.6 * o.wide.max(0.2)) / if ring { 3.0 } else { 1.0 })
        .sqrt()
        .clamp(leaf.min(0.22 * tall), 0.42 * tall * if ring && tips < 3 { 1.6 } else { mix(1.1, 0.6, f.many) });
    let len = len.min(0.5 * tall);
    o.l = len;
    why.push(format!("leaves {:.2} m: {:.0} C, rain {:.1} m, wind {:.0} m/s", len, w.t, w.rain, w.wind));
    match role {
        Role::Cup => {
            o = Organ { wrap: 1.0, lift: 0.22, turn: 0.75, count: 1, l: 0.5 * tall, lobes: 3.0, ruffle: 0.12, ..o };
        }
        Role::Sail => {
            o = Organ { wrap: 0.35, lift: 0.8, turn: 0.4, l: o.l.max(0.30 * tall), split: 0.6, lobes: 9.0, ..o };
            why.push("sheets split to flutter: takes its living from the wind".into());
        }
        Role::Store => {
            o.l = o.l.min(0.12 * tall);
            why.push("swollen with water between rains".into());
        }
        Role::Float => {
            o = Organ { wrap: 1.0, lift: 0.9, turn: 1.9, count: 1, l: 0.14 * tall, ruffle: 0.0, split: 0.0, ..o };
            why.push(format!(
                "bladders of light gas: air of {:.1} kg/m3 carries {:.0} g for each 100 litres",
                w.air,
                w.air * 100.0 * 0.93
            ));
        }
        _ => {}
    }
    if w.locked {
        why.push("the sun stands still: it faces one way".into());
    }
    let k = l.r(20, 0.8, 1.25);
    let leaf_c = f.leaf * k as f32;
    let rim = if matches!(role, Role::Cup | Role::Lamp) || ring && l.yes(21, 0.5) {
        mixf(leaf_c, f.sign, 0.75)
    } else {
        mixf(leaf_c, f.bark, 0.2)
    };
    Green {
        name: format!("{}-{:x}", role.word(), l.0 & 0xffff),
        role,
        habit,
        tall,
        axes,
        organ: o,
        along,
        stems,
        leaf: leaf_c,
        rim,
        bark: f.bark * l.r(22, 0.75, 1.2) as f32,
        sign: f.sign,
        seed: l.0,
        why,
    }
}
struct Leaf {
    rod: usize,
    x: V,
    z: V,
    l: f64,
    seed: u64,
}
pub struct Grown {
    pub k: Green,
    pub tree: Tree,
    runs: Vec<(Vec<usize>, Vec<f64>)>,
    leaves: Vec<Leaf>,
    pub fine: f64,
}
