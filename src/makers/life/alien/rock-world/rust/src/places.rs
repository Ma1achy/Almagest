use crate::land::*;
use crate::life::*;
use crate::light::*;
use crate::vector::*;
use crate::net::*;
use crate::people::*;
use crate::scene::*;
use crate::stone::*;
use crate::trace::*;
pub struct Shot {
    pub scene: Scene,
    pub land: Land,
    pub cam: Cam,
    pub noises: Vec<Noise>,
    pub notes: Vec<String>,
    pub act: Option<(Walk, usize, usize)>,
}
pub struct Kit {
    pub plans: Vec<Plan>,
    pub fine: f32,
    pub w: usize,
    pub h: usize,
    pub far: bool,
    pub only: bool,
}
impl Shot {
    fn bare(land: Land, cam: Cam) -> Shot {
        Shot { scene: Scene::default(), land, cam, noises: vec![], notes: vec![], act: None }
    }
}
fn grown_on(p: V, d: V, s: f32) -> M {
    let z = d.unit();
    let x = V(0.0, 0.0, 1.0).cross(z);
    let x = if x.len() < 0.1 { V(1.0, 0.0, 0.0) } else { x.unit() };
    let y = z.cross(x);
    M([x.0 * s, y.0 * s, z.0 * s, p.0, x.1 * s, y.1 * s, z.1 * s, p.1, x.2 * s, y.2 * s, z.2 * s, p.2])
}
fn up_at(l: &Land, x: f32, y: f32, e: f32) -> V {
    V(
        l.height(x - e, y, 0.2) - l.height(x + e, y, 0.2),
        l.height(x, y - e, 0.2) - l.height(x, y + e, 0.2),
        2.0 * e,
    )
    .unit()
}
fn low(l: &Land, x: f32, y: f32, r: f32) -> f32 {
    [(0.0, 0.0), (0.6, 0.0), (-0.6, 0.0), (0.0, 0.6), (0.0, -0.6)]
        .iter()
        .map(|(a, b)| l.height(x + a * r, y + b * r, 0.09))
        .fold(1e9, f32::min)
}
fn rest(s: &mut Scene, k: &Kit, l: &Land, x: f32, y: f32, plan: usize, yaw: f32, px: f32) {
    let b = Block::new(k.plans[plan].clone());
    let r = b.plan.r;
    let c = (V(x, y, 0.0).len() * px * 1.1).max(0.006 * r);
    let z = low(l, x, y, r);
    body(
        s,
        b,
        place(V(x, y, z - 0.05 * r), yaw, V(0.06 * yaw.sin(), 0.05 * yaw.cos(), 0.0), 1.0),
        0.0,
        c,
        0.6,
    );
}
fn side_lit(seed: f32, bare: f32) -> Land {
    let mut l = Land {
        seed,
        swell: (0.3, 60.0),
        bare,
        joint: (0.7, 0.10),
        open: 0.24,
        plate: 0.9,
        mounds: vec![(V(-17.0, -5.0, 0.0), 16.0, 9.0), (V(30.0, 60.0, 0.0), 30.0, 12.0)],
        ..Default::default()
    };
    l.pour(
        &[
            (26.0, 24.0, 1.2),
            (12.0, 19.0, 0.9),
            (0.0, 17.5, 0.8),
            (-7.0, 12.0, 0.9),
            (-7.0, 6.0, 1.0),
            (-7.0, 1.0, 1.7),
            (-7.4, -3.0, 2.0),
            (-10.5, -6.0, 2.0),
            (-15.0, -5.5, 1.8),
        ],
        0.0,
    );
    l
}
impl Shot {
    pub fn set(&mut self, t: f32) -> f32 {
        self.land.t = t;
        let Some((w, bl, first)) = self.act.clone() else { return 0.0 };
        let n = w.at(&self.scene.blocks[bl], t, &self.land);
        let pose = self.scene.blocks[bl].pose(&n.tips, n.grip);
        for (i, m) in pose.parts.iter().map(|p| p.1).chain(pose.rolls.iter().map(|r| r.2)).enumerate() {
            let it = &mut self.scene.items[first + i];
            it.m = mul(&n.up, &m);
            it.inv = it.m.inv();
        }
        n.miss
    }
}

#[path = "places/rock_ground.rs"]
mod rock_ground;
pub use rock_ground::grown;
pub use rock_ground::lamps;
pub use rock_ground::strew;
pub use rock_ground::ground;
pub use rock_ground::quarry;
#[path = "places/basin.rs"]
mod basin;
pub use basin::basin;
#[path = "places/pose.rs"]
mod pose;
pub use pose::body;
pub use pose::dress;
#[path = "places/three.rs"]
mod three;
pub use three::three;
#[path = "places/person.rs"]
mod person;
pub use person::person;
#[path = "places/vent.rs"]
mod vent;
pub use vent::vent;
#[path = "places/cliff.rs"]
mod cliff;
pub use cliff::cliff;
#[path = "places/hill.rs"]
mod hill;
pub use hill::hill;
#[path = "places/build.rs"]
mod build;
pub use build::build;
#[path = "places/plain.rs"]
mod plain;
pub use plain::plain;
#[path = "places/wake.rs"]
mod wake;
pub use wake::wake;
