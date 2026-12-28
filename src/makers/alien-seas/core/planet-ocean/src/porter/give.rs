use super::{
    body::{kind, Porter},
    colony,
    kit::{beasts, water_of, Kit},
    study::{load, quiet},
    zones,
};
use crate::{
    alien::{
        life::*,
        mesh::*,
        world::{world, World},
    },
    camera::*,
    core::*,
    dive::{light::*, waves::Waves},
    isle::{
        float::settle,
        grow::{mats, Grower},
        plan::{allowed, plan},
        see::*,
        views::View,
    },
};
pub struct Stand {
    pub at: V3,
    pub t: f32,
    pub water: Water,
    pub cam: Cam,
    pub waves: Waves,
    pub isles: Vec<Isle>,
    pub free: Life,
    pub smoke: Vec<Smoke>,
}
pub struct Set {
    pub st: Stand,
    pub v: View,
    pub world: World,
}
impl Stand {
    pub fn hit(&self, o: V3, d: V3, far: f32) -> Option<(f32, usize, Hit)> {
        let mut best: Option<(f32, usize, Hit)> = None;
        let mut f = far;
        if let Some(h) = self.free.first(o, d, f) {
            f = h.t;
            best = Some((h.t, usize::MAX, h));
        }
        for (i, l) in self.isles.iter().enumerate() {
            if let Some(h) = l.life.first(l.pose.home(o), l.pose.back(d), f) {
                f = h.t;
                best = Some((h.t, i, h));
            }
        }
        best
    }
}

pub fn set(name: &str, err: f32) -> Set {
    let one = name.starts_with("beast ") || name.starts_with("hand ");
    let v = if one {
        let mut v = quiet();
        v.az = 0.0;
        v.fov = 40.0;
        v.sun = 120.0;
        if name.starts_with("beast ") {
            v.eye = [0.0, 0.0, -9.0];
            v.pitch = 4.0;
            v.el = 42.0;
        } else {
            v.eye = [0.0, 0.0, -7.0];
            v.pitch = 6.0;
            v.el = 40.0;
            v.sun = 140.0;
        }
        v
    } else {
        zones::view(name)
    };
    let world = World { imagined_life: true, imagined_land: true, ..world(v.world) };
    let bands = Bands::new("visible", world.teff());
    let water = Water::new(&v.water, &bands);
    let cam = Cam::new(0.0, v.az, v.pitch, v.fov, 1920, 1080, 1);
    let px = cam.px();
    let waves = crate::isle::views::waves(&v, &world, matches!(name, "rains" | "calm"));
    let mut isles = vec![];
    for (name, at, yaw) in &v.isles {
        let plan = v.own.iter().find(|p| p.name == *name).cloned().unwrap_or_else(|| plan(name));
        if allowed(&plan, &world).is_err() {
            continue;
        }
        let (books, mut trim, quills) = settle(&plan, world.density(), world.g);
        if v.crew.is_some() && isles.is_empty() {
            trim.sunk += v.sink[0];
            trim.tx += v.sink[1];
            trim.ty += v.sink[2];
        }
        let far = {
            let d = [v.eye[0] - at[0], v.eye[1] - at[1]];
            (d[0].hypot(d[1]) - plan.a).max(0.0).hypot(v.eye[2] * 0.5)
        };
        let mut isle = crate::isle::give::bare(plan.clone(), books, trim, *at, *yaw);
        isle.mats = mats(&world, &water);
        let mut g = Grower::new(&world, &water, &plan, trim, isle.pose.home(v.eye), px, err);
        g.night = v.gain < 0.01;
        g.lamp = v.lamp;
        g.many = v.many;
        if v.crew.is_some() {
            g.hung = 0.04;
        }
        g.all(
            v.cell.max(far * px * 0.9 * err.max(0.5)).min(2.4),
            if v.crew.is_some() { &[] } else { &quills },
        );
        if let Some(c) = v.crew {
            let need: f32 = quills.iter().map(|q| q.gas()).sum();
            colony::settle(&mut g, need, c[0], c[1], v.t as f32, v.gain);
        } else if far < 160.0 {
            g.riders(&quills, 60.0);
        }
        isle.life = g.life;
        if v.crew.is_some() {
            isle.mats = colony::mantle(&isle.mats, &water);
        }
        isle.life.stand(&water);
        isles.push(isle);
    }
    let mut s = Set {
        st: Stand {
            at: v.eye,
            t: v.t as f32,
            water,
            cam,
            waves,
            isles,
            free: Life::default(),
            smoke: vec![],
        },
        v,
        world,
    };
    if let Some(who) = name.strip_prefix("beast ") {
        s.st.free = beast(&s, who, err);
    } else if let Some(who) = name.strip_prefix("hand ") {
        s.st.free = hand(&s, &kind(who), err);
    } else {
        zones::extra(name, &mut s, 1.0, err);
    }
    s
}
fn beast(s: &Set, who: &str, err: f32) -> Life {
    let b = beasts().into_iter().find(|b| b.name == who).expect("the request checked the beast record");
    let d = water_of(s, 1.0);
    let w = s.world.clone();
    let v = &s.v;
    let mut kit = Kit::new(&w, &d, s, 1.0, err, 2.0);
    let l = b.plan.len
        * if b.plan.bell > 0.0 {
            if b.plan.chain > 1 {
                5.0
            } else {
                2.4
            }
        } else {
            1.0
        };
    let far = 1.75 * l;
    let broad = b.plan.fins.iter().fold(0f32, |a, f| a.max(f.span));
    let far = if b.plan.bell > 0.0 { far } else { far * (1.0 + 0.45 * broad) };
    let z = v.eye[2] + far * v.pitch.to_radians().tan() + if b.plan.bell > 0.0 { 0.25 * l } else { 0.0 };
    kit.one(b.name, [far, 0.0, z], [0.42, -1.0, 0.06], 1.0, 0.3, 0.10, 5);
    kit.m.life
}
fn hand(s: &Set, k: &Porter, err: f32) -> Life {
    let v = &s.v;
    let b = s.st.water.bands.clone();
    let mut l = Life::default();
    let tall = k.r * (k.neck[0] + k.long * k.tiers as f32 * 0.8 + 1.0);
    let d = 2.6 * tall.max(2.4 * k.r);
    let e = err * d * s.st.cam.px();
    let flux = 0.42 * s.world.flux();
    load(
        &mut l,
        &b,
        [d, 0.0, v.eye[2] + d * v.pitch.to_radians().tan() - if k.press { -1.0 } else { 1.0 } * tall * 0.95],
        tall * 0.8,
        &[k.clone()],
        4,
        k.r * k.cup * 1.2,
        e,
        flux,
        3.0,
        3,
    );
    l
}
