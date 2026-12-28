static STRENGTHS: std::sync::LazyLock<Vec<f32>> =
    std::sync::LazyLock::new(|| all().iter().map(strength).collect());

pub fn grow(site: &Site, p: &Place, v: &Cover, lit: f32, patch: &dyn Fn(usize) -> f32) -> Mix {
    compete(site, p, v, lit, patch, None)
}

pub(crate) fn compete(
    site: &Site, p: &Place, v: &Cover, lit: f32, patch: &dyn Fn(usize) -> f32, only: Option<Layer>,
) -> Mix {
    let ks = all();
    let mut o = Mix {
        cov: *v,
        share: vec![0.0; ks.len()],
        best: [0.0; 9],
        floor: 1.0,
        under: [0.0; 3],
        coat: 0.0,
        bloom: 0.0,
        sit: 0.0,
        fungi: 0.0,
    };
    let wo = &site.world;
    if !wo.grows() {
        let z = o.cov.tree + o.cov.shrub + o.cov.herb + o.cov.moss;
        o.cov.tree = 0.0;
        o.cov.shrub = 0.0;
        o.cov.herb = 0.0;
        o.cov.moss = 0.0;
        o.cov.bare += z;
        return o;
    }
    let strengths = &*STRENGTHS;
    let here = |i: usize| pool(site.pool, i);
    let g = wo.g - 1.0;
    let pull = |k: &Kind| {
        if g.abs() < 0.3 {
            1.0
        } else if g > 0.0 {
            exp(-g * k.h / 14.0)
        } else {
            exp(-(-g) * (24.0 / k.h.max(2.0)).min(6.0) * 0.8)
        }
    };
    let can = |k: &Kind| {
        if k.src == 'I' {
            wo.imagined && !wo.known()
        } else {
            wo.known() || (wo.imagined && !matches!(k.layer, Layer::Tree))
        }
    };
    let speed = (p.npp / 1300.0).clamp(0.12, 1.7);
    let lim = limits(p, speed);
    let c = &mut o.cov;
    let open_s = v.shrub / (1.0 - v.tree).max(0.02);
    let open_h =
        v.herb / ((1.0 - v.tree) * (1.0 - open_s)).max(0.02) * mix(1.0, 1.0 / mix(1.0, 0.45, v.tree * v.tree), 1.0 - lim[0]);
    let open_h = open_h.max(0.95 * smooth(150.0, 650.0, p.npp) * smooth(0.6, 0.88, p.graze));
    let open_m = v.moss / ((1.0 - v.tree) * (1.0 - open_s) * (1.0 - open_h)).max(0.02);
    let ledge = p.rock * smooth(4.6, 8.0, p.f) * smooth(3.0, 7.0, p.season) * smooth(2.5, 0.8, p.slope * (1.0 - p.seep));
    let damp = smooth(0.70, 0.90, p.hum) * smooth(3.4, 6.0, p.f) * smooth(0.5, 3.0, p.season) * smooth(10.5, 9.2, p.f);
    let edge = if p.pond > 0.0 { smooth(1.3, 0.3, p.pond) * smooth(4.0, 8.0, p.season) } else { 0.0 };
    let peat = smooth(0.35, 0.75, p.peat) * smooth(0.45, 0.1, p.pond);
    let tree = v.tree * lim[0] * (1.0 - 0.7 * peat);
    let shr = open_s.max(0.55 * peat * smooth(8.4, 6.4, p.f)).min(1.0) * lim[1];
    let hrb = open_h.max(0.55 * ledge).max(0.85 * edge).min(1.0) * lim[2] * (1.0 - 0.6 * peat);
    let mos = open_m.max(0.92 * peat).max(0.80 * damp * mix(0.55, 1.0, p.rock)).min(1.0) * lim[3];
    c.tree = tree;
    c.shrub = (1.0 - tree) * shr;
    c.herb = (1.0 - tree) * (1.0 - shr) * hrb;
    c.moss = (1.0 - tree) * (1.0 - shr) * (1.0 - hrb) * mos;
    let bare0 = (1.0 - v.tree - v.shrub - v.herb - v.moss).max(1e-4);
    let bare = (1.0 - c.tree - c.shrub - c.herb - c.moss).max(0.0);
    let old = [v.rock, v.sand, v.salt, v.bare];
    let keep = (bare0 / bare.max(1e-4)).min(1.0);
    let more = bare * (1.0 - keep);
    let sc = bare * keep / bare0;
    c.rock = old[0] * sc + more * p.rock;
    c.sand = old[1] * sc;
    c.salt = old[2] * sc;
    c.bare = old[3] * sc + more * (1.0 - p.rock);
    let mut lai = 0.0;
    if only.is_none_or(|l| l == Layer::Tree) {
        let (lp, lt) = (light_figure(p.light), light_figure(p.light.max(0.05)));
        let mut s = 0.0;
        for &i in of(Layer::Tree) {
            let k = &ks[i];
            if !can(k) {
                continue;
            }
            let weight = weigh(k, p, if k.l.b < 5.0 { lp } else { lt }, || strengths[i]);
            if weight <= 0.0 {
                continue;
            }
            let w = weight * here(i) * pull(k) * pow(k.h / (k.h + 5.0), 1.6 * v.tree);
            if w <= 0.0 {
                continue;
            }
            o.best[0] = o.best[0].max(w);
            o.share[i] = w
        }
        for &i in of(Layer::Tree) {
            let w = &mut o.share[i];
            if *w > 0.0 {
                if *w > 2e-3 * o.best[0] {
                    *w *= patch(i)
                }
                s += *w
            }
        }
        if s > 0.0 {
            for &i in of(Layer::Tree) {
                o.share[i] /= s;
                lai += o.share[i] * (7.4 - 0.72 * ks[i].l.b).max(0.7)
            }
        }
    }
    if only == Some(Layer::Tree) {
        return o;
    }
    o.floor = p.light * mix(1.0, exp(-0.62 * lai), smooth(0.0, 0.9, c.tree));
    let g = p.light * lit;
    let lit = [
        0.0,
        g,
        g * (1.0 - 0.45 * shr * lit),
        g * (1.0 - 0.5 * shr * lit) * (1.0 - 0.6 * hrb * lit),
        g,
        g,
        p.light * mix(0.7, 0.25, c.tree),
        g,
        0.0,
    ];
    let mut wet = *p;
    {
        let d = sat(1.0 - p.beam) * smooth(7.0, 3.5, p.f);
        wet.f += 1.9 * d;
        wet.hum = (wet.hum + 0.10 * d).min(1.0)
    }
    for l in [Layer::Shrub, Layer::Herb, Layer::Moss, Layer::Fungus, Layer::Sitter, Layer::Film] {
        if only.is_some_and(|layer| layer != l) {
            continue;
        }
        let q = l as usize;
        let p = if l == Layer::Film { &wet } else { p };
        let lf = light_figure(lit[q]);
        let mut s = 0.0;
        for &i in of(l) {
            let k = &ks[i];
            if !can(k) {
                continue;
            }
            if k.on == On::Snow {
                o.bloom = (2.2 * fit(k, p, p.light) * smooth(5.0, 7.5, p.snow) * smooth(0.0, 2.5, p.hot)).min(1.0);
                continue;
            }
            let mut w = weigh(k, p, lf, || strengths[i]);
            if w <= 0.0 {
                continue;
            }
            w *= here(i);
            if l == Layer::Film {
                w *= 1.0 - exp(-p.age / (0.35 * k.life))
            }
            o.best[q] = o.best[q].max(w);
            o.share[i] = w
        }
        for &i in of(l) {
            let w = &mut o.share[i];
            if *w > 0.0 {
                if *w > 2e-3 * o.best[q] {
                    *w *= patch(i)
                }
                s += *w
            }
        }
        if s > 0.0 {
            for &i in of(l) {
                o.share[i] /= s
            }
        }
    }
    let under = |a: f32, l0: f32, l1: f32| a * smooth(l0, l1, o.floor);
    let damp_f = smooth(0.66, 0.9, p.hum) * smooth(4.0, 6.5, p.f);
    o.under = [
        under(shr.max(0.16 * lim[1]), 0.015, 0.25),
        under((hrb).max(0.55 * smooth(3.4, 5.2, p.f) * lim[2]), 0.006, 0.12),
        (mos.max(0.6 * smooth(9.0, 4.0, p.t) * smooth(4.0, 5.4, p.f)).max(0.6 * damp_f) * lim[3] * smooth(0.001, 0.012, o.floor))
            .min(1.0),
    ];
    let film: f32 = o.best[Layer::Film as usize];
    o.coat = (0.96 * pow(film, 1.0 / PUSH) / (pow(film, 1.0 / PUSH) + if p.heat > 18.0 { 0.025 } else { 0.10 })).min(0.95)
        * if film > 0.0 { 1.0 } else { 0.0 };
    o.sit = smooth(0.62, 0.92, p.hum)
        * smooth(3.6, 6.0, p.f)
        * smooth(0.25, 0.9, p.stage)
        * c.tree.min(1.0).sqrt()
        * smooth(0.0, 5.0, p.season);
    o.fungi = 0.6 * smooth(4.0, 6.0, p.f) * smooth(0.1, 0.6, p.stage) * (0.25 + 0.75 * c.tree) * smooth(2.0, 7.0, p.season);
    o
}
