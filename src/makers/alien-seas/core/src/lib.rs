use planet_ocean::Fault;
use planet_ocean::{
    alien::{life::*, mesh::Place as At, plan, seas::*, world::world},
    dive::{light::*, scenes::Opts, trace::Dive},
    isle::{
        float::settle,
        give,
        plan::{plan as isle_plan, Body},
        see::{Isle, GROUND},
    },
    porter,
};
use std::cell::RefCell;
pub mod floor;

struct Kept {
    name: String,
    v: Scene,
    s: Dive,
}
thread_local! { static KEPT: RefCell<Option<Kept>> = const { RefCell::new(None) }; static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) }; }

fn with<T>(name: &str, f: impl FnOnce(&mut Kept) -> Result<T, Fault>) -> Result<T, Fault> {
    let mut k = KEPT.with(|k| k.borrow_mut().take()).filter(|k| k.name == name).map_or_else(
        || {
            let v = try_scene(name)?;
            let o = Opts { k: 1.0, ss: 1, steps: 40, fine: 0.5, band: "visible".into() };
            let s = make(&v, &o).map_err(|_| Fault::MissingFormation)?;
            Ok(Kept { name: name.into(), v, s })
        },
        Ok,
    )?;
    let r = f(&mut k);
    KEPT.with(|q| *q.borrow_mut() = Some(k));
    r
}
pub fn who(name: &str) -> Result<String, Fault> {
    with(name, |k| {
        let (a, n) = asks(&k.s, &k.v, k.v.shot.t as f64);
        Ok(format!("{}\n{n}", a.json()))
    })
}

fn three(b: &Bands, s: &S) -> [f32; 3] {
    [610.0, 550.0, 465.0].map(|l| {
        let u = ((l - b.lo) / (b.hi - b.lo) * N as f32 - 0.5).clamp(0.0, N as f32 - 1.001);
        let i = u as usize;
        s[i] + (s[i + 1] - s[i]) * (u - i as f32)
    })
}

pub fn place(name: &str, plans: Vec<plan::Plan>, err: f32) -> Result<Vec<u32>, Fault> {
    with(name, |k| {
        plan::tell(plans);
        let l: Life = lives(&mut k.s, &k.v, k.v.shot.t as f64, err);
        let b = k.s.water.bands.clone();
        let mut o: Vec<u32> = vec![];
        fn fs(o: &mut Vec<u32>, v: &[f32]) {
            o.extend(v.iter().map(|x| x.to_bits()));
        }
        fs(&mut o, &k.s.at);
        fs(&mut o, &[k.v.shot.az, k.v.shot.pitch, k.v.shot.fov, k.v.world.flux() / 1361.0]);
        living(&mut o, &b, &[(&l, None)]);
        Ok(o)
    })
}

fn living(o: &mut Vec<u32>, b: &Bands, all: &[(&Life, Option<At>)]) {
    fn fs(o: &mut Vec<u32>, v: &[f32]) {
        o.extend(v.iter().map(|x| x.to_bits()));
    }
    o.push(all.iter().map(|(l, _)| l.hides.len()).sum::<usize>() as u32);
    for (l, _) in all {
        for h in &l.hides {
            for s in [&h.a, &h.b, &h.thru, &h.glow, &h.turf] {
                fs(o, &three(b, s));
            }
            fs(
                o,
                &[
                    h.marks as u32 as f32 + if h.grown { 6.0 } else { 0.0 },
                    h.size,
                    h.much,
                    h.grain,
                    h.deep,
                    h.shine,
                    h.width,
                    h.clear,
                    h.dust,
                    h.cups,
                    h.under,
                    h.scar,
                    h.soft,
                ],
            );
        }
    }
    o.push(all.iter().map(|(l, _)| l.meshes.len()).sum::<usize>() as u32);
    let mut first = 0;
    for (l, _) in all {
        for m in &l.meshes {
            o.push(m.p.len() as u32);
            o.push(m.f.len() as u32);
            for v in m.p.iter().chain(&m.n) {
                fs(o, v);
            }
            for q in &m.q {
                fs(o, q);
            }
            for v in if m.r.is_empty() { &m.p } else { &m.r } {
                fs(o, v);
            }
            for f in &m.f {
                o.extend(f);
            }
            o.extend(m.h.iter().map(|h| *h as u32 + first));
        }
        first += l.hides.len() as u32;
    }
    o.push(all.iter().map(|(l, _)| l.inst.len()).sum::<usize>() as u32);
    let mut first = 0;
    for (l, at) in all {
        for i in &l.inst {
            o.push(i.mesh + first);
            o.push(i.id);
            let q = at.map_or(i.m, |a| At {
                x: a.turn(i.m.x),
                y: a.turn(i.m.y),
                z: a.turn(i.m.z),
                s: a.s * i.m.s,
                o: a.out(i.m.o),
            });
            let (x, y, z, s) = (q.x, q.y, q.z, q.s);
            fs(
                o,
                &[
                    i.tone,
                    i.glow,
                    x[0] * s,
                    y[0] * s,
                    z[0] * s,
                    q.o[0],
                    x[1] * s,
                    y[1] * s,
                    z[1] * s,
                    q.o[1],
                    x[2] * s,
                    y[2] * s,
                    z[2] * s,
                    q.o[2],
                ],
            );
        }
        first += l.meshes.len() as u32;
    }
    o.push(all.iter().map(|(l, _)| l.embers.len()).sum::<usize>() as u32);
    for (l, at) in all {
        for e in &l.embers {
            fs(o, &at.map_or(e.p, |a| a.out(e.p)));
            fs(o, &[e.r]);
            fs(o, &three(b, &e.i));
        }
    }
}

struct Isles {
    key: String,
    g: give::Given,
}
thread_local! { static ISLES: RefCell<Option<Isles>> = const { RefCell::new(None) }; static LAND: RefCell<Option<Vec<Isle>>> = const { RefCell::new(None) }; }
fn isles<T>(name: &str, err: f32, f: impl FnOnce(&mut give::Given) -> Result<T, Fault>) -> Result<T, Fault> {
    let key = format!("{name} {err}");
    let mut k = ISLES
        .with(|k| k.borrow_mut().take())
        .filter(|k| k.key == key)
        .map_or_else(|| Ok(Isles { g: give::grown(name, err)?, key }), Ok)?;
    let r = f(&mut k.g);
    ISLES.with(|q| *q.borrow_mut() = Some(k));
    r
}
fn afloat(o: &mut Vec<u32>, b: &Bands, isles: &[&Isle], free: &Life) {
    let dressed: Vec<Life> = isles
        .iter()
        .map(|s| {
            let l = &s.life;
            let mut d = Life::default();
            d.meshes = l
                .meshes
                .iter()
                .map(|m| {
                    if m.h.iter().all(|h| *h == GROUND) {
                        let mut m = (**m).clone();
                        for (q, p) in m.q.iter_mut().zip(&m.p) {
                            let on = s.plan.body == Body::Crust
                                && s.trim.z(*p) > -9.0
                                && (p[2] - s.plan.col(p[0], p[1]).top).abs() < 1.6;
                            if !on {
                                q[2] = 0.0;
                            }
                        }
                        std::sync::Arc::new(m)
                    } else {
                        m.clone()
                    }
                })
                .collect();
            d.hides = l.hides.clone();
            d.inst = l.inst.clone();
            d.embers = l.embers.clone();
            d
        })
        .collect();
    let mut all: Vec<(&Life, Option<At>)> =
        dressed.iter().zip(isles).map(|(l, s)| (l, Some(s.pose))).collect();
    all.push((free, None));
    living(o, b, &all);
    o.push(isles.len() as u32);
    let mut row = 0;
    for s in isles {
        let m = &s.mats;
        o.push(row);
        o.push(match s.plan.body {
            Body::Crust => 0,
            Body::Raft => 1,
            Body::Peat => 2,
            Body::Disc => 3,
        });
        o.push(s.plan.seed);
        for c in [
            &m.lime, &m.worn, &m.cinder, &m.sand, &m.soil, &m.moss, &m.film, &m.turf, &m.pink, &m.deep,
            &m.rust,
        ] {
            o.extend(three(b, c).map(f32::to_bits));
        }
        row += s.life.hides.len() as u32;
    }
}

pub fn isle(name: &str, err: f32, swim: Vec<plan::Plan>, fly: Vec<plan::Plan>) -> Result<Vec<u32>, Fault> {
    isles(name, err, |g| {
        let free = g.creatures(err, swim, fly);
        let mut o: Vec<u32> = vec![];
        let v = &g.v;
        o.extend(
            [
                v.eye[0],
                v.eye[1],
                v.eye[2],
                v.az,
                v.pitch,
                v.fov,
                g.world.flux() / 1361.0 * v.gain,
                v.el,
                v.sun,
                v.u,
            ]
            .map(f32::to_bits),
        );
        afloat(&mut o, &g.bands, &g.isles.iter().map(|(s, _)| s).collect::<Vec<_>>(), &free);
        Ok(o)
    })
}
pub fn all_sea(name: &str, err: f32) -> Vec<u32> {
    let s = porter::give::set(name, err);
    let v = &s.v;
    let mut o: Vec<u32> = [
        s.st.at[0],
        s.st.at[1],
        s.st.at[2],
        v.az,
        v.pitch,
        v.fov,
        s.world.flux() / 1361.0 * v.gain,
        v.el,
        v.sun,
        v.u,
    ]
    .map(f32::to_bits)
    .to_vec();
    afloat(&mut o, &s.st.water.bands, &s.st.isles.iter().collect::<Vec<_>>(), &s.st.free);
    o
}
pub fn rock(name: &str) -> Result<Vec<u32>, Fault> {
    with(name, |k| {
        let bed = floor::Bed::new(name, &k.v)?;
        let (c, n) = bed.paints();
        let mut o: Vec<u32> = vec![];
        for s in &c {
            o.extend(three(&bed.bands, s).map(f32::to_bits));
        }
        o.extend(n.map(f32::to_bits));
        let all = floor::nets(&k.s.floor, &k.v, &bed);
        o.push(all.len() as u32);
        for m in &all {
            o.push(m.cell.to_bits());
            o.push(m.p.len() as u32);
            o.push(m.f.len() as u32);
            for l in [&m.p, &m.n, &m.q] {
                for v in l {
                    o.extend(v.map(f32::to_bits));
                }
            }
            for f in &m.f {
                o.extend(f);
            }
        }
        Ok(o)
    })
}
mod door;
