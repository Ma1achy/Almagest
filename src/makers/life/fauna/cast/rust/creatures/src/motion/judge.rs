use crate::{rig::*, *};
use ::body::bones::Bones;
use motion::math;
#[derive(Clone, Debug, Default)]
pub struct Verdict {
    pub slide: f64,
    pub sink: f64,
    pub float: f64,
    pub joint: f64,
    pub worst_joint: String,
    pub outside: f64,
    pub jerk: f64,
    pub short: f64,
    pub steps: usize,
}

fn flex(b: &Bones, i: usize, fr: &[Fr]) -> f32 {
    let Some(k) = b.b[i].up else { return 0.0 };
    let (q, h) = (&b.b[k].rest, &fr[k]);
    let c = |v: V| h.dir(q.local(v));
    let (a0, f0) = (c(b.b[i].rest.a), c(b.b[i].rest.f));
    let a = fr[i].a;
    a.dot(f0).atan2(a.dot(a0)).to_degrees()
}
pub fn walk(a: &Animal, w: &Way, t0: f64, t1: f64, hz: f64, land: Land) -> Verdict {
    let mut v = Verdict::default();
    let n = ((t1 - t0) * hz) as usize;
    let mut was: Vec<Pose> = vec![];
    let bn = &a.b.bones;
    let mut out = 0usize;
    let mut slow = 0usize;
    for i in 0..n {
        let t = t0 + i as f64 / hz;
        let p = a.rig.pose(&a.b, w, t, land);
        v.short = v.short.max(p.short);
        for (f, s) in p.feet.iter().zip(&p.soles) {
            if f.down {
                let z = land(s.0, s.1) - s.2;
                v.sink = v.sink.max(z);
                v.float = v.float.max(-z);
            }
        }
        if let Some(q) = was.last() {
            for (j, (f, g)) in p.feet.iter().zip(&q.feet).enumerate() {
                if f.down && g.down && f.n == g.n {
                    v.slide = v.slide.max((p.soles[j] - q.soles[j]).len());
                }
                if f.down && !g.down {
                    v.steps += 1;
                }
            }
        }
        for l in &a.rig.limbs {
            for &b in &l.ids[1..l.n] {
                let x = flex(bn, b, &p.fr);
                let r = bn.b[b].range[0];
                let e = (r[0] - x).max(x - r[1]) as f64;
                if e > v.joint {
                    v.joint = e;
                    v.worst_joint = bn.b[b].name.clone();
                }
            }
        }
        let k = a.rig.gaits.at(p.speed);
        if k.run < 0.3 {
            slow += 1;
            let c = p.com;
            let feet: Vec<math::V> = p.feet.iter().filter(|f| f.down).map(|f| f.p).collect();
            let mut m = f64::MIN;
            for e in 0..16 {
                let q = math::TAU * e as f64 / 16.0;
                let (x, y) = (q.cos(), q.sin());
                m = m.max(c.0 * x + c.1 * y - feet.iter().map(|f| f.0 * x + f.1 * y).fold(f64::MIN, f64::max));
            }
            if m > 0.05 * a.rig.hip {
                out += 1;
            }
        }
        was.push(p);
        if was.len() > 3 {
            was.remove(0);
        }
        if was.len() == 3 {
            for b in 0..bn.b.len() {
                let q = |k: usize| was[k].fr[b].at(bn.b[b].len, 0.0, 0.0);
                let j = ((q(2) - q(1)) - (q(1) - q(0))).len() as f64 * hz * hz;
                v.jerk = v.jerk.max(j / a.rig.g);
            }
        }
    }
    v.outside = out as f64 / slow.max(1) as f64;
    v
}
