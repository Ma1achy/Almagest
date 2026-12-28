use crate::{temperature::*, almagest_math::*};
#[derive(Clone, Copy, Debug)]
pub struct Clim {
    pub t: [f32; 12],
    pub p: [f32; 12],
    pub e: [f32; 12],
    pub hum: f32,
    pub gust: f32,
    pub h0: f32,
    pub lapse: f32,
    pub ice: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Place {
    pub h: f32,
    pub slope: f32,
    pub shade: f32,
    pub fed: f32,
    pub bog: f32,
    pub shore: f32,
    pub salt: f32,
    pub n: [f32; 4],
    pub lost: [f32; 4],
    pub rough: f32,
    pub hid: f32,
    pub month: f32,
    pub burnt: f32,
    pub graze: f32,
    pub spark: f32,
    pub life: bool,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Cover {
    pub tree: f32,
    pub shrub: f32,
    pub herb: f32,
    pub moss: f32,
    pub rock: f32,
    pub sand: f32,
    pub salt: f32,
    pub bare: f32,
    pub snow: f32,
    pub ice: f32,
    pub char_: f32,
    pub needle: f32,
    pub cold: f32,
    pub drought: f32,
    pub leaf: f32,
    pub green: f32,
    pub tall: f32,
    pub turn: f32,
    pub soil: f32,
    pub rust: f32,
    pub humus: f32,
    pub wet: f32,
    pub rich: f32,
    pub temp: f32,
    pub npp: f32,
    pub met: f32,
    pub season: f32,
    pub days: f32,
    pub dry: f32,
    pub fire: f32,
    pub tidal: f32,
    pub mist: f32,
}
#[inline(always)]
fn up(x: f32, w: f32) -> f32 {
    1.0 / (1.0 + exp((-1.7 * x / w).clamp(-30.0, 30.0)))
}
#[inline(always)]
fn wide(w: f32, a: f32) -> f32 {
    (w * w + a * a).sqrt()
}
#[inline(always)]
fn sat(x: f32) -> f32 {
    x.clamp(0.0, 1.0)
}
pub fn cover(c: &Clim, q: &Place) -> Cover {
    let mut o = Cover::default();
    let dt = -c.lapse * (q.h - c.h0);
    let sl = q.slope.min(1.5);
    let turned = sl / (1.0 + sl * sl).sqrt() * q.shade;
    let sd = c.lapse * q.rough;
    // source: ESTIMATE, ~2.5 K across 30 deg slope aspect
    let mut t = [0f32; 12];
    let mut e = [0f32; 12];
    let mut p = [0f32; 12];
    for i in 0..12 {
        t[i] = c.t[i] + dt - 2.5 * turned;
        e[i] = (c.e[i] * exp((0.045 * dt).clamp(-3.0, 2.0)) * (1.0 - 0.45 * turned)).max(0.05);
        p[i] = c.p[i] * exp((0.00018 * (q.h - c.h0)).clamp(-0.7, 0.5));
    }
    let (mut tm, mut lo, mut hi, mut pp, mut ee) = (0.0, 1e9f32, -1e9f32, 0.0, 0.0);
    for i in 0..12 {
        tm += t[i] / 12.0;
        lo = lo.min(t[i]);
        hi = hi.max(t[i]);
        pp += p[i];
        ee += e[i];
    }
    let c0 = 273.15;
    // growing season: days whose mean passes 0.9 C, and their mean warmth. Trees need 94 days at 6.4 C on average (Paulsen & Koerner 2014, ABSTRACT)
    let (mut days, mut sum) = (0.0, 0.0);
    for i in 0..12 {
        let d = 30.4 * (1.0 - share_below(t[i] - c0 - 0.9, 3.0));
        days += d;
        sum += d * (above(t[i] - c0, 3.0)).max(0.9);
    }
    let ts = if days > 0.5 { sum / days } else { 0.0 };
    // source: Heimsath et al. 1997 (form), ESTIMATE (numbers)
    let make = 77.0 * mix(0.15, 2.2, sat((tm - c0 + 5.0) / 30.0) * sat(pp / 1500.0));
    let s2 = sl * sl + 0.5 * q.hid * q.hid;
    let wear = 1.5 + 260.0 * s2 * (0.35 + sat(pp / 900.0)) / (1.0 + 3.0 * sat(pp / ee.max(1.0)));
    let depth = (ln(make / wear).max(0.0) / 2.3 * 1.6 + 1.8 * q.bog + 0.5 * smooth(0.12, 0.01, sl + 0.5 * q.hid) + 0.16 * q.n[2])
        .clamp(0.0, 6.0);
    o.soil = depth;
    // source: ESTIMATE, ~150 mm available water per m soil
    let cap = 150.0 * sat(depth / 1.0).max(0.12) * (1.0 + 1.6 * smooth(289.0, 296.0, tm) * smooth(0.8, 2.0, depth));
    let (mut s, mut sn) = (0.5 * cap, 0.0f32);
    let (mut got, mut want, mut dry, mut worst, mut streak) = (0.0, 0.0, 0.0, 0f32, 0.0f32);
    let mut wet = [0f32; 12];
    let mut pack = [0f32; 12];
    for k in 0..24 {
        let i = k % 12;
        let f = share_below(t[i] - 274.2, 4.5);
        sn += p[i] * f;
        let melt = (4.5 * 30.4 * above(t[i] - c0, 4.5)).min(sn);
        sn -= melt;
        if k == 11 {
            sn = sn.min(400.0)
        }
        let ground = q.fed * e[i];
        s += p[i] * (1.0 - f) + melt;
        s = s.min(cap);
        let a = (e[i] * sat(s / (0.35 * cap)) + ground).min(e[i]).min(s + ground);
        s = (s - (a - ground).max(0.0)).max(0.0);
        wet[i] = sat(s / cap);
        pack[i] = sn;
        if k >= 12 {
            let warm = sat((t[i] - c0) / 5.0);
            got += a * warm;
            want += e[i] * warm;
            let short = warm * (1.0 - sat((wet[i] + q.fed * 0.9) / 0.22));
            dry += short;
            if short > 0.5 {
                streak += 1.0;
                worst = worst.max(streak)
            } else {
                streak = 0.0
            }
        }
    }
    let met = if want > 1.0 { got / want } else { 1.0 };
    let ai = (pp / ee.max(20.0) + q.fed).min(4.0);
    o.met = met;
    o.season = ts;
    o.days = days;
    o.dry = dry;
    // growth: Miami model (Lieth 1975, PRIOR numbers), rain counted with what the ground feeds in
    let nt = 3000.0 / (1.0 + exp(1.315 - 0.119 * (tm - c0)));
    let np = 3000.0 * (1.0 - exp(-0.000664 * (pp + q.fed * ee)));
    o.npp = nt.min(np) * smooth(0.05, 0.5, depth);
    let i0 = q.month.rem_euclid(12.0) - 0.5;
    let a = i0.floor();
    let fr = i0 - a;
    let (m0, m1) = ((a as i32).rem_euclid(12) as usize, (a as i32 + 1).rem_euclid(12) as usize);
    let now = |x: &[f32; 12]| mix(x[m0], x[m1], fr);
    let tn = now(&t);
    let wn = sat(now(&wet) + q.fed * 0.8 + 0.6 * q.bog);
    o.temp = tn;
    o.wet = wn;
    o.rust = smooth(280.0, 298.0, tm) * smooth(0.06, 0.5, ai) * (0.65 + 0.35 * q.n[2].clamp(-1.0, 1.0)).max(0.0);
    o.humus = sat(0.15 + smooth(296.0, 278.0, tm) * smooth(0.25, 0.9, ai) + 0.7 * q.bog - 0.25 * o.rust);
    o.rich = sat(1.0 - 0.55 * smooth(1.0, 2.6, ai) - 0.6 * q.salt) * sat(0.3 + depth);
    let ledge = up(sl - 0.85 - 0.12 * q.n[3], wide(0.5 * q.hid, wide(0.10, 0.12 * q.lost[3])));
    let thin = 1.0 - up(depth - 0.09 - 0.04 * q.n[3], wide(0.05, 0.04 * q.lost[3]));
    let rock = 1.0 - (1.0 - ledge) * (1.0 - 0.75 * thin);
    let kept = pack.iter().fold(1e9f32, |a, b| a.min(*b));
    let glacier = up(kept - 70.0 + 45.0 * q.n[2] - 60.0 * turned * -1.0, wide(45.0, wide(45.0 * q.lost[2], 110.0 * sd)))
        * up(0.95 - sl, wide(0.14, 0.4 * q.hid))
        * smooth(273.0, 270.5, tm);
    if q.life {
        let k = 0.55 * q.n[0] + 0.35 * q.n[3];
        let kl = wide(0.55 * q.lost[0], 0.35 * q.lost[3]);
        let line = up(ts - 6.4 + k * 0.9, wide(0.35, wide(sd, kl * 0.9))) * up(days - 94.0 + 6.0 * k, wide(6.0, 9.0 * sd));
        // source: Sankaran et al. 2005 (~650 mm woody cover limit)
        let most = 0.95 * up(ai - 0.285 + 0.035 * k, wide(0.075, 0.035 * kl)) * sat(met * 2.6 - 0.15);
        // --- fire: grass must grow and then dry out; few fires where little grows and few where it stays wet (hump over productivity; Archibald 2013 and others, SECONDHAND)
        let fuel = sat((ai - 0.10) / 0.35) * up(ts - 9.0, 2.0) * (1.0 - 0.55 * q.graze * sat(1.3 - ai));
        let parch = sat((worst - 1.8) / 3.4) * smooth(0.02, 0.18, dry / 12.0) * (1.0 - 0.85 * smooth(0.62, 1.05, ai));
        let fire = q.spark * sat(1.25 * fuel * parch) * (1.0 - 0.9 * q.bog);
        o.fire = 0.45 * fire;
        // open or closed: with fire about, a place is either grass with few trees or shut wood that no longer burns (Staver, Archibald & Levin 2011, ABSTRACT), and neighbours choose alike
        let shut = up(
            most - 0.12 - 1.30 * fire + 0.21 * q.n[1] + 0.10 * q.n[0] + 0.08 * q.n[3],
            wide(0.055, wide(0.21 * q.lost[1], wide(0.10 * q.lost[0], 0.08 * q.lost[3]))),
        );
        let open = 0.03 + 0.30 * most * (0.7 + 0.45 * q.n[0]).clamp(0.05, 1.9);
        let deep = up(depth - 0.35 + 0.10 * q.n[3], wide(0.12, 0.10 * q.lost[3]));
        let crag = 1.0 - up(sl - 1.0 + 0.15 * q.n[3], wide(0.12, 0.5 * q.hid));
        let bog = 1.0 - 0.80 * smooth(0.55, 0.95, q.bog) * mix(1.0, 0.25, smooth(289.0, 296.0, tm));
        let brine = 1.0 - smooth(0.05, 0.3, q.salt);
        let stand = mix(0.55, 1.0, up(q.n[0] + 1.15 + 1.2 * (most - 0.6), wide(0.25, q.lost[0])));
        let mut tree = line * most * mix(open / most.max(0.05), stand, shut) * deep * crag * bog * brine;
        o.tidal = smooth(289.0, 293.0, lo) * smooth(3.5, 0.6, q.shore) * smooth(-1.6, -0.2, q.shore) * smooth(0.03, 0.004, sl);
        tree = mix(tree, 0.92, o.tidal);
        o.mist = smooth(0.62, 0.80, c.hum) * smooth(700.0, 1500.0, q.h) * smooth(2.0, 0.5, dry) * smooth(7.0, 11.0, ts);
        tree = sat(tree * (1.0 - rock * 0.8));
        o.tall = (6.0 + 38.0 * smooth(250.0, 2600.0, o.npp) * mix(0.35, 1.0, shut) * smooth(0.2, 1.5, depth))
            * mix(0.15, 1.0, up(ts - 7.6 + 0.6 * q.n[0], wide(0.9, sd)))
            * mix(1.0, 0.45, o.mist * smooth(1400.0, 2400.0, q.h))
            * mix(1.0, 0.35, o.tidal);
        o.needle = sat(smooth(277.0, 262.0, lo) * (1.0 - 0.9 * smooth(236.0, 226.0, lo) * 0.4)
            + 0.5 * smooth(1.5, 4.0, dry) * smooth(291.0, 283.0, tm)
            + 0.22 * q.n[3] * smooth(280.0, 270.0, lo) * smooth(258.0, 268.0, lo))
            * (1.0 - o.tidal);
        o.cold = smooth(284.0, 276.0, lo) * (1.0 - o.needle);
        o.drought = smooth(2.2, 5.0, dry) * smooth(287.0, 291.0, lo) * (1.0 - o.tidal);
        let left = 1.0 - tree;
        let shr = up(ts - 5.2 + 0.7 * k, wide(0.7, sd))
            * sat((ai - 0.03) / 0.16)
            * (0.16
                + 0.55 * sat(1.0 - (ai - 0.22).abs() / 0.22) * (1.0 - 0.6 * fire)
                + 0.55 * line.min(1.0 - line) * 2.0
                + 0.25 * smooth(1.8, 4.0, dry) * smooth(283.0, 289.0, lo) * (1.0 - fire))
            * (0.75 + 0.45 * q.n[3]).max(0.05);
        o.shrub = left * sat(shr) * sat(depth / 0.25) * brine;
        let left = left - o.shrub;
        let herb = up(ts - 3.2 + 0.5 * k, wide(0.8, sd))
            * up(days - 45.0, 12.0)
            * sat((ai + 0.35 * wn * sat(ai * 4.0) - 0.055) / 0.42)
            * (1.0 - 0.55 * q.graze * sat(0.6 - ai));
        o.herb = left
            * sat(herb * (0.92 + 0.14 * q.n[3])).min(0.97)
            * sat(depth / 0.12)
            * mix(1.0, 0.35, smooth(0.05, 0.3, q.salt))
            * mix(1.0, 0.45, tree * tree);
        let left = left - o.herb;
        o.moss = left
            * up(ts - 0.6 + 0.4 * k, wide(0.7, sd))
            * smooth(9.5, 5.0, ts)
            * smooth(0.35, 0.9, ai)
            * (0.66 + 0.16 * q.n[3] + 0.25 * q.bog + 0.2 * q.fed - 0.35 * sl).clamp(0.0, 1.0);
        o.tree = tree;
        // source: ESTIMATE, leaf-out threshold ~7 C
        let out = |i: usize| smooth(278.5, 284.0, t[i]);
        let l_cold = mix(out(m0), out(m1), fr);
        let l_dry = smooth(0.06, 0.30, now(&wet) + q.fed * 0.9);
        o.leaf = (1.0 - o.cold * (1.0 - l_cold)) * (1.0 - 0.75 * o.drought * (1.0 - l_dry));
        let next = (m1 + 1) % 12;
        let falling = smooth(0.3, -2.5, t[next] - t[m0]);
        o.turn = o.cold * falling * smooth(287.0, 281.5, tn) * smooth(275.5, 279.5, tn);
        let g: f32 = smooth(273.5, 280.5, tn) * smooth(0.02, 0.20, now(&wet) + q.fed * 0.9 + 0.5 * q.bog);
        o.green = sat(g * (1.0 - 0.35 * o.turn));
        let since = q.burnt;
        if since >= 0.0 {
            let hot = exp(-since / 0.22) * sat(fuel * 1.6) * up(ts - 7.0, 1.5);
            o.char_ = hot * (1.0 - 0.75 * o.tidal);
            let back = 1.0 - 0.92 * exp(-since / 0.35);
            o.herb *= mix(1.0, back, sat(fuel * 2.0));
            o.shrub *= mix(1.0, 1.0 - 0.8 * exp(-since / 1.5), sat(fuel * 2.0));
            o.leaf *= mix(1.0, 0.35, hot * (1.0 - shut));
            o.green *= 1.0 - 0.6 * hot;
        }
    }
    let veg = o.tree + o.shrub + o.herb + o.moss;
    let left = (1.0 - veg).max(0.0);
    o.salt = left * sat(q.salt * 1.25);
    let left = left - o.salt;
    let dune = smooth(0.16, 0.05, ai)
        * smooth(0.30, 0.10, sl + 0.5 * q.hid)
        * smooth(260.0, 60.0, q.rough)
        * up(0.6 * q.n[1] - 0.05, wide(0.8, 0.6 * q.lost[1]));
    o.sand = left * sat(dune + smooth(2.2, 0.8, q.shore) * smooth(-1.0, 0.0, q.shore) * smooth(0.12, 0.04, sl));
    let left = left - o.sand;
    let stones = smooth(0.30, 0.05, ai) * 0.45;
    o.rock = left * sat(rock + stones);
    o.bare = (left - o.rock).max(0.0);
    let sw = now(&pack) * (1.0 + 0.5 * q.n[3] * 0.6).max(0.1) * (1.0 + 0.6 * turned);
    o.snow = sat(sw / (sw + 14.0 + 30.0 * sd) * 1.06) * up(1.15 - sl, wide(0.16, 0.1 * q.lost[3]));
    o.ice = glacier;
    o.char_ *= 1.0 - o.snow;
    o
}
pub const WORDS: [&str; 13] = [
    "ice",
    "bare cold ground",
    "tundra",
    "alpine meadow",
    "northern forest",
    "leaf-shedding forest",
    "warm wet forest",
    "rain forest",
    "dry forest, savanna wood",
    "savanna",
    "grassland",
    "shrub, dry scrub",
    "desert",
];
pub fn word(o: &Cover, tm: f32) -> usize {
    let t = tm - 273.15;
    if o.ice > 0.5 {
        return 0;
    }
    let veg = o.tree + o.shrub + o.herb + o.moss;
    if o.season < 6.4 || o.days < 94.0 {
        return if veg < 0.2 {
            1
        } else if o.moss + o.shrub > o.herb || t < -4.0 {
            2
        } else {
            3
        };
    }
    if o.tree > 0.45 {
        return if t < 3.5 || o.needle > 0.6 {
            4
        } else if o.dry > 2.5 && t > 15.0 {
            8
        } else if t > 21.0 {
            7
        } else if o.cold > 0.45 {
            5
        } else {
            6
        };
    }
    if veg < 0.22 {
        return if t < -2.0 { 1 } else { 12 };
    }
    if o.herb > o.shrub {
        if t > 16.5 && o.tree > 0.05 {
            9
        } else {
            10
        }
    } else {
        11
    }
}
