use crate::{gait::*, rig::*};
use crate::body::{
    body::Body,
    bones::{Bones, Fr},
};
use motion::math::*;
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mode {
    Walk,
    Slither { len: f64, wave: f64, amp: f64, v: f64 },
    Loop { len: f64, v: f64 },
    Roll { r: f64, v: f64 },
    Swim { len: f64, v: f64, amp: f64, flat: bool, high: f64 },
    Fly { hz: f64, v: f64, stroke: f64, glide: f64, high: f64 },
    Hang,
    Root,
}
pub fn flip(p: V) -> V {
    V(p.0, p.1, -p.2)
}
fn ff(p: F) -> F {
    crate::body::vector::V(p.0, p.1, -p.2)
}
pub fn flip_frame(f: &Fr) -> Fr {
    Fr { p: ff(f.p), a: ff(f.a), f: ff(f.f), o: ff(f.o) }
}
pub fn flipped(b: &Bones) -> Bones {
    let mut b = b.clone();
    for x in &mut b.b {
        x.rest = flip_frame(&x.rest);
    }
    b
}
impl Mode {
    pub fn hangs(&self) -> bool {
        *self == Mode::Hang
    }
    pub fn flies(&self) -> bool {
        matches!(self, Mode::Fly { .. } | Mode::Swim { .. })
    }
    pub fn read(b: &Body, com: V, mass: f64, g: f64) -> Mode {
        let feet = b.marks.iter().any(|m| m.name.starts_with("foot"));
        let rest = b.bones.rest();
        let mid: Vec<f64> = b
            .bones
            .b
            .iter()
            .zip(&rest)
            .filter(|(x, _)| x.side == 0.0)
            .flat_map(|(x, r)| [r.p.0 as f64, r.at(x.len, 0.0, 0.0).0 as f64])
            .collect();
        let len = (mid.iter().fold(-1e9f64, |a, b| a.max(*b)) - mid.iter().fold(1e9f64, |a, b| a.min(*b))).max(0.02);
        let Some(l) = b.lines.iter().find(|l| l.kind == "go") else { return if feet { Mode::Walk } else { Mode::Root } };
        let k = |n: &str, d: f64| l.num(n).map(|x| x as f64).unwrap_or(d);
        let rho = k("air", 1.2);
        match l.name.as_str() {
            "slither" => {
                Mode::Slither { len, wave: k("wave", 1.6), amp: k("amp", 0.13), v: k("v", 0.30 * (g * len * 0.25).sqrt()) }
            }
            "loop" => Mode::Loop { len, v: k("v", 0.10 * (g * len).sqrt()) },
            "roll" => {
                let r = k("r", com.2.max(0.02));
                Mode::Roll { r, v: k("v", (0.20 * g * r).sqrt()) }
            }
            "swim" => Mode::Swim {
                len,
                v: k("v", 0.9 * mass.max(1e-4).powf(0.17)),
                amp: k("amp", 0.10),
                flat: k("flat", 0.0) > 0.5,
                high: k("high", 1.0),
            },
            "fly" => {
                let (span, area) = (k("span", len * 2.0), k("area", len * len * 0.6));
                let f = motion::fly::Flier {
                    mass,
                    span,
                    area,
                    leg: 0.1,
                    glide: k("glide", 0.4),
                    bounds: false,
                    soft: 0.1,
                    skin: true,
                };
                let a = motion::fly::Air { g, rho };
                Mode::Fly {
                    hz: f.beat(a),
                    v: k("v", f.cruise(a)),
                    stroke: f.stroke(),
                    glide: k("glide", 0.4),
                    high: k("high", 1.5),
                }
            }
            "hang" => Mode::Hang,
            "walk" => Mode::Walk,
            _ => Mode::Root,
        }
    }
    pub fn speed(&self) -> f64 {
        match *self {
            Mode::Slither { v, .. }
            | Mode::Loop { v, .. }
            | Mode::Roll { v, .. }
            | Mode::Swim { v, .. }
            | Mode::Fly { v, .. } => v,
            _ => 0.0,
        }
    }
    fn step(&self) -> f64 {
        match *self {
            Mode::Slither { len, wave, .. } => len / wave,
            Mode::Loop { len, .. } => 0.42 * len,
            Mode::Roll { r, .. } => TAU * r,
            Mode::Swim { len, .. } => 0.66 * len,
            Mode::Fly { hz, v, .. } => v / hz,
            _ => 1.0,
        }
    }
    pub fn clock(&self, g: f64) -> Gaits {
        let v = self.speed().max(1e-3);
        let hz = v / self.step();
        let k = |s: f64| Gait { v: v * s, hz: hz * s, stride: self.step(), duty: 0.6, run: 0.0, lag: vec![] };
        Gaits { g, hip: 0.0, all: vec![k(0.1), k(1.0), k(2.0)], cost: vec![(0.0, 0.0); 3] }
    }
}
struct Track {
    x0: f64,
    step: f64,
    p: Vec<V>,
    f: Vec<R>,
}
impl Track {
    fn lay(x0: f64, x1: f64, at: V, dir: &dyn Fn(f64) -> R) -> Track {
        const N: usize = 96;
        let step = (x1 - x0) / N as f64;
        let f: Vec<R> = (0..=N).map(|i| dir(x0 + step * i as f64)).collect();
        let mut p = vec![O; N + 1];
        for i in 1..=N {
            p[i] = p[i - 1] + (f[i - 1].0 + f[i].0) * (0.5 * step);
        }
        let mut t = Track { x0, step, p, f };
        let c = at - t.at(0.0).0;
        for q in &mut t.p {
            *q += c;
        }
        t
    }
    fn at(&self, x: f64) -> (V, R) {
        let u = (x - self.x0) / self.step;
        let n = self.p.len() - 1;
        let i = (u.max(0.0) as usize).min(n - 1);
        let s = u - i as f64;
        let (a, b) = (&self.f[i], &self.f[i + 1]);
        (mixv(self.p[i], self.p[i + 1], s), R::look(mixv(a.0, b.0, sat(s)), mixv(a.2, b.2, sat(s))))
    }
}
pub fn pose(r: &Rig, b: &Body, w: &Way, t: f64, land: Land) -> Pose {
    let bn = &b.bones;
    let rest = bn.rest();
    let c = r.com;
    let (p, yaw) = w.place(t);
    let v = w.speed(t);
    let ph = w.phase(t);
    let go = sat(v / r.mode.speed().max(1e-6)).sqrt();
    let sd = r.seed;
    let hd = R::euler(yaw, 0.0, 0.0);
    let xs: Vec<f64> = bn.b.iter().zip(&rest).flat_map(|(x, q)| [q.p.0 as f64, q.at(x.len, 0.0, 0.0).0 as f64]).collect();
    let (x0, x1) =
        (xs.iter().fold(1e9f64, |a, b| a.min(*b)) - c.0 - 1e-3, xs.iter().fold(-1e9f64, |a, b| a.max(*b)) - c.0 + 1e-3);
    let len = x1 - x0;
    let z = |q: V| land(q.0, q.1);
    let turn_back = |x: f64| wrap(w.place(t + x / v.max(0.2 * r.mode.speed()).max(0.02)).1 - yaw) * go;
    let mut roll = R::ONE;
    let mut low = 0.0;
    let tr = match r.mode {
        Mode::Slither { wave, amp, .. } => {
            let l = len / wave;
            let k = TAU / l;
            let a = amp * l;
            let slope = |s: f64| a * k * (k * s).cos();
            let gone = ph * l;
            let n = 96;
            let st = len / n as f64;
            let mut q = vec![O; n + 1];
            let mut fs = vec![R::ONE; n + 1];
            let mut s = gone + x1 * c_of(a * k);
            for i in (0..=n).rev() {
                let far = s - gone;
                let base = p + hd.0 * far + hd.1 * (a * (k * s).sin());
                let yy = yaw + turn_back(far) + slope(s).atan() * go.max(0.35);
                let e = 0.02 * len;
                let f0 = R::euler(yy, 0.0, 0.0);
                let sl = (z(base + f0.0 * e) - z(base - f0.0 * e)) / (2.0 * e);
                q[i] = V(base.0, base.1, 0.5 * z(base) + 0.25 * (z(base + f0.0 * e * 2.0) + z(base - f0.0 * e * 2.0)));
                fs[i] = R::euler(yy, sl.atan(), 0.0);
                s -= st / (1.0 + slope(s).powi(2)).sqrt();
            }
            Track { x0, step: st, p: q, f: fs }
        }
        Mode::Loop { .. } => {
            let u = frac(ph);
            let reach = 0.42 * len;
            let n0 = ph.floor();
            let g0 = p - hd.0 * ((ph - n0) * reach) * 1.0;
            let (hu, fu) = (ease(sat(u / 0.5)), ease(sat((u - 0.5) / 0.5)));
            let hind = g0 + hd.0 * (x0 * 0.9 + reach * hu);
            let fore = g0 + hd.0 * (x1 * 0.9 + reach * fu);
            let chord = (fore - hind).len() / (0.9 * len);
            let h = 2.0 * (1.0 - chord.min(0.9999)).sqrt() * 0.52 * len;
            let n = 96;
            let mut q = vec![];
            for i in 0..=n {
                let s = i as f64 / n as f64;
                let m = mixv(hind, fore, (s - 0.05) / 0.9);
                let bump = (PI * sat((s - 0.05) / 0.9)).sin().powi(2) * h;
                let lift = |s: f64, u: f64| 0.05 * len * (PI * u).sin() * smooth(0.35, 0.0, s);
                q.push(V(m.0, m.1, z(m) + bump + if u < 0.5 { lift(s, u * 2.0) } else { 2.2 * lift(1.0 - s, u * 2.0 - 1.0) }));
            }
            let fs = (0..=n)
                .map(|i| {
                    let a = q[i.max(1) - 1];
                    let b = q[(i + 1).min(n)];
                    R::look(b - a, Z)
                })
                .collect();
            Track { x0, step: len / n as f64, p: q, f: fs }
        }
        Mode::Roll { r: rad, .. } => {
            low = c.2 - rad;
            let a = -TAU * ph;
            roll = R::euler(0.0, a, 0.0);
            let e = rad * 0.7;
            let zz = (z(p) * 2.0 + z(p + hd.0 * e) + z(p - hd.0 * e) + z(p + hd.1 * e) + z(p - hd.1 * e)) / 6.0;
            let side = (z(p + hd.1 * e) - z(p - hd.1 * e)) / (2.0 * e);
            let f = R::euler(yaw, 0.0, side.atan() * 0.7 + 0.05 * wander(t * 0.6, sd ^ 3));
            Track::lay(x0, x1, V(p.0, p.1, zz + rad), &|_| f)
        }
        Mode::Swim { amp, flat, high, .. } => {
            let h = high + 0.12 * len * wander(t * 0.25, sd ^ 9);
            let e = |x: f64| {
                let s = (x1 - x) / len;
                let a = motion::swim::line(s, ph, amp / 0.10, 0.0, 0.35);
                a * len
            };
            let d = 0.01 * len;
            let at = p + Z * (z(p) + h);
            Track::lay(x0, x1, at, &|x| {
                let q = (e(x + d) - e(x - d)) / (2.0 * d) * go;
                let bend = turn_back(x);
                if flat {
                    R::euler(yaw + bend, q.atan(), 0.0)
                } else {
                    R::euler(yaw + bend + q.atan(), 0.04 * wander(t * 0.3, sd ^ 8), -0.3 * bend)
                }
            })
        }
        Mode::Fly { stroke, high, .. } => {
            let (beat, _) = gliding(r, t);
            let bob = -0.020 * stroke * len * (TAU * ph).cos() * beat;
            let h = high + 0.25 * len * wander(t * 0.18, sd ^ 9) + bob;
            let lean = (v * w.turning(t) / r.g).atan();
            let at = p + Z * (z(p) + h);
            let bk = 0.05 * wander(t * 0.3, sd ^ 8);
            Track::lay(x0, x1, at, &|x| {
                R::euler(
                    yaw + 0.6 * turn_back(x),
                    bk + 0.05 * beat * (TAU * (ph + 0.2 * x / len)).cos() * (-x / len).max(0.0),
                    -lean,
                )
            })
        }
        _ => {
            let e = 0.05 * len.max(0.1);
            let hang = R::euler(yaw, 0.0, 0.0);
            Track::lay(x0, x1, V(p.0, p.1, z(p) + c.2), &|_| {
                hang.then(R::euler(0.0, 0.03 * wander(t * 0.3, sd ^ 2), 0.03 * wander(t * 0.27, sd ^ 4)))
            })
            .lift(e * 0.0)
        }
    };
    let keep = !matches!(r.mode, Mode::Slither { .. } | Mode::Loop { .. });
    let put = |q: V| -> (V, R) {
        let d = V(q.0 - c.0, q.1, q.2 - c.2);
        if let Mode::Roll { .. } = r.mode {
            let (o, f) = tr.at(0.0);
            let _ = low;
            let m = f.then(roll);
            return (o + m.of(d), m);
        }
        let (o, f) = tr.at(d.0);
        (o + f.of(V(0.0, d.1, if keep { d.2 } else { q.2 })), f)
    };
    let fr: Vec<Fr> = rest
        .iter()
        .map(|q| {
            let (p, f) = put(up(q.p));
            let m = |a: F| dn(f.of(up(a)));
            Fr { p: dn(p), a: m(q.a), f: m(q.f), o: m(q.o) }
        })
        .collect();
    let mut ch: Vec<(Vec<usize>, Vec<F>)> = vec![];
    if let Mode::Roll { .. } = r.mode {
    } else {
        for i in 0..bn.b.len() {
            if bn.b[i].side == 0.0 {
                let q = &rest[i];
                let mut e = up(q.at(bn.b[i].len, 0.0, 0.0));
                if matches!(r.mode, Mode::Root) {
                    let s = ((e - c).len() / len.max(1e-6)).min(1.5);
                    e += V(0.05 * wander(t * 0.4 - s, sd ^ 31), 0.05 * wander(t * 0.37 - s, sd ^ 32), 0.0) * (s * (e - c).len());
                }
                ch.push((vec![i], vec![dn(put(up(q.p)).0), dn(put(e).0)]));
            }
        }
    }
    for i in 0..bn.b.len() {
        let x = &bn.b[i];
        if x.side == 0.0 || x.up.is_none_or(|k| bn.b[k].side != 0.0) || matches!(r.mode, Mode::Roll { .. }) {
            continue;
        }
        let mut ids = vec![i];
        loop {
            let l = *ids.last().expect("the chain starts with its root bone");
            let kids: Vec<usize> = (0..bn.b.len()).filter(|&k| bn.b[k].up == Some(l)).collect();
            let Some(&k) = kids.first() else { break };
            ids.push(k);
            if kids.len() > 1 {
                break;
            }
        }
        let s = x.side as f64;
        let (q0, f) = put(up(rest[i].p));
        let mut q = q0;
        let mut j = vec![dn(q)];
        let m = ids.len() as f64;
        let along = (up(rest[i].p).0 - c.0) / len;
        for (n, &k) in ids.iter().enumerate() {
            let u = (n as f64 + 1.0) / m;
            let link = up(rest[k].a) * bn.b[k].len as f64;
            let turn = if x.name.starts_with("limb") && matches!(r.mode, Mode::Fly { .. }) {
                let q = 1.25 - 0.45 * u + 0.05 * wander(t * 0.5, sd ^ 71);
                R::about(Y, q * if n % 2 == 0 { 1.0 } else { 0.75 })
            } else if x.name.starts_with("wing") {
                if let Mode::Fly { stroke, .. } = r.mode {
                    let (beat, hold) = gliding(r, t);
                    let a = TAU * (ph - 0.09 * u);
                    let up_ = 0.5 * stroke * beat * a.cos() * (0.55 + 0.45 * u)
                        + 0.10 * hold
                        + 0.06 * u * wander(t * 0.8, sd ^ (17 + (s > 0.0) as u64));
                    let fold = 0.55 * beat * sat(-(a.sin())) * u;
                    R::about(X, up_ * s).then(R::about(Z, -fold * s)).then(R::about(Y, 0.22 * beat * a.sin() * u))
                } else {
                    R::about(X, s * (0.5 * 0.9 * (TAU * (ph - 0.12 * u)).cos() * go + 0.05))
                }
            } else {
                let a = TAU * (ph + 0.8 * along - 0.14 * n as f64);
                let big = if x.name.starts_with("fin") { 0.30 } else { 0.10 };
                R::about(X, s * big * go.max(0.3) * a.sin())
                    .then(R::about(Y, 0.10 * u * wander(t * 0.5 - u, sd ^ (40 + i as u64))))
            };
            q += f.of(turn.of(link));
            j.push(dn(q));
        }
        ch.push((ids, j));
    }
    let fr = bn.follow_from(fr, &ch);
    Pose { fr, feet: vec![], soles: vec![], com: put(c).0, short: 0.0, speed: v }
}
fn gliding(r: &Rig, t: f64) -> (f64, f64) {
    let Mode::Fly { glide, hz, .. } = r.mode else { return (1.0, 0.0) };
    let w = 9.0 / hz.max(0.2);
    let k = (t / w).floor();
    let on = |k: f64| if chance(r.seed ^ 77, k as i64 as u64) < glide { 0.0 } else { 1.0 };
    let u = t / w - k;
    let a = mix(on(k - 1.0), on(k), smooth(0.0, 0.25, u));
    (a, 1.0 - a)
}

fn c_of(m: f64) -> f64 {
    let n = 64;
    n as f64 / (0..n).map(|i| (1.0 + (m * (TAU * i as f64 / n as f64).cos()).powi(2)).sqrt()).sum::<f64>()
}
impl Track {
    fn lift(mut self, h: f64) -> Track {
        for p in &mut self.p {
            p.2 += h;
        }
        self
    }
}
