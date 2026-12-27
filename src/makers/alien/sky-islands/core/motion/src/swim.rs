//! Swimmers. The stroke makes the speed: a body wave, a row of paddles or a closing bell gives a push, drag takes it back, and the speed is what is left over.
use crate::{late::*, m::*};
/// Beat and side swing for a length and speed: speed = 3.3 A f with swing A = 0.2 L (Sanchez-Rodriguez 2023, SEARCH; the numbers as in `makers/alien-seas/core/planet-ocean/src/alien/swim.rs`).
pub fn beat(len: f64, v: f64) -> (f64, f64) { let a = 0.2 * len; (v / (3.3 * a), a) }
/// Middle line of a swimming body, x 0 nose .. 1 tail, as shares of its length. power 1 steady; turn bends it (+ left). eel 0: only the tail, 1: the whole body.
pub fn line(x: f64, phase: f64, power: f64, turn: f64, eel: f64) -> f64 { let a = mix(0.02 - 0.0825 * x + 0.1625 * x * x, 0.02 + 0.08 * x, eel); power * a * (TAU * (x * mix(0.95, 1.6, eel) - phase)).sin() + turn * 0.5 * (x - 0.35).powi(2) * if x > 0.35 { 1.0 } else { 0.6 } }
/// A ray or paddle hinged at its root and pushed through water. It swings by `angle` (rad now) with `rate` (rad/s) at beat w (rad/s); where the water is slower than the root the
/// blade trails: more toward the tip and most in the middle of the stroke. Returns the angle of the blade at share s. limp 0 stiff .. 1 like cloth.
pub fn ray(angle: f64, rate: f64, w: f64, s: f64, limp: f64) -> f64 { angle - limp * 1.15 * s.powf(1.6) * rate / w }
/// A stroke that pushes down for `down` of its round and comes back slower or faster; -1..1, with its rate per radian of phase. Smooth at both ends.
pub fn stroke(ph: f64, down: f64) -> (f64, f64) { let x = frac(ph); let f = |x: f64| if x < down { (PI * x / down).cos() } else { -(PI * (x - down) / (1.0 - down)).cos() }; let e = 1e-4; (f(x), (f(frac(x + e)) - f(frac(x - e + 1.0))) / (2.0 * e * TAU)) }
/// A giant that rows with paddles in pairs. Beats fall as length^-0.53 (rorquals, Gough 2019, SEARCH), a fifth of a beat a second at 20 m (PRIOR).
#[derive(Clone, Copy, Debug)] pub struct Giant { pub len: f64, pub pairs: usize, pub seed: u64 }
#[derive(Clone, Copy, Debug)] pub struct Paddle { /** Root angle up (+) and its rate over the beat. */ pub up: f64, pub rate: f64, /** Blade turned against the flow: + leading edge down. */ pub twist: f64, /** Drawn back. */ pub sweep: f64, /** Push now, 0..1. */ pub push: f64 }
#[derive(Clone, Copy, Debug)] pub struct Hull { pub p: V, pub axes: R, pub v: f64, /** Bend of the hull per radian of phase: up and to the left. */ pub curve: f64, pub phase: f64 }
impl Giant {
    pub fn hz(&self) -> f64 { 0.98 * self.len.powf(-0.53) }
    pub fn speed(&self) -> f64 { 2.0 * (self.len / 20.0).powf(0.08) }
    /// Rounds of the stroke done by time t: never quite even, and now and then a long glide.
    pub fn phase(&self, t: f64) -> f64 { let f = self.hz(); let s = self.seed; f * t + 0.16 * wander(t * f * 0.45, s ^ 1) + 0.05 * wander(t * f * 1.1, s ^ 2) }
    /// How strong the strokes are now, 0.35 gliding .. 1.
    pub fn effort(&self, t: f64) -> f64 { 0.35 + 0.65 * smooth(-0.55, 0.05, wander(t * self.hz() * 0.31, self.seed ^ 3)) }
    /// Paddle i counted from the front. The wave runs from the back forward, so each blade meets water the one behind has left still.
    pub fn paddle(&self, t: f64, i: usize, side: f64) -> Paddle { let n = self.pairs.max(2) as f64; let ph = self.phase(t) + 0.62 * i as f64 / (n - 1.0) + if side > 0.0 { 0.0 } else { 0.035 }; let e = self.effort(t) * (0.94 + 0.12 * chance(self.seed, i as u64 * 2 + (side > 0.0) as u64)); let (c, r) = stroke(ph, 0.44); let push = (-r).max(0.0) / 1.15; Paddle { up: 0.06 + 0.50 * e * c, rate: 0.50 * e * r, twist: e * (0.42 * push - 0.55 * r.max(0.0)), sweep: 0.20 + e * (0.16 - 0.24 * (TAU * (ph - 0.12)).sin()), push: push * e } }
    /// Push of all blades now over its mean.
    fn drive(&self, t: f64) -> f64 { let mut s = 0.0; for i in 0..self.pairs { s += self.paddle(t, i, 1.0).push + self.paddle(t, i, -1.0).push; } s / (2.0 * self.pairs as f64) }
    /// Where the hull is. A push of the water moves so great a mass slowly: speed lags the strokes by the time it takes drag to stop it (its length over 0.09 of its speed).
    pub fn hull(&self, t: f64, start: V, yaw: f64) -> Hull { let v0 = self.speed(); let f = self.hz(); let s = self.seed; let w = TAU * f; let ph = self.phase(t); let e = self.effort(t);
        let bendy = |t: f64| 0.35 * wander(t * f * 0.10, s ^ 5) + 0.05 * t * f * (chance(s, 11) - 0.5); let y = yaw + bendy(t); let dy = (bendy(t + 0.5) - bendy(t - 0.5)) * 1.0; // place: way along a slowly turning course, by a sum with a fixed number of parts
        let n = 24; let mut p = start; for i in 0..n { let u = t * (i as f64 + 0.5) / n as f64; let a = yaw + bendy(u); let rise = 0.05 * wander(u * f * 0.13, s ^ 7); p += V(a.cos(), a.sin(), rise) * (v0 * t / n as f64); }
        // each round of strokes throws it forward and up a little: once a beat, since the wave of blades does not quite cancel
        let (sn, cs) = (TAU * ph).sin_cos(); let surge = 0.10 * v0 / w * e; let heave = 0.0065 * self.len * e; let ax = R::euler(y, 0.05 * wander(t * f * 0.13, s ^ 7) * 0.8 + 0.020 * e * cs, -dy * 0.9 + 0.035 * wander(t * f * 0.4, s ^ 9)); p += ax.of(V(surge * sn, 0.0, heave * (TAU * ph - 0.9).sin())); let _ = self.drive(t);
        Hull { p, axes: ax, v: v0 * (1.0 + 0.10 * e * cs), curve: dy, phase: ph } }
    /// Middle line at share u from the nose: the back lifts with the wave of blades, later toward the tail; the hull lies into its turn.
    pub fn spine(&self, t: f64, u: f64) -> V { let e = self.effort(t); let ph = self.phase(t); let y = self.hull(t, O, 0.0).curve; let l = self.len; let a = (0.010 + 0.052 * smooth(0.25, 1.0, u) * (0.4 + 0.6 * u)) * e; let c = u - 0.35; V(0.0, l * (-y * 2.2 * c * c.abs() + 0.010 * u * wander(t * self.hz() * 0.8 - u, self.seed ^ 13)), l * a * (TAU * (0.55 * u - ph) + 0.6).sin()) }
}
/// A bell that closes, pushes water out and drifts on while its own spring opens it again (Gemmell 2013: about a third of the way comes for nothing on the opening, SEARCH).
#[derive(Clone, Copy, Debug)] pub struct Bell { /** Width at rest, height over width, m. */ pub wide: f64, pub fine: f64, /** Density of water. */ pub rho: f64, pub seed: u64 }
pub struct Jelly { pub b: Bell, pub tick: i64, pub p: V, pub up: V, pub v: V, p0: V, v0: V, up0: V, /** How far closed, 0..1, and its rate. */ pub c: f64, pub dc: f64, c0: f64, dc0: f64, pub phase: f64, ring: f64, pub threads: Vec<(Chain, f64, f64)>, tilt: V, period: f64, /** 1 swims, 0 lets itself sink. */ pub will: f64, /** How much of the ring of water it left behind it rides on while it opens. */ pub catch: f64 }
#[derive(Clone, Copy, Debug)] pub struct BellAt { pub p: V, pub axes: R, pub c: f64, pub dc: f64, pub v: V }
impl Bell { /** Rounds a second: small bells quick, great ones slow (`makers/alien-seas/core/planet-ocean/src/alien/swim.rs`). */ pub fn hz(&self) -> f64 { 0.27 * self.wide.powf(-0.6) }
    /// Radius and height (from the crown, down is -) of the bell wall at share u from crown to rim, in m. The rim comes last on closing and turns out as it opens.
    pub fn wall(&self, u: f64, c: f64, dc: f64) -> (f64, f64) { let w = 0.5 * self.wide; let h = self.fine * self.wide; let late = (c - 0.055 * u * dc).clamp(-0.12, 1.1); let s = u * PI * 0.5; let flip = 0.10 * u.powi(6) * (-dc).clamp(-1.6, 1.6); let r = w * s.sin().powf(0.82) * (1.0 - 0.36 * late * u.powf(1.3)) + w * flip * 0.55; let z = -h * (1.0 - s.cos().max(0.0).powf(0.9)) * (1.0 + 0.20 * late) + w * flip * 0.45 - 0.08 * w * late * u.powi(3); (r, z) }
    pub fn volume(&self, c: f64) -> f64 { let r = 0.5 * self.wide * (1.0 - 0.36 * c); 0.62 * PI * r * r * self.fine * self.wide * (1.0 + 0.20 * c) } }
impl Jelly {
    pub fn new(b: Bell, p: V, up: V, threads: usize, long: f64) -> Jelly { let mut q = Jelly { b, tick: 0, p, up: up.unit(), v: O, p0: p, v0: O, up0: up.unit(), c: 0.0, dc: 0.0, c0: 0.0, dc0: 0.0, phase: chance(b.seed, 1), ring: 0.0, threads: vec![], tilt: O, period: 1.0 / b.hz(), will: 1.0, catch: 1.3 }; for i in 0..threads { let a = TAU * (i as f64 + 0.3 * chance(b.seed, 60 + i as u64)) / threads as f64; let l = long * b.wide * (0.6 + 0.4 * chance(b.seed, 80 + i as u64)); let mut c = Chain::thread(l, 14, 0.05, 9.0); c.lay(q.rim(a, 0.97), R::look(q.up.cross(X), q.up)); q.threads.push((c, a, 0.97)); } q }
    /// Moves it, with all that hangs on it, without a change of motion.
    pub fn shift(&mut self, d: V) { self.p += d; self.p0 += d; for (c, _, _) in &mut self.threads { for p in c.p.iter_mut().chain(c.q.iter_mut()) { *p += d; } } }
    fn axes(up: V) -> R { let x = if up.0.abs() < 0.9 { X.off(up).unit() } else { Y.off(up).unit() }; R(x, up.cross(x), up) }
    fn rim(&self, a: f64, u: f64) -> V { let (r, z) = self.b.wall(u, self.c, self.dc); let x = Jelly::axes(self.up); self.p + x.of(V(r * a.cos(), r * a.sin(), z)) }
    pub fn run(&mut self, t: f64, flow: &dyn Fn(V, f64) -> V) { while (self.tick as f64) * DT < t - 1e-9 { self.step(flow); } }
    pub fn step(&mut self, flow: &dyn Fn(V, f64) -> V) {
        let t = self.tick as f64 * DT; let b = self.b; self.p0 = self.p; self.v0 = self.v; self.up0 = self.up; self.c0 = self.c; self.dc0 = self.dc; let k = self.phase.floor(); self.phase += DT / self.period; if self.phase.floor() > k { self.period = 1.0 / b.hz() * (0.86 + 0.34 * chance(b.seed ^ 0x99, self.phase.floor() as u64)); let q = self.phase.floor() as u64; self.tilt = V(chance(b.seed, q * 2 + 7) - 0.5, chance(b.seed, q * 2 + 8) - 0.5, 0.0) * 0.5; }
        // muscle closes it for a quarter of the round; its own spring opens it, slower, against the water
        let x = frac(self.phase); let pull = self.will * smooth(0.0, 0.10, x) * (1.0 - smooth(0.24, 0.36, x)); let w = TAU * b.hz(); let (stiff, damp) = if pull > 0.0 && x < 0.36 { (2.9 * w, 0.85) } else { (1.45 * w, 0.85) }; spring(&mut self.c, &mut self.dc, 1.45 * pull, stiff, damp, DT); if self.c > 1.0 { self.c = 1.0; self.dc = self.dc.min(0.0); }
        let dv = (b.volume(self.c + 1e-4) - b.volume(self.c - 1e-4)) / 2e-4 * self.dc; let r = 0.5 * b.wide * (1.0 - 0.36 * self.c); let mouth = PI * r * r * mix(0.5, 0.30, sat(b.fine)); let out = (-dv).max(0.0); let into = dv.max(0.0); let row = 0.42 - 0.14 * sat(b.fine); // a flat bell rows a whole ring of water, a tall one sends a jet
        self.ring += (out - self.ring) * (1.0 - (-DT / (0.22 / b.hz())).exp()); let push = b.rho * (row * out * out - 0.25 * into * into) / mouth + if into > 0.0 { self.catch * b.rho * self.ring * into / mouth } else { 0.0 };
        let body = b.rho * b.volume(0.4) * 1.35; let u = self.v - flow(self.p, t); let ax = u.dot(self.up); let ar = PI * r * r; let cd = 1.0 + 0.9 * (1.0 - self.c); /* an open bell is a parachute, a closed one slips through */ let drag = self.up * (0.5 * b.rho * cd * ar * ax * ax.abs()) + (u - self.up * ax) * (0.5 * b.rho * 1.1 * b.wide * b.fine.max(0.4) * b.wide * u.off(self.up).len() + 0.02 * body); let a = (self.up * push - drag) * (1.0 / body) - Z * 0.004; self.v += a * DT; self.p += self.v * DT;
        // it steers by closing one side a little sooner, and rights itself
        let goal = (Z + self.tilt).unit(); let turn = (goal - self.up).off(self.up) * (1.0 - (-DT * (0.10 + 1.2 * self.dc.max(0.0) * 0.25) * b.hz() * 1.6).exp()); self.up = (self.up + turn).unit(); self.tick += 1;
        let ax = Jelly::axes(self.up); let hold: Vec<(V, V)> = self.threads.iter().map(|(c, a, u)| { let p = self.rim(*a, *u); (p, (p - c.p[0]) * (1.0 / DT)) }).collect(); for ((c, _, _), (p, v)) in self.threads.iter_mut().zip(hold) { c.step(p, v, ax, 9.81, &|q| flow(q, t)); }
    }
    pub fn at(&self, t: f64) -> BellAt { let s = sat(t * HZ - (self.tick - 1) as f64); BellAt { p: hermite(self.p0, self.v0, self.p, self.v, DT, s), axes: Jelly::axes(mixv(self.up0, self.up, s).unit()), c: hermite1(self.c0, self.dc0, self.c, self.dc, DT, s), dc: mix(self.dc0, self.dc, s), v: self.v } }
}
#[cfg(test)] mod tests { use super::*;
    fn swim(b: Bell, catch: f64) -> (f64, f64, f64) { let mut j = Jelly::new(b, O, Z, 0, 1.0); j.catch = catch; let still = |_: V, _: f64| O; j.run(20.0, &still); let p = j.p; let (mut lo, mut hi) = (9.0f64, 0.0f64); for i in 0..1200 { j.run(20.0 + i as f64 / 60.0, &still); let v = j.v.dot(j.up); lo = lo.min(v); hi = hi.max(v); } (((j.p - p).len()) / 20.0, lo, hi) }
    #[test] fn a_bell_pushes_and_coasts() { for (w, f) in [(0.42, 0.52), (0.12, 0.9), (0.45, 0.3), (1.2, 0.5)] { let b = Bell { wide: w, fine: f, rho: 1025.0, seed: 4 }; let (v, lo, hi) = swim(b, 1.3); let (v0, _, _) = swim(b, 0.0); println!("bell {w} m: {:.3} m/s = {:.2} widths a second, {:.3} to {:.3}; without the ride on its ring {:.0} % less", v, v / w, lo, hi, (1.0 - v0 / v) * 100.0); assert!(v / w > 0.1 && v / w < 2.0 && hi > 1.5 * v && lo < 0.75 * v, "{w} {v} {lo} {hi}"); assert!(1.0 - v0 / v > 0.08 && 1.0 - v0 / v < 0.45); } }
    #[test] fn a_limp_ray_trails() { let (a, r) = (0.0, 1.0); assert!(ray(a, r, 1.0, 1.0, 0.8) < ray(a, r, 1.0, 0.2, 0.8)); assert_eq!(ray(0.3, 0.0, 1.0, 1.0, 1.0), 0.3); }
    #[test] fn a_giant_keeps_its_way() { let g = Giant { len: 40.0, pairs: 9, seed: 6 }; let mut p = g.hull(30.0, O, 0.0); let mut jump: f64 = 0.0; for i in 1..1800 { let q = g.hull(30.0 + i as f64 / 60.0, O, 0.0); jump = jump.max((q.p - p.p).len() * 60.0 / g.speed()); p = q; } println!("fastest step {jump:.2} of its mean speed"); assert!(jump < 1.6 && jump > 1.0); }
}
