use crate::{craters::*, grid::*, ice, math::*, terrain_noise::*, plates::*, record::*, solve::*};
use std::collections::BinaryHeap;

fn bell(x: f32) -> f32 {
    exp(-x * x)
}

#[derive(Clone, Copy)]
pub struct Block {
    pub d: D3,
    pub t: f64,
    pub long: f32,
    pub wide: f32,
    pub high: f32,
    pub id: u32,
}
pub struct Struct {
    pub rc: Rec,
    pub lid: Lid,
    pub n: usize,
    pub dir: Vec<V>,
    pub float: Vec<f32>,
    pub thick: Vec<f32>,
    pub trench: Vec<f32>,
    pub off: Vec<f32>,
    pub speed: Vec<f32>,
    pub rift: Vec<f32>,
    rift_side: Vec<f32>,
    pub open: Vec<f32>,
    pub strain: Vec<f32>,
    pub built: Vec<f32>,
    pub fold: Vec<f32>,
    pub cover: Vec<f32>,
    pub bared: Vec<f32>,
    pub floor: Vec<f32>,
    pub vents: Vec<Vent>,
    pub blocks: Vec<Block>,
    pub cracks: Vec<ice::Crack>,
    pub fresh: Vec<f32>,
    pub sea: f32,
}
pub fn swell(d: V, km: f64, s: u32) -> f32 {
    swell_channels(d, km, [s])[0]
}
fn swell_channels<const N: usize>(d: V, km: f64, seeds: [u32; N]) -> [f32; N] {
    let p = d3(d);
    let f = 6371.0 / km;
    noise_channels([p[0] * f + 0.7, p[1] * f + 1.3, p[2] * f + 0.2], seeds)
}

mod arcs;
mod blocks;
mod relief;

fn clamp1(x: f32) -> f32 {
    x.clamp(-1.0, 1.0)
}
pub fn cell_of(n: usize, d: V) -> usize {
    let (f, u, v) = place(d);
    let q = |t: f32| ((t * n as f32) as usize).min(n - 1);
    f * n * n + q(v) * n + q(u)
}

pub fn runoff(rc: &Rec, d: V) -> f32 {
    let r = rc.rain_at(d);
    (r * r / (r + 0.7)).max(0.012 * rc.rain)
}
#[derive(Clone, Default)]
pub struct Worn {
    pub h: Vec<f32>,
    pub form: Vec<f32>,
    pub a: Vec<f32>,
    pub lake: Vec<f32>,
    pub silt: Vec<f32>,
    pub ice: Vec<f32>,
    pub rec: Vec<u32>,
    pub laid: Laid,
    pub book: [f64; 3],
}

pub struct Globe {
    pub s: Struct,
    pub n: usize,
    pub net: Net,
    pub dir: Vec<V>,
    pub w: Worn,
    pub secs: Vec<(String, f32)>,
}
impl Globe {
    pub fn new(rc: &Rec, n: usize) -> Globe {
        let mut t = Clock::now();
        let mut secs = vec![];
        let mut lap = |s: &str| {
            secs.push((s.to_string(), t.secs()));
            t = Clock::now()
        };
        let mut s = Struct::new(rc, 512.min(n));
        lap("plates and crust");
        if rc.sea > 0.0 {
            let mut v: Vec<f32> = (0..s.dir.len()).step_by(7).map(|i| s.base(s.dir[i], 2e4)).collect();
            v.sort_by(|a, b| a.total_cmp(b));
            s.sea = -v[((v.len() as f32 * rc.sea) as usize).min(v.len() - 1)]
        }
        lap("sea level");
        let mut h: Option<(usize, Vec<f32>, Vec<f32>)> = None;
        let mut last = None;
        let plan: Vec<(usize, usize)> =
            if rc.rain > 0.0 { vec![(n / 4, 26), (n / 2, 12), (n, 7)] } else { vec![(n, 0)] };
        for (k, steps) in plan {
            let dir = dirs(k);
            let nt = net(k, rc.radius, &dir);
            let dx = (rc.radius * 1.5708 / k as f64) as f32;
            let laid = {
                let dd: Vec<D3> = dir.iter().map(|d| d3(*d)).collect();
                let df = |i: usize| dd[i];
                let find = |d: D3| (cell_of(k, f3(d)) as u32, true);
                let b =
                    Bed { net: &nt, dir: &df, dx, mid: [0.0, 0.0, 1.0], cap: 9.0, find: &find, quick: None };
                lay(&s, &b)
            };
            lap(&format!("forms {k}"));
            let form: Vec<f32> = laid.h.iter().zip(&laid.young).map(|(a, b)| a - b).collect();
            let mut hh = form.clone();
            if let Some((m, a, f)) = &h {
                let p = P(hh.as_mut_ptr());
                par(6 * k, |r| {
                    for i in r * k..(r + 1) * k {
                        p.slice(i, 1)[0] += cubic(a, *m, dir[i]) - cubic(f, *m, dir[i])
                    }
                })
            }
            let mut w = if steps > 0 {
                wear_globe(&s, &nt, &dir, hh, form, laid, steps, k == n)
            } else {
                Worn {
                    h: hh,
                    form,
                    a: vec![0.0; nt.n],
                    lake: vec![0.0; nt.n],
                    silt: vec![0.0; nt.n],
                    ice: vec![0.0; nt.n],
                    rec: vec![],
                    laid,
                    book: [0.0; 3],
                }
            };
            lap(&format!("wear {k}"));
            if rc.sea > 0.0 {
                let mut v: Vec<(f32, f32)> = w.h.iter().zip(&nt.area).map(|(h, a)| (*h, *a)).collect();
                v.sort_by(|a, b| a.0.total_cmp(&b.0));
                let all: f64 = v.iter().map(|x| x.1 as f64).sum();
                let mut c = 0f64;
                let mut z = 0.0;
                for x in &v {
                    c += x.1 as f64;
                    if c >= all * rc.sea as f64 {
                        z = x.0;
                        break;
                    }
                }
                s.sea -= z;
                for h in w.h.iter_mut().chain(w.form.iter_mut()) {
                    *h -= z
                }
                if k == n {
                    let f = Fields {
                        h: std::mem::take(&mut w.h),
                        u: vec![0.0; nt.n],
                        k: vec![],
                        run: dir.iter().map(|d| runoff(rc, *d)).collect(),
                        limit: vec![],
                        head: vec![],
                        fix: vec![],
                        inflow: vec![],
                    };
                    let f = Fields { fix: f.h.iter().map(|h| (*h <= 0.0) as u8).collect(), ..f };
                    let mut sv = Solver::new(nt.n, 0.0);
                    sv.route(&nt, &f, 99);
                    sv.gather(&nt, &f);
                    w.a = sv.a.iter().map(|x| x.max(1.0).log2()).collect();
                    w.lake = (0..nt.n)
                        .map(|i| if f.fix[i] == 0 { (sv.fill[i] - f.h[i] - 0.5).max(0.0) } else { 0.0 })
                        .collect();
                    w.rec = sv.rec;
                    w.h = f.h;
                }
            }
            h = Some((k, w.h.clone(), w.form.clone()));
            last = Some((nt, dir, w));
        }
        let (net, dir, w) = last.expect("both erosion plans include the final grid");
        Globe { s, n, net, dir, w, secs }
    }
    pub fn dx(&self) -> f32 {
        (self.s.rc.radius * 1.5708 / self.n as f64) as f32
    }
}
/// source: ESTIMATE, ksn 100-500 active belts, <20 cratons
pub fn uplift(s: &Struct, d: V) -> f32 {
    let at = Spot::at(s.n, d);
    uplift_at(at.of(&s.strain), at.of(&s.built), at.of(&s.fold), at.of(&s.rift), at.of(&s.open))
}
pub fn uplift_at(strain: f32, built: f32, fold: f32, rift: f32, open: f32) -> f32 {
    let live = exp(-built.max(0.0) / 60.0);
    let sh = open * 5.0 * bell((rift - 4.0e4) / 2.5e4);
    2.2 + (strain.min(30.0) * 5.2 * live + strain.min(30.0) * 0.8) * smooth(6e4, -1.2e5, fold) + sh
}

impl Struct {
    /// source: ESTIMATE, Colorado plateau uplift 1.5-2 km
    pub fn lift(&self, d: V) -> f32 {
        if self.lid.plates == 1 || self.rc.rain <= 0.0 {
            return 0.0;
        }
        let a = swell(d, 2100.0, self.rc.seed + 370) + 0.25 * swell(d, 600.0, self.rc.seed + 371);
        1900.0
            * smooth(0.42, 0.85, a)
            * smooth(28.0, 34.0, self.rd(&self.thick, d))
            * smooth(-0.5e5, 3.0e5, self.rd(&self.fold, d))
    }
}

mod network;
pub(crate) use network::{dirs_steps, net_steps, nearest_steps};
pub use network::cubic;
pub use network::Spot;
pub use network::dirs;
pub use network::nearest;
pub use network::net;
mod strata;
pub use strata::lay;
pub use strata::Bed;
pub use strata::Laid;
mod erosion;
use erosion::wear_globe;

mod sampling;
mod sea_level;
pub(crate) use sea_level::shoreline;
