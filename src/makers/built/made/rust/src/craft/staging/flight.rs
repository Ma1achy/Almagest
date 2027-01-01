pub use super::super::size::World;
use super::super::{math::*, measured::along};

pub struct Motor {
    pub at: Vec<V>,
    pub dir: V,
    pub thrust: f64,
    pub burns: f64,
}
pub struct Chute {
    pub below: f64,
    pub drag: f64,
    pub fills: f64,
}
pub struct Body {
    pub name: String,
    pub pieces: Vec<String>,
    pub dry: f64,
    pub fuel: f64,
    pub at: V,
    pub fuel_at: V,
    pub front: f64,
    pub side: f64,
    pub motors: Vec<Motor>,
    pub chutes: Vec<Chute>,
    pub spin: V,
    pub leads: f64,
    pub hidden_by: Vec<usize>,
}
pub struct Engine {
    pub on: usize,
    pub from: usize,
    pub stage: usize,
    pub thrust: f64,
    pub sea: f64,
    pub isp: f64,
    pub share: Vec<(f64, f64)>,
}
pub struct Leaving {
    pub bodies: Vec<usize>,
    pub way: V,
    pub speed: f64,
}
pub struct Parting {
    pub at: f64,
    pub leaves: Vec<Leaving>,
}
pub struct Flight {
    pub air: World,
    pub bodies: Vec<Body>,
    pub engines: Vec<Engine>,
    pub parts: Vec<Parting>,
    pub nose: Vec<(f64, f64)>,
    pub roll: f64,
    pub lit: f64,
    pub low: f64,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Group {
    pub bodies: Vec<usize>,
    pub fuel: Vec<f64>,
    pub since: f64,
    pub t: f64,
    pub p: V,
    pub v: V,
    pub turned: M,
    pub open: Vec<Option<f64>>,
    pub down: Option<f64>,
}
// source: ESTIMATE, drag of a blunt body and of a cylinder across the wind, over the whole range of speeds
const DRAG_FRONT: f64 = 0.45;
const DRAG_SIDE: f64 = 1.1;
// source: OURS, seconds; every asked time counts its steps from the same start
const STEP: f64 = 0.25;
// source: ESTIMATE, a falling stage swings into the wind within so many seconds once the wind presses with so many pascals
const SWINGS_IN: f64 = 25.0;
const SWINGS_AT: f64 = 4000.0;

impl Flight {
    fn mass_of(&self, g: &Group, i: usize) -> f64 {
        self.bodies[i].dry + g.fuel[i]
    }
    pub fn mass(&self, g: &Group) -> f64 {
        g.bodies.iter().map(|i| self.mass_of(g, *i)).sum()
    }
    pub fn centre(&self, g: &Group) -> V {
        g.bodies.iter().fold(V::default(), |s, i| s + self.bodies[*i].at * self.bodies[*i].dry + self.bodies[*i].fuel_at * g.fuel[*i]) * (1.0 / self.mass(g))
    }
    pub fn high(&self, g: &Group) -> f64 {
        g.p.len() - self.air.r
    }
    pub fn air_speed(&self, g: &Group) -> V {
        g.v - v(0.0, self.air.turn / self.air.r, 0.0).cross(g.p)
    }
    fn led(&self, g: &Group) -> bool {
        g.bodies.contains(&0)
    }
    fn nosed(&self, p: V, t: f64) -> M {
        let up = p.norm();
        let on = v(0.0, 1.0, 0.0).cross(up).norm();
        let (s, c) = along(&self.nose, t).to_radians().sin_cos();
        let nose = on * c + up * s;
        M::look(nose, on * s - up * c).mul(&M::rot(v(0.0, 0.0, 1.0), -self.roll))
    }
    pub fn start(&self) -> Group {
        let bodies: Vec<usize> = (0..self.bodies.len()).collect();
        let n = bodies.len();
        let mut g = Group {
            bodies,
            fuel: self.bodies.iter().map(|b| b.fuel).collect(),
            since: 0.0,
            t: 0.0,
            p: v(0.0, 0.0, self.air.r),
            v: v(self.air.turn, 0.0, 0.0),
            turned: M::ONE,
            open: vec![None; n],
            down: None,
        };
        g.p = v(0.0, 0.0, self.air.r + self.centre(&g).2 - self.low);
        g.v = v(0.0, self.air.turn / self.air.r, 0.0).cross(g.p);
        g.turned = self.nosed(g.p, 0.0);
        g
    }
    pub fn share(&self, g: &Group, e: &Engine, t: f64) -> f64 {
        let runs = g.bodies.contains(&e.on) && g.bodies.contains(&e.from) && g.fuel[e.from] > 0.0;
        if runs && e.share.first().is_some_and(|s| t >= s.0) && e.share.last().is_some_and(|s| t <= s.0) {
            along(&e.share, t)
        } else {
            0.0
        }
    }
    fn pull(&self, g: &Group, p: V, vel: V, t: f64) -> V {
        let m = self.mass(g);
        let high = p.len() - self.air.r;
        let thin = self.air.press(high) / 1.013e5;
        let mut f = p * (-self.air.mu() * m / p.len().powi(3));
        let nose = g.turned.2;
        for e in &self.engines {
            f += nose * (self.share(g, e, t) * (e.thrust - (e.thrust - e.sea) * thin))
        }
        let wind = vel - v(0.0, self.air.turn / self.air.r, 0.0).cross(p);
        let fast = wind.len();
        let along_ = if fast > 1e-6 { (nose.dot(wind) / fast).powi(2) } else { 1.0 };
        for i in &g.bodies {
            let b = &self.bodies[*i];
            let front = if b.hidden_by.iter().any(|h| g.bodies.contains(h)) { 0.0 } else { b.front };
            let mut area = front * DRAG_FRONT * along_ + b.side * DRAG_SIDE * (1.0 - along_);
            if !self.led(g) {
                for motor in b.motors.iter().filter(|m| t - g.since < m.burns) {
                    f += g.turned.ap(motor.dir) * motor.thrust
                }
                if let Some((c, open)) = b.chutes.iter().zip(&g.open).filter_map(|(c, o)| o.map(|o| (c, o))).last() {
                    area += c.drag * ((t - open) / c.fills).clamp(0.0, 1.0)
                }
            }
            f += wind * (-0.5 * self.air.dens(high) * fast * area)
        }
        f * (1.0 / m)
    }
    fn step(&self, g: &mut Group, dt: f64) {
        if g.down.is_some() {
            let still = v(0.0, self.air.turn / self.air.r, 0.0);
            g.p = M::rot(still, still.len() * dt).ap(g.p);
            g.v = still.cross(g.p);
            g.t += dt;
            return;
        }
        let a = self.pull(g, g.p, g.v, g.t);
        let (p2, v2) = (g.p + g.v * (0.5 * dt), g.v + a * (0.5 * dt));
        let a2 = self.pull(g, p2, v2, g.t + 0.5 * dt);
        let on_pad = g.since == 0.0 && g.t < 10.0 && self.high(g) < self.centre(g).2 - self.low + 0.01 && a2.dot(g.p) <= 0.0;
        for e in &self.engines {
            let used = self.share(g, e, g.t + 0.5 * dt) * e.thrust / (e.isp * super::super::size::G0) * dt;
            g.fuel[e.from] = (g.fuel[e.from] - used).max(0.0)
        }
        if !on_pad {
            g.p += v2 * dt;
            g.v += a2 * dt
        }
        g.t += dt;
        if self.led(g) {
            g.turned = self.nosed(g.p, g.t)
        } else {
            let b = &self.bodies[g.bodies[0]];
            let wind = self.air_speed(g);
            let pressed = 0.5 * self.air.dens(self.high(g)) * wind.len().powi(2);
            let held = if b.leads == 0.0 { 0.0 } else { pressed / (pressed + SWINGS_AT) };
            if b.spin.len() > 0.0 {
                g.turned = g.turned.mul(&M::rot(b.spin, b.spin.len() * dt * (1.0 - held)))
            }
            let (nose, to) = (g.turned.2, wind.norm() * b.leads);
            let axis = nose.cross(to);
            if held > 0.0 && axis.len() > 1e-9 {
                let off = axis.len().atan2(nose.dot(to));
                g.turned = M::rot(axis, off * (1.0 - (-held * dt / SWINGS_IN).exp())).mul(&g.turned)
            }
        }
        let high = self.high(g);
        if g.bodies.len() == 1 && self.air_speed(g).dot(g.p) < 0.0 {
            for (n, c) in self.bodies[g.bodies[0]].chutes.iter().enumerate() {
                if g.open[n].is_none() && high < c.below {
                    g.open[n] = Some(g.t)
                }
            }
        }
        if high <= 0.0 && g.t > 10.0 {
            g.down = Some(g.t);
            g.p = g.p.norm() * self.air.r
        }
    }
    pub fn carry(&self, mut g: Group, to: f64) -> Group {
        let whole = ((to - g.t) / STEP).floor().max(0.0) as usize;
        let from = g.t;
        for i in 0..whole {
            self.step(&mut g, STEP);
            g.t = from + STEP * (i + 1) as f64
        }
        if to > g.t {
            let rest = to - g.t;
            self.step(&mut g, rest);
            g.t = to
        }
        g
    }
    pub fn part(&self, g: &Group, parting: &Parting) -> Vec<Group> {
        let gone: Vec<usize> = parting.leaves.iter().flat_map(|l| l.bodies.iter().copied()).filter(|b| g.bodies.contains(b)).collect();
        let centre = self.centre(g);
        let some = |bodies: Vec<usize>| {
            let mut one = Group { bodies, since: parting.at, open: vec![None; self.bodies.len()], ..g.clone() };
            one.p = g.p + g.turned.ap(self.centre(&one) - centre);
            one
        };
        let mut all = vec![some(g.bodies.iter().copied().filter(|b| !gone.contains(b)).collect())];
        for l in parting.leaves.iter().filter(|l| l.bodies.iter().all(|b| g.bodies.contains(b))) {
            let mut one = some(l.bodies.clone());
            let (a, b) = (self.mass(&one), self.mass(&all[0]));
            let push = g.turned.ap(l.way) * (l.speed / l.way.len().max(1e-12) * a * b / (a + b));
            one.v += push * (1.0 / a);
            all[0].v += push * (-1.0 / b);
            all.push(one)
        }
        all
    }
    pub fn all(&self, t: f64) -> Vec<Group> {
        let mut groups = vec![self.start()];
        for parting in self.parts.iter().filter(|p| p.at <= t) {
            groups = groups
                .into_iter()
                .flat_map(|g| {
                    if parting.leaves.iter().any(|l| l.bodies.iter().all(|b| g.bodies.contains(b))) {
                        self.part(&self.carry(g, parting.at), parting)
                    } else {
                        vec![g]
                    }
                })
                .collect()
        }
        groups.into_iter().map(|g| self.carry(g, t)).collect()
    }
    pub fn place(&self, g: &Group) -> T {
        T::new(g.turned, g.p - g.turned.ap(self.centre(g)))
    }
}
