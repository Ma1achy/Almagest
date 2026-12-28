use ::body::{
    body::Body,
    m::*,
    record::{matches, parse, Line},
    Skin,
};
use reptiles::geo::Stuff;

pub const NAMES: [&str; 19] = [
    "grain", "high", "long", "net", "deep", "big", "share", "nip", "wave", "rough", "mel", "yel", "red", "blue", "belly",
    "under", "mud", "horn", "peak",
];

pub type Region = [f32; 19];
const BASE: Region =
    [0.004, 0.16, 1.0, 0.05, 0.05, 0.03, 0.0, 0.10, 0.004, 0.62, 0.9, 0.25, 0.4, 0.05, 0.45, 0.0, 0.0, 0.0, 550.0];

struct Fold {
    p: V,
    a: V,
    len: f32,
    at: f32,
    n: f32,
    deep: f32,
    wide: f32,
    out: f32,
}
struct Mark {
    kind: u8,
    glob: Vec<bool>,
    c: Option<(V, f32)>,
    axis: Option<(V, V)>,
    k: [f32; 8],
    mel: Option<f32>,
    yel: Option<f32>,
    red: Option<f32>,
    blue: Option<f32>,
    much: f32,
    seed: f32,
}
pub struct Hide {
    pub at: Vec<Region>,
    pub long: Vec<V>,
    folds: Vec<Fold>,
    marks: Vec<Mark>,
    own: Vec<[(u16, f32); 4]>,
    low: f32,
    tall: f32,
    seed: f32,
    pub horn: [Stuff; 2],
    pub iris: V,
    pub iris2: V,
    pub pupil: f32,
}

fn cells(p: V, dir: V, long: f32) -> (f32, f32, V) {
    let (i, j, k) = (p.0.floor() as i32, p.1.floor() as i32, p.2.floor() as i32);
    let h = |a: i32, b: i32, c: i32| {
        let mut h =
            (a as u32).wrapping_mul(0x8da6b343) ^ (b as u32).wrapping_mul(0xd8163841) ^ (c as u32).wrapping_mul(0xcb1ab31f);
        h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d);
        h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39);
        h ^ (h >> 15)
    };
    let mut q = [(V::default(), 0u32); 27];
    let mut n = 0;
    let mut best = (f32::MAX, V::default(), 0u32);
    for c in -1..2 {
        for b in -1..2 {
            for a in -1..2 {
                let id = h(i + a, j + b, k + c);
                let r = |s: u32| (id >> s & 1023) as f32 / 1023.0;
                let d = V(
                    (i + a) as f32 + 0.14 + 0.72 * r(0),
                    (j + b) as f32 + 0.14 + 0.72 * r(10),
                    (k + c) as f32 + 0.14 + 0.72 * r(20),
                ) - p;
                let d = d + dir * (d.dot(dir) * (1.0 / long - 1.0));
                let l = d.dot(d);
                q[n] = (d, id);
                n += 1;
                if l < best.0 {
                    best = (l, d, id);
                }
            }
        }
    }
    let mut wall = f32::MAX;
    for (d, id) in q {
        if id == best.2 {
            continue;
        }
        let e = d - best.1;
        let l = e.len();
        if l > 1e-5 {
            wall = wall.min((d + best.1).dot(e) * 0.5 / l);
        }
    }
    (wall, (best.2.wrapping_mul(0x9E3779B1) >> 8 & 0xffff) as f32 / 65535.0, best.1)
}
fn see(s: f32, px: f32) -> f32 {
    sat((s / px.max(1e-9) - 1.4) / 2.2)
}

impl Hide {
    pub fn new(text: &str, b: &Body, s: &Skin) -> Hide {
        let l = parse(text, &|_| String::new());
        let bs = &b.bones.b;
        let rest = b.bones.rest();
        let bare = |n: &str| n.trim_end_matches(".l").trim_end_matches(".r").to_string();
        let hit = |g: &str| -> Vec<bool> { bs.iter().map(|x| matches(g, &x.name) || matches(g, &bare(&x.name))).collect() };
        let mut by = vec![BASE; bs.len()];
        for q in l.iter().filter(|q| q.kind == "skin") {
            let h = hit(&q.name);
            for (k, _) in &q.opt {
                let i = NAMES.iter().position(|n| n == k).expect("bundled skin properties are in NAMES");
                let v = q.num(k).expect("bundled skin values are numeric");
                for (r, h) in by.iter_mut().zip(&h) {
                    if *h {
                        r[i] = v;
                    }
                }
            }
        }
        let mut at: Vec<Region> =
            s.b.w
                .iter()
                .map(|w| {
                    let mut o = [0.0; 19];
                    let mut t = 0.0;
                    for (i, k) in w {
                        t += k;
                        for j in 0..19 {
                            o[j] += k * by[*i as usize][j];
                        }
                    }
                    o.map(|x| x / t.max(1e-6))
                })
                .collect();
        for _ in 0..6 {
            at = ::body::par(at.len(), |i| {
                let r = &s.b.ring[s.b.start[i] as usize..s.b.start[i + 1] as usize];
                let mut o = at[i];
                for &k in r {
                    for j in 0..19 {
                        o[j] += at[k as usize][j];
                    }
                }
                o.map(|x| x / (r.len() + 1) as f32)
            });
        }
        let mut folds = vec![];
        for q in l.iter().filter(|q| q.kind == "fold") {
            let h = hit(&q.name);
            for (i, on) in h.iter().enumerate() {
                if *on {
                    let f = rest[i];
                    folds.push(Fold {
                        p: f.p,
                        a: f.a,
                        len: bs[i].len,
                        at: q.or("at", 0.0),
                        n: q.or("n", 5.0),
                        deep: q.or("deep", 0.006),
                        wide: q.or("wide", 0.35),
                        out: q.or("out", 0.4),
                    });
                }
            }
        }
        let marks = l
            .iter()
            .filter(|q| q.kind == "mark")
            .enumerate()
            .map(|(n, q)| {
                let kinds = ["back", "bands", "spots", "patch", "line", "blotch", "top"];
                let kind =
                    kinds.iter().position(|k| q.text("as") == Some(k)).expect("bundled mark types are in the mark palette") as u8;
                let g = q.opt.get("on").map(|v| v.join(",")).unwrap_or("*".into());
                let c = q.opt.get("at").map(|v| {
                    let i = b.bones.find(&v[0], 1.0, q.no);
                    let n = |k: usize| {
                        v.get(k).map_or(0.0, |x| x.parse().expect("mark coordinates in the bundled coats are numbers"))
                    };
                    (rest[i].at(n(1) * bs[i].len, n(2), n(3)), q.or("r", 0.1))
                });
                let axis = q.text("along").map(|a| {
                    let i = b.bones.find(a, 1.0, q.no);
                    (rest[i].p, rest[i].a)
                });
                Mark {
                    kind,
                    glob: hit(&g),
                    c,
                    axis,
                    k: [
                        q.or("step", 0.3),
                        q.or("width", 0.4),
                        q.or("from", -0.2),
                        q.or("to", 0.6),
                        q.or("edge", 0.2),
                        q.or("wild", 0.5),
                        q.or("slope", 0.0),
                        q.or("z", 0.0),
                    ],
                    mel: q.num("mel"),
                    yel: q.num("yel"),
                    red: q.num("red"),
                    blue: q.num("blue"),
                    much: q.or("much", 1.0),
                    seed: n as f32 * 7.3 + b.who.seed as f32 * 1.9,
                }
            })
            .collect();
        let (mut lo, mut hi) = (f32::MAX, f32::MIN);
        for p in &s.m.p {
            lo = lo.min(p.2);
            hi = hi.max(p.2);
        }
        let st = |k: &str, d: Stuff| {
            l.iter().find(|q| q.kind == k).map_or(d, |q| Stuff {
                mel: q.or("mel", d.mel),
                yel: q.or("yel", d.yel),
                red: q.or("red", d.red),
                blue: q.or("blue", d.blue),
                rough: q.or("rough", d.rough),
                ..d
            })
        };
        let h0 = Stuff { mel: 1.1, yel: 0.3, red: 0.4, blue: 0.05, rough: 0.42, ..Default::default() };
        let e = l.iter().find(|q| q.kind == "eye");
        let col = |k: &str, d: [f32; 3]| {
            let v = e.and_then(|e| e.list(k)).unwrap_or(d.to_vec());
            V(v[0], v[1], v[2])
        };
        Hide {
            at,
            long: s.flow.clone(),
            folds,
            marks,
            own: s.b.w.clone(),
            low: lo,
            tall: hi - lo,
            seed: b.who.seed as f32 * 3.7,
            horn: [st("horn", h0), st("tip", st("horn", h0))],
            iris: col("iris", [0.30, 0.16, 0.04]),
            iris2: col("rim", [0.10, 0.05, 0.02]),
            pupil: e.map_or(1.0, |e| e.or("pupil", 1.0)),
        }
    }
    pub fn mix(&self, t: [usize; 3], w: [f32; 3]) -> (Region, V) {
        let mut o = [0.0; 19];
        for k in 0..3 {
            for j in 0..19 {
                o[j] += w[k] * self.at[t[k]][j];
            }
        }
        (o, (self.long[t[0]] * w[0] + self.long[t[1]] * w[1] + self.long[t[2]] * w[2]).unit())
    }

    pub fn high(&self, p: V, n: V, dir: V, r: &Region, px: f32) -> (f32, f32, f32) {
        let (mut h, mut seam, mut tone) = (0.0, 0.0f32, 0.0);
        let sd = V::all(self.seed);
        let soft = 1.0 - r[17];
        let w = noise(p * (0.9 / r[3].max(1e-4)) + sd);
        h += r[8] * (noise(p * (0.045 / r[8].max(1e-4)) + sd) + 0.45 * noise(p * (0.11 / r[8].max(1e-4)) + sd)) * soft;
        if r[15] > 1e-4 {
            let u = sat(-n.2 * 1.3 - 0.05);
            if u > 0.0 {
                let x = p.dot(dir) / r[15] + 0.9 * noise(p * (0.16 / r[15]) + sd) + 0.35 * noise(p * (0.5 / r[15]));
                let c = (x - x.floor() - 0.5).abs() * 2.0;
                let k = u * see(0.6 * r[15], px);
                let k = k * smooth(-0.35, 0.45, noise(p * (0.22 / r[15]) + V::all(17.0) + sd));
                h -= 0.15 * r[15] * k * smooth(0.55, 1.0, c);
                seam = seam.max(k * 0.7 * smooth(0.72, 1.0, c));
            }
        }
        for f in &self.folds {
            let d = p - f.p;
            let t = d.dot(f.a) - f.at * f.len;
            let e = (d - f.a * d.dot(f.a)).len();
            if e > f.out || t.abs() > f.wide * f.len {
                continue;
            }
            let near = (1.0 - (t / (f.wide * f.len)).powi(2)).powi(2) * smooth(f.out, 0.8 * f.out, e);
            let w = 1.0 / (f.wide * f.len);
            let x = t * w * f.n * 0.5 + 0.75 * noise(p * (1.3 * w) + sd) + 0.22 * noise(p * (4.1 * w) + sd);
            let c = (x - x.floor() - 0.5).abs() * 2.0;
            let own = 0.35 + 0.65 * (0.5 + 0.5 * noise(V(x.floor() * 7.3, x.floor() * 1.9 + sd.0, 0.5)));
            let on = near * own * smooth(-0.55, 0.45, noise(p * (2.3 * w) + sd * 2.0));
            h -= f.deep * on * smooth(0.45, 1.0, c);
            seam = seam.max(0.8 * on * smooth(0.75, 1.0, c));
        }
        let kn = see(0.25 * r[3], px) * soft;
        if r[4] > 0.0 && kn > 0.0 {
            let q = p + V(w, noise(p * (1.1 / r[3]) + V::all(3.0)), -w) * (0.35 * r[3]);
            let (e, id, _) = cells(q * (1.0 / r[3]), dir, 0.62);
            let c = 1.0 - smooth(0.0, 0.17, e);
            h -= r[4] * r[3] * c * kn * (0.55 + 0.45 * w);
            seam = seam.max(0.30 * c * kn);
            tone += 0.10 * (id - 0.5) * kn;
            let (e, _, _) = cells(q * (2.6 / r[3]) + V::all(9.0), dir, 0.8);
            let c = 1.0 - smooth(0.0, 0.15, e);
            h -= 0.30 * r[4] * r[3] * c * kn;
            seam = seam.max(0.18 * c * kn);
        }
        let mut plain = 1.0;
        if r[6] > 0.004 && soft > 0.3 {
            let (e, id, c) = cells(p * (0.62 / r[5]), dir, 1.0);
            let k = see(0.5 * r[5], px);
            if id < r[6] {
                let own = 0.72 + 0.55 * (id / r[6]);
                let d = c.len() / (0.5 * 0.62 * own);
                let m = smooth(1.12, 0.90, d).min(smooth(0.0, 0.12, e));
                plain = 1.0 - m;
                let x = (1.0 - d * d).max(0.0);
                h += k * m * r[5] * (0.055 + 0.05 * x.sqrt() + r[7] * smooth(0.65, 0.0, d));
                seam = seam.max(k * 0.8 * (1.0 - smooth(0.0, 0.14, (d - 1.02).abs())));
                tone += k * m * 0.22;
            }
        }
        for (k, s) in [(1.0, r[0]), (0.55, r[0] * 0.42)] {
            let v = see(s, px) * soft * plain;
            if v > 0.0 {
                let (e, id, c) = cells(p * (1.0 / s) + V::all(k * 5.0), dir, r[2]);
                let d = smooth(0.0, 0.26, e);
                h += v * k * r[1] * s * (d * (0.75 + 0.5 * id) - 0.25 * c.dot(c).min(1.0) * d);
                seam = seam.max(v * 0.62 * k * (1.0 - smooth(0.0, 0.13, e)));
                tone += v * k * 0.30 * (id - 0.5);
            }
        }
        if r[17] > 0.05 {
            let q = p * 46.0;
            h += r[17] * 0.0009 * (noise(q) + 0.5 * noise(q * 2.7)) * see(0.02, px);
            tone += r[17] * 0.22 * noise(p * 21.0);
        }
        (h, seam, tone)
    }
    pub fn stuff(&self, p: V, n: V, t: [usize; 3], w: [f32; 3], r: &Region, seam: f32, tone: f32) -> Stuff {
        let sd = V::all(self.seed);
        let up = smooth(-0.75, 0.55, n.2 + 0.18 * noise(p * (2.4 / self.tall) + sd));
        let blot = noise(p * (3.1 / self.tall) + sd)
            + 0.6 * noise(p * (7.7 / self.tall) + sd)
            + 0.35 * noise(p * (21.0 / self.tall) + sd);
        let mut s = Stuff {
            mel: r[10] * (r[14] + (1.0 - r[14]) * up) * (1.0 + 0.22 * blot),
            yel: r[11] * (1.0 + 0.10 * blot),
            red: r[12],
            blue: r[13],
            peak: r[18],
            soft: 0.2,
            rough: r[9],
            thin: 0.0,
        };
        for m in &self.marks {
            let mut on = 0.0;
            for k in 0..3 {
                for (i, x) in self.own[t[k]] {
                    if m.glob[i as usize] {
                        on += w[k] * x;
                    }
                }
            }
            if on < 0.01 {
                continue;
            }
            let k = &m.k;
            let wob = noise(p * (0.9 / k[0]) + V::all(m.seed)) + 0.5 * noise(p * (2.3 / k[0]) + V::all(m.seed));
            let v = match m.kind {
                0 => smooth(k[2], k[3], n.2 + k[5] * 0.4 * wob),
                6 => {
                    let h = (p.2 - k[7]) / k[0];
                    smooth(-k[4], k[4], h + 0.4 * k[5] * wob)
                }
                1 => {
                    let (q, a) = m.axis.unwrap_or((V::default(), V(1.0, 0.0, 0.0)));
                    let x = ((p - q).dot(a) + k[6] * (p.2 - q.2)) / k[0] + 0.55 * k[5] * wob;
                    let c = (x - x.floor() - 0.5).abs() * 2.0;
                    let side = smooth(k[2], k[3], n.2 + 0.25 * k[5] * noise(p * (1.7 / k[0])));
                    smooth(1.0 - k[1] - k[4], 1.0 - k[1] + k[4], c) * side
                }
                2 => {
                    let (e, id, c) = cells(p * (1.0 / k[0]) + V::all(m.seed), V(1.0, 0.0, 0.0), 1.0);
                    let _ = e;
                    smooth(k[1] * (0.7 + 0.6 * id), k[1] * (0.7 + 0.6 * id) - k[4], c.len() + 0.10 * k[5] * wob)
                        * smooth(k[2], k[3], n.2)
                }
                3 => {
                    let (c, r) = m.c.expect("a patch needs at=");
                    let d = p - c;
                    let d = V(d.0, if c.1.abs() > 1e-4 { p.1.abs() - c.1.abs() } else { d.1 }, d.2).len() / r;
                    smooth(1.0 + k[4], 1.0 - k[4], d + 0.25 * k[5] * wob)
                }
                4 => {
                    let (c, r) = m.c.expect("a line needs at=");
                    let (_, a) = m.axis.unwrap_or((c, V(1.0, 0.0, 0.0)));
                    let d = V(p.0, p.1.abs(), p.2) - V(c.0, c.1.abs(), c.2);
                    let a = V(a.0, a.1.abs(), a.2);
                    let x = d.dot(a);
                    let e = (d - a * x).len();
                    smooth(k[1] * r, k[1] * r * (1.0 - k[4]), e + 0.15 * k[1] * r * k[5] * wob)
                        * smooth(-0.1 * r, 0.05 * r, x)
                        * smooth(r, 0.8 * r, x)
                }
                _ => smooth(k[2], k[3], wob),
            } * on
                * m.much;
            if v <= 0.0 {
                continue;
            }
            let g = |a: &mut f32, b: Option<f32>| {
                if let Some(b) = b {
                    *a += (b - *a) * v;
                }
            };
            g(&mut s.mel, m.mel);
            g(&mut s.yel, m.yel);
            g(&mut s.red, m.red);
            g(&mut s.blue, m.blue);
        }
        s.mel *= (1.0 + 0.9 * tone).max(0.2);
        s.mel += 0.55 * seam;
        s.red = sat(s.red);
        let dirt = sat(r[16] * (smooth(0.42, 0.0, (p.2 - self.low) / self.tall + 0.10 * blot) * 1.2 + 0.5 * seam));
        let mud = Stuff { mel: 0.55, yel: 0.40, red: 0.42, blue: 0.02, rough: 0.92, ..s };
        s.mix(&mud, 0.75 * dirt)
    }
}
pub fn line_of(text: &str, kind: &str) -> Option<Line> {
    parse(text, &|_| String::new()).into_iter().find(|l| l.kind == kind)
}

pub fn line_of_list<'a>(l: &'a [Line], kind: &str) -> Option<&'a Line> {
    l.iter().find(|l| l.kind == kind)
}

#[cfg(test)]
mod tests {
    use super::*;
    use ::body::body::Who;
    const BODY: &str = "body x cell=.05\nbone root - from=0,0,1 len=1 dir=0\nbone tail root len=1 dir=0\nloft a k=.05\n  root .05 .3 .3 .3\n  tail .95 .3 .3 .3\nskin * thick=.01 edge=.1\n";
    fn made(coat: &str) -> (Body, Skin, Hide) {
        let b = Body::grow(BODY, &|_| String::new(), Who::default());
        let s = b.skin(1.0);
        let h = Hide::new(coat, &b, &s);
        (b, s, h)
    }
    #[test]
    fn regions_hold_their_numbers_and_fade_between() {
        let (_, s, h) = made("skin * grain=.01\nskin tail grain=.03\n");
        let g = |x: f32| {
            let i = (0..s.m.p.len()).min_by(|a, b| (s.m.p[*a].0 - x).abs().total_cmp(&(s.m.p[*b].0 - x).abs())).unwrap();
            h.at[i][0]
        };
        assert!((g(0.1) - 0.01).abs() < 0.003 && (g(1.9) - 0.03).abs() < 0.003);
        let m = g(1.0);
        assert!(m > 0.011 && m < 0.029, "{m}");
    }
    #[test]
    fn what_is_finer_than_a_pixel_is_left_out_and_nothing_jumps_out() {
        let (_, s, h) = made("skin * grain=.01 deep=0 wave=0\n");
        let (r, d) = h.mix([0, 1, 2], [1.0, 0.0, 0.0]);
        let mut top = 0.0f32;
        for i in 0..400 {
            let p = s.m.p[i];
            top = top.max(h.high(p, s.m.n[i], d, &r, 0.05).0.abs());
            assert!(h.high(p, s.m.n[i], d, &r, 0.0005).0.abs() < 0.006);
        }
        assert!(top < 1e-6, "{top}");
    }
    #[test]
    fn the_belly_is_paler_where_the_record_says_so() {
        let (_, s, h) = made("skin * mel=1 belly=.2 yel=0\n");
        let f = |up: bool| {
            let i = (0..s.m.p.len())
                .max_by(|a, b| {
                    let k = |i: &usize| if up { s.m.n[*i].2 } else { -s.m.n[*i].2 };
                    k(a).total_cmp(&k(b))
                })
                .unwrap();
            let (r, _) = h.mix([i, i, i], [1.0, 0.0, 0.0]);
            h.stuff(s.m.p[i], s.m.n[i], [i, i, i], [1.0, 0.0, 0.0], &r, 0.0, 0.0).mel
        };
        assert!(f(true) > 2.0 * f(false));
    }
}
