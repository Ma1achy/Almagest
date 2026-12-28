use crate::{kinds::*, life::Cover, almagest_math::*, pattern::gather, place::*, rule::*, shape::*};
pub type Top = [(u16, f32); 3];
#[derive(Clone)]
pub struct Cell {
    pub p: Place,
    pub cov: Cover,
    pub top: [Top; 9],
    pub floor: f32,
    pub under: [f32; 3],
    pub coat: f32,
    pub bloom: f32,
    pub sit: f32,
    pub fungi: f32,
    pub best: [f32; 9],
}
pub struct Field {
    pub shape: Shape,
    pub cells: Vec<Cell>,
    pub back: Vec<Back>,
    pub lift: Vec<f32>,
    pub level: Vec<f32>,
}
pub type Fill<'a> = dyn Fn(&mut Spot, f64, f64, f32) + Sync + 'a;
pub fn tops(m: &Mix) -> [Top; 9] {
    let ks = all();
    let mut t = [[(u16::MAX, 0f32); 3]; 9];
    for i in 0..ks.len() {
        let s = m.share[i];
        if s <= 0.0 {
            continue;
        }
        let q = &mut t[ks[i].layer as usize];
        if s > q[2].1 {
            q[2] = (i as u16, s);
            if q[2].1 > q[1].1 {
                q.swap(1, 2)
            }
            if q[1].1 > q[0].1 {
                q.swap(0, 1)
            }
        }
    }
    t
}
impl Field {
    pub fn spot(shape: &Shape, fill: &Fill, x: f64, y: f64, fp: f32) -> Spot {
        let mut s = Spot::read(shape, x, y);
        fill(&mut s, x, y, fp);
        s
    }
    pub fn solve(
        site: &Site,
        shape: Shape,
        fill: &Fill,
        seed: u32,
        crowns: Option<&Map>,
        outer: Option<&Field>,
        passes: usize,
    ) -> Field {
        let n = shape.h.n;
        let dx = shape.h.dx;
        let nn = n * n;
        let mut back = vec![Back::default(); nn];
        if let Some(c) = crowns {
            for k in 0..nn {
                let (x, y) = shape.h.xy(k);
                let w = c.at(x, y);
                back[k].wood = w;
                back[k].shade = w
            }
        }
        let mut cells: Vec<Cell> = vec![];
        let mut lift: [Vec<f32>; 3] = [vec![1.0; nn], vec![1.0; nn], vec![1.0; nn]];
        let mut hum = vec![0f32; nn];
        let ks = all();
        for pass in 0..passes.max(1) {
            let last = pass + 1 == passes.max(1);
            let only = (!last).then_some(Layer::Tree);
            let mut out = Vec::with_capacity(nn);
            for j in 0..n {
                for i in 0..n {
                    let k = j * n + i;
                    let (x, y) = shape.h.xy(k);
                    let mut s = Self::spot(&shape, fill, x, y, dx);
                    if hum[k] != 0.0 {
                        s.fill = (s.fill + hum[k]).clamp(-1.0, 1.0);
                    }
                    let (mut p, v) = place(site, &s, &back[k]);
                    if hum[k] != 0.0 {
                        p.f = if hum[k] > 0.0 { p.f - 3.4 * hum[k] } else { p.f.max(9.6 + 2.2 * -hum[k]) };
                        p.pond = p.pond.max(-hum[k] * 0.45)
                    }
                    let mut m = compete(site, &p, &v, 1.0, &|z| clump(z, x, y, seed, dx), only);
                    if let Some(f) = outer {
                        let own = |r: f32| smooth(r * 0.28, r * 0.10, dx);
                        let (wt, ws) = (own(3.0), own(1.2));
                        if wt > 0.0 || ws > 0.0 {
                            let o = f.near(x, y);
                            let v = &mut m.cov;
                            let (t0, s0, h0, m0) = (v.tree, v.shrub, v.herb, v.moss);
                            let open = (1.0 - t0).max(1e-3);
                            let (sc, hc, mc) = (s0 / open, h0 / (open - s0).max(1e-3), m0 / (open - s0 - h0).max(1e-3));
                            v.tree = mix(t0, o.cov.tree, wt);
                            let sc = mix(sc, o.cov.shrub / (1.0 - o.cov.tree).max(1e-3), ws).min(1.0);
                            v.shrub = (1.0 - v.tree) * sc;
                            v.herb = (1.0 - v.tree - v.shrub) * hc.min(1.0);
                            v.moss = (1.0 - v.tree - v.shrub - v.herb).max(0.0) * mc.min(1.0);
                            let g0 = v.rock + v.sand + v.bare + v.salt;
                            let g1 = (1.0 - v.tree - v.shrub - v.herb - v.moss).max(0.0);
                            if g0 > 1e-5 {
                                let q = g1 / g0;
                                v.rock *= q;
                                v.sand *= q;
                                v.bare *= q;
                                v.salt *= q
                            } else {
                                v.rock = g1 * p.rock;
                                v.bare = g1 * (1.0 - p.rock)
                            }
                        }
                    }
                    let mut c = Cell {
                        p,
                        cov: m.cov,
                        top: tops(&m),
                        floor: m.floor,
                        under: m.under,
                        coat: m.coat,
                        bloom: m.bloom,
                        sit: m.sit,
                        fungi: m.fungi,
                        best: m.best,
                    };
                    let room = [1.0, 1.0 - c.cov.tree];
                    let t = (c.cov.tree * lift[0][k]).min(0.98);
                    let sh = (c.cov.shrub * lift[1][k]).min(1.0 - t);
                    let he = (c.cov.herb * lift[2][k]).min(1.0 - t - sh);
                    let mo = c.cov.moss.min((1.0 - t - sh - he).max(0.0));
                    let was = c.cov.tree + c.cov.shrub + c.cov.herb + c.cov.moss;
                    let now = t + sh + he + mo;
                    let d = was - now;
                    c.cov.tree = t;
                    c.cov.shrub = sh;
                    c.cov.herb = he;
                    c.cov.moss = mo;
                    let g = c.cov.rock + c.cov.sand + c.cov.bare + c.cov.salt;
                    if g + d > 0.0 {
                        if g > 1e-5 {
                            let f = ((g + d) / g).max(0.0);
                            c.cov.rock *= f;
                            c.cov.sand *= f;
                            c.cov.bare *= f;
                            c.cov.salt *= f
                        } else {
                            c.cov.bare = (g + d).max(0.0)
                        }
                    }
                    let _ = room;
                    out.push(c)
                }
            }
            cells = out;
            if last {
                break;
            }
            let get = |f: &dyn Fn(&Cell) -> f32| shape.h.like(cells.iter().map(f).collect());
            let tree = get(&|c| c.cov.tree);
            let need = get(&|c| {
                c.top[0]
                    .iter()
                    .filter(|t| t.1 > 0.0)
                    .map(|t| {
                        if ks[t.0 as usize].r.b < 5.2 && ks[t.0 as usize].l.b != 0.0 && ks[t.0 as usize].cold < -8.0 {
                            t.1
                        } else {
                            0.0
                        }
                    })
                    .sum()
            });
            let any = get(&|c| (c.cov.tree + 0.9 * c.cov.shrub + 0.25 * c.cov.herb).min(1.0));
            let soft = get(&|c| c.cov.moss + 0.3 * c.cov.herb);
            if pass == 0 {
                let dry: Vec<f32> = cells
                    .iter()
                    .map(|c| {
                        let a = c.p.arid * 1.2;
                        (smooth(0.12, 0.45, a)
                            * smooth(1.35, 0.8, a)
                            * smooth(0.02, 0.10, c.cov.shrub + c.cov.herb)
                            * smooth(0.35, 0.05, c.p.slope))
                        .min(1.0)
                            * 0.8
                    })
                    .collect();
                let push = 5.0;
                let harsh: Vec<f32> = cells
                    .iter()
                    .map(|c| {
                        smooth(9.4, 7.0, c.p.season)
                            * smooth(0.35, 0.75, c.p.wind)
                            * smooth(4.0, 6.0, c.p.snow)
                            * smooth(0.02, 0.10, c.cov.tree)
                            * 0.95
                    })
                    .collect();
                let bog: Vec<f32> = cells
                    .iter()
                    .enumerate()
                    .map(|(k, c)| {
                        if c.p.f < 8.4 || c.p.r > 4.0 {
                            0.0
                        } else {
                            smooth(8.4, 9.6, c.p.f)
                                * smooth(0.035, 0.008, shape.fall.v[k])
                                * smooth(3.8, 2.4, c.p.r)
                                * smooth(0.6, 0.2, c.p.pond)
                        }
                    })
                    .collect();
                let ratio = |m: &Map, a: &[f32], s: f32, l: f32, sd: u32, dr: bool| -> Vec<f32> {
                    let g = gather(m, a, s, l, if dr { Some((&shape.gx, &shape.gy, push)) } else { None }, seed + sd);
                    g.v.iter().zip(&m.v).map(|(x, y)| if *y > 1e-4 { (x / y).min(40.0) } else { 1.0 }).collect()
                };
                lift = [
                    ratio(&tree, &harsh, 5.0, 19.0, 900, false),
                    ratio(&get(&|c| c.cov.shrub), &dry, 1.9, 7.5, 901, true),
                    ratio(&get(&|c| c.cov.herb), &dry, 1.9, 7.5, 901, true),
                ];
                if bog.iter().any(|x| *x > 0.05) {
                    let half = shape.h.like(vec![0.58; nn]);
                    let g = gather(&half, &bog, 0.7, 3.4, Some((&shape.gx, &shape.gy, 0.0)), seed + 903);
                    for k in 0..nn {
                        hum[k] = bog[k] * (2.0 * g.v[k] - 1.0).clamp(-1.0, 1.0)
                    }
                }
            }
            let near = tree.blur(3.0f32.max(dx));
            let round = tree.blur(9.0f32.max(dx));
            let nl = need.blur(6.0f32.max(dx));
            let nu = any.blur(2.2f32.max(dx));
            for k in 0..nn {
                let t = if let Some(c) = crowns {
                    let (x, y) = shape.h.xy(k);
                    c.at(x, y)
                } else {
                    near.v[k]
                };
                back[k] = Back { shade: t, wood: round.v[k].max(t * 0.7), needle: nl.v[k], nurse: nu.v[k], sponge: soft.v[k] }
            }
        }
        let (mut raise, mut level) = (vec![], vec![]);
        if hum.iter().any(|h| h.abs() > 0.02) {
            let mean = shape.h.blur(5.0f32.max(dx));
            let b = shape.h.like(hum.clone()).blur(0.16f32.max(dx * 0.8));
            raise = (0..nn)
                .map(|k| {
                    let h = b.v[k];
                    (mean.v[k] - shape.h.v[k]) * h.abs().min(1.0) + if h > 0.0 { 0.24 * h.powf(0.6) } else { 0.42 * h }
                })
                .collect();
            level = (0..nn).map(|k| if hum[k] < 0.35 && hum[k] != 0.0 { mean.v[k] - 0.07 } else { f32::NAN }).collect()
        }
        Field { shape, cells, back, lift: raise, level }
    }
    pub fn near(&self, x: f64, y: f64) -> &Cell {
        let h = &self.shape.h;
        let q = |t: f64| ((t / h.dx as f64) as isize).clamp(0, h.n as isize - 1) as usize;
        &self.cells[q(y - h.y0) * h.n + q(x - h.x0)]
    }
    pub fn mean(&self, f: impl Fn(&Cell) -> f32) -> f32 {
        self.cells.iter().map(|c| f(c) as f64).sum::<f64>() as f32 / self.cells.len() as f32
    }
}
