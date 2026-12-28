use super::{bones::*, flesh::*, m::*, mesh::*, par, parts::*, record::*, skin::*};
use std::collections::HashMap;

#[derive(Clone, Copy, Debug)]
pub struct Who {
    pub seed: u64,
    pub male: f32,
    pub age: f32,
    pub old: f32,
    pub cond: f32,
    pub winter: f32,
    pub rut: f32,
    pub gape: f32,
}
impl Default for Who {
    fn default() -> Who {
        Who { seed: 1, male: 0.0, age: 1.0, old: 0.0, cond: 0.0, winter: 0.0, rut: 0.0, gape: 0.0 }
    }
}
impl Who {
    pub fn vars(&self) -> HashMap<&'static str, f32> {
        let y = (1.0 - self.age).max(0.0).min(1.0);
        HashMap::from([
            ("male", self.male * (1.0 - y)),
            ("female", 1.0 - self.male),
            ("young", y),
            ("grown", 1.0 - y),
            ("old", self.old),
            ("thin", (-self.cond).max(0.0)),
            ("fat", self.cond.max(0.0)),
            ("winter", self.winter),
            ("summer", 1.0 - self.winter),
            ("rut", self.rut * self.male),
            ("gape", self.gape),
        ])
    }
}
#[derive(Clone, Debug)]
pub struct Eye {
    pub name: String,
    pub at: Tie,
    pub r: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub tilt: f32,
    pub w: f32,
    pub hu: f32,
    pub hd: f32,
    pub lid: f32,
    pub side: f32,
}
#[derive(Clone, Debug)]
pub struct Mark {
    pub name: String,
    pub at: Tie,
    pub side: f32,
}
#[derive(Clone, Debug)]
pub struct Vein {
    pub name: String,
    pub ties: Vec<Tie>,
    pub r: f32,
    pub show: f32,
}
pub struct Body {
    pub name: String,
    pub who: Who,
    pub lines: Vec<Line>,
    pub bones: Bones,
    pub parts: Vec<Part>,
    pub push: Vec<Push>,
    pub eyes: Vec<Eye>,
    pub marks: Vec<Mark>,
    pub veins: Vec<Vein>,
    pub extras: Vec<Extra>,
    pub fat: f32,
    pub cell: f32,
    pub unit: f32,
    pub size: f32,
}
pub struct Skin {
    pub m: Mesh,
    pub b: Bound,
    pub hide: Vec<Hide>,
    pub off: Vec<f32>,
    pub flow: Vec<V>,
    pub part: Vec<u32>,
    pub bone: Vec<u16>,
    pub fat: Vec<f32>,
    pub vein: Vec<f32>,
}
impl Body {
    pub fn grow(text: &str, find: &dyn Fn(&str) -> String, who: Who) -> Body {
        let all = parse(text, find);
        let lines = fit(&all, &who);
        let mut bones = Bones::read(&lines);
        let one = |k: &str| lines.iter().find(|l| l.kind == k);
        let sided = |l: &Line| -> Vec<f32> {
            if l.pair() {
                vec![1.0, -1.0]
            } else {
                vec![0.0]
            }
        };
        let tag = |l: &Line, s: f32| {
            format!(
                "{}{}",
                l.base(),
                if s > 0.0 {
                    ".l"
                } else if s < 0.0 {
                    ".r"
                } else {
                    ""
                }
            )
        };
        let mut marks = vec![];
        for l in lines.iter().filter(|l| l.kind == "mark") {
            for s in sided(l) {
                marks.push(Mark { name: tag(l, s), at: tie_of(&bones, &l.words, s, l.no), side: s });
            }
        }
        let rest = bones.rest();
        let low = marks.iter().filter(|m| m.name.starts_with("foot")).map(|m| m.at.at(&bones, &rest).2).fold(f32::MAX, f32::min);
        if low < 1e8 {
            for b in &mut bones.b {
                b.rest.p.2 -= low;
            }
        }
        let parts = Part::read(&bones, &lines);
        let push = Push::read(&bones, &lines);
        let mut eyes = vec![];
        for l in lines.iter().filter(|l| l.kind == "eye") {
            for s in sided(l) {
                let r = l.or("r", 0.012);
                let h = l.list("h").unwrap_or(vec![0.6, 0.5]);
                eyes.push(Eye {
                    name: tag(l, s),
                    at: tie_of(&bones, &l.words, s, l.no),
                    r,
                    yaw: l.or("yaw", 60.0),
                    pitch: l.or("pitch", 5.0),
                    tilt: l.or("tilt", 0.0),
                    w: r * l.or("open", 0.95),
                    hu: r * h[0],
                    hd: r * *h.last().expect("the bundled eye heights have at least one entry"),
                    lid: l.or("lid", 0.0022),
                    side: s,
                });
            }
        }
        let mut veins = vec![];
        for l in lines.iter().filter(|l| l.kind == "vein") {
            for s in sided(l) {
                veins.push(Vein {
                    name: tag(l, s),
                    ties: ties(&bones, &l.words, s, l.no),
                    r: l.or("r", 0.002),
                    show: l.or("show", 0.5),
                });
            }
        }
        let extras = Extra::read(&bones, &lines);
        let fat = one("fat").map(|l| l.or("t", 0.0)).unwrap_or(0.0);
        let cell = one("body").map(|l| l.or("cell", 0.005)).unwrap_or(0.005);
        Body {
            name: one("body").map(|l| l.name.clone()).unwrap_or("body".into()),
            who,
            bones,
            parts,
            push,
            eyes,
            marks,
            veins,
            extras,
            fat,
            cell,
            unit: cell / 0.0045,
            size: one("body").map(|l| l.or("size", 1.0)).unwrap_or(1.0),
            lines,
        }
    }
    pub fn eye_at(&self, e: &Eye, fr: &[Fr]) -> EyeAt {
        let f = &fr[e.at.b];
        let (y, p) = (e.yaw * 0.017453292, e.pitch * 0.017453292);
        let o = if e.side < 0.0 && self.bones.b[e.at.b].side == 0.0 { -f.o } else { f.o };
        let look = f.a * (y.cos() * p.cos()) + o * (y.sin() * p.cos()) + f.f * p.sin();
        let up = (f.f - look * f.f.dot(look)).unit();
        let up = turn(up, look, if e.side < 0.0 { -e.tilt } else { e.tilt });
        let side = up.cross(look);
        let side = if side.dot(f.a) < 0.0 { -side } else { side };
        EyeAt { c: e.at.at(&self.bones, fr), look, up, side, r: e.r, w: e.w, hu: e.hu, hd: e.hd, lid: e.lid }
    }
    pub fn field(&self, fr: &[Fr], tone: &[f32]) -> Field {
        let tone_of = |p: &Part| p.ties.last().map(|x| tone.get(x.b).copied().unwrap_or(0.0)).unwrap_or(0.0);
        let mut t: Vec<Option<Tube>> = self
            .parts
            .iter()
            .enumerate()
            .map(|(i, p)| if p.lie.is_empty() { Some(p.tube(&self.bones, fr, i, tone_of(p), &[])) } else { None })
            .collect();
        for _ in 0..3 {
            let more: Vec<(usize, Tube)> = self
                .parts
                .iter()
                .enumerate()
                .filter(|(i, p)| t[*i].is_none() && p.lie.iter().all(|&k| t[k].is_some()))
                .map(|(i, p)| (i, p.tube(&self.bones, fr, i, tone_of(p), &t)))
                .collect();
            for (i, x) in more {
                t[i] = Some(x);
            }
        }
        let tubes: Vec<Tube> = t.into_iter().map(|t| t.expect("sheets lie on each other in a ring")).collect();
        let push = self
            .push
            .iter()
            .map(|p| {
                let f = &fr[p.at.b];
                PushAt { c: p.at.at(&self.bones, fr), a: f.a, f: f.f, o: f.o, r: p.r, amp: p.amp }
            })
            .collect();
        Field::new(tubes, push, self.eyes.iter().map(|e| self.eye_at(e, fr)).collect(), self.fat, self.unit)
    }
    pub fn mark(&self, name: &str, fr: &[Fr]) -> Option<(V, Fr)> {
        self.marks.iter().find(|m| m.name == name).map(|m| (m.at.at(&self.bones, fr), fr[m.at.b]))
    }
    fn hides(&self) -> Vec<(Hide, f32, V)> {
        let mut o: Vec<(Hide, f32, V)> = self
            .bones
            .b
            .iter()
            .map(|b| {
                let toward = b.side == 0.0 && b.rest.a.0 > 0.0;
                (
                    Hide { thick: 0.002, gap: 0.004, slide: 0.5 },
                    0.006,
                    V(if toward { -1.0 } else { 1.0 }, if toward { -0.25 } else { 0.0 }, 0.0),
                )
            })
            .collect();
        for l in self.lines.iter().filter(|l| l.kind == "skin") {
            for (i, b) in self.bones.b.iter().enumerate() {
                let n = b.name.trim_end_matches(".l").trim_end_matches(".r");
                if matches(&l.name, n) {
                    if let Some(x) = l.num("thick") {
                        o[i].0.thick = x;
                    }
                    if let Some(x) = l.num("gap") {
                        o[i].0.gap = x;
                    }
                    if let Some(x) = l.num("slide") {
                        o[i].0.slide = x;
                    }
                    if let Some(x) = l.num("edge") {
                        o[i].1 = x;
                    }
                    if let Some(v) = l.list("flow") {
                        o[i].2 = V(v[0], v[1], v[2]);
                    }
                }
            }
        }
        o
    }
    pub fn skin(&self, fine: f32) -> Skin {
        self.skin_split(fine, 0)
    }
    pub fn skin_split(&self, fine: f32, times: usize) -> Skin {
        self.settled(self.tight(fine), times)
    }
    pub fn tight(&self, fine: f32) -> Mesh {
        self.grown(fine, None, 0).0
    }
    pub fn settled(&self, m: Mesh, times: usize) -> Skin {
        let (m, b, hide, f, hs, rest) = self.grown(1.0, Some(m), times);
        self.dressed(m, b.expect("grown binds the mesh when given an existing mesh"), hide, &f, &hs, &rest)
    }
    fn grown(
        &self,
        fine: f32,
        had: Option<Mesh>,
        times: usize,
    ) -> (Mesh, Option<Bound>, Vec<Hide>, Field, Vec<(Hide, f32, V)>, Vec<Fr>) {
        let rest = self.bones.rest();
        let f = self.field(&rest, &[]);
        let hs = self.hides();
        let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
        for t in &f.tubes {
            lo = lo.min(t.lo);
            hi = hi.max(t.hi);
        }
        let pad = V::all(0.05 * self.unit);
        let g = |p: V| f.at(p) - 0.0015 * self.unit;
        let first = had.is_none();
        let mut m = had.unwrap_or_else(|| {
            let h = self.cell * fine.max(0.7);
            let more = (0.75 * h - 0.0095 * self.unit).max(0.0);
            let mut m = net(&|p: V| g(p) - more, lo - pad, hi + pad, h);
            main_piece(&mut m);
            m
        });
        m.normals();
        let eyes: Vec<EyeAt> = self.eyes.iter().map(|e| self.eye_at(e, &rest)).collect();
        let detail: Vec<(V, f32, f32)> = self
            .lines
            .iter()
            .filter(|l| l.kind == "fine")
            .flat_map(|l| {
                let s: Vec<f32> = if l.pair() { vec![1.0, -1.0] } else { vec![0.0] };
                s.into_iter()
                    .map(|s| {
                        (tie_of(&self.bones, &l.words, s, l.no).at(&self.bones, &rest), l.or("r", 0.05), l.or("edge", 0.002))
                    })
                    .collect::<Vec<_>>()
            })
            .collect();
        let size = |p: V| {
            let (w, _, _) = f.owners(p, 0.02 * self.unit);
            let s: f32 = w.iter().map(|x| x.1).sum();
            let mut e: f32 = if s > 0.0 { w.iter().map(|x| x.1 * hs[x.0].1).sum::<f32>() / s } else { 0.006 };
            for y in &eyes {
                let l = (p - y.c).len();
                e = e.min(0.07 * y.r + 0.10 * (l - y.r * 1.35).max(0.0));
            }
            for d in &detail {
                let l = (p - d.0).len();
                e = e.min(d.2 + 0.12 * (l - d.1).max(0.0));
            }
            (e * fine).max(0.0006 * self.unit)
        };
        if first {
            even(&mut m, &g, &size, if fine >= 2.5 { 2 } else { 5 }, self.unit);
        }
        let blend = |m: &Mesh, w: &[[(u16, f32); 4]]| -> Vec<Hide> {
            par(m.p.len(), |i| {
                let mut h = Hide { thick: 0.0, gap: 0.0, slide: 0.0 };
                for &(b, k) in &w[i] {
                    let q = hs[b as usize].0;
                    h.thick += q.thick * k;
                    h.gap += q.gap * k;
                    h.slide += q.slide * k;
                }
                for y in &eyes {
                    let l = (m.p[i] - y.c).len();
                    let s = smooth(1.3 * y.r, 2.4 * y.r, l);
                    h.gap *= s;
                    h.thick = h.thick * s + 0.0006 * self.unit * (1.0 - s);
                }
                for d in &detail {
                    let s = smooth(0.6 * d.1, 1.6 * d.1, (m.p[i] - d.0).len());
                    h.gap = h.gap.min(0.0004 * self.unit + h.gap * s);
                }
                h
            })
        };
        if first {
            let hide = blend(&m, &bind(&m, &f, 4).w);
            tighten(&mut m, &f, &hide, if fine >= 2.5 { 30 } else { 130 });
            mend(&mut m, 40);
            return (m, None, vec![], f, hs, rest);
        }
        for _ in 0..times {
            split(&mut m);
            let hide = blend(&m, &bind(&m, &f, 4).w);
            tighten(&mut m, &f, &hide, 14);
            mend(&mut m, 40);
        }
        let b = bind(&m, &f, 4);
        let hide = blend(&m, &b.w);
        (m, Some(b), hide, f, hs, rest)
    }
    fn dressed(&self, m: Mesh, b: Bound, hide: Vec<Hide>, f: &Field, hs: &[(Hide, f32, V)], rest: &[Fr]) -> Skin {
        let off: Vec<f32> = hide.iter().map(|h| h.thick).collect();
        let (s, r) = (&b.start, &b.ring);
        let mut flow: Vec<V> = par(m.p.len(), |i| {
            let mut v = V::default();
            for &(k, w) in &b.w[i] {
                v += rest[k as usize].dir(hs[k as usize].2) * w;
            }
            let n = m.n[i];
            (v - n * v.dot(n)).unit()
        });
        for _ in 0..90 {
            flow = par(flow.len(), |i| {
                let mut v = flow[i] * 2.0;
                for k in s[i]..s[i + 1] {
                    v += flow[r[k as usize] as usize];
                }
                let n = m.n[i];
                (v - n * v.dot(n)).unit()
            });
        }
        let part = par(m.p.len(), |i| f.owners(m.p[i], 0.01 * self.unit).1 as u32);
        let bone = b.w.iter().map(|w| w[0].0).collect();
        let fat = par(m.p.len(), |i| {
            let mut a = self.fat;
            for (g, q) in f.push.iter().zip(&self.push) {
                if q.fat {
                    let q = m.p[i] - g.c;
                    let (x, y, z) = (q.dot(g.a) / g.r[0], q.dot(g.f) / g.r[1], q.dot(g.o) / g.r[2]);
                    a += g.amp * (-(x * x + y * y + z * z)).exp();
                }
            }
            a
        });
        let vein = self.vein_map(&m, rest);
        Skin { b, hide, off, flow, part, bone, fat, vein, m }
    }
    fn vein_map(&self, m: &Mesh, rest: &[Fr]) -> Vec<f32> {
        let mut h = vec![0f32; m.p.len()];
        let lean = (0.65 - 0.65 * self.who.cond).max(0.0).min(1.3);
        for (vi, v) in self.veins.iter().enumerate() {
            let c: Vec<V> = v.ties.iter().map(|t| t.at(&self.bones, rest)).collect();
            let near = |p: V| {
                let mut b = (f32::MAX, 0usize);
                for (i, q) in m.p.iter().enumerate() {
                    let d = (*q - p).dot(*q - p);
                    if d < b.0 {
                        b = (d, i);
                    }
                }
                m.p[b.1]
            };
            let mut l = vec![];
            for w in c.windows(2) {
                let n = ((w[1] - w[0]).len() / 0.008) as usize + 2;
                for k in 0..n {
                    let p = mix(w[0], w[1], k as f32 / n as f32);
                    let q = p * 45.0 + V(vi as f32 * 3.7, 0.0, self.who.seed as f32 * 1.3);
                    l.push(near(p + V(noise(q), noise(q + V::all(9.0)), noise(q + V::all(19.0))) * 0.006));
                }
            }
            let n = l.len() as f32;
            let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
            for p in &l {
                lo = lo.min(*p);
                hi = hi.max(*p);
            }
            for (i, p) in m.p.iter().enumerate() {
                if (lo - *p).max(*p - hi).max(V::default()).len() > 4.0 * v.r {
                    continue;
                }
                let mut b = (f32::MAX, 0f32);
                for (k, w) in l.windows(2).enumerate() {
                    let e = w[1] - w[0];
                    let t = sat((*p - w[0]).dot(e) / e.dot(e).max(1e-12));
                    let d = (*p - w[0] - e * t).len();
                    if d < b.0 {
                        b = (d, (k as f32 + t) / n);
                    }
                }
                let r = v.r * (1.0 - 0.6 * b.1);
                let e = (b.0 / (r * 1.15)).powi(2);
                h[i] = h[i].max(r * v.show * lean * (-e).exp() * smooth(0.0, 0.1, b.1));
            }
        }
        h
    }
    pub fn hard(&self, fr: &[Fr], fine: f32) -> Vec<Thing> {
        let rest = self.bones.rest();
        let mut o: Vec<Thing> = self.eyes.iter().map(|e| eyeball(e, &self.eye_at(e, fr), fine)).collect();
        for x in &self.extras {
            o.push(x.make(self, &rest, fr, fine));
        }
        o
    }
    pub fn pose_text(&self, t: &str) -> Pose {
        let mut p = self.bones.still();
        for l in t.split(['\n', ';']) {
            let w: Vec<&str> = l.split_once('#').map_or(l, |(line, _)| line).split_whitespace().collect();
            if w.is_empty() {
                continue;
            }
            let g = |i: usize| w.get(i).and_then(|x| x.parse().ok()).unwrap_or(0.0f32);
            if w[0] == "root" {
                p.root = V(g(1), g(2), g(3));
                p.tilt = V(g(4), g(5), g(6));
                continue;
            }
            if w[0] == "tone" {
                for (i, b) in self.bones.b.iter().enumerate() {
                    if matches(w[1], b.name.trim_end_matches(".l").trim_end_matches(".r")) || matches(w[1], &b.name) {
                        p.tone[i] = g(2);
                    }
                }
                continue;
            }
            let mut hit = false;
            for (i, b) in self.bones.b.iter().enumerate() {
                if matches(w[0], &b.name) || (b.side != 0.0 && matches(w[0], &b.name[..b.name.len() - 2])) {
                    p.turn[i] += V(g(1), g(2), g(3));
                    hit = true;
                }
            }
            assert!(hit, "the test pose names a bone of its fixture");
        }
        p
    }
}
