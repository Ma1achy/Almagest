use crate::{body::*, bones::*, flesh::*, vector::*, mesh::*, record::*};
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Stuff {
    Eye,
    Ear,
    Hoof,
    Claw,
    Antler,
    Horn,
    Tooth,
    Plate,
}
#[derive(Clone, Debug)]
pub struct Thing {
    pub name: String,
    pub stuff: Stuff,
    pub m: Mesh,
    pub uv: Vec<[f32; 2]>,
    pub bone: usize,
    pub side: f32,
}
#[derive(Clone, Debug)]
pub struct Extra {
    pub line: Line,
    pub stuff: Stuff,
    pub at: Tie,
    pub side: f32,
}
fn grid(nu: usize, nv: usize, wrap: bool, base: u32, t: &mut Vec<[u32; 3]>, flip: bool) {
    let w = if wrap { nu } else { nu + 1 };
    for j in 0..nv {
        for i in 0..nu {
            let a = base + (j * w + i) as u32;
            let b = base + (j * w + (i + 1) % w) as u32;
            let (c, d) = (a + w as u32, b + w as u32);
            if flip {
                t.push([a, c, b]);
                t.push([b, c, d]);
            } else {
                t.push([a, b, c]);
                t.push([b, d, c]);
            }
        }
    }
}
pub fn eyeball(e: &Eye, a: &EyeAt, fine: f32) -> Thing {
    let k = |n: f32, least: f32| (n / fine.max(1.0)).max(least) as usize;
    let (nu, nv) = (k(72.0, 10.0), k(48.0, 6.0));
    let rc = 0.70 * e.r.max(1e-6);
    let mut m = Mesh::default();
    let mut uv = vec![];
    for j in 0..=nv {
        let th = 3.14159265 * (j as f32 / nv as f32).powf(1.25);
        for i in 0..nu {
            let ph = 6.2831853 * i as f32 / nu as f32;
            let (s, c) = th.sin_cos();
            let bulge = 0.10 * smooth(0.85, 0.35, th);
            let r = a.r * (1.0 + bulge);
            m.p.push(a.c + a.look * (r * c) + a.side * (r * s * ph.cos()) + a.up * (r * s * ph.sin()));
            let q = if th < 1.571 { a.r * s / rc } else { 9.0 };
            uv.push([q * ph.cos(), q * ph.sin()]);
        }
    }
    grid(nu, nv, true, 0, &mut m.t, false);
    outward(&mut m, a.c);
    m.normals();
    Thing { name: e.name.clone(), stuff: Stuff::Eye, m, uv, bone: e.at.b, side: e.side }
}
fn outward(m: &mut Mesh, c: V) {
    let v: f32 =
        m.t.iter()
            .map(|t| {
                let (a, b, d) = (m.p[t[0] as usize] - c, m.p[t[1] as usize] - c, m.p[t[2] as usize] - c);
                a.dot(b.cross(d))
            })
            .sum();
    if v < 0.0 {
        for t in &mut m.t {
            t.swap(1, 2);
        }
    }
}
impl Extra {
    pub fn read(s: &Bones, lines: &[Line]) -> Vec<Extra> {
        let mut o = vec![];
        for l in lines {
            let stuff = match l.kind.as_str() {
                "ear" => Stuff::Ear,
                "hoof" => Stuff::Hoof,
                "claw" => Stuff::Claw,
                "antler" => Stuff::Antler,
                "horn" => Stuff::Horn,
                "tooth" => Stuff::Tooth,
                "plate" => Stuff::Plate,
                _ => continue,
            };
            if l.num("on").unwrap_or(1.0) < 0.5 || l.num("len").unwrap_or(1.0) < 0.004 {
                continue;
            }
            let sides: &[f32] = if l.pair() { &[1.0, -1.0] } else { &[0.0] };
            for &sd in sides {
                o.push(Extra { line: l.clone(), stuff, at: tie_of(s, &l.words, sd, l.no), side: sd });
            }
        }
        o
    }
    pub fn make(&self, b: &Body, rest: &[Fr], fr: &[Fr], fine: f32) -> Thing {
        let (mut m, uv) = match self.stuff {
            Stuff::Ear => self.ear(b, rest, fine),
            Stuff::Hoof => self.hoof(b, rest),
            Stuff::Antler => self.antler(b, rest, fine),
            Stuff::Plate => self.plate(b, rest),
            _ => self.horn(b, rest),
        };
        let (r, n) = (rest[self.at.b], fr[self.at.b]);
        for p in &mut m.p {
            *p = n.p + n.dir(r.local(*p - r.p));
        }
        m.normals();
        Thing {
            name: format!(
                "{}{}",
                self.line.base(),
                if self.side > 0.0 {
                    ".l"
                } else if self.side < 0.0 {
                    ".r"
                } else {
                    ""
                }
            ),
            stuff: self.stuff,
            m,
            uv,
            bone: self.at.b,
            side: self.side,
        }
    }
}
include!("features/ear.rs");
include!("features/hoof.rs");
include!("features/horn.rs");
include!("features/antler.rs");
#[cfg(test)]
mod plate_tests {
    use crate::{body::Who, *};
    #[test]
    fn a_plate_stands_as_high_and_wide_as_asked_and_goes_with_its_bone() {
        let text = "body x cell=.02\nbone root - from=0,0,1 len=1 dir=0\nbone tail root len=1 dir=0\nloft a k=.02\n  root .1 .1 .1 .1\n  tail .9 .1 .1 .1\nplate p tail .5 .1 0 len=.4 wide=.2 t=.02 wave=0\nskin * thick=.01\n";
        let b = Body::grow(text, &|_| String::new(), Who::default());
        let t = &b.hard(&b.bones.rest(), 1.0)[0];
        let (mut lo, mut hi) = (vector::V::all(9.0), vector::V::all(-9.0));
        for p in &t.m.p {
            lo = lo.min(*p);
            hi = hi.max(*p);
        }
        let s = hi - lo;
        assert!((s.2 - 0.4).abs() < 0.01 && (s.0 - 0.4).abs() < 0.03 && s.1 < 0.05, "{s:?}");
        let p = b.bones.pose(&b.pose_text("tail 40").expect("the test defines a tail"));
        let u = &b.hard(&p, 1.0)[0];
        let far = |t: &parts::Thing| (t.m.p[0] - t.m.p[2000]).len();
        assert!((far(t) - far(u)).abs() < 1e-4);
        assert!((u.m.p[2000] - t.m.p[2000]).len() > 0.05);
    }
}
