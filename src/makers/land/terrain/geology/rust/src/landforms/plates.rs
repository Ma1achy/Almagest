//! source: Cortial et al. 2019 (search; own implementation)
use crate::{grid::*, math::*, terrain_noise::*, record::*};
pub type D3 = [f64; 3];
pub type Mat = [D3; 3];
pub fn d3(v: V) -> D3 {
    [v[0] as f64, v[1] as f64, v[2] as f64]
}
pub fn f3(v: D3) -> V {
    [v[0] as f32, v[1] as f32, v[2] as f32]
}
pub fn ddot(a: D3, b: D3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
pub fn dcross(a: D3, b: D3) -> D3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
pub fn dunit(a: D3) -> D3 {
    let l = ddot(a, a).sqrt().max(1e-300);
    [a[0] / l, a[1] / l, a[2] / l]
}
pub fn turn(m: &Mat, v: D3) -> D3 {
    [ddot(m[0], v), ddot(m[1], v), ddot(m[2], v)]
}
pub fn back(m: &Mat, v: D3) -> D3 {
    [
        m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
        m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
        m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
    ]
}
fn mul(a: &Mat, b: &Mat) -> Mat {
    let mut o = [[0.0; 3]; 3];
    for i in 0..3 {
        for j in 0..3 {
            for k in 0..3 {
                o[i][j] += a[i][k] * b[k][j]
            }
        }
    }
    o
}
pub fn spin(w: D3) -> Mat {
    let t = ddot(w, w).sqrt();
    if t < 1e-14 {
        return [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    }
    let k = [w[0] / t, w[1] / t, w[2] / t];
    let (c, s) = (cos(t), sin(t));
    let u = 1.0 - c;
    [
        [c + k[0] * k[0] * u, k[0] * k[1] * u - k[2] * s, k[0] * k[2] * u + k[1] * s],
        [k[1] * k[0] * u + k[2] * s, c + k[1] * k[1] * u, k[1] * k[2] * u - k[0] * s],
        [k[2] * k[0] * u - k[1] * s, k[2] * k[1] * u + k[0] * s, c + k[2] * k[2] * u],
    ]
}
pub struct Rng(pub u32);
impl Rng {
    pub fn u(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(1);
        (hash(self.0 as i32, 77, 5, 0x51ed) >> 8) as f32 / 16777216.0
    }
    pub fn n(&mut self) -> f32 {
        let s: f32 = (0..6).map(|_| self.u()).sum();
        (s - 3.0) * 1.414
    }
    pub fn dir(&mut self) -> D3 {
        loop {
            let v = [self.u() as f64 * 2.0 - 1.0, self.u() as f64 * 2.0 - 1.0, self.u() as f64 * 2.0 - 1.0];
            let l = ddot(v, v);
            if l < 1.0 && l > 0.01 {
                return dunit(v);
            }
        }
    }
}

#[derive(Clone, Copy, Default)]
pub struct Cell {
    pub on: bool,
    pub thick: f32,
    pub born: f32,
    pub mate: u16,
    pub built: f32,
    pub strain: f32,
    pub torn: f32,
    pub arc: f32,
}
pub struct Plate {
    pub w: D3,
    pub r: Mat,
    pub c: Vec<Cell>,
    on: Vec<u32>,
    /// The thickness of every cell it holds, and below nought elsewhere.
    top: Vec<f32>,
}
const NONE: f32 = -1.0;
impl Plate {
    fn new(w: D3, r: Mat, c: Vec<Cell>) -> Plate {
        let on = (0..c.len() as u32).filter(|&k| c[k as usize].on).collect();
        let top = c.iter().map(|c| if c.on { c.thick } else { NONE }).collect();
        Plate { w, r, c, on, top }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Vent {
    pub d: D3,
    pub age: f32,
    pub vol: f32,
    pub kind: u8,
}
pub struct Crust {
    pub n: usize,
    pub g: Grid,
    pub owner: Vec<u16>,
    pub cell: Vec<Cell>,
    pub plates: Vec<Plate>,
    pub now: f32,
    pub close: Vec<f32>,
    pub vents: Vec<Vent>,
    pub land0: f32,
}

pub fn rel(a: &Plate, b: &Plate, d: D3, km: f64) -> D3 {
    let w = [a.w[0] - b.w[0], a.w[1] - b.w[1], a.w[2] - b.w[2]];
    let v = dcross(w, d);
    [v[0] * km, v[1] * km, v[2] * km]
}

pub fn run(rc: &Rec, n: usize) -> Crust {
    run_seen(rc, n, 0, &mut |_, _, _, _, _| ())
}

pub type Seen<'a> = &'a mut dyn FnMut(f32, &Grid, &[u16], &[Cell], &[Plate]);
fn today(plates: &[Plate], owner: &[u16], g: &Grid, now: f32) -> Vec<Cell> {
    (0..g.c)
        .map(|i| {
            let p = &plates[owner[i] as usize];
            let c = p.c[g.cell(f3(back(&p.r, d3(g.dir[i]))))];
            if c.on {
                c
            } else {
                let mut b =
                    Cell { on: true, born: now - 40.0, built: -1500.0, torn: -1500.0, ..Cell::default() };
                for q_ in 0..4 {
                    let j = g.nb[i][q_] as usize;
                    if owner[j] == owner[i] {
                        let z = p.c[g.cell(f3(back(&p.r, d3(g.dir[j]))))];
                        if z.on {
                            b = z
                        }
                    }
                }
                b
            }
        })
        .collect()
}
pub fn run_seen(rc: &Rec, n: usize, every: usize, seen: Seen) -> Crust {
    let lid = rc.lid();
    let g = Grid::new(n);
    let km = rc.radius * 1e-3;
    let mut q = Rng(rc.seed.wrapping_mul(7919));
    let np = lid.plates;
    let cells = g.c;
    let seeds: Vec<(D3, f32)> = (0..np)
        .map(|_| {
            let d = q.dir();
            let u = q.u();
            (d, 0.35 + 1.1 * u * u)
        })
        .collect();
    let lump = |d: V, f: f64, s: u32| {
        let p = [d[0] as f64 * f + 3.1, d[1] as f64 * f, d[2] as f64 * f];
        let mut v = 0.0;
        let mut a = 0.55;
        let mut k = 1.0;
        for o in 0..4 {
            v += a * noise([p[0] * k, p[1] * k, p[2] * k], s + o);
            a *= 0.5;
            k *= 2.1
        }
        v
    };
    let owner0: Vec<u16> = (0..cells)
        .map(|i| {
            let d = g.dir[i];
            let w = unit(mad(
                d,
                [lump(d, 2.5, rc.seed + 50), lump(d, 2.5, rc.seed + 60), lump(d, 2.5, rc.seed + 70)],
                0.22,
            ));
            let mut b = (9e9, 0);
            for (k, (s, r)) in seeds.iter().enumerate() {
                let a = (1.0 - dot(w, f3(*s))).max(0.0).sqrt() / r;
                if a < b.0 {
                    b = (a, k)
                }
            }
            b.1 as u16
        })
        .collect();
    let field: Vec<f32> = (0..cells).map(|i| lump(g.dir[i], rc.grain, rc.seed + 90)).collect();
    let mut s = field.clone();
    s.sort_by(|a, b| b.total_cmp(a));
    let cut = if rc.land > 0.0 { s[((cells as f32 * rc.land) as usize).min(cells - 1)] } else { 9e9 };
    let speed = |q: &mut Rng| {
        let a = q.dir();
        let v = lid.speed as f64 * (0.45 + 1.1 * q.u() as f64) / km;
        [a[0] * v, a[1] * v, a[2] * v]
    };
    let mut plates: Vec<Plate> = (0..np)
        .map(|p| Plate::new(
            if np > 1 { speed(&mut q) } else { [0.0; 3] },
            spin([0.0; 3]),
            (0..cells)
                .map(|i| {
                    if owner0[i] as usize == p {
                        let f = field[i] - cut;
                        let land = f > 0.0;
                        Cell {
                            on: true,
                            thick: if land {
                                35.0 + 2.5 * lump(g.dir[i], 4.0, rc.seed + 95) - 11.0 * exp(-f / 0.05)
                            } else {
                                0.0
                            },
                            born: -(60.0 + 40.0 * lump(g.dir[i], 3.0, rc.seed + 99)),
                            mate: p as u16,
                            built: -1500.0,
                            strain: 0.0,
                            torn: -1500.0,
                            arc: 0.0,
                        }
                    } else {
                        Cell::default()
                    }
                })
                .collect(),
        ))
        .collect();
    let dt = 4.0f32;
    let steps = if np > 1 { 110 } else { 1 };
    let end = steps as f32 * dt;
    let size = (4.0 * std::f64::consts::PI / cells as f64).sqrt() * km;
    let smallest = g.area.iter().fold(f32::MAX, |a, &b| a.min(b)).sqrt() as f64;
    let mut owner = owner0.clone();
    let mut close = vec![0f32; cells];
    let mut now = 0.0;
    // source: ESTIMATE, ~40 hotspots on Earth
    let nh =
        (22.0 * (rc.radius / 6.371e6).powi(2) as f32 * (rc.heat / 0.09).sqrt()).clamp(3.0, 60.0) as usize;
    let spots: Vec<(D3, f32)> = (0..nh).map(|_| (q.dir(), exp(q.u() * 3.4) * 700.0)).collect();
    let mut trail: Vec<(usize, D3, f32, f32)> = vec![];
    for st in 0..steps {
        now += dt;
        // a plate that has grown too wide keeps in the heat below it and tears: one half goes on under the number of a plate that is gone (Anderson 1982)
        if rc.pull > 0.0 && st % 8 == 5 && now < end - 40.0 {
            let mut share = vec![0f64; np];
            for i in 0..cells {
                share[owner[i] as usize] += g.area[i] as f64 / 12.566
            }
            let p = (0..np)
                .max_by(|&a, &b| share[a].partial_cmp(&share[b]).expect("shares of area are finite"))
                .expect("a world has plates");
            let k = (0..np)
                .min_by(|&a, &b| share[a].partial_cmp(&share[b]).expect("shares of area are finite"))
                .expect("a world has plates");
            if share[p] > 0.16 && share[k] < 0.004 {
                let mut m = [0f64; 3];
                for i in 0..cells {
                    if owner[i] as usize == p {
                        for z in 0..3 {
                            m[z] += (g.dir[i][z] * g.area[i]) as f64
                        }
                    }
                }
                let m = dunit(m);
                let c = dunit(dcross(m, q.dir()));
                let r = plates[p].r;
                let way = dcross(c, m);
                let mut half = vec![Cell::default(); cells];
                for z in 0..cells {
                    if !plates[p].c[z].on {
                        continue;
                    }
                    let d = turn(&r, d3(g.dir[z]));
                    if ddot(d, c) + 0.16 * lump(f3(d), 2.2, rc.seed + 400 + st as u32) as f64 > 0.0 {
                        half[z] = plates[p].c[z];
                        plates[p].c[z].on = false
                    }
                }
                for i in 0..cells {
                    if owner[i] as usize == p {
                        let z = g.cell(f3(back(&r, d3(g.dir[i]))));
                        if half[z].on {
                            owner[i] = k as u16
                        }
                    }
                }
                let v = 0.5 * lid.speed as f64 / km;
                let w = plates[p].w;
                let on = |s: f64| {
                    let mut o = w;
                    for z in 0..3 {
                        o[z] += s * v * -way[z]
                    }
                    o
                };
                plates[k] = Plate::new(on(1.0), r, half);
                let Plate { c, on: left, top, .. } = &mut plates[p];
                left.retain(|&z| c[z as usize].on || {
                    top[z as usize] = NONE;
                    false
                });
                plates[p].w = on(-1.0)
            }
        }
        if np > 1 {
            if rc.pull == 0.0 {
                for p in 0..np {
                    if st > 0 && st % 28 == (p * 5) % 28 && now < end - 100.0 {
                        let v = speed(&mut q);
                        for k in 0..3 {
                            plates[p].w[k] = 0.35 * plates[p].w[k] + 0.75 * v[k]
                        }
                    }
                }
            }
            for p in plates.iter_mut() {
                p.r = mul(&spin([p.w[0] * dt as f64, p.w[1] * dt as f64, p.w[2] * dt as f64]), &p.r)
            }
        }
        let old = owner.clone();
        let mut claim: Vec<[u32; 2]> = vec![[u32::MAX; 2]; cells];
        let mut add = vec![0f32; cells];
        {
            let cp = P(claim.as_mut_ptr() as *mut f32);
            let (pl, gr) = (&plates, &g);
            let old = &old;
            // source: OURS, a cell that a plate holds lay in a cell it owned when the last step ended; it has turned since, and what looks it up now
            // stands no farther from there than that turn and a cell's own width, 1.5 steps from side to side for each cell along a slant
            let turned = pl.iter().map(|a| ddot(a.w, a.w).sqrt()).fold(0.0, f64::max) * dt as f64;
            let mut near: Vec<u64> = old.iter().map(|&p| 1 << p).collect();
            let mut next = near.clone();
            for _ in 0..(1.5 * (turned / smallest + 2.0)).ceil() as usize {
                for (o, (own, b)) in next.iter_mut().zip(near.iter().zip(&gr.nb)) {
                    *o = b.iter().fold(*own, |a, &j| a | near[j as usize])
                }
                std::mem::swap(&mut near, &mut next)
            }
            let near = &near;
            par(24, |t| {
                for i in t * cells / 24..(t + 1) * cells / 24 {
                    let d = d3(gr.dir[i]);
                    let mut b: Option<(usize, f32, u32)> = None;
                    let mut c2 = u32::MAX;
                    let mut left = near[i];
                    while left != 0 {
                        let p = left.trailing_zeros() as usize;
                        left &= left - 1;
                        let a = &pl[p];
                        let k = gr.cell(f3(back(&a.r, d)));
                        let thick = a.top[k];
                        if thick < 0.0 {
                            continue;
                        }
                        let stay = if old[i] as usize == p { 1.0 } else { 0.0 };
                        let rank = if thick > 12.0 {
                            1000.0 + stay * 200.0 + thick
                        } else {
                            300.0
                                + 4.0 * ((p * 7 + 3) % pl.len()) as f32
                                + stay * 0.5
                                + if thick > 6.0 { 3.0 } else { 0.0 }
                        };
                        match b {
                            Some((_, r, k0)) if r >= rank => {
                                let _ = k0;
                                c2 = (p as u32) << 24 | k as u32
                            }
                            _ => {
                                if let Some((p0, _, k0)) = b {
                                    c2 = (p0 as u32) << 24 | k0
                                }
                                b = Some((p, rank, k as u32))
                            }
                        }
                    }
                    let o = cp.slice(2 * i, 2);
                    o[0] = f32::from_bits(b.map(|b| (b.0 as u32) << 24 | b.2).unwrap_or(u32::MAX));
                    o[1] = f32::from_bits(c2);
                }
            });
        }
        for _ in 0..200 {
            let c0: Vec<u32> = claim.iter().map(|c| c[0]).collect();
            let mut any = false;
            for i in 0..cells {
                if c0[i] != u32::MAX {
                    continue;
                }
                any = true;
                let d = d3(g.dir[i]);
                let mut own = [(u16::MAX, 0u32, 0u32); 4];
                let mut m = 0;
                for q_ in 0..4 {
                    let j = g.nb[i][q_] as usize;
                    if c0[j] == u32::MAX {
                        continue;
                    }
                    let p = (c0[j] >> 24) as u16;
                    match own[..m].iter().position(|x| x.0 == p) {
                        Some(k) => own[k].1 += 1,
                        None => {
                            own[m] = (p, 1, c0[j] & 0xffffff);
                            m += 1
                        }
                    }
                }
                let Some(k) = (0..m)
                    .max_by_key(|&k| own[k].1 * 8 + (hash(i as i32, st as i32, own[k].0 as i32, 3) & 7))
                else {
                    continue;
                };
                let p = own[k].0 as usize;
                let mate = (0..m).find(|&z| z != k).map(|z| own[z].0).unwrap_or(p as u16);
                let parting = mate as usize != p && {
                    let v = rel(&plates[p], &plates[mate as usize], d, km);
                    ddot(v, v).sqrt() > 4.0
                };
                let like = plates[p].c[own[k].2 as usize];
                let c = if parting {
                    Cell {
                        on: true,
                        thick: 0.0,
                        born: now - dt * 0.5,
                        mate,
                        built: -1500.0,
                        strain: 0.0,
                        torn: -1500.0,
                        arc: 0.0,
                    }
                } else {
                    like
                };
                let at = g.cell(f3(back(&plates[p].r, d)));
                if !plates[p].c[at].on {
                    plates[p].on.push(at as u32)
                }
                plates[p].c[at] = c;
                plates[p].top[at] = c.thick;
                claim[i][0] = (p as u32) << 24 | at as u32;
            }
            if !any {
                break;
            }
        }
        for i in 0..cells {
            owner[i] = if claim[i][0] == u32::MAX { old[i] } else { (claim[i][0] >> 24) as u16 }
        }
        if np == 1 {
            break;
        }
        for c in close.iter_mut() {
            *c = 0.0
        }
        let mut open = vec![0f32; cells];
        let mut load = vec![0f64; np * np];
        let mut drawn = vec![[0f64; 3]; np];
        let mut held = vec![0f64; np];
        let mut old_land = vec![0f64; np];
        for i in 0..cells {
            let a = owner[i] as usize;
            let d = d3(g.dir[i]);
            let ci = plates[a].c[(claim[i][0] & 0xffffff) as usize];
            if rc.pull > 0.0 {
                held[a] += g.area[i] as f64;
                if ci.thick > 12.0 {
                    old_land[a] += g.area[i] as f64
                }
            }
            for q_ in 0..4 {
                let j = g.nb[i][q_] as usize;
                let b = owner[j] as usize;
                if a == b {
                    continue;
                }
                let t = d3(unit(sub(g.dir[j], g.dir[i])));
                let v = ddot(rel(&plates[a], &plates[b], d, km), t) as f32;
                let cj = plates[b].c[(claim[j][0] & 0xffffff) as usize];
                if rc.pull > 0.0 {
                    let r = dcross(d, t);
                    let l = g.el[i][q_] as f64;
                    let mut on = |p: usize, f: f64| {
                        for k in 0..3 {
                            drawn[p][k] += r[k] * l * f
                        }
                    };
                    let (ca, cb) = (ci.thick > 12.0, cj.thick > 12.0);
                    // the plate that sinks is drawn by the weight of its cold floor, heavier with the root of its age; the other is sucked after it; new floor pushes both away (Forsyth and Uyeda 1975)
                    if v > 0.0 && !cb && (ca || (a * 7 + 3) % np > (b * 7 + 3) % np) {
                        let f = ((now - cj.born).max(0.0) as f64 / 80.0).sqrt().clamp(0.2, 1.2);
                        on(b, -f);
                        on(a, 0.35 * f)
                    } else if v > 0.0 && ca && cb {
                        on(a, -1.2 * (v as f64 / 20.0).min(1.5))
                    } else if v < 0.0 {
                        on(a, -0.12)
                    }
                }
                if v > 0.0 {
                    let (ca, cb) = (ci.thick > 12.0, cj.thick > 12.0);
                    if ca && cb {
                        close[i] += v;
                        add[i] += v * dt / size as f32 * cj.thick * 0.55;
                        load[a * np + b] += v as f64
                    } else if ca || (!cb && (a * 7 + 3) % np > (b * 7 + 3) % np) {
                        close[i] += v;
                        add[i] += v * dt / size as f32 * 1.6
                    }
                } else {
                    open[i] -= v
                }
            }
        }
        // source: ESTIMATE, India slowed 150->50 mm/yr
        for a in 0..np {
            for b in 0..np {
                let f = (load[a * np + b] * 1.2e-4 * dt as f64 / (n as f64 / 96.0)).min(0.18);
                if f > 0.0 {
                    for k in 0..3 {
                        let m = 0.5 * (plates[a].w[k] + plates[b].w[k]);
                        plates[a].w[k] += f * (m - plates[a].w[k]);
                        plates[b].w[k] += f * (m - plates[b].w[k]);
                    }
                }
            }
        }
        if rc.pull > 0.0 {
            let mut all = [0f64; 3];
            for p in 0..np {
                if held[p] < 1e-4 {
                    continue;
                }
                let hold = held[p] + old_land[p];
                let to = drawn[p].map(|x| x / hold / 0.9);
                let m = ddot(to, to).sqrt().max(1e-9);
                let s = m / (1.0 + m / 1.7) / m * lid.speed as f64 / km;
                for k in 0..3 {
                    plates[p].w[k] += 0.3 * (to[k] * s - plates[p].w[k]);
                    all[k] += plates[p].w[k] * held[p] / 12.566
                }
            }
            for p in plates.iter_mut() {
                for k in 0..3 {
                    p.w[k] -= all[k]
                }
            }
        }
        let r = (260.0 / size) as f32;
        let wide = ((r * r * 1.6) as usize).max(2);
        let add = g.blur(&add, wide);
        let close2 = g.blur(&close, wide);
        let thin = g.blur(&open, (wide / 3).max(1));
        // source: Syracuse & Abers 2006 (search: 105 km depth, 240 km arc)
        let ring: Vec<f32> = {
            let near = g.blur(&close, ((130.0 / size) * (130.0 / size) * 1.6) as usize + 1);
            (0..cells).map(|i| (close2[i] * 1.35 - near[i]).max(0.0)).collect()
        };
        let ow = &owner;
        let (gr, ad, cl2, th, rg) = (&g, &add, &close2, &thin, &ring);
        let fin = now;
        let ps: Vec<usize> = plates.iter_mut().map(|p| p as *mut Plate as usize).collect();
        par(np, |p| {
            let pl = unsafe { &mut *(ps[p] as *mut Plate) };
            let r = pl.r;
            for &k in &pl.on {
                let k = k as usize;
                let i = gr.cell(f3(turn(&r, d3(gr.dir[k]))));
                let c = &mut pl.c[k];
                if ow[i] as usize != p {
                    c.on = false;
                    continue;
                }
                if c.thick > 12.0 {
                    let room = 1.0 - smooth(48.0, 74.0, c.thick);
                    let e = ad[i] * room;
                    c.thick += e;
                    c.strain += e;
                    if e > 0.25 || cl2[i] > 4.0 {
                        c.built = fin
                    }
                    if th[i] > 1.5 {
                        c.thick = (c.thick - th[i] * dt * 0.028).max(20.0);
                        c.torn = fin
                    }
                    if fin - c.built > 8.0 {
                        c.thick -= (c.thick - 36.0).max(0.0) * dt / 260.0
                    }
                } else if cl2[i] > 3.0 {
                    c.thick = (c.thick + rg[i] * dt * 0.012).min(24.0);
                    c.arc += rg[i] * dt * 0.012;
                }
            }
            let Plate { c, on, top, .. } = pl;
            on.retain(|&k| {
                let c = &c[k as usize];
                top[k as usize] = if c.on { c.thick } else { NONE };
                c.on
            });
        });
        for (h, (d, v)) in spots.iter().enumerate() {
            let mut t = 0.0;
            while t < dt {
                let gap = 1.1 + 2.2 * q.u();
                t += gap;
                if now > end - 95.0 {
                    let i = g.cell(f3(*d));
                    let p = owner[i] as usize;
                    let wob = q.dir();
                    let w = dunit([d[0] + wob[0] * 0.006, d[1] + wob[1] * 0.006, d[2] + wob[2] * 0.006]);
                    trail.push((p, back(&plates[p].r, w), now - dt + t, v * gap * (0.35 + 1.3 * q.u())));
                    let _ = h;
                }
            }
        }
        if every > 0 && (st % every == 0 || st + 1 == steps) {
            let c = today(&plates, &owner, &g, now);
            seen(end - now, &g, &owner, &c, &plates)
        }
    }
    let cell = today(&plates, &owner, &g, now);
    let mut vents: Vec<Vent> = trail
        .into_iter()
        .filter_map(|(p, d, t, v)| {
            let w = dunit(turn(&plates[p].r, d));
            let i = g.cell(f3(w));
            if owner[i] as usize == p {
                Some(Vent { d: w, age: (now - t).max(0.05), vol: v, kind: 0 })
            } else {
                None
            }
        })
        .collect();
    if np == 1 {
        for (d, v) in &spots {
            let a = (rc.age * 1000.0).min(3600.0);
            vents.push(Vent {
                d: *d,
                age: 1.0 + a * 0.2 * q.u() * q.u(),
                vol: 0.12 * v * a * smooth(0.008, 0.022, rc.heat),
                kind: 0,
            });
        }
    }
    let close = g.blur(&close, ((260.0 / size) * (260.0 / size) * 1.6) as usize + 1);
    Crust { n, owner, cell, plates, now, close, vents, land0: rc.land, g }
}
