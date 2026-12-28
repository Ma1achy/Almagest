fn drawn(f: &Family, p: &Place, seed: u64, ease: f64, lose: usize) -> Kind {
    use Life::*;
    let l = Lot(hash(f.seed, hash(seed, p.life as u64)));
    let w = &f.world;
    let g = w.g;
    let life = p.life;
    let m = (p.mass * (0.55 * l.n(1)).exp()).clamp(
        p.life.sizes().0 * 0.7,
        (p.life.sizes().1 * 1.3).min(if matches!(p.life, Flier | Soarer) { law::flier(w) } else { law::heaviest(w) }),
    );
    let mut why = vec![];
    let legless = matches!(life, Slider | Roller | Swimmer | Sitter);
    let mut pairs = f.pairs;
    let most = match life {
        Wader | Leaper => 2,
        Flier | Soarer => 1,
        Browser | Giant | Chaser => 3,
        _ => 9,
    };
    let run = match life {
        Grazer => 0.75,
        Browser => 0.45,
        Giant => 0.05,
        Leaper => 0.9,
        Digger => 0.1,
        Chaser => 1.0,
        Lurker => 0.35,
        Sifter => 0.3,
        Flier | Soarer => 0.4,
        Climber => 0.3,
        Wader => 0.4,
        Tank => 0.1,
        Hands => 0.45,
        _ => 0.2,
    };
    let calm = smooth(300.0, 5000.0, m * g / 9.81) * (1.0 - 0.3 * run);
    let small = smooth(3.0, 0.1, m);
    let slim = match life {
        Grazer => 2.0,
        Browser => 1.75,
        Giant => 1.7,
        Leaper => 1.9,
        Digger => 2.1,
        Chaser => 2.7,
        Lurker => 3.4,
        Sifter => 2.0,
        Flier | Soarer => 2.2,
        Climber => 2.3,
        Wader => 1.8,
        Tank => 1.65,
        Hands => 2.3,
        Slider => 11.0,
        Roller => 1.0,
        Swimmer => 3.6,
        Sitter => 1.0,
    } * (1.0 + 0.10 * l.n(2))
        * (1.0 + 0.20 * (pairs.min(most) as f64 - 2.0).max(0.0));
    let fat = match life {
        Tank | Digger => 1.15,
        Lurker | Slider => 1.0,
        Swimmer => 0.62,
        Chaser | Leaper => 0.66,
        Roller => 1.0,
        _ => 0.78,
    } * (1.0 + 0.06 * l.n(3))
        + 0.18 * f.sprawl;
    let (slim, fat) = match life {
        Roller => (1.0, 0.92),
        Sitter => (3.4, 1.0),
        _ => (slim, fat),
    };
    let share = match life {
        Slider | Roller | Sitter => 0.97,
        Swimmer => 0.9,
        _ => 0.50,
    };
    let vol = m / 1000.0 * share;
    let len = (vol * slim * slim / (0.56 * fat)).powf(1.0 / 3.0);
    let deep = len / slim;
    let wide = deep * fat;
    let stress = ["legs", "neck", "head", "tail", "idea", "bulk"];
    let b = match life {
        Browser => l.pick(4, &[1.0, 2.0, 0.2, 0.2, 0.8, 0.1]),
        Chaser => l.pick(4, &[1.2, 0.2, 1.0, 0.9, 0.5, 0.0]),
        Giant | Tank => l.pick(4, &[0.3, 0.6, 1.0, 0.4, 1.4, 0.8]),
        Leaper => l.pick(4, &[1.5, 0.1, 0.4, 1.2, 0.5, 0.0]),
        Wader => l.pick(4, &[1.6, 1.2, 0.8, 0.1, 0.4, 0.0]),
        Lurker => l.pick(4, &[0.0, 0.5, 1.6, 0.9, 0.6, 0.0]),
        _ => l.pick(4, &[0.9, 0.7, 0.7, 0.7, 1.2, 0.3]),
    };
    let bold = stress[b];
    let em = |n: &str, up: f64| if bold == n { up } else { 0.93 };
    let sprawl = (f.sprawl
        * match life {
            Lurker | Digger | Climber => 1.0,
            Giant | Tank => 0.25,
            Chaser | Grazer | Browser => 0.35,
            _ => 0.6,
        })
    .max(if life == Lurker { 0.35 } else { 0.0 });
    let stand = law::tall(m, g)
        * match life {
            Grazer => 1.05,
            Browser => 1.30,
            Giant => 0.95,
            Leaper => 0.95,
            Digger => 0.55,
            Chaser => 1.05,
            Lurker => 0.52,
            Sifter => 1.2,
            Flier => 0.9,
            Soarer => 1.0,
            Climber => 0.8,
            Wader => 1.75,
            Tank => 0.72,
            Hands => 0.85,
            _ => 0.6,
        }
        * em("legs", 1.28)
        * (1.0 - 0.38 * sprawl)
        * (1.0 + 0.05 * l.n(5));
    let z = (stand * 1.02).max(0.62 * deep + 0.15 * deep);
    why.push(format!(
        "stands {:.2} m at the back: mass {:.3} kg, pull {:.1}, {}",
        z,
        m,
        g,
        if run > 0.6 { "a runner" } else { "no runner" }
    ));
    let mut limbs: Vec<Limb> = vec![];
    let fold = ease
        * f.fold
        * mix(1.0, 0.25, calm)
        * match life {
            Leaper => 1.22,
            Climber => 1.35,
            Lurker => 1.2,
            Wader => 0.6,
            _ => 1.0,
        };
    let arms = match life {
        Hands | Climber => 1,
        Digger | Lurker => (f.pairs > 2 && l.yes(6, 0.6)) as usize,
        Chaser => (f.pairs > 2 && l.yes(6, 0.45)) as usize,
        Flier | Soarer => 1,
        Leaper => (f.pairs == 2 && l.yes(6, 0.5)) as usize,
        Sifter | Grazer | Browser => (f.pairs > 3 && l.yes(6, 0.4)) as usize,
        _ => 0,
    };
    let arms = if life == Climber && f.pairs < 3 { 0 } else { arms };
    if matches!(life, Hands | Flier | Soarer) && pairs < 2 {
        pairs = 2;
    }
    let stands = if legless { 0 } else { (pairs - arms).max(1).min(most) };
    let mut stands = if stands > 0 { stands.saturating_sub(lose).max(1) } else { 0 };
    while stands > 2 && 0.76 * len / (stands - 1) as f64 / z < 0.36 {
        stands -= 1;
    }
    let stands = stands;
    let legs_n = stands as f64 * 2.0 - f.fused.is_some() as u8 as f64;
    let r = law::shank(m, legs_n.max(1.0), g, calm) * (1.0 + 0.25 * f.shell) * (1.0 + 0.35 * small);
    let foot = if calm > 0.55 {
        Foot::Pad
    } else if f.shell > 0.5 && m < 60.0 {
        Foot::Spike
    } else if life == Climber {
        Foot::Hook
    } else if matches!(life, Wader | Lurker | Digger | Flier | Soarer | Hands) {
        Foot::Toes(f.toes.max(3))
    } else if run > 0.6 && f.toes <= 2 {
        Foot::Hoof
    } else {
        Foot::Toes(f.toes.max(2))
    };
    let up_down = if fat > 1.0 { 0.55 } else { 0.42 };
    for k in 0..stands {
        let q = if stands > 1 { k as f64 / (stands - 1) as f64 } else { 0.5 };
        let hind = 1.0 - q;
        let at = if stands == 1 { 0.45 } else { mix(0.10, if arms > 0 { 0.74 } else { 0.86 }, q) };
        let mid = f.fused == Some(k) && stands > 1;
        let s = if f.mirror { mix(1.0, -1.0, (q * 1.2 - 0.1).clamp(0.0, 1.0)) } else { mix(1.0, 0.55, q) };
        let s = if s.abs() < 0.35 { 0.35 } else { s };
        let room = if stands > 1 { 0.76 * len / (stands - 1) as f64 } else { 1e9 };
        let e = (38.0 * fold)
            .min(47.0)
            .min((room * if stands > 2 { 0.62 } else { 0.58 } / (0.36 * z)).min(1.0).asin().to_degrees().max(9.0));
        let s = if stands > 2 && f.pieces == 3 { s.abs() } else { s };
        let quick = run * (1.0 - calm);
        let (a, b, c) = (mix(0.40, 0.27, quick), mix(0.34, 0.31, quick), mix(0.14, 0.29, quick));
        let segs = if sprawl > 0.5 {
            let o = 62.0 * sprawl;
            let lead = mix(-24.0, 24.0, q) * (4.0 / (stands as f64 + 1.0)).min(1.0);
            if f.pieces == 3 {
                vec![
                    Seg { share: 0.36, ahead: 112.0 * lead.signum() * 0.0 + lead * 0.7, out: o + 18.0 },
                    Seg { share: 0.46, ahead: lead * 0.3, out: 14.0 },
                    Seg { share: 0.18, ahead: 12.0, out: -6.0 },
                ]
            } else {
                vec![
                    Seg { share: 0.27, ahead: lead * 0.8, out: o + 24.0 },
                    Seg { share: 0.34, ahead: lead * 0.6, out: 34.0 },
                    Seg { share: 0.27, ahead: lead * 0.2, out: -4.0 },
                    Seg { share: 0.12, ahead: 20.0, out: 0.0 },
                ]
            }
        } else if f.pieces == 3 {
            vec![
                Seg { share: a + 0.06, ahead: s * e, out: 7.0 + 14.0 * sprawl },
                Seg { share: b + 0.08, ahead: -s * e * 0.72, out: -3.0 },
                Seg { share: 0.13, ahead: 32.0, out: 0.0 },
            ]
        } else {
            vec![
                Seg { share: a, ahead: s * e, out: 7.0 + 14.0 * sprawl },
                Seg { share: b, ahead: -s * e * 0.95, out: -3.0 },
                Seg { share: c, ahead: s * e * 0.12, out: -1.0 },
                Seg { share: 0.11, ahead: 34.0, out: 0.0 },
            ]
        };
        let mut segs = segs;
        if foot == Foot::Pad {
            let k = segs.len() - 1;
            segs[k].ahead = 7.0;
            segs[k].share = 0.10;
        }
        let push = 1.0 + 0.22 * run * hind;
        limbs.push(Limb {
            at,
            out: if sprawl > 0.5 { 0.75 } else { 0.50 },
            down: up_down * (1.0 - 0.25 * q),
            segs,
            len: 0.0,
            r: r * if mid { 1.45 } else { 1.0 } * mix(1.08, 0.96, q),
            beef: mix(4.6, 1.9, calm)
                * push
                * (1.0 - 0.45 * f.shell)
                * match life {
                    Leaper => 1.0 + 0.45 * hind,
                    Wader | Flier => 0.75,
                    _ => 1.0,
                },
            foot,
            job: Use::Bear,
            mid,
            ahead: if stands == 1 { 0.0 } else { 0.05 * z * (0.5 - q) },
            room: if stands > 1 { 0.76 * len / (stands - 1) as f64 } else { 1e9 },
        });
    }
    let reach = z * 0.9;
    if arms > 0 && !legless {
        let arm = |job, k: f64, segs| Limb {
            at: 0.93,
            out: 0.62,
            down: 0.38,
            segs,
            len: reach * k,
            r: r * 0.72,
            beef: 3.0 * (1.0 - 0.4 * f.shell),
            foot: Foot::Spike,
            job,
            mid: false,
            ahead: 0.0,
            room: 1e9,
        };
        let sg = |v: [(f64, f64, f64); 3]| v.iter().map(|x| Seg { share: x.0, ahead: x.1, out: x.2 }).collect::<Vec<_>>();
        match life {
            Flier | Soarer => {
                let area = law::wing(m, w);
                let ratio = if life == Soarer { 7.5 } else { 4.5 };
                let half = 0.5 * (area * ratio).sqrt();
                why.push(format!("wings {:.2} m2, {:.1} m across: air of {:.2} kg/m3", area, half * 2.0, w.air));
                limbs.push(Limb {
                    at: 0.80,
                    out: 0.55,
                    down: -0.05,
                    segs: vec![],
                    len: half * 1.06,
                    r: r * 0.8,
                    beef: 1.0,
                    foot: Foot::Spike,
                    job: Use::Wing(if life == Soarer { 4 } else { 5 }),
                    mid: false,
                    ahead: 0.0,
                    room: 1e9,
                });
            }
            Digger => limbs.push(arm(Use::Blade, 0.75, sg([(0.40, 20.0, 40.0), (0.38, 70.0, 20.0), (0.22, 50.0, 0.0)]))),
            Chaser | Lurker => limbs.push(arm(Use::Blade, 0.95, sg([(0.36, 60.0, 16.0), (0.40, 118.0, 6.0), (0.24, 40.0, 0.0)]))),
            Climber => limbs.push(arm(Use::Hand(3), 1.0, sg([(0.40, 70.0, 26.0), (0.38, 104.0, 4.0), (0.22, 86.0, 0.0)]))),
            Leaper => limbs.push(arm(Use::Hand(3), 0.38, sg([(0.40, -20.0, 14.0), (0.40, 64.0, 0.0), (0.20, 48.0, 0.0)]))),
            _ => limbs.push(arm(Use::Hand(3 + f.toes / 4), 0.72, sg([(0.40, 8.0, 18.0), (0.40, 74.0, 0.0), (0.20, 66.0, -6.0)]))),
        }
    }
    if life == Swimmer {
        for (k, (at, ln)) in [(0.74, 0.42), (0.30, 0.24)].iter().enumerate().take(f.pairs.min(2)) {
            let _ = k;
            limbs.push(Limb {
                at: *at,
                out: 0.85,
                down: 0.35,
                segs: vec![Seg { share: 0.5, ahead: -38.0, out: 62.0 }, Seg { share: 0.5, ahead: -62.0, out: 40.0 }],
                len: ln * len,
                r: 0.022 * len,
                beef: 1.8,
                foot: Foot::Spike,
                job: Use::Fin,
                mid: false,
                ahead: 0.0,
                room: 1e9,
            });
        }
    }
    let hl = law::head(m)
        * match life {
            Lurker => 1.45,
            Chaser => 1.15,
            Wader => 1.55,
            Sifter => 1.35,
            Tank | Digger => 1.0,
            Giant => 1.0,
            Browser => 0.95,
            Climber | Hands => 0.92,
            Flier | Soarer => 1.15,
            Slider => 0.9,
            Swimmer => 1.0,
            _ => 1.0,
        }
        * em("head", 1.38)
        * (1.0 + 0.30 * f.whole)
        * (1.0 + 0.05 * l.n(7));
    let light = if w.locked { 0.25 } else { 1.0 } * if l.yes(8, 0.35) && !w.locked { 0.02 } else { 1.0 };
    if light < 0.1 {
        why.push("goes about at night: large eyes".into());
    }
    let face = match life {
        Sifter => Face::Comb,
        Wader if f.face != Face::Hammer => {
            if f.face == Face::Muzzle {
                Face::Tube
            } else {
                f.face
            }
        }
        Roller | Sitter => Face::Muzzle,
        _ => f.face,
    };
    let hunts = matches!(life, Chaser | Lurker | Soarer);
    let (dp, wd, md, mw, st) = match life {
        Grazer => (0.40, 0.33, 0.24, 0.24, 0.42),
        Browser => (0.36, 0.30, 0.18, 0.16, 0.42),
        Giant => (0.46, 0.44, 0.27, 0.26, 0.45),
        Leaper => (0.48, 0.42, 0.25, 0.22, 0.50),
        Digger => (0.38, 0.40, 0.16, 0.15, 0.45),
        Chaser => (0.40, 0.38, 0.23, 0.18, 0.44),
        Lurker => (0.32, 0.42, 0.19, 0.24, 0.34),
        Sifter => (0.34, 0.32, 0.18, 0.24, 0.34),
        Wader => (0.28, 0.24, 0.09, 0.09, 0.32),
        Tank => (0.44, 0.44, 0.30, 0.28, 0.42),
        Hands => (0.55, 0.48, 0.27, 0.24, 0.56),
        Climber => (0.52, 0.48, 0.25, 0.22, 0.55),
        _ => (0.42, 0.38, 0.20, 0.18, 0.42),
    };
    let tube = face == Face::Tube;
    let jitter = |k: u64| 1.0 + 0.07 * l.n(k);
    let eye_r = (law::eye(m, light)).min(0.17 * hl * dp / 0.4 * f.skull[0].min(1.2)).max(0.030 * hl);
    let head = if matches!(life, Roller | Sitter) {
        None
    } else {
        Some(Head {
            len: hl * if tube { 1.25 } else { 1.0 },
            dome: f.skull[4],
            casque: f.skull[5] * if matches!(life, Swimmer | Digger | Slider) { 0.4 } else { 1.0 },
            deep: dp * f.skull[0] * jitter(20) * if tube { 0.85 } else { 1.0 },
            wide: wd * f.skull[1] * jitter(21) * if face == Face::Hammer { 1.1 } else { 1.0 },
            muz_deep: md * f.skull[3] * f.skull[0].powf(0.5) * jitter(22) * if tube { 0.42 } else { 1.0 },
            muz_wide: mw * f.skull[3].powf(0.6) * f.skull[1].powf(0.8) * jitter(23) * if tube { 0.45 } else { 1.0 },
            stop: (st * f.skull[2]).clamp(0.24, 0.62),
            droop: f.droop * if hunts { 0.35 } else { 1.0 },
            face,
            eye_r,
            eye_at: (st * f.skull[2]).clamp(0.24, 0.62) * if hunts { 0.92 } else { 0.80 },
            eye_up: f.eye_up + if matches!(life, Lurker | Swimmer) { 0.15 } else { 0.0 },
            eye_ahead: if hunts || life == Climber || life == Hands { 38.0 } else { 68.0 },
            eyes: f.eyes,
            ear: if f.ear > 0.0 && !matches!(life, Swimmer | Digger | Slider) {
                f.ear * hl * (0.5 + 0.5 * sat((w.t - 5.0) / 20.0))
            } else {
                0.0
            },
            ear_wide: 0.28,
            ear_out: 40.0,
            gape: if hunts { 0.95 } else { 0.55 },
        })
    };
    let food = match life {
        Browser => 0.0,
        _ => 1.0,
    };
    let need = match life {
        Grazer | Sifter | Tank => (z * 0.80 - hl * 0.6).max(0.25 * deep),
        Browser => (0.75 * z).max(0.5 * deep),
        Giant => (0.55 * z * l.r(9, 0.35, 1.5)).max(0.35 * deep),
        Wader => (z * 0.95 - hl * 0.8).max(0.6 * deep),
        Leaper | Hands | Climber => 0.55 * deep,
        Digger | Lurker => 0.30 * deep,
        Chaser => 0.75 * deep,
        Flier | Soarer => 0.7 * deep,
        _ => 0.0,
    } * if bold == "neck" { 1.55 } else { 1.0 };
    let neck = if matches!(life, Tank) { need.min(0.6 * deep) } else { need.min(5.0 * deep) }
        * (1.0 - 0.6 * f.whole * (bold != "neck") as u8 as f64);
    let _ = food;
    let neck = if matches!(life, Grazer | Sifter | Tank | Wader) && arms == 0 {
        neck.max(0.95 * z - 0.35 * deep - 0.25 * len - hl)
    } else {
        neck
    };
    if bold == "neck" {
        why.push("neck longer than its kin: reaches what they leave".into());
    }
    let high = match life {
        Browser => 68.0,
        Wader => 62.0,
        Leaper | Hands | Climber => 48.0,
        Chaser => 30.0,
        Grazer => 40.0,
        Sifter => 28.0,
        Giant => {
            if neck > 1.2 * deep {
                46.0
            } else {
                6.0
            }
        }
        Tank | Digger | Lurker => -8.0,
        Flier | Soarer => 18.0,
        Slider => 22.0,
        _ => 0.0,
    } + 6.0 * l.n(10);
    let (nf, nt) = (high * 0.72, high * 1.12);
    let nr1 = 0.5 * hl * dp * f.skull[0].powf(0.35) * (0.88 + 0.35 * f.whole);
    let nr0 = ((0.34 + 0.08 * f.whole) * deep * if hunts { 1.05 } else { 0.95 }).max(nr1 * 1.15).min(0.44 * deep);
    let dip = match life {
        Grazer | Browser | Leaper | Giant | Tank | Sifter => -34.0,
        Wader => -24.0,
        Digger | Lurker => -12.0,
        Chaser => -16.0,
        Slider => -20.0,
        Flier | Soarer | Swimmer => -8.0,
        _ => -22.0,
    } + 4.0 * l.n(11);
    let tail_k = match life {
        Chaser | Leaper => 1.15,
        Lurker => 1.2,
        Climber => 1.35,
        Grazer | Browser => 0.55,
        Giant => 0.75,
        Digger => 0.4,
        Tank => 0.6,
        Hands => 1.0,
        Swimmer => 0.9,
        Slider => 0.9,
        Flier | Soarer => 0.5,
        Wader => 0.25,
        _ => 0.4,
    } * (0.45 + 0.6 * f.tail)
        * em("tail", 1.55);
    let tail = if matches!(life, Roller | Sitter) {
        0.0
    } else {
        let t = tail_k * len.min(4.5 * deep);
        let one = stands == 1 && !legless;
        if one {
            t.max(0.9 * len)
        } else {
            t
        }
    };
    let tail_r =
        0.15 * deep * (0.7 + 0.5 * l.u(12)) * if stands == 1 || matches!(life, Lurker | Swimmer | Slider) { 1.7 } else { 1.0 };
    let gut = match life {
        Grazer | Browser | Giant | Tank | Sifter => 1.0,
        Chaser | Leaper => 0.0,
        _ => 0.5,
    };
    let prof = match life {
        Slider => vec![0.55, 0.85, 1.0, 1.0, 0.95, 0.72],
        Swimmer => vec![0.30, 0.62, 0.92, 1.0, 0.92, 0.70],
        Roller | Sitter => vec![0.35, 0.86, 1.0, 1.0, 0.86, 0.35],
        Leaper => vec![0.90, 1.0, 0.86, 0.78, 0.80, 0.66],
        _ => vec![0.66, mix(0.70, 0.92, gut), mix(0.72, 1.0, gut), mix(0.96, 1.0, gut), 1.0, 0.80],
    };
    let breadth = match life {
        Roller | Sitter => vec![0.35, 0.86, 1.0, 1.0, 0.86, 0.35],
        _ => vec![0.62, 0.86, mix(0.84, 1.0, gut), 1.0, 0.90, 0.66],
    };
    let (mut prof, mut breadth) = (prof, breadth);
    if life == Roller {
        let ball: Vec<f64> = (0..13).map(|i| (1.0 - ((i as f64 / 12.0 - 0.5) * 1.94).powi(2)).max(0.03).sqrt()).collect();
        prof = ball.clone();
        breadth = ball;
    }
    if life == Sitter {
        prof = vec![1.15, 0.62, 0.42, 0.36, 0.46, 0.80];
        breadth = prof.clone();
    }
    if f.waist > 0.0 && !legless {
        let k = f.waist * (1.0 - 0.5 * calm);
        prof[0] *= 1.0 + 0.10 * k;
        prof[1] *= 1.0 + 0.22 * k;
        prof[2] *= 1.0 - 0.10 * k;
        prof[3] *= 1.0 - 0.42 * k;
        breadth[1] *= 1.0 + 0.15 * k;
        breadth[3] *= 1.0 - 0.38 * k;
    }
    let arch = f.bow / 100.0 * 0.55 * if calm > 0.5 { 0.6 } else { 1.0 } + if life == Leaper { 0.08 } else { 0.0 };
    let tilt = f.tilt * if legless { 0.0 } else { 1.0 }
        + match life {
            Hands | Climber => 0.34,
            Leaper => -0.02,
            Browser | Giant => 0.12,
            Chaser => 0.02,
            Flier | Soarer => 0.12,
            _ => 0.0,
        }
        + 0.05 * l.n(13).clamp(-1.5, 1.5) * (1.0 - 0.5 * calm);
    let hump = if f.idea == Idea::Hump && !matches!(life, Flier | Soarer | Slider | Swimmer | Roller | Sitter) {
        (l.r(14, 0.55, 0.78), 0.30 * em("idea", 1.5) * l.r(15, 0.7, 1.2), 0.22)
    } else {
        (0.5, 0.0, 0.2)
    };
    let hot = law::sail(m, w, f.warm);
    let carried = match life {
        Flier | Soarer | Digger | Slider | Swimmer | Roller => 0.0,
        Climber | Leaper => 0.6,
        Chaser | Lurker => 0.7,
        _ => 1.0,
    } * em("idea", 1.5)
        * l.r(16, 0.75, 1.15);
    let idea_size = carried
        * match f.idea {
            Idea::Sail => (0.52 * deep).max((hot / (0.75 * len)).min(1.3 * deep)),
            Idea::Horns => 1.15 * hl,
            Idea::Comb => 0.85 * deep,
            Idea::Pouch => 0.42 * deep * (1.0 + 0.3 * l.u(17)),
            Idea::Hump => 0.01,
            Idea::Plates => 0.42 * deep,
            Idea::TailFan => 0.62 * deep,
            Idea::Frill => 0.55 * deep,
            Idea::Crest => 0.55 * deep,
            Idea::Whips => 1.7 * hl,
            Idea::Spines => 0.62 * deep,
            Idea::None => 0.0,
        };
    if f.idea == Idea::Sail && hot > 0.0 && idea_size > 0.0 {
        why.push(format!("makes {:.0} W more than its skin sheds: a sail of {:.2} m", law::power(m, f.warm) * 2.6, idea_size));
    }
    let go = match life {
        Slider => "go slither".into(),
        Roller => format!("go roll r={}", 0.62 * deep),
        Swimmer => format!("go swim high={:.3}", 1.2 * deep + 0.4 * len),
        Sitter => "go root".into(),
        Climber if l.yes(31, 0.6) => "go hang".into(),
        Flier | Soarer => {
            let area = law::wing(m, w);
            format!(
                "go fly span={:.3} area={:.4} air={:.3} glide={} high={:.3}",
                (area * 6.0).sqrt(),
                area,
                w.air,
                if life == Soarer { 0.8 } else { 0.3 },
                1.0 * len + 0.7 * z
            )
        }
        _ => String::new(),
    };
    let build = match life {
        Roller => Build::Curled,
        Sitter => Build::Rooted(7 + (l.u(30) * 5.0) as usize),
        Climber if l.yes(31, 0.6) => Build::Hung,
        _ => Build::Level,
    };
    let (nf, nt) = if life == Sitter {
        if l.yes(32, 0.5) {
            (l.r(33, 50.0, 80.0), l.r(34, 5.0, 45.0))
        } else {
            (l.r(33, 30.0, 60.0), l.r(34, -55.0, -10.0))
        }
    } else {
        (nf, nt)
    };
    let idea_size = if life == Sitter { len * l.r(35, 0.45, 1.0) } else { idea_size };
    let len = len;
    let z = if life == Roller {
        0.62 * deep
    } else if legless {
        deep * 0.73
    } else {
        z
    };
    let tilt = if legless || build == Build::Hung { 0.0 } else { tilt };
    let size = z.max(0.5 * (len + neck)).max(0.3 * (len + neck + tail + hl));
    let cell = size / 190.0;
    let cell = cell.min(if limbs.is_empty() { 1e9 } else { r * 0.62 }).max(size / 520.0);
    let dip = if legless || head.is_none() {
        dip
    } else {
        let base = z + 0.5 * tilt * len + neck * ((nf + nt) * 0.5).to_radians().sin();
        let clear = 0.16 * z + 0.10 * hl;
        if base + hl * dip.to_radians().sin() < clear {
            ((clear - base) / hl).clamp(-1.0, 0.5).asin().to_degrees()
        } else {
            dip
        }
    };
    let mut form = Form {
        name: format!("{}-{:x}", life.word(), l.0 & 0xffff),
        len,
        deep,
        wide,
        rump: z - 0.5 * tilt * len,
        chest: z + 0.5 * tilt * len,
        arch,
        prof,
        breadth,
        hump,
        rings: (0, 0.0),
        limbs,
        neck: if legless { 0.0 } else { neck },
        neck_from: nf,
        neck_to: nt,
        neck_bow: if neck > 1.2 * deep { 16.0 } else { 6.0 },
        neck_r: (nr0, nr1),
        head,
        head_dip: dip,
        tail,
        tail_from: match life {
            Climber => -10.0,
            Lurker | Slider | Swimmer | Flier | Soarer => 0.0,
            Hands => 30.0,
            _ => 14.0,
        },
        tail_to: match life {
            Climber => -70.0,
            Chaser => 2.0,
            Lurker => -10.0,
            Slider | Swimmer | Flier | Soarer => 0.0,
            Grazer | Browser | Giant | Tank => 72.0,
            _ => 6.0,
        },
        tail_r,
        tail_flat: if life == Swimmer { 0.35 } else { 1.0 },
        idea: f.idea,
        idea_size,
        idea_at: match f.idea {
            Idea::Sail => (0.05, 0.97),
            Idea::Comb => (0.18, 0.95),
            Idea::Plates | Idea::Spines => (0.04, 0.97),
            _ => (0.1, 0.9),
        },
        shell: f.shell,
        build,
        go,
        cell,
        seed: l.0,
    };
    if stands >= 1 && matches!(form.build, Build::Level | Build::Hung) {
        let x = form.middle();
        let mean = |f: &Form| f.limbs[..stands].iter().map(|l| (l.at - 0.5) * len + l.ahead).sum::<f64>() / stands as f64;
        let d = x - mean(&form);
        let (lo, hi) = form.limbs[..stands].iter().fold((1.0f64, 0.0f64), |q, l| (q.0.min(l.at), q.1.max(l.at)));
        let step = (d / len).clamp(0.07 - lo, if stands == 1 { 0.90 } else { 0.94 } - hi);
        let slack = if stands == 1 { 1.0 } else { 0.85 };
        for l in &mut form.limbs[..stands] {
            l.at += step * slack;
        }
        let left = (x - mean(&form)).clamp(-0.24 * z, 0.24 * z);
        for l in &mut form.limbs[..stands] {
            l.ahead += left * slack;
        }
    }
    Kind { life, mass: m, crowd: p.crowd, form, why, cloth: own_cloth(f, life, &l, m), fam: f.seed, bold }
}
