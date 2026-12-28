use crate::{bones::*, flesh::*, vector::*, mesh::*, parts::*, record::*, skin::*};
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
    pub size: f32,
    pub cell: f32,
    pub unit: f32,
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
#[derive(Debug)]
pub struct InvalidPose;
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
                    hd: r * *h.last().expect("the eyelid list has its first height"),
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
            size: one("body").map(|l| l.or("size", 1.0)).unwrap_or(1.0),
            unit: cell / 0.0045,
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
    pub(crate) fn hides(&self) -> Vec<(Hide, f32, V)> {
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
        let fit = crate::fitting::Fit::new(self);
        let mesh = fit.mesh(fine, 0.0);
        fit.finish(mesh, 0)
    }
    pub(crate) fn vein_map(&self, m: &Mesh, rest: &[Fr]) -> Vec<f32> {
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
    #[cfg(feature = "posed")]
    pub fn posed(&self, s: &Skin, fr: &[Fr], tone: &[f32]) -> Moved {
        self.posed_with(s, fr, tone, 26, 1.0)
    }
    #[cfg(feature = "posed")]
    pub fn posed_with(&self, s: &Skin, fr: &[Fr], tone: &[f32], turns: usize, folds: f32) -> Moved {
        let rest = self.bones.rest();
        let f = self.field(fr, tone);
        let mut mv = pose(&s.m, &s.b, &s.hide, &s.off, &rest, fr, &f, turns);
        {
            let mut t = Mesh { p: std::mem::take(&mut mv.p), t: s.m.t.clone(), n: vec![] };
            mend(&mut t, 12);
            mv.p = t.p;
            mv.n = t.n;
        }
        if folds > 0.0 {
            wrinkle(&mut mv, &s.m.p, &s.hide, folds);
        }
        for i in 0..mv.p.len() {
            mv.p[i] += mv.n[i] * s.vein[i];
        }
        mv.n = normals(&mv.p, &s.m.t);
        mv
    }
    pub fn hard(&self, fr: &[Fr], fine: f32) -> Vec<Thing> {
        self.hard_with_eyes(fr, fine, 1.0)
    }
    pub fn hard_with_eyes(&self, fr: &[Fr], fine: f32, eye_fine: f32) -> Vec<Thing> {
        let rest = self.bones.rest();
        let mut o: Vec<Thing> = self.eyes.iter().map(|e| eyeball(e, &self.eye_at(e, fr), eye_fine)).collect();
        for x in &self.extras {
            o.push(x.make(self, &rest, fr, fine));
        }
        o
    }
    pub fn pose_text(&self, t: &str) -> Result<Pose, InvalidPose> {
        let mut p = self.bones.still();
        for l in t.split(['\n', ';']) {
            let w: Vec<&str> = l.split_once('#').map_or(l, |(line, _)| line).split_whitespace().collect();
            if w.is_empty() {
                continue;
            }
            let start = if w[0] == "tone" { 2 } else { 1 };
            if w.len() < start {
                return Err(InvalidPose);
            }
            let mut values = [0.0; 7];
            for (i, x) in w.iter().enumerate().skip(start) {
                let n = x.parse::<f32>().map_err(|_| InvalidPose)?;
                if !n.is_finite() {
                    return Err(InvalidPose);
                }
                *values.get_mut(i).ok_or(InvalidPose)? = n;
            }
            let g = |i: usize| values[i];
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
            if !hit {
                return Err(InvalidPose);
            }
        }
        Ok(p)
    }
}
