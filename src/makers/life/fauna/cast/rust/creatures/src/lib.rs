#[cfg(feature = "models")]
#[path = "../../../../../../../core/physics/constants.gen.rs"]
mod constants;
pub use ::body;
#[cfg(feature = "models")]
#[path = "appearance/dress.rs"] pub mod dress;
#[cfg(feature = "models")]
pub mod form;
#[path = "motion/gait.rs"] pub mod gait;
#[path = "motion/locomotion.rs"] pub mod locomotion;
#[cfg(feature = "models")]
#[path = "motion/judge.rs"] pub mod judge;
#[cfg(feature = "models")]
#[path = "kin/kin.rs"] pub mod kin;
#[cfg(feature = "models")]
#[path = "appearance/pic.rs"] pub mod pic;
#[cfg(feature = "models")]
pub mod place;
#[cfg(feature = "models")]
pub mod plant;
#[path = "motion/rig.rs"] pub mod rig;
#[cfg(feature = "models")]
#[path = "appearance/sheet.rs"] pub mod sheet;
#[cfg(feature = "models")]
#[path = "kin/taste.rs"] pub mod taste;
#[cfg(feature = "models")]
pub mod web;
#[cfg(feature = "models")]
pub mod world;
#[cfg(feature = "models")]
use ::body::{
    body::{Body, Skin, Who},
    bones::Fr,
    vector::V,
    skin::Moved,
};

#[cfg(feature = "models")]
pub fn shelf(n: &str) -> String {
    ::body::file(&format!("{n}.body")).expect("generator bases are included in the body catalogue")
}
#[cfg(feature = "models")]
pub struct Animal {
    pub name: String,
    pub b: Body,
    pub s: Skin,
    pub rig: rig::Rig,
    pub col: Vec<V>,
    pub light: f32,
    pub sail: V,
    pub horn: V,
    pub lids: V,
    pub hide: Option<pic::Hide>,
    pub fit: Vec<f32>,
}
#[cfg(feature = "models")]
impl Animal {
    pub fn grow(text: &str, who: Who, fine: f32, density: f64, g: f64) -> Animal {
        let b = Body::grow(text, &shelf, who);
        let s = b.skin(fine_for(&b, fine));
        let (c, v) = rig::middle(&s.m.p, &s.m.t);
        let rig = rig::Rig::new(&b, c, v * density, g, who.seed);
        let col = vec![V::all(0.42); s.m.p.len()];
        Animal {
            name: b.name.clone(),
            b,
            s,
            rig,
            col,
            light: 0.15,
            sail: V::all(0.34),
            horn: V(0.12, 0.10, 0.08),
            lids: V::all(0.4),
            hide: None,
            fit: vec![],
        }
    }
    pub fn sheets(&self, fr: &[Fr], press: usize) -> Vec<pic::Sheet> {
        let mv: Moved = if press > 0 {
            self.b.posed_with(&self.s, fr, &[], press, 0.0)
        } else {
            let rest = self.b.bones.rest();
            let p: Vec<V> = self.s.m.p.iter().zip(&self.s.b.w).map(|(p, w)| ::body::skin::carry(*p, w, &rest, fr)).collect();
            let n = ::body::mesh::normals(&p, &self.s.m.t);
            Moved { p, n, squeeze: vec![] }
        };
        let mut o = vec![pic::Sheet {
            p: mv.p,
            n: mv.n,
            t: self.s.m.t.clone(),
            c: self.col.clone(),
            gloss: self.light,
            rest: if self.hide.is_some() { self.s.m.p.clone() } else { vec![] },
            flow: if self.hide.is_some() { self.s.flow.clone() } else { vec![] },
            hide: self.hide,
            fit: self.fit.clone(),
            ..Default::default()
        }];
        for h in self.b.hard(fr, 1.5) {
            let c = match h.stuff {
                ::body::parts::Stuff::Eye => V::all(0.02),
                ::body::parts::Stuff::Ear => self.sail * 0.8,
                _ => self.horn,
            };
            o.push(pic::Sheet { c: vec![c; h.m.p.len()], p: h.m.p, n: h.m.n, t: h.m.t, gloss: 0.6, ..Default::default() });
        }
        let c = self.sail;
        o.extend(web::sheets(&self.b, fr, &|_, v| c * (1.0 - 0.35 * v), 0.35));
        o
    }
}

#[cfg(feature = "models")]
impl Animal {
    pub fn hair(&self, fr: &[Fr], skin: &pic::Sheet, n: usize) -> pic::Sheet {
        use ::body::vector::{mix, noise, sat};
        use motion::math::chance;
        let t = &self.s.m.t;
        let p0 = &self.s.m.p;
        let mut cum = vec![0f32];
        for q in t {
            let k = q.map(|x| x as usize);
            let a = (p0[k[1]] - p0[k[0]]).cross(p0[k[2]] - p0[k[0]]).len()
                * 0.5
                * (0.35 + self.fit.get(k[0]).copied().unwrap_or(1.0));
            cum.push(cum[cum.len() - 1] + a);
        }
        let all = cum[t.len()];
        let size = self.hide.map_or(0.02, |h| h.size);
        let rest = self.b.bones.rest();
        let made: Vec<([V; 5], V, V, f32)> = ::body::par(n, |i| {
            let u = |k: u64| chance(i as u64, 700 + k) as f32;
            let at = (i as f32 + u(0)) / n as f32 * all;
            let k = cum.partition_point(|c| *c <= at).clamp(1, t.len()) - 1;
            let q = t[k].map(|x| x as usize);
            let (mut a, mut b) = (u(1), u(2));
            if a + b > 1.0 {
                a = 1.0 - a;
                b = 1.0 - b;
            }
            let m = |v: &[V]| v[q[0]] * (1.0 - a - b) + v[q[1]] * a + v[q[2]] * b;
            let r0 = m(p0);
            let p = m(&skin.p);
            let nn = m(&skin.n).unit();
            let f = ::body::skin::carry_dir(self.s.flow[q[0]], &self.s.b.w[q[0]], &rest, fr);
            let f = (f - nn * f.dot(nn)).unit();
            let lock = V(
                noise(r0 * (2.2 / size)) - 0.5,
                noise(r0 * (2.2 / size) + V::all(5.0)) - 0.5,
                noise(r0 * (2.2 / size) + V::all(9.0)) - 0.5,
            );
            let fit = self.fit.get(q[0]).copied().unwrap_or(1.0);
            let len = size * (0.40 + 1.35 * fit * fit) * (0.6 + 0.8 * u(3));
            let mut d = (f + nn * (0.34 + 0.25 * u(4)) + lock * 0.9 + V(u(5) - 0.5, u(6) - 0.5, u(7) - 0.5) * 0.35).unit();
            let mut c = p - nn * (0.03 * size);
            let mut o = [c; 5];
            for s in 1..5 {
                c += d * (len * 0.25);
                o[s] = c;
                d = (d + V(0.0, 0.0, -0.10) - nn * (0.13 * s as f32)).unit();
                let _ = sat;
            }
            let tone = 0.72 + 0.55 * u(8);
            (o, m(&self.col) * tone, nn, 0.0065 * size * (0.7 + 0.6 * u(9)))
        });
        let mut o = pic::Sheet { gloss: 0.12, thin: 0.25, ..Default::default() };
        for (c, col, nn, w) in made {
            let i = o.p.len() as u32;
            let side = (c[2] - c[0]).cross(nn).unit();
            for s in 0..5 {
                let k = s as f32 / 4.0;
                let ww = w * (1.0 - 0.8 * k);
                for z in [-1.0, 1.0] {
                    o.p.push(c[s] + side * (ww * z));
                    o.n.push((nn + side * (0.5 * z)).unit());
                    o.c.push(mix(col * 0.55, col * 1.25, k));
                }
            }
            for s in 0..4u32 {
                let j = i + 2 * s;
                o.t.push([j, j + 1, j + 3]);
                o.t.push([j, j + 3, j + 2]);
            }
        }
        o
    }
}
#[cfg(feature = "models")]
pub struct Far {
    pub keep: Vec<u32>,
    pub t: Vec<[u32; 3]>,
}
#[cfg(feature = "models")]
impl Far {
    pub fn new(a: &Animal, cell: f32) -> Far {
        let m = &a.s.m;
        let mut id: std::collections::HashMap<(i32, i32, i32, u16, u8), u32> = Default::default();
        let mut keep = vec![];
        let to: Vec<u32> = (0..m.p.len())
            .map(|i| {
                let b = a.s.b.w[i][0].0;
                let limb = a.b.bones.b[b as usize].side != 0.0;
                let c = if limb { cell * 1.6 } else { cell };
                let p = m.p[i];
                let n = m.n[i];
                let way = (n.0 > 0.0) as u8 | ((n.1 > 0.0) as u8) << 1 | if limb { 0 } else { ((n.2 > 0.0) as u8) << 2 };
                *id.entry(((p.0 / c).floor() as i32, (p.1 / c).floor() as i32, (p.2 / c).floor() as i32, b, way)).or_insert_with(
                    || {
                        keep.push(i as u32);
                        keep.len() as u32 - 1
                    },
                )
            })
            .collect();
        let mut seen = std::collections::HashSet::new();
        let t =
            m.t.iter()
                .map(|t| t.map(|i| to[i as usize]))
                .filter(|t| {
                    t[0] != t[1] && t[1] != t[2] && t[0] != t[2] && {
                        let mut k = *t;
                        k.sort();
                        seen.insert(k)
                    }
                })
                .collect();
        Far { keep, t }
    }
    pub fn sheet(&self, a: &Animal, fr: &[Fr]) -> pic::Sheet {
        let rest = a.b.bones.rest();
        let p: Vec<V> =
            self.keep.iter().map(|&i| ::body::skin::carry(a.s.m.p[i as usize], &a.s.b.w[i as usize], &rest, fr)).collect();
        let n = ::body::mesh::normals(&p, &self.t);
        pic::Sheet {
            p,
            n,
            t: self.t.clone(),
            c: self.keep.iter().map(|&i| a.col[i as usize]).collect(),
            gloss: a.light,
            ..Default::default()
        }
    }
}
#[cfg(feature = "models")]
fn fine_for(b: &Body, fine: f32) -> f32 {
    let mut w = f32::MAX;
    for l in b.lines.iter().filter(|l| l.kind == "loft" && l.or("on", 1.0) > 0.5) {
        if !["limb", "neck", "tail", "arm", "hand", "toe"].iter().any(|k| l.name.contains(k)) {
            continue;
        }
        let n = l.sub.len();
        for q in &l.sub[..n - (n / 8).max(1)] {
            if let Some(x) = q.words.get(3).and_then(|x| x.parse::<f32>().ok()) {
                w = w.min(if l.name.contains("toe") || l.name.contains("hand") { 1.4 * x } else { x });
            }
        }
    }
    if w == f32::MAX {
        fine
    } else {
        fine.min((1.05 * w / b.cell).max(0.7))
    }
}
