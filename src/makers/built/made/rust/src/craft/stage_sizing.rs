pub fn shape(s: &mut Stage, over: f64, g: f64, t: &Tech, strength: f64) {
    let k = s.side.max(1) as f64;
    let (vf, vo) = s.vol();
    let (vf, vo) = (vf / k, vo / k);
    let dome = 4.0 / 3.0 * PI * s.r * s.r * s.r * 0.707;
    let b = |v: f64| ((v - dome) / (PI * s.r * s.r)).max(0.0);
    if s.fuel.part >= 1.0 {
        s.low = b(vf);
        s.top = 0.0
    } else if s.ox_top {
        s.top = b(vo);
        s.low = b(vf)
    } else {
        s.top = b(vf);
        s.low = b(vo)
    }
    let p = if s.fuel.b == Burn::Solid { 6e6 } else { 3.0e5 };
    let hoop = p * s.r / strength;
    let axial = (over + s.prop) * g * 1.6 / (2.0 * PI * s.r * strength);
    let held = p * s.r / 2.0;
    let push = (over * g * 3.0 / (2.0 * PI * s.r) - held).max(0.0);
    let e = 7.2e10;
    let buckle = (push * s.r / (0.12 * e)).sqrt();
    s.wall = hoop.max(axial).max(buckle).max(0.0012) * 1.05 * (0.6 + 0.4 * t.hull);
    s.use_ = hoop.max(axial).max(buckle) / s.wall
}
fn splits(n: usize) -> Vec<Vec<f64>> {
    match n {
        1 => vec![vec![1.0]],
        2 => (0..23)
            .map(|i| {
                let a = 0.18 + 0.022 * i as f64;
                vec![a, 1.0 - a]
            })
            .collect(),
        3 => {
            let mut o = vec![];
            for i in 0..14 {
                for j in 0..14 {
                    let a = 0.14 + 0.028 * i as f64;
                    let b = 0.18 + 0.028 * j as f64;
                    if 1.0 - a - b > 0.12 {
                        o.push(vec![a, b, 1.0 - a - b])
                    }
                }
            }
            o
        }
        _ => {
            let mut o = vec![];
            for a in 0..7 {
                for b in 0..7 {
                    for c in 0..7 {
                        let q = [0.12 + 0.04 * a as f64, 0.16 + 0.04 * b as f64, 0.16 + 0.04 * c as f64];
                        let d = 1.0 - q[0] - q[1] - q[2];
                        if d > 0.10 {
                            o.push(vec![q[0], q[1], q[2], d])
                        }
                    }
                }
            }
            o
        }
    }
}
pub fn design(j: &J) -> Design {
    let mut more = 0.0;
    let mut d = once(j, 0.0);
    for _ in 0..4 {
        let (_, left) = d.fly();
        if left >= 0.0 || d.need.to == "high" || d.stages.is_empty() || j.get("need.speed").is_some() {
            break;
        }
        more += -left * 1.15 + 30.0;
        d = once(j, more)
    }
    d
}

fn once(j: &J, extra: f64) -> Design {
    let level = j.n("craft.level", j.n("when", 2020.0));
    let mut t = tech(level);
    let w = World::of(j);
    let back = match j.s("need.back", "no").as_str() {
        "legs" => Back::Legs,
        "wings" => Back::Wings,
        "cloth" => Back::Cloth,
        _ => Back::No,
    };
    t.hull *= j.n("craft.heavy", 1.0);
    t.unit = j.n("craft.unit", t.unit);
    let need = Need {
        load: j.n("need.load", 1000.0),
        crew: j.n("need.crew", 0.0),
        days: j.n("need.days", 0.1),
        from: j.s("need.from", "ground"),
        to: j.s("need.to", "orbit"),
        back,
        more: j.n("need.more", 0.0),
        lift: j.n("craft.lift", if back == Back::Legs { 1.45 } else { 1.25 }),
    };
    let side = j.n("craft.side", 0.0) as usize;
    let own = if back == Back::Wings { need.load * 2.1 * t.hull + 6000.0 * t.hull } else { 0.0 };
    let cabin = own + need.crew * t.cabin * j.n("craft.cabin", 1.0) + need.crew * need.days * 12.0;
    let load = need.load + cabin;
    let mut heavy = 2e4;
    let sym = j.n("craft.sym", 4.0) as usize;
    let thin = j.n("craft.thin", if level < 1950.0 { 9.0 } else { 11.0 });
    let strength = j.n("craft.strength", 2.4e8 / t.hull.max(0.4));
    let rmin = j.n("craft.girth", 0.0);
    let given: Option<Vec<Burn>> = match j.get("craft.fuel") {
        Some(J::L(l)) => Some(l.iter().filter_map(|x| if let J::S(s) = x { Some(burn(s)) } else { None }).collect()),
        _ => None,
    };
    let from = j.n("craft.stages", 0.0) as usize;
    let have: Vec<Fuel> = FUELS
        .iter()
        .copied()
        .filter(|f| f.since <= level && f.b != Burn::Solid && (f.b != Burn::Nuclear || level >= 2035.0))
        .collect();
    let mut combos: Vec<Vec<Fuel>> = vec![];
    if let Some(g) = &given {
        combos.push(g.iter().map(|b| fuel(*b)).collect())
    } else {
        for n in 1..=4usize {
            if from > 0 && n != from {
                continue;
            }
            if back == Back::Legs && n > 2 {
                continue;
            }
            for a in &have {
                for b in &have {
                    for c in if n > 2 { &have[..] } else { &have[..1] } {
                        let mut v = vec![*a];
                        if a.b == Burn::Nuclear && w.p > 0.0 {
                            continue;
                        }
                        if n > 1 {
                            v.push(*b)
                        } else if b.b != have[0].b {
                            continue;
                        }
                        if n > 2 {
                            v.push(*c)
                        }
                        if n > 3 {
                            v.push(*c)
                        }
                        if n > 1 && v[n - 1].vac + 1.0 < v[0].vac {
                            continue;
                        }
                        combos.push(v)
                    }
                }
            }
        }
    }
    let share = j.n("craft.core", if side > 0 { 0.2 } else { 0.0 });
    if side > 0 {
        for c in combos.iter_mut() {
            if c.len() > 1 {
                let k = c[1];
                c[0].sea = c[0].sea * (1.0 - share) + k.sea * share;
                c[0].vac = c[0].vac * (1.0 - share) + k.vac * share
            }
        }
    }
    let mut dv = 0.0;
    let mut tried = 0;
    let mut best: Option<(f64, Vec<Stage>, f64)> = None;
    for round in 0..2 {
        if round > 0 {
            let Some(b) = &best else { break };
            heavy = b.2 / (PI * b.1[0].r * b.1[0].r);
            best = None;
            if w.air <= 0.0 {
                heavy = 1e9
            }
        }
        dv = j.n(
            "need.speed",
            if need.to == "high" { (2.0 * w.g * need.more).sqrt() * 1.25 } else { w.climb(need.lift, heavy) + need.more + extra },
        );
        for fs in &combos {
            let mut kinds: Vec<u8> = fs.iter().map(|f| f.b as u8).collect();
            kinds.sort_unstable();
            kinds.dedup();
            for (si, sp) in splits(fs.len()).into_iter().enumerate() {
                if round == 0 && si % 5 != 2 && fs.len() > 1 {
                    continue;
                }
                tried += 1;
                let Some((s, m)) = stack(fs, &sp, dv, load, &w, &t, back, need.lift, sym, thin, rmin) else { continue };
                let lost: f64 = s
                    .iter()
                    .enumerate()
                    .map(|(i, s)| s.dry * s.fuel.care * if i == 0 && back != Back::No { 0.25 } else { 1.0 })
                    .sum();
                let c = (m * 0.03 + lost) * (1.0 + 0.10 * fs.len() as f64 + 0.12 * (kinds.len() - 1) as f64);
                if best.as_ref().map_or(true, |b| c < b.0) {
                    best = Some((c, s, m))
                }
            }
        }
    }
    let (_, mut s, gross) = best.unwrap_or((0.0, vec![], load));
    let mut moved = 0.0;
    let n = s.len();
    if side > 0 && n > 1 {
        let give = s[0].prop * share;
        moved = give;
        s[0].prop -= give;
        s[1].prop += give;
        s[0].side = side;
        s[0].thrust *= 1.0 - share;
        let k = side as f64;
        s[0].n = side * if s[0].fuel.b == Burn::Solid { 1 } else { even(s[0].thrust / k / t.unit, 4) };
        let (re, rt) = bell(
            s[0].thrust / s[0].n as f64,
            if s[0].fuel.b == Burn::Solid { 5e6 } else { t.pc },
            if s[0].fuel.b == Burn::Solid { 7.5 } else { s[0].eps },
        );
        s[0].re = re;
        s[0].rt = rt;
        let (a, b) = s[0].vol();
        s[0].r = pow((a + b) / k / (PI * 20.0), 1.0 / 3.0).max(re * 0.9 * packs(s[0].n / side));
        let (a, b) = s[1].vol();
        if back == Back::Wings {
            s[1].ox_top = true
        }
        s[1].r = pow((a + b) / (PI * thin * if back == Back::Wings { 0.9 } else { 1.5 }), 1.0 / 3.0);
    }
    let mut over = load;
    for i in (0..n).rev() {
        if i + 1 < n && s[i].side == 0 && s[i].r < s[i + 1].r {
            s[i].r = s[i + 1].r
        }
        let m = s[i].prop + s[i].dry;
        shape(&mut s[i], over, w.g, &t, strength);
        over += m
    }
    for i in 1..n {
        if s[i - 1].side == 0 && s[i].r > 0.72 * s[i - 1].r {
            s[i].r = s[i - 1].r;
            let o = load;
            shape(&mut s[i], o, w.g, &t, strength)
        }
    }
    Design { level, world: w, need, stages: s, load, gross, dv, tried, moved, share }
}
pub fn burn(s: &str) -> Burn {
    match s {
        "alcohol" => Burn::Alcohol,
        "kero" => Burn::Kero,
        "hydrogen" => Burn::Hydrogen,
        "methane" => Burn::Methane,
        "storable" => Burn::Storable,
        "solid" => Burn::Solid,
        "nuclear" => Burn::Nuclear,
        "pulse" => Burn::Pulse,
        "fusion" => Burn::Fusion,
        "anti" => Burn::Anti,
        _ => Burn::Light,
    }
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Go {
    pub t: f64,
    pub h: f64,
    pub x: f64,
    pub v: f64,
    pub nose: f64,
    pub m: f64,
    pub stage: usize,
    pub q: f64,
    pub push: f64,
}
