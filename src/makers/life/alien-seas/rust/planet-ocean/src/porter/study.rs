use super::{body::*, law, skin::*};
use crate::{
    alien::{grow::*, life::*, mesh::*, world::*},
    core::*,
    isle::views::{self, View},
};
use planet_water::noise::{hash, Rand};
pub fn quiet() -> View {
    let mut v = views::view("close-root");
    v.isles = vec![];
    v.world = "all-sea";
    v.torch = 0.0;
    v.fauna = 0;
    v.flyers = 0;
    v.near = 16.0;
    v
}
#[allow(clippy::too_many_arguments)]
pub fn load(
    l: &mut Life,
    b: &crate::dive::light::Bands,
    at: V3,
    size: f32,
    ks: &[Porter],
    n: usize,
    scale: f32,
    e: f32,
    flux: f32,
    t: f32,
    seed: u32,
) -> f32 {
    let rk = rocks(l, b);
    let block = |e: f32| {
        let mut m = stone(if seed % 3 == 0 { rk.fresh } else { rk.rust }, e, 1.0, &mut Rand(seed as u64));
        for p in m.p.iter_mut() {
            p[2] *= 0.8;
        }
        m.again();
        m.done()
    };
    let m = block(0.005);
    let vol: f32 =
        m.f.iter()
            .map(|f| {
                let [a, b, c] = f.map(|i| m.p[i as usize]);
                dot(a, cross(b, c)) / 6.0
            })
            .sum::<f32>()
            .abs();
    let w = world("all-sea");
    let need = vol * size.powi(3) * (3250.0 - w.density()) / w.density();
    let crew = ks.len() > 1;
    let mut st = seats(&m, n, seed, &|_, no, g| {
        if crew && (-0.74..0.22).contains(&no[2]) {
            0.0
        } else {
            (0.55 + 0.6 * g) * scale / size
        }
    });
    if !crew {
        let z = if ks[0].press { -1.0 } else { 1.0 };
        if let Some((p, _)) = skin_at(&m, unit([-0.35, 0.0, z])) {
            st.retain(|s| {
                let d = add(s.0, p, -1.0);
                dot(d, d).sqrt() > 2.6 * scale / size
            });
            st.push((p, unit([-0.15, 0.0, z]), scale / size, seed ^ 0x99));
        }
    }
    if !crew {
        let turf = flesh(b, &[Dye(500.0, 60.0, 2.6), Dye(430.0, 50.0, 2.0)], 0.10, 0.3);
        let rose = flesh(b, &[Dye(530.0, 45.0, 2.2)], 0.10, 0.4);
        let pale = flesh(b, &[Dye(430.0, 60.0, 0.6)], 0.08, 0.4);
        let (a, c) = (
            l.hide(Hide { size: 0.004, much: 0.4, soft: 0.4, ..Hide::new(turf, pale) }),
            l.hide(Hide {
                size: 0.004,
                much: 0.45,
                grain: 0.0016,
                deep: 0.3,
                soft: 0.5,
                ..Hide::new(rose, pale)
            }),
        );
        let pr = crate::alien::grow::Parts { stem: c, blade: c, bulb: c, tip: c };
        let (g, d): (Vec<u32>, Vec<u32>) = (
            (0..5u64)
                .map(|i| {
                    l.shape(crate::alien::grow::tuft(1.0, 16, 0.07, [0.3, 0.1, 0.0], a, 0.02, &mut Rand(i)))
                })
                .collect(),
            (0..5u64).map(|i| l.shape(crate::alien::grow::dome(1.0, 0.45, pr, 0.02, &mut Rand(i)))).collect(),
        );
        for (p, no, _, id) in seats(&m, 2600, seed ^ 0x71, &|p, _, g| {
            if planet_water::noise::grad3(p[0] * 2.4, p[1] * 2.4, p[2] * 2.4, 5) > 0.02 {
                0.006 + 0.012 * g
            } else {
                0.0
            }
        }) {
            let q = 0.09 * scale * (0.5 + 2.2 * pick(id, 2).powi(3));
            let w = add(at, p, size);
            let t = pick(id, 1) < 0.6;
            l.put(
                if t { g[id as usize % 5] } else { d[id as usize % 5] },
                Place::new(add(w, no, -0.05 * q), no, 6.0 * pick(id, 3), if t { 2.0 * q } else { q }),
                id,
            );
        }
    }
    let id = l.shape(block((e / size).max(0.004)));
    l.put(
        id,
        Place { x: [1.0, 0.0, 0.0], y: [0.0, 1.0, 0.0], z: [0.0, 0.0, 1.0], s: size, o: at },
        seed,
    )
    .tone = 1.0;
    let hs: Vec<[Skins; 2]> = ks.iter().map(|k| [0.05, 0.5].map(|a| hides(l, b, k, flux, a))).collect();
    let which = |no: V3, id: u32| {
        if !crew {
            0
        } else if no[2] < -0.35 {
            1
        } else if pick(id, 1) < 0.62 {
            0
        } else {
            2 % ks.len()
        }
    };
    let mut made: std::collections::HashMap<(usize, u32, bool, bool), (u32, Vec<(V3, f32)>, f32)> =
        Default::default();
    let mut have = 0.0;
    let mut round = 0;
    let mut tip: Vec<(V3, V3, bool)> =
        st.iter().map(|(p, no, _, _)| (add(at, *p, size), *no, true)).collect();
    while round == 0 || (crew && have < 1.02 * need && round < if scale < 0.6 { 2 } else { 26 }) {
        let left = need * 1.02 - have;
        let mut got = 0.0;
        for (q, (_, no, r, id0)) in st.iter().enumerate() {
            if !tip[q].2 || (crew && got > left) || (round > 1 && no[2] < -0.35) {
                continue;
            }
            let id = if round == 0 { *id0 } else { hash(round, 7, 7, *id0) };
            if round > 0
                && pick(id, 11) < 0.05 * smooth(0.0, 0.5, have / need.max(1e-3))
                && tip.iter().filter(|t| t.2).count() * 3 > st.len()
            {
                tip[q].2 = false;
                continue;
            }
            let j = which(*no, *id0);
            let press = if crew { no[2] < -0.35 } else { ks[j].press };
            let soft = !crew || round == 0 || pick(id, 12) < 0.4;
            let var = if crew { id % 17 } else { id };
            let sc = r * size / scale * if round > 0 { 0.72 + 0.5 * pick(id, 13) } else { 1.0 };
            let no0 = tip[q].1;
            let (mesh, lamps, gas) = made
                .entry((j, var, press, soft))
                .or_insert_with(|| {
                    let mut k = own(&ks[j], var + seed);
                    if !crew {
                        k = ks[j].clone();
                    }
                    k.press = press;
                    if !soft {
                        k.veils = 0;
                        k.threads = k.threads / 3;
                    }
                    let puff = 0.80 + 0.35 * pick(var, 14);
                    let up = if crew {
                        [0.0, 0.0, if press { -1.0 } else { 1.0 }]
                    } else {
                        Place::new(
                            [0.0; 3],
                            if press {
                                add(no0, [0.0, 0.0, -1.0], 0.5)
                            } else {
                                add(no0, [0.0, 0.0, 1.0], 0.75)
                            },
                            0.0,
                            1.0,
                        )
                        .back([0.0, 0.0, 1.0])
                    };
                    let (m, la) = porter(
                        &k,
                        puff,
                        t + 1.7 * var as f32,
                        up,
                        [0.20, 0.06, 0.0],
                        hs[j][(var % 3 == 2) as usize],
                        e,
                        &mut Rand(var as u64 * 77 + j as u64),
                    );
                    (l.shape(m), la, k.gas() * puff)
                })
                .clone();
            let (p, d, _) = tip[q];
            let axis =
                unit(if press { add(d, [0.0, 0.0, -1.0], 0.5) } else { add(d, [0.0, 0.0, 1.0], 0.75) });
            let turn = if !crew {
                0.0
            } else if press {
                std::f32::consts::TAU * pick(id, 15)
            } else {
                0.8 * (pick(id, 15) - 0.5)
            };
            let mut pl = Place::new(p, axis, 0.0, sc);
            if crew {
                let x =
                    unit(add([turn.cos(), turn.sin(), 0.0], axis, -dot([turn.cos(), turn.sin(), 0.0], axis)));
                pl.x = x;
                pl.y = cross(axis, x);
            }
            let i = l.put(mesh, pl, id);
            i.glow = 0.35 + 1.1 * pick(id, 16).powi(2);
            i.tone = 0.8 + 0.4 * pick(id, 17);
            let on = i.glow;
            for (a, ar) in &lamps {
                let c = photons(b, ks[j].light * ar * sc * sc * on, ks[j].shine, 60.0, flux);
                l.embers.push(Ember { p: pl.out(*a), i: c, r: 0.4 * ks[j].r * sc, seen: false });
            }
            got += gas * sc.powi(3);
            let k = &ks[j];
            let tall = sc
                * k.r
                * if press {
                    0.95 * k.long
                } else if j == 0 {
                    0.75 * (k.neck[0] + k.long)
                } else {
                    0.62 * k.long * k.tiers as f32
                };
            let a = std::f32::consts::TAU * pick(id, 18);
            let bend = 0.55 * pick(id, 19);
            tip[q].0 = add(p, axis, tall);
            tip[q].1 = unit(add([bend * a.cos(), bend * a.sin(), 0.0], axis, 1.0));
        }
        have += got;
        if got <= 0.0 {
            break;
        }
        round += 1;
    }
    if std::env::var("LOG").is_ok() {
        eprintln!(
            "  stone {size}: {} seats, {} up, {round} rounds, {:.2} lifted",
            st.len(),
            st.iter().filter(|s| s.1[2] > -0.35).count(),
            have / need
        );
    }
    have / need
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn detail_changes_nothing_that_happens() {
        let b = crate::dive::light::Bands::new("visible", 5100.0);
        let ks: Vec<Porter> =
            ["sheaf porter", "apron porter", "stair porter"].iter().map(|n| kind(n)).collect();
        let f = |e: f32| {
            let mut l = Life::default();
            let q = load(&mut l, &b, [0.0; 3], 1.2, &ks, 120, 0.65, e, 500.0, 1.0, 35);
            (q, l.inst.iter().map(|i| (i.m.o, i.id)).collect::<Vec<_>>())
        };
        let (a, c) = (f(0.02), f(0.2));
        assert!(a.0 > 1.0, "it can lift: {}", a.0);
        assert_eq!(a.0.to_bits(), c.0.to_bits());
        assert_eq!(a.1.len(), c.1.len());
        assert!(a.1.iter().zip(&c.1).all(|(x, y)| x == y));
    }
}
