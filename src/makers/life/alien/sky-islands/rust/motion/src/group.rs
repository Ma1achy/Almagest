//! Shoals and flocks. Each member sees its seven nearest (Ballerini 2008, SEARCH): it keeps off, keeps up, keeps with them, and heeds what it flees. Fear passes from one to
//! the next, so a wave runs through the group; the group parts round a hunter and closes behind it. Thirty steps a second, read between by a cubic.
use crate::m::*;
use std::collections::HashMap;
#[derive(Clone, Copy, Debug)]
pub struct Rule {
    pub len: f64,
    pub gap: f64,
    pub speed: f64,
    pub fast: f64,
    pub turn: f64,
    pub flat: f64,
    pub fear: f64,
}
#[derive(Clone, Copy, Debug)]
pub struct One {
    pub p: V,
    pub v: V,
    pub p0: V,
    pub v0: V,
    pub a: V,
    pub alarm: f64,
    pub phase: f64,
    pub phase0: f64,
    pub kick: f64,
    pub kick0: f64,
}
#[derive(Clone, Copy, Debug)]
pub struct At {
    pub p: V,
    pub v: V,
    pub a: V,
    pub phase: f64,
    pub kick: f64,
    pub alarm: f64,
}
pub struct Group {
    pub r: Rule,
    pub m: Vec<One>,
    pub seed: u64,
    pub tick: i64,
}
pub const SLOW: f64 = 1.0 / 30.0;
impl Group {
    pub fn new(r: Rule, n: usize, mid: V, way: V, seed: u64) -> Group {
        let g = r.len * r.gap;
        let rad = g * (n as f64 * 0.24 / r.flat).powf(1.0 / 3.0);
        let mut m = vec![];
        let mut i = 0u64;
        while m.len() < n {
            let q = V(
                chance(seed, 4 * i) * 2.0 - 1.0,
                chance(seed, 4 * i + 1) * 2.0 - 1.0,
                chance(seed, 4 * i + 2) * 2.0 - 1.0,
            );
            i += 1;
            if q.len() > 1.0 {
                continue;
            }
            let k = m.len() as u64;
            let p = mid + V(q.0 * rad * 1.35, q.1 * rad, q.2 * rad * r.flat);
            let v = way.unit() * r.speed;
            let ph = chance(seed ^ 1, k);
            m.push(One {
                p,
                v,
                p0: p,
                v0: v,
                a: O,
                alarm: 0.0,
                phase: ph,
                phase0: ph,
                kick: 1.0,
                kick0: 1.0,
            });
        }
        let mut s = Group { r, m, seed, tick: 0 };
        for _ in 0..60 {
            s.step(&|_| way, &[], &|_| O);
        }
        s.tick = 0;
        let c = s.m.iter().fold(O, |a, b| a + b.p) * (1.0 / n as f64);
        for o in &mut s.m {
            o.p = o.p - c + mid;
            o.p0 = o.p0 - c + mid;
        }
        s
    }
    fn near(&self) -> Vec<[u32; 7]> {
        let c = self.r.len * self.r.gap * 1.6;
        let key = |p: V| ((p.0 / c).floor() as i32, (p.1 / c).floor() as i32, (p.2 / c).floor() as i32);
        let mut h: HashMap<(i32, i32, i32), Vec<u32>> = HashMap::new();
        for (i, o) in self.m.iter().enumerate() {
            h.entry(key(o.p)).or_default().push(i as u32);
        }
        self.m
            .iter()
            .enumerate()
            .map(|(i, o)| {
                let k = key(o.p);
                let mut b: Vec<(f64, u32)> = Vec::with_capacity(32);
                for x in -1..2 {
                    for y in -1..2 {
                        for z in -1..2 {
                            if let Some(l) = h.get(&(k.0 + x, k.1 + y, k.2 + z)) {
                                for j in l {
                                    if *j as usize != i {
                                        let d = self.m[*j as usize].p - o.p;
                                        b.push((d.dot(d), *j));
                                    }
                                }
                            }
                        }
                    }
                }
                b.sort_by(|a, b| a.0.total_cmp(&b.0));
                let mut q = [u32::MAX; 7];
                for (a, x) in q.iter_mut().zip(&b) {
                    *a = x.1;
                }
                q
            })
            .collect()
    }
    pub fn step(&mut self, way: &dyn Fn(V) -> V, hunters: &[(V, V)], keep: &dyn Fn(V) -> V) {
        let near = self.near();
        let r = self.r;
        let g = r.len * r.gap;
        let t = self.tick as f64 * SLOW;
        let old = self.m.clone();
        let mid = old.iter().fold(O, |a, b| a + b.p) * (1.0 / old.len() as f64);
        for (i, o) in self.m.iter_mut().enumerate() {
            let me = &old[i];
            let f = me.v.unit();
            let (mut off, mut with, mut to, mut n, mut heard) = (O, O, O, 0.0, 0.0f64);
            for j in near[i] {
                if j == u32::MAX {
                    continue;
                }
                let q = &old[j as usize];
                let d = q.p - me.p;
                let l = d.len().max(1e-6);
                let e = d * (1.0 / l);
                let gap = g * (1.0 + 0.25 * e.dot(f).abs());
                if l < gap {
                    off += -e * ((gap / l - 1.0).min(4.0));
                } else {
                    to += e * ((l / gap - 1.0).min(1.5));
                }
                with += q.v;
                n += 1.0;
                heard = heard.max(q.alarm);
            }
            let k = 1.0f64 / f64::max(n, 1.0);
            let own = V(
                wander(t * 0.5, self.seed ^ (i as u64 * 7 + 1)),
                wander(t * 0.5, self.seed ^ (i as u64 * 7 + 2)),
                0.6 * wander(t * 0.5, self.seed ^ (i as u64 * 7 + 3)),
            );
            let bound = way(me.p);
            let want = bound.unit() * r.speed;
            let mut a = off * (5.0 * k * r.speed)
                + to * (2.2 * k * r.speed)
                + (with * k - me.v) * if n > 0.0 { 1.6 } else { 0.0 }
                + (want - me.v) * 0.55
                + own * (0.8 * r.speed)
                + {
                    let d = mid - me.p;
                    let big = g * (old.len() as f64).cbrt() * 0.75;
                    let l = d.len() / big;
                    d.unit() * (r.speed * (0.18 * l + 2.2 * (l - 1.0).max(0.0).min(2.0)) * (1.0 - me.alarm))
                }
                + keep(me.p)
                - Z * (me.v.2 * 0.8);
            let mut fright = 0.0f64;
            for (hp, hv) in hunters {
                let d = me.p - *hp;
                let l = d.len();
                if l < r.fear * 1.6 {
                    let s = sat(1.0 - l / r.fear);
                    let hd = hv.unit();
                    let side = d.off(hd);
                    let out = side.unit();
                    let past = smooth(-0.3 * r.fear, 0.4 * r.fear, -d.dot(hd));
                    let flee =
                        (out * 1.0 + d.unit() * 0.6 + hd * (0.5 * (1.0 - past)) - hd * (0.9 * past)).unit();
                    a += flee * (s.powf(0.7) * 14.0 * r.fast / (0.6 + 1.0 * s));
                    fright = fright.max(s * 1.6);
                }
            }
            o.alarm = (me.alarm - SLOW * 1.4)
                .max(fright.min(1.0))
                .max(if heard > me.alarm + 0.12 { heard - 0.10 } else { 0.0 })
                .clamp(0.0, 1.0);
            let vmax = mix(1.35 * r.speed, r.fast, o.alarm);
            if o.alarm > 0.3 {
                a += f * (r.fast * 1.2 * o.alarm);
            }
            let most = mix(4.0 * r.speed, 9.0 * r.fast, o.alarm);
            let l = a.len();
            if l > most {
                a = a * (most / l);
            }
            let along = f * a.dot(f);
            let mut side = a - along;
            let sl = side.len();
            let st = r.turn * me.v.len() * (1.0 + 3.0 * o.alarm);
            if sl > st {
                side = side * (st / sl);
            }
            let a = o.a + (along + side - o.a) * 0.45;
            let mut v = me.v + a * SLOW;
            let s = v.len();
            v = v * (s.clamp(0.45 * r.speed, vmax) / s.max(1e-9));
            let e = v.unit();
            let tilt = 0.75;
            let v = if e.2.abs() > tilt { V(e.0, e.1, tilt * e.2.signum()).unit() * v.len() } else { v };
            o.p0 = me.p;
            o.v0 = me.v;
            o.v = v;
            o.p = me.p + (me.v + v) * (0.5 * SLOW);
            o.a = (v - me.v) * (1.0 / SLOW);
            o.phase0 = me.phase;
            o.kick0 = me.kick;
            // a stride of 0.7 of its length for each beat (Bainbridge 1958, PRIOR); harder strokes when it gains speed, a coast when it slows
            let gain = o.a.dot(e) / (3.0 * r.speed);
            let want = (1.0 + gain).clamp(0.12, 1.9);
            o.kick = me.kick + (want - me.kick) * 0.25;
            let slot =
                chance(self.seed ^ i as u64, (t * 0.7 + chance(self.seed, i as u64 + 900)).floor() as u64);
            let rest = if slot < 0.28 && o.alarm < 0.1 { 0.25 } else { 1.0 };
            o.kick *= mix(1.0, rest, 0.12);
            o.phase = me.phase + SLOW * (v.len() / (0.70 * r.len)) * (0.75 + 0.25 * o.kick);
        }
        self.tick += 1;
    }
    pub fn time(&self) -> f64 {
        self.tick as f64 * SLOW
    }
    pub fn at(&self, i: usize, t: f64) -> At {
        let s = sat(t / SLOW - (self.tick - 1) as f64);
        let o = &self.m[i];
        let h = SLOW;
        let d = |e: f64| hermite(o.p0, o.v0, o.p, o.v, h, e);
        let v = {
            let e = s;
            let (a, b) = (o.p0, o.p);
            (a - b) * (6.0 * (e * e - e) / h)
                + o.v0 * (3.0 * e * e - 4.0 * e + 1.0)
                + o.v * (3.0 * e * e - 2.0 * e)
        };
        At {
            p: d(s),
            v,
            a: o.a,
            phase: mix(o.phase0, o.phase, s),
            kick: mix(o.kick0, o.kick, s),
            alarm: o.alarm,
        }
    }
}
