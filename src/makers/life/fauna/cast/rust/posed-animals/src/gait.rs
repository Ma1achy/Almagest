use ::body::{body::*, bones::*, vector::*};
use motion::walk::{Build, Frame, Leg, Walker};
type W = motion::math::V;
fn w(p: V) -> W {
    motion::math::V(p.0 as f64, p.1 as f64, p.2 as f64)
}
fn v(p: W) -> V {
    V(p.0 as f32, p.1 as f32, p.2 as f32)
}
const FORE: [&str; 7] = ["scapula", "humerus", "radius", "carpus", "mcarp", "pastern", "toe"];
const HIND: [&str; 6] = ["femur", "tibia", "tarsus", "mtars", "hpastern", "htoe"];
pub struct Drive {
    pub walker: Walker,
    legs: Vec<Vec<usize>>,
    neck: Vec<usize>,
    head: usize,
    tail: Vec<usize>,
    mid: V,
}
fn chain(b: &Body, name: &str) -> Vec<usize> {
    let mut o = vec![];
    for i in 1.. {
        match b.bones.by.get(&format!("{name}{i}")) {
            Some(&k) => o.push(k),
            None => break,
        }
    }
    o
}
impl Drive {
    pub fn new(b: &Body, mass: f64, seed: u64, start: (f64, f64, f64), land: motion::walk::Land) -> Drive {
        let rest = b.bones.rest();
        let g = |n: &str| b.bones.get(n);
        let ends = |c: &[usize]| {
            let mut p: Vec<V> = c.iter().map(|&i| rest[i].p).collect();
            let l = *c.last().expect("the chain starts with a joint");
            p.push(rest[l].at(b.bones.b[l].len, 0.0, 0.0));
            p
        };
        let mut legs = vec![];
        let mut ids = vec![];
        let x = |n: &str| rest[g(n)].p.0;
        let mid = V(0.5 * (x("scapula.l") + x("femur.l")), 0.0, rest[g("root")].p.2 - 0.02);
        let half = 0.5 * (x("scapula.l") - x("femur.l"));
        for (pair, list) in [(0usize, &HIND[..]), (1, &FORE[..])] {
            for (s, t) in [(1.0, ".l"), (-1.0, ".r")] {
                let c: Vec<usize> = list.iter().map(|n| g(&format!("{n}{t}"))).collect();
                let mut p = ends(&c);
                let n = p.len() - 1;
                p[n].2 = 0.0;
                legs.push(Leg { hip: w(p[0] - mid), joints: p.iter().map(|q| w(*q - p[0])).collect(), side: s, pair });
                ids.push(c);
            }
        }
        let neck = chain(b, "neck");
        let tail = chain(b, "tail");
        let np = ends(&neck);
        let tp = ends(&tail);
        let head = g("head");
        let links = |p: &[V]| p.windows(2).map(|q| w(q[1] - q[0])).collect::<Vec<_>>();
        let h = -rest[g("femur.l")].p.2;
        let d = motion::sample::deer(-h as f64 * 1.15, mass);
        let bd = Build {
            legs,
            half: half as f64,
            neck_root: w(np[0] - mid),
            neck: links(&np),
            head: b.bones.b[head].len as f64 * 0.98,
            face: rest[head].a.2.asin() as f64,
            tail_root: w(tp[0] - mid),
            tail: links(&tp),
            mass,
            belly: 0.36 * mid.2 as f64,
            wide: 0.13 * mid.2 as f64,
            ..d
        };
        let _ = Order2;
        Drive { walker: Walker::new(bd, seed, 9.81, start.0, start.1, start.2, land), legs: ids, neck, head, tail, mid }
    }
    pub fn bones(&self, b: &Body, t: f64) -> (Vec<Fr>, Frame) {
        let f = self.walker.frame(t);
        let mut p = b.bones.still();
        for (n, k) in [("thorax", -1.0f32), ("lumbar", -1.0)] {
            let c = chain(b, n);
            for &i in &c {
                p.turn[i] = V(k * (f.arch as f32) * 28.6 / c.len() as f32, (f.bend as f32) * 28.6 / c.len() as f32, 0.0);
            }
        }
        for (s, n) in [(0usize, "ear.l"), (1, "ear.r")] {
            if let Some(&i) = b.bones.by.get(n) {
                p.turn[i] = V(-38.0 * f.ears[s] as f32, 10.0 * f.ears[s] as f32, 40.0 * f.ears[s] as f32);
            }
        }
        let base = b.bones.pose(&p);
        let (c, ax) = f.back(0.0);
        let (x, y, z) = (v(ax.0), v(ax.1), v(ax.2));
        let turn = |q: V| x * q.0 + y * q.1 + z * q.2;
        let start: Vec<Fr> =
            base.iter().map(|r| Fr { p: v(c) + turn(r.p - self.mid), a: turn(r.a), f: turn(r.f), o: turn(r.o) }).collect();
        let vs = |p: &[W]| p.iter().map(|q| v(*q)).collect::<Vec<V>>();
        let mut ch: Vec<(Vec<usize>, Vec<V>)> = vec![];
        for (i, c) in self.legs.iter().enumerate() {
            ch.push((c.clone(), vs(&f.legs[i])));
        }
        if f.neck.len() == self.neck.len() + 1 {
            ch.push((self.neck.clone(), vs(&f.neck)));
        }
        if f.tail.len() == self.tail.len() + 1 {
            ch.push((self.tail.clone(), vs(&f.tail)));
        }
        let hp = v(f.head);
        let fa = v(f.face.0);
        let mut fr = b.bones.follow_from(start.clone(), &ch);
        {
            let h = self.head;
            let old = fr[h];
            let up = v(f.face.2);
            let p = fr[*self.neck.last().expect("walking animals have a neck chain")].at(
                b.bones.b[*self.neck.last().expect("walking animals have a neck chain")].len,
                0.0,
                0.0,
            );
            let _ = hp;
            let a = fa.unit();
            let ff = (up - a * up.dot(a)).unit();
            let o = ff.cross(a) * -1.0;
            let o = if o.dot(old.o) < 0.0 { -o } else { o };
            let new = Fr { p, a, f: ff, o };
            for i in 0..fr.len() {
                let mut k = Some(i);
                let mut under = false;
                while let Some(q) = k {
                    if q == h {
                        under = true;
                        break;
                    }
                    k = b.bones.b[q].up;
                }
                if under && i != h {
                    let r = fr[i];
                    let m = |q: V| new.dir(old.local(q));
                    fr[i] = Fr { p: new.p + m(r.p - old.p), a: m(r.a), f: m(r.f), o: m(r.o) };
                }
            }
            fr[h] = new;
        }
        (fr, f)
    }
}
#[allow(non_upper_case_globals)]
const Order2: () = ();
pub fn plant(b: &Body, text: &str) -> (Vec<Fr>, Vec<f32>) {
    plant_on(b, text, &|_, _| 0.0)
}
pub fn plant_on(b: &Body, text: &str, land: &dyn Fn(f32, f32) -> f32) -> (Vec<Fr>, Vec<f32>) {
    let mut feet: Vec<(String, V, f32)> =
        ["fore.l", "fore.r", "hind.l", "hind.r"].iter().map(|n| (n.to_string(), V::default(), 0.0)).collect();
    let mut free = vec![];
    let mut rest_text = String::new();
    for l in text.split(['\n', ';']) {
        let w: Vec<&str> = l.split_once('#').map_or(l, |(line, _)| line).split_whitespace().collect();
        if w.first() == Some(&"foot") {
            let g = |i: usize| w.get(i).and_then(|x| x.parse().ok()).unwrap_or(0.0f32);
            let f = feet.iter_mut().find(|f| f.0 == w[1]).expect("foot fore.l, fore.r, hind.l or hind.r");
            f.1 = V(g(2), g(3), g(4));
            f.2 = g(5);
        } else if w.first() == Some(&"free") {
            free.push(w[1].to_string());
        } else {
            rest_text += l;
            rest_text.push('\n');
        }
    }
    let mut p = b.pose_text(&rest_text).expect("bundled poses name bones of their matching animal");
    let rest = b.bones.rest();
    let mut hs = [0f32; 4];
    for (i, (n, d, _)) in feet.iter_mut().enumerate() {
        let q = b.mark(&format!("foot-{n}"), &rest).expect("the hoofed body defines marks for all four feet").0 + *d;
        hs[i] = land(q.0, q.1);
        d.2 += hs[i];
    }
    {
        let (f, h) = (0.5 * (hs[0] + hs[1]), 0.5 * (hs[2] + hs[3]));
        let l = (b.mark("foot-fore.l", &rest).expect("the hoofed body defines marks for all four feet").0 .0
            - b.mark("foot-hind.l", &rest).expect("the hoofed body defines marks for all four feet").0 .0)
            .max(0.05);
        p.root.2 += 0.5 * (f + h) - 0.15 * (hs[0].max(hs[1]).max(hs[2]).max(hs[3]) - hs[0].min(hs[1]).min(hs[2]).min(hs[3]));
        p.tilt.0 += ((f - h) / l).atan() * 57.29578 * 0.8;
    }
    for (n, d, pitch) in &feet {
        if free.contains(n) {
            continue;
        }
        let (k, s) = n.split_once('.').expect("foot names end in a dotted side");
        let list: &[&str] = if k == "fore" { &FORE } else { &HIND };
        let c: Vec<usize> = list.iter().map(|x| b.bones.get(&format!("{x}.{s}"))).collect();
        let nn = c.len();
        let toe = c[nn - 1];
        let past = c[nn - 2];
        let goal_t = rest[toe].p + *d;
        let raised = text.lines().any(|l| {
            l.starts_with(&format!("foot {n}"))
                && l.split_whitespace().nth(4).and_then(|x| x.parse::<f32>().ok()).unwrap_or(0.0) > 0.01
        });
        let free: Vec<(usize, usize, f32)> = if k == "fore" {
            vec![
                (c[0], 0, 0.35),
                (c[1], 0, 1.0),
                (c[2], 0, 1.0),
                (c[0], 1, 0.4),
                (c[1], 1, 0.7),
                (c[4], 0, if raised { 0.8 } else { 0.02 }),
            ]
        } else {
            vec![(c[0], 0, 1.0), (c[1], 0, 1.0), (c[2], 0, 0.8), (c[0], 1, 0.6)]
        };
        for _ in 0..60 {
            let fr = b.bones.pose(&p);
            let e = goal_t - (fr[past].at(b.bones.b[past].len, 0.0, 0.0));
            let e = if raised { e } else { V(e.0, e.1, e.2) };
            if e.len() < 3e-4 {
                break;
            }
            let mut jac = vec![];
            for &(i, ax, w) in &free {
                let mut q = p.clone();
                if ax == 0 {
                    q.turn[i].0 += 1.0;
                } else {
                    q.turn[i].1 += 1.0;
                }
                let f2 = b.bones.pose(&q);
                jac.push((
                    (f2[past].at(b.bones.b[past].len, 0.0, 0.0) - fr[past].at(b.bones.b[past].len, 0.0, 0.0)) * w,
                    i,
                    ax,
                    w,
                ));
            }
            let mut a = [[0f32; 3]; 3];
            for (j, ..) in &jac {
                for r in 0..3 {
                    for q in 0..3 {
                        a[r][q] += j[r] * j[q];
                    }
                }
            }
            let tr = (a[0][0] + a[1][1] + a[2][2]) * 0.004 + 1e-9;
            for r in 0..3 {
                a[r][r] += tr;
            }
            let r = [V(a[0][0], a[0][1], a[0][2]), V(a[1][0], a[1][1], a[1][2]), V(a[2][0], a[2][1], a[2][2])];
            let det = r[0].dot(r[1].cross(r[2]));
            let sol = V(e.dot(r[1].cross(r[2])), r[0].dot(e.cross(r[2])), r[0].dot(r[1].cross(e))) * (1.0 / det);
            let sol = {
                let m = |x: V| V(r[0].dot(x), r[1].dot(x), r[2].dot(x));
                let _ = m;
                sol
            };
            for (j, i, ax, w) in &jac {
                let d = (j.dot(sol) * w).max(-12.0).min(12.0);
                let rg = b.bones.b[*i].range[*ax];
                let t = if *ax == 0 { &mut p.turn[*i].0 } else { &mut p.turn[*i].1 };
                *t = (*t + d).max(rg[0]).min(rg[1]);
            }
            let fr = b.bones.pose(&p);
            for (idx, share) in [(past, 1.0), (toe, 1.0)] {
                let want = turn(rest[idx].a, V(0.0, 1.0, 0.0), *pitch);
                let have = fr[idx].a;
                let o = fr[idx].o;
                let ang = have.cross(want).dot(o).atan2(have.dot(want))
                    * 57.29578
                    * if fr[idx].a.cross(fr[idx].f).dot(o) > 0.0 { 1.0 } else { -1.0 };
                let rg = b.bones.b[idx].range[0];
                p.turn[idx].0 = (p.turn[idx].0 + ang * share * 0.7).max(rg[0]).min(rg[1]);
            }
        }
    }
    (b.bones.pose(&p), p.tone)
}
