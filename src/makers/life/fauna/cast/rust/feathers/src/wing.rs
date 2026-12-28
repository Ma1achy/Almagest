//! source: Matloff et al. 2020 feather-coupling tendon
use crate::{lie::*, vector::*, plume::*, vane::*};

pub const PRIMARY: u16 = 1;
pub const SECONDARY: u16 = 2;
pub const TERTIAL: u16 = 3;
pub const GREATER: u16 = 4;
pub const MEDIAN: u16 = 5;
pub const LESSER: u16 = 6;
pub const PRIMARY_COVERT: u16 = 7;
pub const ALULA: u16 = 8;
pub const UNDER: u16 = 9;
pub const TAIL: u16 = 10;

#[derive(Clone, Debug)]
pub struct Plan {
    pub humerus: f32,
    pub ulna: f32,
    pub hand: f32,
    pub primaries: Vec<f32>,
    pub secondaries: Vec<f32>,
    pub tertials: Vec<f32>,
    pub slim: f32,
    pub lead: f32,
    pub cover: f32,
    pub rows: usize,

    pub barb: f32,

    pub arm: f32,
    pub fringe: f32,
    pub blunt: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Pose {
    pub shoulder: V,
    pub elbow: V,
    pub wrist: V,
    pub tip: V,
    pub up: V,
    pub up_hand: V,
    pub open: f32,

    pub bend: f32,
    pub twist: f32,
    pub slats: f32,
    pub side: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Care {
    pub coarse: f32,
    pub seed: u64,
    pub wet: f32,
    pub wear: f32,
    pub moult: Option<(usize, f32)>,
    pub gap: f32,
    pub shut: bool,
}

struct Slot {
    root: V,
    dir: V,
    up: V,
    len: f32,
    half: f32,
    layer: f32,
    tract: u16,
    index: usize,
    u: f32,
    row: f32,
    c0: f32,
    sin: f32,
    below: bool,
}

pub fn build(pl: &Plan, q: &Pose, care: &Care, drape: &(dyn Fn(V, V, f32, f32) -> V + Sync)) -> Plume {
    let o = q.open;
    let (np, ns, nt) = (pl.primaries.len(), pl.secondaries.len(), pl.tertials.len());
    let hand = (q.tip - q.wrist).unit();
    let arm = (q.elbow - q.wrist).unit();
    let trail_h = q.up_hand.cross(hand).unit() * q.side;
    let trail_a = arm.cross(q.up).unit() * q.side;
    let turn = |axis: V, trail: V, a: f32| (axis * a.cos() + trail * a.sin()).unit();
    let l = |a: f32, b: f32| a + (b - a) * o;
    let mut slots: Vec<Slot> = vec![];
    let jit = |k: usize, s: u32| {
        let f = Feather { seed: k as u32 * 77 + care.seed as u32 + 11 + (q.side > 0.0) as u32 * 5000, ..Default::default() };
        f.own(s) - 0.5
    };
    let ang_p = |i: f32| {
        let t = i / (np - 1) as f32;
        l(0.03 + 0.12 * t, 0.10 + 1.12 * t.powf(0.85))
    };
    let ang_s = |j: f32| {
        let t = j / (ns + nt) as f32;
        l(0.30 + 0.14 * t, 1.74 - 0.02 * t - 0.25 * smooth(0.6, 1.0, t))
    };
    let mut root_dir: Vec<(V, V, V, f32, f32)> = vec![];
    for i in 0..np {
        let t = i as f32 / (np - 1) as f32;
        let root = mix(q.tip, q.wrist, 0.10 + 0.86 * t);
        let a = ang_p(i as f32) + 0.012 * jit(i, 1);
        root_dir.push((root, turn(hand, trail_h, a), q.up_hand, pl.primaries[i], a.sin()));
    }
    for j in 0..ns + nt {
        let t = (j as f32 + 0.6) / (ns + nt) as f32;
        let len = if j < ns { pl.secondaries[j] } else { pl.tertials[j - ns] };
        let root = if t < 0.88 { mix(q.wrist, q.elbow, t / 0.88) } else { mix(q.elbow, q.shoulder, (t - 0.88) * 0.9) };
        let mut a = ang_s(j as f32) + 0.012 * jit(j + 40, 1);
        if j >= ns {
            a -= 0.02 * (j - ns) as f32 * (1.0 - o);
        }
        root_dir.push((root, turn(arm, trail_a, a), q.up, len, a.sin()));
    }
    let total = root_dir.len();
    for (k, d) in root_dir.iter().enumerate() {
        let (tract, index) = if k < np {
            (PRIMARY, k)
        } else if k < np + ns {
            (SECONDARY, k - np)
        } else {
            (TERTIAL, k - np - ns)
        };
        let wide = pl.slim
            * if tract == PRIMARY {
                0.80 + 0.25 * k as f32 / np as f32
            } else if tract == TERTIAL {
                1.12
            } else {
                1.05
            };
        slots.push(Slot {
            root: d.0,
            dir: d.1,
            up: d.2,
            len: d.3,
            half: wide * d.3.min(1.25 * pl.secondaries[ns / 2]),
            layer: k as f32,
            tract,
            index,
            u: k as f32 / total as f32,
            row: 0.0,
            c0: pl.arm * 1.2,
            sin: d.4,
            below: false,
        });
    }
    let at = |f: f32| {
        let f = f.clamp(0.0, (total - 1) as f32);
        let i = (f as usize).min(total - 2);
        let t = f - i as f32;
        let (a, b) = (&root_dir[i], &root_dir[i + 1]);
        (mix(a.0, b.0, t), mix(a.1, b.1, t).unit(), mix(a.2, b.2, t).unit(), a.3 + (b.3 - a.3) * t, a.4 + (b.4 - a.4) * t)
    };
    let sec = pl.secondaries.iter().sum::<f32>() / ns as f32;
    let mut row =
        |tract: u16, from: f32, to: f32, n: usize, len: f32, half: f32, back: f32, base: f32, rownum: f32, below: bool| {
            for i in 0..n {
                let u = (i as f32 + 0.5) / n as f32;
                let f =
                    from + (to - from) * (u + (0.5 * (rownum % 2.0) + 0.35 * jit(i + (rownum * 37.0) as usize, 6)) / n as f32);
                let (r, d, up, _, s) = at(f);
                let bone = if f < np as f32 - 0.5 { hand } else { arm };
                let lead = -(if f < np as f32 - 0.5 { trail_h } else { trail_a });
                let _ = bone;
                let r = r + lead * back * (1.0 + 0.10 * jit(i + (rownum * 53.0) as usize, 7));
                let taper = (1.0 - 0.25 * smooth(0.75, 1.0, u) * (tract != GREATER) as u32 as f32)
                    * if below { 1.0 - 0.45 * smooth(0.25, 0.0, u) } else { 1.0 };
                let sgn = if below { -1.0 } else { 1.0 };
                slots.push(Slot {
                    root: r,
                    dir: (d + lead * (-0.10 * rownum.min(3.0) + 0.10 * jit(i + (rownum * 71.0) as usize, 8))).unit(),
                    up,
                    len: len
                        * taper
                        * (1.0 + if below { 0.30 } else { 0.12 } * jit(i + (rownum * 90.0) as usize + tract as usize * 1000, 3)),
                    half: half * taper,
                    layer: sgn * (base + i as f32 / n as f32 * 2.0),
                    tract,
                    index: i,
                    u,
                    row: rownum,
                    c0: pl.arm * 1.2 - back,
                    sin: s.abs().max(0.3),
                    below,
                });
            }
        };
    let (a0, a1) = (np as f32 - 0.6, total as f32 - 0.6);
    let g = pl.cover * sec;
    let hb = sec * pl.slim;
    row(
        PRIMARY_COVERT,
        0.2,
        np as f32 - 1.0,
        np - 1,
        pl.primaries[np / 2] * 0.36 * 0.9,
        hb * 0.62,
        pl.arm * 0.15,
        total as f32 + 1.0,
        0.0,
        false,
    );
    row(GREATER, a0, a1, ns + nt - 1, g, hb * 1.0, pl.arm * 0.15, total as f32 + 3.0, 0.0, false);
    row(
        MEDIAN,
        a0 - 0.6,
        a1,
        ((ns + nt) as f32 * 1.1) as usize,
        g * 0.62,
        hb * 0.95,
        pl.arm * 0.55,
        total as f32 + 6.0,
        1.0,
        false,
    );
    let front = pl.arm * 0.9 + 0.10 * pl.ulna * (0.4 + 0.6 * o);
    for r in 0..pl.rows {
        let t = (r as f32 + 1.0) / pl.rows as f32;
        let k = 1.0 - 0.55 * t;
        row(
            LESSER,
            a0 - 0.3 - (1.2 + 1.2 * t) * (o - 0.05).max(0.0),
            a1,
            ((ns + nt) as f32 * (1.2 + 0.7 * t)) as usize,
            g * 0.44 * k,
            hb * 0.80 * k,
            pl.arm * 0.6 + front * t,
            total as f32 + 8.0 + 2.0 * r as f32,
            2.0 + r as f32,
            false,
        );
    }
    if !care.shut {
        for r in 0..3 {
            let t = r as f32 / 2.0;
            row(
                LESSER,
                0.6 + 0.5 * t,
                a0 - 0.5,
                np + 2 * r,
                pl.primaries[np / 2] * (0.15 - 0.05 * t),
                hb * (0.40 - 0.1 * t),
                pl.arm * (0.35 + 0.45 * t),
                total as f32 * o + 1.0 + (4.0 + 2.0 * r as f32) * (0.3 + 0.7 * o),
                2.0 + r as f32,
                false,
            );
        }
    }
    if !care.shut {
        for r in 0..4 {
            let t = r as f32 / 3.0;
            let k = 1.0 - 0.45 * t;
            row(
                UNDER,
                a0 - 0.6,
                a1,
                ns + nt + 3 * r,
                g * (0.66 - 0.05 * t) * k,
                hb * 0.80 * k,
                pl.arm * 0.2 + (front + pl.arm * 0.3) * t,
                3.0 + 2.0 * r as f32,
                r as f32,
                true,
            );
            row(
                UNDER,
                0.3,
                a0,
                np + r,
                pl.primaries[np / 2] * 0.30 * k,
                hb * 0.6 * k,
                pl.arm * (0.1 + 0.6 * t),
                3.0 + 2.0 * r as f32,
                r as f32,
                true,
            );
        }
    }
    if !care.shut {
        for i in 0..3 {
            let t = i as f32 / 2.0;
            let root = mix(q.wrist, q.tip, 0.10 + 0.08 * t) - trail_h * (pl.arm * 0.9);
            let a = l(0.05 + 0.03 * t, 0.16 + 0.12 * t);
            slots.push(Slot {
                root,
                dir: turn(hand, trail_h, a),
                up: q.up_hand,
                len: pl.hand * (0.75 - 0.18 * t),
                half: hb * 0.42,
                layer: total as f32 * (0.4 + 0.6 * o) + 4.0 * o + i as f32,
                tract: ALULA,
                index: i,
                u: t,
                row: 0.0,
                c0: 0.0,
                sin: 0.3,
                below: false,
            });
        }
    }
    let chord = sec + pl.arm * 1.2;
    let parts = par(slots.len(), |k| {
        let s = &slots[k];
        let seed =
            (care.seed as u32).wrapping_mul(31) + k as u32 * 7 + (s.tract as u32) * 1013 + if q.side > 0.0 { 9 } else { 0 };
        let mut f = Feather {
            tract: s.tract,
            index: s.index as u16,
            side: q.side,
            seed,
            at: V(s.u, s.row, 0.0),
            head: V::all(9.0),
            len: s.len,
            half: s.half,
            wet: care.wet,
            wear: care.wear,
        };
        let remex = matches!(s.tract, PRIMARY | SECONDARY | TERTIAL);
        let mut grown = 1.0;
        if let Some((i, g)) = care.moult {
            if s.tract == PRIMARY && s.index == np - 1 - i {
                grown = g;
                f.len *= 0.25 + 0.75 * g;
            }
        }
        let across = s.dir.cross(s.up).unit() * -1.0;
        let lead = across * -q.side;
        let na = if remex { 9 } else { 7 };
        let long = f.len;
        let mut sh = Sheet { p: Vec::with_capacity(na * NY), n: vec![], na };
        let arch = (0.06 * chord) * (0.25 + 0.75 * o);
        let sweep = if s.tract == PRIMARY { 0.05 } else { 0.03 } * (1.0 + 0.0 * o);
        for i in 0..na {
            let a = LONG * i as f32 / (na - 1) as f32;
            for j in 0..NY {
                let y = j as f32 / (NY - 1) as f32 * 2.0 - 1.0;
                let yl = -y * q.side;
                let flat = s.root + s.dir * (a * long) - lead * (sweep * long * a * a) + across * (y * s.half);
                let c = s.c0 + a * long * s.sin.abs() - yl * s.half * 0.5;
                let t = sat(c / chord);
                let mut h = arch * 4.0 * t * (1.0 - t);
                let thick = pl.arm * (0.16 + 0.46 * o) * {
                    let x = (c / (pl.arm * 2.2)).max(0.0);
                    if x < 1.0 {
                        (x * (2.0 - x)).sqrt()
                    } else {
                        (1.0 - (x - 1.0) / 3.0).max(0.0).powf(1.5)
                    }
                };
                if s.below {
                    h -= thick
                } else if !remex {
                    h += thick
                }
                h += s.layer * care.gap;
                if !remex {
                    h += (0.25 * a * a + 0.12) * care.gap * 6.0 * if s.below { -0.6 } else { 1.0 }
                }
                if s.tract == PRIMARY || s.tract == SECONDARY {
                    let k = if s.tract == PRIMARY { 1.0 } else { 0.45 };
                    h += q.bend * k * long * a * a;
                    h -= q.twist * k * a * yl * s.half;
                    h -= q.slats * k * yl * s.half * smooth(0.05, 0.5, a);
                }
                let camber = if remex { 0.06 } else { 0.20 };
                h -= camber * y * y * s.half * if s.below { -1.0 } else { 1.0 } * (0.45 + 0.55 * o);
                if !remex && !s.below {
                    h += 0.05 * a * a * a * long;
                }
                if o < 0.98 && matches!(s.tract, PRIMARY | SECONDARY) && a > 0.52 {
                    let g = |k: usize, j: usize| sh.p[k * NY + j];
                    let m = NY / 2;
                    let way = mix((g(i - 1, m) - g(i - 2, m)).unit(), s.dir, 0.30).unit();
                    let straight = g(i - 1, m) + way * (LONG * long / (na - 1) as f32) + (g(i - 1, j) - g(i - 1, m));
                    let k = 1.0 - smooth(0.6, 0.98, o);
                    sh.p.push(mix(drape(flat, s.up, h, a), drape(straight, s.up, h, -a), k));
                } else {
                    sh.p.push(drape(flat, s.up, h, a));
                }
            }
        }
        for i in 0..na {
            for j in 0..NY {
                let g = |i: usize, j: usize| sh.p[i * NY + j];
                let du = g((i + 1).min(na - 1), j) - g(i.max(1) - 1, j);
                let dv = g(i, (j + 1).min(NY - 1)) - g(i, j.max(1) - 1);
                let n = du.cross(dv).unit();
                sh.n.push(if n.dot(n) > 0.5 { n } else { s.up });
            }
        }
        let mut out = Plume::default();
        let step = pl.barb * care.coarse * if remex { 1.0 } else { 1.0 };
        let left_leads = q.side < 0.0;
        let (lo, hi) = if s.tract == PRIMARY {
            let k = s.index as f32 / np as f32;
            (pl.lead + (0.62 - pl.lead) * k, 1.0)
        } else if s.tract == SECONDARY {
            (0.62, 1.0)
        } else if s.tract == ALULA {
            (0.5, 1.0)
        } else {
            (0.95, 1.0)
        };
        let mk = Make {
            barbs: (long / step * if remex { 1.0 } else { 1.35 }).clamp(6.0, 1500.0),
            pts: if remex { 6 } else { 5 },
            outer: if left_leads { lo } else { hi },
            inner: if left_leads { hi } else { lo },
            angle: if s.tract == PRIMARY { 0.52 } else { 0.66 },
            widest: if s.tract == PRIMARY { 0.62 } else { 0.68 },
            blunt: if s.tract == PRIMARY {
                0.10 + 0.55 * s.index as f32 / np as f32
            } else if remex {
                pl.blunt
            } else {
                pl.blunt * 0.9
            },
            down: if remex { 0.05 } else { 0.22 },
            zip: if remex { 0.985 - pl.fringe } else { 0.965 - 0.8 * pl.fringe - 0.05 * (s.tract == LESSER) as u32 as f32 },
            loose: 0.8,
            stray: 0.012 + 0.03 * pl.fringe,
            splits: if remex { 0.35 + 1.2 * care.wear } else { 0.4 + 0.8 * care.wear },
            shaft: (0.0045 * long.powf(1.0)).max(0.00006) * if remex { 1.0 } else { 0.8 },
            worn: care.wear,
            wet: care.wet,
            grown,
            bend: 0.28,
        };
        grow(f, &mk, &sh, &mut out);
        out
    });
    let mut out = Plume::default();
    for p in parts {
        out.join(p);
    }
    out
}
