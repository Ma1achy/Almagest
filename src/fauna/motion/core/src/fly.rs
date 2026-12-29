//! Fliers. The body goes where the air pushes it: a wanted path asks for a force, the wings are tilted and beaten to give it, and what the wings cannot give is not flown.
//! Beat from Pennycuick 1996; legs give most of the take-off speed (Earls 2000); both SEARCH.
use crate::{late::*, m::*};
#[derive(Clone, Copy, Debug)] pub struct Flier { pub mass: f64, pub span: f64, pub area: f64, /** Height of the hips over the feet, standing. */ pub leg: f64, /** 0 flaps on .. 1 glides whenever it can. */ pub glide: f64, /** Shuts its wings between bursts (small birds). */ pub bounds: bool, /** Give of the wing tip: share of the half span bent up at 1 g. */ pub soft: f64, /** Skin and not feathers: bellies out under load and slackens when folded. */ pub skin: bool }
#[derive(Clone, Copy, Debug)] pub struct Air { pub g: f64, pub rho: f64 }
impl Flier {
    pub fn beat(&self, a: Air) -> f64 { self.mass.dpowf(0.375) * a.g.sqrt() * self.span.dpowf(-23.0 / 24.0) * self.area.dpowf(-1.0 / 3.0) * a.rho.dpowf(-0.375) }
    /// Speed at which level flight costs least for its way: lift coefficient about 0.7.
    pub fn cruise(&self, a: Air) -> f64 { (2.0 * self.mass * a.g / (a.rho * self.area * 0.7)).sqrt() }
    /// Slowest speed the wings can carry it without beating.
    pub fn stall(&self, a: Air) -> f64 { (2.0 * self.mass * a.g / (a.rho * self.area * 1.5)).sqrt() }
    /// Full angle of the beat at cruise, rad (67 b^-0.24 degrees, as in birds.md, PRIOR).
    pub fn stroke(&self) -> f64 { (67.0 * self.span.dpowf(-0.24)).min(130.0).to_radians() }
    /// Glide angle in still air: drag over lift for its slenderness.
    pub fn sink(&self) -> f64 { let ar = self.span * self.span / self.area; 1.0 / (1.15 * ar + 3.0) }
}
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Act { Stand, /** Leap and climb away along the heading. */ Up, /** Fly to a place at a speed, then on. */ To(V, f64), /** Come down on a place. */ Land(V), Hover(V) }
/// One wing. Angles in rad, + is up, leading edge down, back; `open` 0 folded 1 stretched; `bend` tip raised over half span; `belly` depth of the skin over its chord.
#[derive(Clone, Copy, Debug, Default)] pub struct Wing { pub up: f64, pub hand: f64, pub twist: f64, pub sweep: f64, pub open: f64, pub bend: f64, pub belly: f64 }
#[derive(Clone, Copy, Debug)] pub struct Pose { pub p: V, pub v: V, pub axes: R, pub wing: [Wing; 2], pub tail: f64, pub fan: f64, /** 0 legs under, 1 drawn up. */ pub tuck: f64, /** Legs reached forward to land. */ pub reach: f64, pub crouch: f64, /** Head turn against the body: it stays level and looks where it goes. */ pub head: R, pub phase: f64, pub power: f64, pub load: f64, pub down: bool, /** How full the chest is at rest, -1..1. */ pub breath: f64 }
pub struct Bird { pub k: Flier, pub air: Air, pub seed: u64, pub tick: i64, pub p: V, pub v: V, p0: V, v0: V, act: Act, since: f64, due: f64, pub yaw: f64, st: [(f64, f64); 8], st0: [(f64, f64); 8], phase: f64, phase0: f64, tip: Soft, on: bool, foot: f64, rest_z: f64, load: f64, hold: V }
// smooth numbers with their speeds: roll, pitch, power, open, tuck, reach, crouch, fan
const ROLL: usize = 0; const PITCH: usize = 1; const POWER: usize = 2; const OPEN: usize = 3; const TUCK: usize = 4; const REACH: usize = 5; const CROUCH: usize = 6; const FAN: usize = 7;
impl Bird {
    pub fn new(k: Flier, air: Air, seed: u64, feet: V, yaw: f64) -> Bird { let p = feet + Z * k.leg; let mut st = [(0.0, 0.0); 8]; st[PITCH].0 = 0.35; Bird { k, air, seed, tick: 0, p, v: O, p0: p, v0: O, act: Act::Stand, since: 0.0, due: 0.0, yaw, st, st0: st, phase: 0.02, phase0: 0.02, tip: Soft::default(), on: true, foot: feet.2, rest_z: 1e3, load: 1.0, hold: feet } }
    /// Already in the air.
    pub fn flying(k: Flier, air: Air, seed: u64, p: V, v: V) -> Bird { let mut b = Bird::new(k, air, seed, p, v.1.datan2(v.0)); b.p = p; b.p0 = p; b.v = v; b.v0 = v; b.on = false; b.act = Act::To(p + v * 1e4, v.len()); for (i, x) in [(OPEN, 1.0), (TUCK, 1.0), (POWER, 1.0), (PITCH, 0.06)] { b.st[i].0 = x; } b.st0 = b.st; b.phase = chance(seed, 4); b.phase0 = b.phase; b }
    pub fn run(&mut self, t: f64, order: &dyn Fn(f64) -> Act) { while (self.tick as f64) * DT < t - 1e-9 { let a = order(self.tick as f64 * DT); self.step(a); } }
    pub fn on_ground(&self) -> bool { self.on }
    fn small(&self) -> f64 { (self.k.mass / 0.3).dpowf(1.0 / 6.0) } // time scale of the body: seconds go with mass^(1/6)
    pub fn step(&mut self, act: Act) {
        let (k, air, g) = (self.k, self.air, self.air.g); if std::mem::discriminant(&act) != std::mem::discriminant(&self.act) { self.since = 0.0; self.due = 0.0; } self.act = act; self.since += DT; self.p0 = self.p; self.v0 = self.v; self.st0 = self.st; self.phase0 = self.phase; let ts = self.small(); let hz = k.beat(air); let vc = k.cruise(air); let mut want = [0.0, 0.35, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1]; let mut fast = 11.0 / ts;
        let crouch = 0.16 * ts; let leap = 0.095 * ts; let vj = (2.0 * g * k.leg * 3.2).sqrt().clamp(1.2, 3.4); // leap speed from the way the legs can push
        let mut a = O; let mut beat = 1.0;
        if self.on { match act {
            Act::Up | Act::To(..) | Act::Hover(..) => { let s = self.since; let el = 0.95f64; let dir = V(self.yaw.dcos() * el.dcos(), self.yaw.dsin() * el.dcos(), el.dsin()); if s < crouch { want[CROUCH] = 1.0; want[PITCH] = 0.10; want[OPEN] = smooth(0.35, 1.0, s / crouch); self.v = O; } else { let u = (s - crouch) / leap; want[CROUCH] = -0.35; want[PITCH] = 0.60; want[OPEN] = 1.0; want[POWER] = 1.45; let push = vj / leap * 1.5 * (1.0 - (2.0 * u - 1.0).dpowi(2)).max(0.0); a = dir * push; if u >= 1.0 { self.on = false; } } self.phase = if s < crouch { 0.0 } else { self.phase }; if s < crouch { beat = 0.0 } else { beat = 1.1 } fast = 22.0 / ts; }
            _ => { let sink = self.p.2 - (self.foot + k.leg); want[CROUCH] = 0.0; let w = 13.0 / ts; a = V(-self.v.0 * 14.0 / ts, -self.v.1 * 14.0 / ts, -w * w * sink - 1.3 * w * self.v.2); want[OPEN] = if self.rest_z > 0.35 * ts { 0.0 } else { 0.9 }; want[POWER] = if self.rest_z > 0.2 * ts { 0.0 } else { 0.6 }; self.rest_z += DT; fast = 9.0 / ts; beat = if self.rest_z > 0.35 * ts { 0.0 } else { 1.0 }; } } }
        else {
            let h = V(self.yaw.dcos(), self.yaw.dsin(), 0.0); let sp = self.v.len().max(0.1); let mut slow = 1.0; let mut goal_v = match act { Act::Up => { let s = smooth(0.0, 2.2 * ts, self.since); (h * mix(0.75, 0.97, s) + Z * mix(0.45, 0.22, s)) * mix(0.72 * vc, vc, s) } Act::To(q, u) => { let d = q - self.p; d.unit() * u } Act::Hover(q) => { let d = q - self.p; d * (1.2 / ts).min(vc / d.len().max(0.1)) } Act::Stand => h * vc, Act::Land(_) => O };
            if let Act::Land(q) = act { let q = q + Z * k.leg; let d = q - self.p; if self.due == 0.0 { self.due = (1.75 * d.len() / sp.max(0.45 * vc)).max(0.9 * ts); } let left = self.due - self.since; let end = V(d.0, d.1, 0.0).unit() * (0.10 * vc) - Z * 0.35; if left < 0.10 * ts { let l = left.max(DT); a = (d * (1.0 / l) - self.v) * (1.0 / l.max(0.05)); if left <= DT * 0.5 || d.len() < 0.02 * k.span { self.on = true; self.foot = q.2 - k.leg; self.rest_z = 0.0; self.act = Act::Stand; } } else { a = d * (6.0 / (left * left)) - (self.v * 4.0 + end * 2.0) * (1.0 / left); } // the push that ends at the place, at the end speed, just when time is up
                let near = 1.0 - smooth(0.3 * ts, 1.1 * ts, left); slow = near; want[REACH] = near; want[TUCK] = 1.0 - near; want[FAN] = 0.25 + 0.75 * near; want[PITCH] = mix(0.05, 1.0, near); want[POWER] = mix(0.35, 1.35, near); goal_v = O; }
            else { let mut d = goal_v - self.v; let la = d.len(); let most = 0.75 * g; if la * 1.6 / ts > most { d = d * (most * ts / 1.6 / la); } a = d * (1.6 / ts); want[TUCK] = 1.0; }
            // turning is done by leaning the lift, so no more than the bank it can hold
            let f = self.v.unit(); let flat = a.off(f); let side = V(-f.1, f.0, 0.0).unit(); let lat = flat.dot(side).clamp(-1.6 * g, 1.6 * g); let vert = g + (a - side * a.dot(side)).2; want[ROLL] = -(lat).datan2(vert.max(0.35 * g)); let thrust = a.dot(f) + g * f.2 + g * k.sink() * (0.55 * (sp / vc).dpowi(2) + 0.45 * (vc / sp.max(0.35 * vc)).dpowi(2)); let lift = (vert * vert + lat * lat).sqrt() / g; self.load += (lift - self.load) * (1.0 - (-DT * 9.0 / ts).dexp());
            if !matches!(act, Act::Land(_)) { let slowp = smooth(0.95 * vc, 0.35 * vc, sp); let need = thrust / (g * 0.16) + 1.1 * slowp; let mut p = need.clamp(0.0, 1.45); if p < 0.30 && k.glide > 0.2 { p = 0.0; } else { p = p.max(0.55); }
                // rests between bursts: gliders set their wings, small birds shut them
                let steady = (a.len() < 0.35 * g) && sp > 0.8 * vc; let per = 2.6 * ts * (1.0 + k.glide); let c = frac((self.tick as f64 * DT) / per * (0.9 + 0.2 * chance(self.seed, 6)) + chance(self.seed, 5)); let rest = if k.bounds { 0.45 } else { 0.55 * k.glide }; if steady && c > 1.0 - rest { p = 0.0; if k.bounds { want[OPEN] = 0.08; a += -Z * (0.75 * g); } } else if steady && k.bounds { a += Z * (0.62 * g * rest / (1.0 - rest)); p = 1.1; } want[POWER] = p; if !(k.bounds && p == 0.0 && steady) { want[OPEN] = 1.0; }
                /* the body lies flatter than the climb: the wings are turned to the air, not the trunk */ want[PITCH] = f.2.clamp(-1.0, 1.0).dasin() * if matches!(act, Act::Hover(_)) { 1.0 } else { 0.6 } + 0.05 + slowp * if matches!(act, Act::Hover(_)) { 0.85 } else { 0.22 }; want[FAN] = 0.08 + 0.8 * slowp + 0.3 * lat.abs() / g; } else { want[OPEN] = 1.0; }
            let _ = slow; if self.v.flat().len() > 0.25 { let y = self.v.1.datan2(self.v.0); self.yaw += wrap(y - self.yaw) * (1.0 - (-DT * 8.0 / ts).dexp()); }
        }
        self.v += a * DT; self.p += self.v * DT; if self.on && matches!(act, Act::Stand) { if self.rest_z > 1.5 * ts { self.v = O; self.p.2 = self.foot + k.leg; } self.hold = self.p; }
        for i in 0..8 { let w = match i { ROLL => 9.0 / ts, OPEN => 16.0 / ts, POWER => 10.0 / ts, CROUCH => 24.0 / ts, _ => fast }; let (mut x, mut v) = self.st[i]; spring(&mut x, &mut v, want[i], w, 0.88, DT); self.st[i] = (x, v); }
        let pw = self.st[POWER].0; let quick = mix(1.0, 1.22, smooth(1.0, 1.45, pw)); self.phase += hz * quick * beat * smooth(0.0, 0.25, pw + if self.on { 0.3 } else { 0.0 }) * DT;
        // the tip gives under the push of the air and springs back late
        let push = self.wing_push(self.phase, pw); self.tip.step(Z * (-push * TAU * TAU * (2.6 * hz).dpowi(2) * 0.5 * k.span * k.soft), 2.6 * hz, 0.30); self.tick += 1;
    }
    /// Lift now over weight: the down stroke carries most, the up stroke little.
    fn wing_push(&self, ph: f64, power: f64) -> f64 { let s = (TAU * ph).dsin(); let q = power.clamp(0.0, 1.45); if self.on { return 0.15 * q * s.max(0.0); } self.load * (1.0 - 0.75 * q.min(1.0)) + 2.0 * self.load * q * (0.55 * s.max(0.0).dpowf(0.8) + 0.05) }
    /// Reads the bird at time t inside the last step.
    pub fn frame(&self, t: f64) -> Pose {
        let s = sat(t * HZ - (self.tick - 1) as f64); let q = |i: usize| hermite1(self.st0[i].0, self.st0[i].1, self.st[i].0, self.st[i].1, DT, s); let p = hermite(self.p0, self.v0, self.p, self.v, DT, s); let ph = mix(self.phase0, self.phase, s); let k = &self.k; let pw = q(POWER).max(0.0); let hz = k.beat(self.air); let a = TAU * ph;
        // the body is thrown up by each down stroke and sinks between: twice the sum of the push
        let heave = if self.on { 0.0 } else { self.air.g * 0.9 * pw.min(1.0) / (TAU * hz).dpowi(2) * -(a).dsin() }; let half = 0.5 * k.stroke() * pw.min(1.45); let rise = (-a.dsin()).max(0.0); let fall = a.dsin().max(0.0); let open = q(OPEN); let slow = smooth(0.95, 1.4, pw); let ar = k.span * k.span / k.area; let fold = (0.45 - 0.22 * smooth(8.0, 14.0, ar)) * pw.min(1.0) * if k.skin { 0.8 } else { 1.0 };
        // down stroke goes forward and down, up stroke back and folded: the tip draws an egg, not a line; at low speed the wing sweeps to and fro more level
        let bend = self.tip.at(s).2 / (0.5 * k.span); let load = self.wing_push(ph, pw); let roll = q(ROLL); let w = |side: f64| { let dr = (self.st[ROLL].1 * 0.05).clamp(-0.25, 0.25) * side; Wing { up: 0.10 + (0.04 + half * a.dcos() * 0.95) + dr, hand: pw * (0.38 * (a - 0.9).dcos() - 0.10) - 0.03, twist: pw * (0.24 * fall - 0.20 * rise) + 0.02 - 0.45 * slow * fall.max(0.3) + dr * 0.6, sweep: 0.05 + 0.26 * pw * rise - 0.20 * pw * fall * (0.4 + 0.6 * slow) + 0.30 * (1.0 - open).max(0.0), open: (open * (1.0 - fold * rise.dpowf(0.8))).clamp(0.0, 1.0), bend, belly: if k.skin { 0.04 + 0.07 * load.min(2.5) } else { 0.02 + 0.015 * load.min(3.0) } } };
        let pitch = q(PITCH) + 0.05 * pw * (a - 0.6).dsin(); let axes = R::euler(self.yaw, pitch, roll); // a standing bird looks about in quick turns and breathes; both come from the time alone and fade as it crouches to go
        let calm = if self.on && self.rest_z >= 0.0 { 1.0 - smooth(0.0, 0.25, q(CROUCH)) } else { 0.0 }; let (gy, gp) = crate::alive::gaze(t, 1.1 * self.small(), 0.75, self.seed); let br = calm * crate::alive::breath(t * crate::alive::breath_hz(k.mass, 0.0), self.seed);
        let look = R::euler(self.yaw + calm * gy, calm * gp + if self.on { 0.0 } else { 0.5 * self.v.unit().2.clamp(-0.6, 0.6) }, 0.25 * roll); let head = R(axes.back(look.0), axes.back(look.1), axes.back(look.2));
        Pose { p: p + Z * (heave - q(CROUCH) * 0.55 * k.leg * if self.on { 1.0 } else { 0.0 }), v: self.v, axes, wing: [w(1.0), w(-1.0)], tail: -(0.10 + 0.15 * q(REACH)) * q(FAN) + 0.10 * pw * (a - 1.2).dsin(), fan: q(FAN).clamp(0.0, 1.0), tuck: sat(q(TUCK)), reach: sat(q(REACH)), crouch: q(CROUCH), head, phase: ph, power: pw, load, down: self.on, breath: br }
    }
}
