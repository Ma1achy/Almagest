fn stuffs(s: &Set) -> Vec<Stuff> {
    let (materials, craft) = match s {
        Set::Base(q, _) => (&q.mats, false),
        Set::Craft(q, _) => (&q.mats, true),
    };
    materials.iter().map(|m| {
        let w = &m.wear;
        Stuff {
            rho: m.rho,
            f0: m.f0,
            metal: m.metal,
            rough: m.rough,
            size: m.size,
            temp: m.temp,
            glow: m.glow,
            kelvin: m.kelvin,
            listed: m.listed,
            worn: m.worn,
            sided: craft && m.name.ends_with("sided"),
            craft,
            wear: if craft {
                [w.soot, w.sz.0, w.sz.1, w.frost, w.fz.0, w.fz.1, w.char_,
                 w.wind.0, w.wind.1, w.wind.2, w.age, w.blue, w.hot]
            } else {
                [0.0; 13]
            },
            pat: m.pat as u32,
        }
    }).collect()
}
