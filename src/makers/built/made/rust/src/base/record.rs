//! source: cloud/settlements v1
use std::collections::BTreeMap;
#[derive(Clone, Debug)]
pub enum J {
    N(f64),
    S(String),
    B(bool),
    L(Vec<J>),
    O(BTreeMap<String, J>),
    Nil,
}
impl J {
    pub fn read(s: &str) -> Result<J, String> {
        let b = s.as_bytes();
        let mut i = 0;
        let r = val(b, &mut i)?;
        ws(b, &mut i);
        if i == b.len() {
            Ok(r)
        } else {
            Err(format!("more after the end at {i}"))
        }
    }
    pub fn get(&self, path: &str) -> Option<&J> {
        let mut j = self;
        for k in path.split('.') {
            j = match j {
                J::O(m) => m.get(k)?,
                J::L(l) => l.get(k.parse::<usize>().ok()?)?,
                _ => return None,
            }
        }
        Some(j)
    }
    pub fn n(&self, path: &str, or: f64) -> f64 {
        match self.get(path) {
            Some(J::N(x)) => *x,
            Some(J::B(b)) => *b as u8 as f64,
            _ => or,
        }
    }
    pub fn s(&self, path: &str, or: &str) -> String {
        match self.get(path) {
            Some(J::S(x)) => x.clone(),
            _ => or.into(),
        }
    }
}
fn ws(b: &[u8], i: &mut usize) {
    while *i < b.len() && b[*i].is_ascii_whitespace() {
        *i += 1
    }
}
fn val(b: &[u8], i: &mut usize) -> Result<J, String> {
    ws(b, i);
    let e = |i: usize| Err(format!("not JSON at {i}"));
    if *i >= b.len() {
        return e(*i);
    }
    match b[*i] {
        b'{' => {
            *i += 1;
            let mut m = BTreeMap::new();
            loop {
                ws(b, i);
                match b.get(*i) {
                    Some(b'}') => {
                        *i += 1;
                        return Ok(J::O(m));
                    }
                    Some(b',') => *i += 1,
                    Some(b'"') => {
                        let J::S(k) = val(b, i)? else { return e(*i) };
                        ws(b, i);
                        if b.get(*i) != Some(&b':') {
                            return e(*i);
                        }
                        *i += 1;
                        let x = val(b, i)?;
                        m.insert(k, x);
                    }
                    _ => return e(*i),
                }
            }
        }
        b'[' => {
            *i += 1;
            let mut l = vec![];
            loop {
                ws(b, i);
                match b.get(*i) {
                    Some(b']') => {
                        *i += 1;
                        return Ok(J::L(l));
                    }
                    Some(b',') => *i += 1,
                    Some(_) => l.push(val(b, i)?),
                    None => return e(*i),
                }
            }
        }
        b'"' => {
            *i += 1;
            let mut s = vec![];
            while *i < b.len() && b[*i] != b'"' {
                if b[*i] == b'\\' {
                    *i += 1
                }
                if *i < b.len() {
                    s.push(b[*i]);
                    *i += 1
                }
            }
            *i += 1;
            String::from_utf8(s).map(J::S).map_err(|x| x.to_string())
        }
        b't' => {
            *i += 4;
            Ok(J::B(true))
        }
        b'f' => {
            *i += 5;
            Ok(J::B(false))
        }
        b'n' => {
            *i += 4;
            Ok(J::Nil)
        }
        _ => {
            let s = *i;
            while *i < b.len() && b"+-.eE0123456789".contains(&b[*i]) {
                *i += 1
            }
            std::str::from_utf8(&b[s..*i]).ok().and_then(|x| x.parse().ok()).map(J::N).ok_or(format!("not a number at {s}"))
        }
    }
}
#[derive(Clone, Debug)]
pub struct Rec {
    pub id: String,
    pub base: String,
    pub people: String,
    pub seed: u64,
    pub kind: String,
    pub height: f64,
    pub door: (f64, f64),
    pub step: f64,
    pub plan: String,
    pub water: bool,
    pub sight: f64,
    pub limbs: f64,
    pub strength: f64,
    pub density: f64,
    pub piece: f64,
    pub join: String,
    pub cell: f64,
    pub trad: f64,
    pub crew: f64,
    pub each: f64,
    pub work: f64,
    pub gravity: f64,
    pub radius: f64,
    pub length: f64,
    pub pressure: f64,
    pub sun: f64,
    pub shade: f64,
    pub sink: f64,
    pub worn: f64,
    pub done: f64,
    pub raw: J,
}
impl Rec {
    pub fn dir() -> String {
        "base".into()
    }
    pub fn load(id: &str) -> Rec {
        let d = Rec::dir();
        let rd = |p: String| {
            J::read(&crate::files::read(&p).expect("the requested base and its people are embedded"))
                .expect("embedded base and people records are JSON")
        };
        let r = rd(format!("{d}/{id}.json"));
        let who = r.s("people", "");
        let p = rd(format!("{d}/peoples/{who}.json"));
        Rec::join(r, p)
    }
    pub fn relative(&self, seed: u64) -> Rec {
        let mut q = super::math::R::new(self.seed, seed ^ 0x51);
        let k = (q.r(-0.8, 0.8)).exp();
        let mut r = self.clone();
        r.id = format!("{}~{seed}", self.id);
        r.seed = super::math::hash2(self.seed, seed) >> 12;
        r.crew = (self.crew * k).round().max(2.0);
        r.piece = self.piece * k.powf(0.33) * q.r(0.9, 1.1);
        r.work = self.work * k.powf(0.7) * q.r(0.8, 1.3);
        r.cell = (self.cell * q.r(0.85, 1.2)).min(0.45);
        r.limbs = (self.limbs + q.r(-2.5, 2.5)).round().max(4.0);
        r
    }
    pub fn mix(a: &Rec, b: &Rec, t: f64, seed: u64) -> Rec {
        let m = super::math::mix;
        let g = |x: f64, y: f64| (m(x.max(1e-9).ln(), y.max(1e-9).ln(), t)).exp();
        Rec {
            id: format!("{}+{}", a.id, b.id),
            seed,
            strength: g(a.strength, b.strength),
            density: g(a.density, b.density),
            piece: g(a.piece, b.piece),
            cell: m(a.cell, b.cell, t),
            trad: m(a.trad, b.trad, t),
            crew: g(a.crew, b.crew).round(),
            each: g(a.each, b.each),
            work: g(a.work, b.work),
            sink: m(a.sink, b.sink, t),
            join: if t >= 0.5 { b.join.clone() } else { a.join.clone() },
            ..a.clone()
        }
    }
    pub fn join(r: J, p: J) -> Rec {
        Rec {
            id: r.s("id", "?"),
            base: r.s("base", ""),
            people: r.s("people", ""),
            seed: r.n("seed", 1.0) as u64,
            kind: r.s("kind", "station"),
            height: p.n("body.height", 1.7),
            door: (p.n("body.door.0", 0.7), p.n("body.door.1", 1.9)),
            step: p.n("body.step", 0.17),
            plan: p.s("body.plan", "two"),
            water: p.s("stands.medium", "air") == "water",
            sight: p.n("senses.sight", 0.8),
            limbs: p.n("body.limbs", 4.0),
            strength: r.n("craft.strength", 1.5e8),
            density: r.n("craft.density", 2800.0),
            piece: r.n("craft.piece", 4.4),
            join: r.s("craft.join", "bolt"),
            cell: r.n("craft.cell", 0.2),
            trad: r.n("craft.trad", 276.0),
            crew: r.n("need.crew", 7.0),
            each: r.n("need.each", 3000.0),
            work: r.n("need.work", 3e4),
            gravity: r.n("need.gravity", 0.0),
            radius: r.n("need.radius", 0.0),
            length: r.n("need.length", 0.0),
            pressure: r.n("need.pressure", 1.013e5),
            sun: r.n("place.sun", 1361.0),
            shade: r.n("place.shade", 0.38),
            sink: r.n("place.sink", if r.n("place.sun", 1361.0) > 1200.0 { 215.0 } else { 120.0 }),
            worn: r.n("state.worn", 0.4),
            done: r.n("state.done", 1.0),
            raw: r,
        }
    }
}
