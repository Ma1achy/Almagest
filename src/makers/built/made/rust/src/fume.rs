use crate::craft::{
    fire::{Entry, Jet, Smoke},
    math::*,
    scenes::Torch,
    size::Burn,
    staging::Burner,
};
pub const JET: u32 = 4;
pub const SMOKE: u32 = 5;
pub const ENTRY: u32 = 6;
pub const TORCH: u32 = 7;
struct Words(Vec<u32>);
impl Words {
    fn f(&mut self, x: f64) -> &mut Self {
        self.0.push((x as f32).to_bits());
        self
    }
    fn v(&mut self, q: V) -> &mut Self {
        self.f(q.0).f(q.1).f(q.2)
    }
    fn u(&mut self, x: usize) -> &mut Self {
        self.0.push(x as u32);
        self
    }
}
fn wide(j: &Jet) -> f64 {
    (0..=40).map(|i| j.edge(j.long * i as f64 / 40.0)).fold(0.0, f64::max) * 1.35
}
fn kind(b: Burn) -> usize {
    match b {
        Burn::Solid => 0,
        Burn::Hydrogen => 1,
        Burn::Methane => 2,
        Burn::Kero => 3,
        Burn::Alcohol => 4,
        Burn::Storable => 5,
        Burn::Nuclear => 6,
        _ => 7,
    }
}
pub fn jet(j: &Jet) -> Vec<u32> {
    let burn = kind(j.b);
    let mut w = Words(vec![JET]);
    w.v(j.p)
        .v(j.dir)
        .v(j.x)
        .v(j.y)
        .f(j.re)
        .f(j.all)
        .f(j.t0)
        .f(j.rho)
        .f(j.grit)
        .f(j.mach)
        .f(j.over)
        .f(j.pa)
        .f(j.speed)
        .f(j.time)
        .f(j.long)
        .f(j.theta)
        .f(j.film)
        .f(j.on)
        .f(wide(j))
        .u(j.seed as usize)
        .u(burn)
        .u(j.at.len());
    for a in &j.at {
        w.f(a.0).f(a.1);
    }
    w.0
}

fn eighth(x: f32) -> u32 {
    if x <= 0.0 {
        0
    } else {
        ((x.log2() + 14.0) * 8.0 + 1.0).round().clamp(0.0, 255.0) as u32
    }
}
fn depth(x: f32) -> u32 {
    ((x / 42.0).clamp(0.0, 1.0).sqrt() * 255.0).round() as u32
}
pub fn smoke(
    s: &Smoke,
    n: [usize; 3],
    cell: f64,
    dens: &[f32],
    pale: &[f32],
    sun: &[f32],
    sky: &[f32],
    glow: &[[f32; 3]],
) -> Vec<u32> {
    let mut w = Words(vec![SMOKE]);
    let most = dens.iter().fold(1e-9f32, |a, &b| a.max(b));
    w.v(s.lo).u(n[0]).u(n[1]).u(n[2]).f(cell).f(s.g).f(s.fine).v(s.drift).f(most as f64).u(s.seed as usize);
    for i in 0..dens.len() {
        w.0.push(
            ((dens[i] / most).clamp(0.0, 1.0).sqrt() * 65535.0).round() as u32
                | ((pale[i].clamp(0.0, 1.0) * 255.0).round() as u32) << 16
                | depth(sun[i]) << 24,
        );
        w.0.push(depth(sky[i]) | eighth(glow[i][0]) << 8 | eighth(glow[i][1]) << 16 | eighth(glow[i][2]) << 24)
    }
    w.0
}
pub fn entry(e: &Entry) -> Vec<u32> {
    let (x, y) = frame(e.dir);
    let mut w = Words(vec![ENTRY]);
    w.v(e.p).v(e.dir).v(x).v(y).f(e.r).f(e.speed).f(e.rho).f(e.time).f(e.long).f(Entry::heat(e.r * 1.9, e.speed, e.rho).1);
    w.0
}
pub fn torch(t: &Torch) -> Vec<u32> {
    let mut w = Words(vec![TORCH]);
    let light = t.jet * 1e-4 * 0.093 / 1e3;
    let vol = PI * t.r * t.r * t.long * 0.10;
    w.v(t.p).v(t.dir).f(t.r).f(t.long).f((light / vol / (4.0 * PI)).min(4e3 / t.r));
    w.0
}
pub fn burner(b: &Burner) -> Vec<f64> {
    let j = &b.pressed[0].jet;
    let mut o = vec![b.body as f64, kind(j.b) as f64, j.at.len() as f64];
    for q in [j.p, j.dir, j.x, j.y] {
        o.extend([q.0, q.1, q.2])
    }
    o.extend([j.re, j.all, j.t0, j.rho, j.grit, j.speed, j.film]);
    o.extend(j.at.iter().flat_map(|a| [a.0, a.1]));
    o.push(b.pressed.len() as f64);
    o.extend(b.pressed.iter().flat_map(|p| [p.pa, p.jet.over, p.jet.mach, p.jet.theta, p.jet.long, wide(&p.jet), p.klm, p.middle]));
    o.push(b.burns.len() as f64);
    o.extend(b.burns.iter().flatten());
    o
}
