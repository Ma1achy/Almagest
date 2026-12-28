use super::{float::*, grow::*, plan::*, see::*, views::*};
use crate::{
    alien::{
        fauna::Track,
        life::*,
        mesh::*,
        plan::{self, who, Drive, Sea},
        seas::{self, Make, Zone},
        world::*,
    },
    camera::*,
    core::*,
    dive::{light::*, scenes::Opts, trace::Dive},
};
use planet_water::noise::{hash, unit as frac};
use std::f32::consts::TAU;
pub struct Given {
    pub v: View,
    pub world: World,
    pub bands: Bands,
    pub water: Water,
    pub isles: Vec<(Isle, Vec<(&'static str, usize)>)>,
    sea: Option<Dive>,
}
pub fn asked(name: &str) -> Result<View, crate::Fault> {
    if !NAMES.contains(&name) {
        return Err(crate::Fault::UnknownDesign);
    }
    let mut v = view(name);
    aim(name, &mut v)?;
    if v.stand > 0.0 {
        let (n, at, _) = v.isles[0];
        let p = super::plan::plan(n);
        v.eye[2] = p.feet(v.eye[0] - at[0], v.eye[1] - at[1]) + v.stand;
    }
    Ok(v)
}
pub fn bare(plan: Plan, books: Books, trim: Trim, at: [f32; 2], yaw: f32) -> Isle {
    let w = world("anadyne");
    let water = Water::new(&view("air").water, &Bands::new("visible", w.teff()));
    let mut isle = Isle {
        shore: crate::core::Page::new(2, 0.0, 0.0, 1.0),
        mats: mats(&w, &water),
        plan,
        books,
        trim,
        life: Life::default(),
        pose: Place::new([0.0; 3], [0.0, 0.0, 1.0], 0.0, 1.0),
        at,
        yaw,
        amb: Share::default(),
        shade: Shade::default(),
    };
    isle.stand(0.0, 0.0, 0.0);
    isle
}

pub fn grown(name: &str, err: f32) -> Result<Given, crate::Fault> {
    let v = asked(name)?;
    let world = World { imagined_life: true, imagined_land: true, ..world("anadyne") };
    let bands = Bands::new("visible", world.teff());
    let water = Water::new(&v.water, &bands);
    let px = Cam::new(0.0, v.az, v.pitch, v.fov, 1920, 1080, 1).px();
    let mut isles = vec![];
    for (name, at, yaw) in &v.isles {
        let plan = super::plan::plan(name);
        if allowed(&plan, &world).is_err() {
            continue;
        }
        let (books, trim, quills) = settle(&plan, world.density(), world.g);
        let far = {
            let d = [v.eye[0] - at[0], v.eye[1] - at[1]];
            (d[0].hypot(d[1]) - plan.a).max(0.0).hypot(v.eye[2] * 0.5)
        };
        let mut isle = bare(plan.clone(), books, trim, *at, *yaw);
        let mut g = Grower::new(&world, &water, &plan, trim, isle.pose.home(v.eye), px, err);
        g.night = v.gain < 0.01;
        g.lamp = v.lamp;
        g.many = v.many;
        g.all(v.cell.max(far * px * 0.9 * err.max(0.5)).min(2.4), &quills);
        if far < 160.0 {
            g.riders(&quills, 60.0);
        }
        let tally = g.tally.clone();
        isle.life = g.life;
        isles.push((isle, tally));
    }
    Ok(Given { v, world, bands, water, isles, sea: None })
}
impl Given {
    fn sea(&mut self, err: f32) -> Dive {
        let v = &self.v;
        self.sea.take().unwrap_or_else(|| {
            let mut sc = seas::scene("rafts");
            sc.world = self.world.clone();
            sc.world.imagined_land = false;
            sc.shot.at = if v.fauna > 0 { v.eye } else { [v.eye[0], v.eye[1], -6.0] };
            sc.shot.az = v.az;
            sc.shot.pitch = v.pitch;
            sc.shot.fov = v.fov;
            sc.shot.el = v.el;
            sc.shot.sun = v.sun;
            sc.shot.swells = vec![];
            if sc.shot.at[2] > -2.0 {
                sc.shot.at[2] = -2.0;
            }
            let _ = err;
            let o = Opts { k: 0.5, ss: 1, steps: 6, fine: 0.3, band: "visible".into() };
            seas::make(&sc, &o).expect("rafts have no hoop terrain")
        })
    }
    pub fn asks(&mut self) -> Option<Sea> {
        if !self.world.grows() || self.v.fauna + self.v.flyers == 0 {
            return None;
        }
        let d = self.sea(1.0);
        let s = Make::new(&self.world, &d, self.v.t as f32, 1.0).place(Zone::Rafts);
        self.sea = Some(d);
        Some(s)
    }
    pub fn creatures(&mut self, err: f32, swim: Vec<plan::Plan>, fly: Vec<plan::Plan>) -> Life {
        if !self.world.grows() || self.v.fauna + self.v.flyers == 0 {
            return Life::default();
        }
        let d = self.sea(err);
        let v = &self.v;
        let t = v.t as f32;
        let mut m = Make::new(&self.world, &d, t, err / 2.0);
        let sea = m.place(Zone::Rafts);
        m.sunk = v.gain;
        if v.fauna > 0 {
            plan::tell(swim);
            m.lucky = v.fauna;
            m.fauna(&sea, v.fauna);
            if v.great {
                m.great(&sea);
            }
        }
        if v.flyers > 0 {
            let mut s = sea.clone();
            s.depth = 2.0;
            plan::tell(fly);
            if let Some(w) = who(&s)
                .into_iter()
                .filter(|w| w.drive == Drive::Flap && w.bell <= 0.0)
                .min_by(|a, b| (a.len - 0.6).abs().total_cmp(&(b.len - 0.6).abs()))
            {
                let mut w = w;
                w.len = 0.62;
                for f in w.fins.iter_mut() {
                    if f.pair {
                        f.span *= 1.7;
                        f.base *= 0.55;
                    }
                }
                let h = m.skins(&w);
                let near = &self.isles[0].0;
                for i in 0..v.flyers as u32 {
                    let g = |k: i32| frac(hash(i as i32, k, 5, 991));
                    let r = 16.0 + 95.0 * g(1);
                    let z = near.plan.high + 4.0 + 26.0 * g(2) * (0.4 + r / 110.0);
                    let a = TAU * g(3);
                    let tr = Track::new(
                        [near.at[0] + r * a.cos(), near.at[1] + r * a.sin(), z],
                        a + 1.57 + 0.5 * (g(4) - 0.5),
                        1.0 / (r + 8.0),
                        7.5 + 2.5 * g(5),
                        0.8,
                    );
                    let (p, q) = (tr.pos(t - 40.0), tr.heading(t - 40.0));
                    let dir = unit([q.cos(), q.sin(), 0.10 * (0.3 * t + 6.0 * g(6)).sin()]);
                    let up = unit([-0.35 * q.sin(), 0.35 * q.cos(), 1.0]);
                    let glide = g(7) < 0.5;
                    let ph = if glide { 0.12 } else { 1.35 * t + g(8) };
                    m.animal(&w, h, p, dir, up, ph, 0.0, 0.8 + 0.5 * g(9), hash(i as i32, 3, 3, 3), true, 24);
                }
            }
        }
        let mut l = m.life;
        let isles = &self.isles;
        l.inst.retain(|i| {
            isles.iter().all(|(s, _)| {
                let q = s.pose.home(i.m.o);
                let r = s.plan.room();
                if q[0].abs() > r[0] || q[1].abs() > r[1] || q[2] > r[2] {
                    return true;
                }
                s.plan.inside(q) < -0.8 * i.m.s.max(0.5)
            })
        });
        self.sea = Some(d);
        l
    }
}
