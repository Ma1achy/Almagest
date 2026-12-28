use crate::{geo::*, vector::*};
use body::{bones::Fr, Body, Who};
fn u(v: body::vector::V) -> V {
    V(v.0, v.1, v.2)
}
fn w(v: V) -> body::vector::V {
    body::vector::V(v.0, v.1, v.2)
}
fn text(n: &str) -> String {
    body::file(&format!("{n}.body")).expect("bundled reptiles inherit from bundled bases")
}
pub struct Beast {
    pub body: Body,
    pub skin: std::sync::Arc<body::Skin>,
}
pub struct Line {
    pub bones: Vec<usize>,
    pub pts: Vec<V>,
    pub front: Vec<V>,
}
pub struct Posed {
    pub fr: Vec<Fr>,
    pub pos: Vec<V>,
    pub nrm: Vec<V>,
    pub squeeze: Vec<(f32, V)>,
}
impl Beast {
    pub fn grow(name: &str, fine: f32, seed: u64) -> Beast {
        Beast::of(&text(name), fine, seed)
    }
    pub fn of(t: &str, fine: f32, seed: u64) -> Beast {
        Beast::raise(t, fine, Who { seed, ..Default::default() })
    }
    pub fn raise(t: &str, fine: f32, who: Who) -> Beast {
        let body = Body::grow(t, &text, who);
        let skin = crate::skins::fitted(&body, fine, || {
            let mut k = body.skin(fine);
            mend(&mut k.m.t);
            let mut p: Vec<V> = k.m.p.iter().map(|q| u(*q)).collect();
            comb(&mut p, &k.b.start, &k.b.ring, 30);
            k.m.p = p.into_iter().map(w).collect();
            k.m.normals();
            k
        });
        Beast { body, skin }
    }
    pub fn id(&self, n: &str) -> usize {
        self.body.bones.get(n)
    }
    pub fn chain(&self, n: &str, tag: &str) -> Vec<usize> {
        if let Some(&i) = self.body.bones.by.get(&format!("{n}{tag}")) {
            return vec![i];
        }
        let mut o = vec![];
        while let Some(&i) = self.body.bones.by.get(&format!("{n}{}{tag}", o.len() + 1)) {
            o.push(i);
        }
        assert!(!o.is_empty(), "no bones {n}{tag}");
        o
    }
    pub fn len(&self, i: usize) -> f32 {
        self.body.bones.b[i].len
    }
    pub fn rest(&self) -> Vec<Fr> {
        self.body.bones.rest()
    }
    pub fn lay(&self, lines: &[Line]) -> Vec<Fr> {
        let r = self.rest();
        let mut o = r.clone();
        let mut want = std::collections::HashMap::new();
        for l in lines {
            for (k, &b) in l.bones.iter().enumerate() {
                want.insert(b, (l.pts[k], l.pts[k + 1], l.front[k.min(l.front.len() - 1)]));
            }
        }
        for i in 0..r.len() {
            if let Some(k) = self.body.bones.b[i].up {
                let (q, h, c) = (r[k], o[k], r[i]);
                let m = |v: body::vector::V| h.dir(q.local(v));
                o[i] = Fr { p: h.p + m(c.p - q.p), a: m(c.a), f: m(c.f), o: m(c.o) };
            }
            if let Some(&(p, q, f)) = want.get(&i) {
                let a = (q - p).unit();
                let f = (f - a * f.dot(a)).unit();
                let hand = r[i].a.cross(r[i].f).dot(r[i].o) > 0.0;
                let s = a.cross(f) * if hand { 1.0 } else { -1.0 };
                o[i] = Fr { p: w(p), a: w(a), f: w(f), o: w(s) };
            }
        }
        o
    }
    pub fn pose(&self, fr: Vec<Fr>) -> Posed {
        let mv = self.body.posed(&self.skin, &fr, &[]);
        let rest = self.rest();
        let un = self.body.unit;
        let (s, r) = (&self.skin.b.start, &self.skin.b.ring);
        let own: Vec<V> =
            self.skin.m.p.iter().zip(&self.skin.b.w).map(|(p, w)| u(body::skin::carry(*p, w, &rest, &fr))).collect();
        let mut bad: Vec<f32> = (0..own.len()).map(|i| smooth(0.012 * un, 0.024 * un, (u(mv.p[i]) - own[i]).len())).collect();
        let ring = |i: usize| &r[s[i] as usize..s[i + 1] as usize];
        for _ in 0..5 {
            bad = (0..bad.len()).map(|i| ring(i).iter().map(|&k| bad[k as usize]).fold(bad[i], |a, b| a.max(0.92 * b))).collect();
        }
        let mut p: Vec<V> = (0..own.len()).map(|i| mix(u(mv.p[i]), own[i], bad[i])).collect();
        for _ in 0..36 {
            p = (0..p.len())
                .map(|i| {
                    if bad[i] <= 0.01 {
                        p[i]
                    } else {
                        let q = ring(i);
                        let m = q.iter().fold(V::all(0.0), |a, &k| a + p[k as usize]) * (1.0 / q.len().max(1) as f32);
                        mix(p[i], m, 0.5 * bad[i])
                    }
                })
                .collect();
        }
        let bend: Vec<f32> = (0..rest.len())
            .map(|i| {
                self.body.bones.b[i].up.map_or(0.0, |k| {
                    let a = rest[k].local(rest[i].a);
                    let b = fr[k].local(fr[i].a);
                    smooth(0.45, 1.0, (a - b).len())
                })
            })
            .collect();
        let fold: Vec<f32> = self
            .skin
            .b
            .w
            .iter()
            .map(|w| {
                let (a, b) = (w[0], w[1]);
                if b.1 < 0.05 {
                    return 0.0;
                }
                let up = |x: u16, y: u16| self.body.bones.b[x as usize].up == Some(y as usize);
                let f = if up(a.0, b.0) {
                    bend[a.0 as usize]
                } else if up(b.0, a.0) {
                    bend[b.0 as usize]
                } else {
                    0.35 * bend[a.0 as usize].max(bend[b.0 as usize])
                };
                f * smooth(0.05, 0.30, b.1)
            })
            .collect();
        for _ in 0..24 {
            p = each(p.len(), |i| {
                if fold[i] <= 0.01 {
                    p[i]
                } else {
                    let q = ring(i);
                    let m = q.iter().fold(V::all(0.0), |a, &k| a + p[k as usize]) * (1.0 / q.len().max(1) as f32);
                    mix(p[i], m, 0.55 * fold[i])
                }
            });
        }
        comb(&mut p, s, r, 30);
        let mut m = Mesh::new(Kind::Hide);
        m.pos = p;
        m.tri = self.skin.m.t.clone();
        m.normals();
        Posed { fr, pos: m.pos, nrm: m.nrm, squeeze: mv.squeeze.iter().map(|s| (s.0, u(s.1))).collect() }
    }
    pub fn still(&self) -> Posed {
        Posed {
            fr: self.rest(),
            pos: self.skin.m.p.iter().map(|p| u(*p)).collect(),
            nrm: self.skin.m.n.iter().map(|p| u(*p)).collect(),
            squeeze: vec![(0.0, V(1.0, 0.0, 0.0)); self.skin.m.p.len()],
        }
    }
    pub fn mesh(&self, p: &Posed, kind: Kind) -> Mesh {
        Mesh {
            kind,
            stuff: vec![Stuff::default(); p.pos.len()],
            uv: vec![[0.0; 2]; p.pos.len()],
            pos: p.pos.clone(),
            nrm: p.nrm.clone(),
            tri: self.skin.m.t.clone(),
        }
    }
    pub fn horn(&self, fr: &[Fr], s: Stuff) -> Mesh {
        let mut o = Mesh::new(Kind::Claw);
        for t in self.body.hard(fr, 1.0) {
            if t.stuff == body::parts::Stuff::Eye {
                continue;
            }
            let b = o.pos.len() as u32;
            for i in 0..t.m.p.len() {
                let x = t.uv[i][0];
                o.put(u(t.m.p[i]), u(t.m.n[i]), Stuff { mel: s.mel * (0.55 + 0.9 * x), ..s }, t.uv[i]);
            }
            o.tri.extend(t.m.t.iter().map(|t| [t[0] + b, t[1] + b, t[2] + b]));
        }
        o
    }
    pub fn at(&self, fr: &[Fr], b: usize, t: f32, f: f32, o: f32) -> V {
        u(fr[b].at(t * self.len(b), f, o))
    }
    pub fn axes(fr: &Fr) -> (V, V, V, V) {
        (u(fr.p), u(fr.a), u(fr.f), u(fr.o))
    }
}
pub fn mend(t: &mut Vec<[u32; 3]>) -> usize {
    let all: std::collections::HashSet<(u32, u32)> = t.iter().flat_map(|q| [(q[0], q[1]), (q[1], q[2]), (q[2], q[0])]).collect();
    let mut open: Vec<(u32, u32)> = all.iter().filter(|e| !all.contains(&(e.1, e.0))).copied().collect();
    open.sort();
    let next: std::collections::BTreeMap<u32, u32> = open.iter().map(|e| (e.1, e.0)).collect();
    let mut seen = std::collections::HashSet::new();
    let mut n = 0;
    for &s in next.keys() {
        if seen.contains(&s) {
            continue;
        }
        let mut l = vec![s];
        seen.insert(s);
        let mut k = next[&s];
        while k != s && seen.insert(k) {
            l.push(k);
            let Some(&q) = next.get(&k) else { break };
            k = q;
        }
        if k == s && (3..=60).contains(&l.len()) {
            n += 1;
            for i in 1..l.len() - 1 {
                t.push([l[0], l[i], l[i + 1]]);
            }
        }
    }
    n
}
pub fn comb(p: &mut Vec<V>, s: &[u32], r: &[u32], turns: usize) {
    for _ in 0..turns {
        let q: Vec<(V, bool)> = each(p.len(), |i| {
            let l = &r[s[i] as usize..s[i + 1] as usize];
            if l.is_empty() {
                return (p[i], false);
            }
            let mut m = V::all(0.0);
            let mut e = 0.0;
            for &k in l {
                m += p[k as usize];
                e += (p[k as usize] - p[i]).len();
            }
            let c = 1.0 / l.len() as f32;
            let m = m * c;
            if (m - p[i]).len() > 0.42 * e * c {
                (mix(p[i], m, 0.8), true)
            } else {
                (p[i], false)
            }
        });
        let any = q.iter().any(|x| x.1);
        *p = q.into_iter().map(|x| x.0).collect();
        if !any {
            break;
        }
    }
}
pub fn reach(a: V, goal: V, l1: f32, l2: f32, pole: V) -> (V, V) {
    let d = goal - a;
    let l = d.len().max(1e-4).min((l1 + l2) * 0.999).max((l1 - l2).abs() * 1.001);
    let u = d.unit();
    let x = (l1 * l1 - l2 * l2 + l * l) / (2.0 * l);
    let h = (l1 * l1 - x * x).max(0.0).sqrt();
    let p = (pole - u * pole.dot(u)).unit();
    (a + u * x + p * h, a + u * l)
}
pub fn along(line: &[V], lens: &[f32]) -> Vec<V> {
    let c = curve(line, 400);
    let mut o = vec![c[0]];
    let mut k = 0;
    let mut p = c[0];
    for &l in lens {
        let mut left = l;
        while left > 0.0 {
            if k + 1 >= c.len() {
                let d = (c[c.len() - 1] - c[c.len() - 2]).unit();
                p = p + d * left;
                break;
            }
            let s = (c[k + 1] - p).len();
            if s <= left {
                left -= s;
                p = c[k + 1];
                k += 1;
            } else {
                p = p + (c[k + 1] - p).unit() * left;
                left = 0.0;
            }
        }
        o.push(p);
    }
    o
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_hole_is_closed_and_the_net_is_whole() {
        let mut t: Vec<[u32; 3]> = vec![[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]];
        assert_eq!(super::mend(&mut t), 1);
        let e: std::collections::HashSet<(u32, u32)> =
            t.iter().flat_map(|q| [(q[0], q[1]), (q[1], q[2]), (q[2], q[0])]).collect();
        assert_eq!(e.len(), 3 * t.len());
        assert!(e.iter().all(|x| e.contains(&(x.1, x.0))));
        assert_eq!(super::mend(&mut t), 0);
    }
}
