use crate::{
    air::*, grow::*, land::Land, light::*, m::*, noise::*, rock::*, scene::*, shapes, skin::*, water::*,
};
use rosse_motion::{m::V as W, plant, wind::Wind};
use std::collections::HashMap;
pub const G: f32 = 6.4;
pub const AIR: f32 = 1.7;
pub const ONE: M = M([1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
#[derive(Clone, Debug)]
pub struct Link {
    pub a: usize,
    pub b: usize,
    pub pa: V,
    pub pb: V,
    pub half: f32,
    pub slack: f32,
    pub torn: bool,
    pub seed: u32,
}
pub struct Cam {
    pub eye: V,
    pub look: V,
    pub fov: f32,
    pub w: usize,
    pub h: usize,
    pub path: Vec<V>,
    pub draft: f32,
}
impl Cam {
    fn lens(&self, p: V, v: V) -> f32 {
        let f = |e: V| {
            let t = ((e - p).dot(v) / v.dot(v).max(1e-6)).clamp(0.0, 1.0);
            (e - p - v * t).len()
        };
        if self.path.is_empty() {
            f(self.eye)
        } else {
            self.path.iter().map(|q| f(*q)).fold(1e9, f32::min)
        }
    }
    fn pix(&self) -> f32 {
        2.0 * (self.fov.to_radians() * 0.5).tan() / self.w as f32
    }
    fn dist(&self, p: V, r: f32) -> f32 {
        let f = |q: V| ((p - q).len() - r).max(0.4);
        if self.path.is_empty() {
            f(self.eye)
        } else {
            self.path.iter().map(|q| f(*q)).fold(1e9, f32::min)
        }
    }
    fn sees(&self, p: V, r: f32) -> bool {
        if !self.path.is_empty() {
            return true;
        }
        let q = p - self.eye;
        let d = q.len();
        d < r * 1.2
            || q.dot((self.look - self.eye).unit()) / d
                > (self.fov.to_radians() * 0.62 + (r / d).min(1.0).asin()).min(3.1).cos()
    }
}
pub struct Set {
    pub life: f32,
    pub time: f32,
    pub hours: f32,
    pub wind: V,
    pub storm: f32,
    pub sun: V,
    pub haze: f32,
    pub thick: f32,
    pub cover: f32,
    pub cloud: f32,
    pub mist: f32,
    pub level: f32,
    pub falls: bool,
    pub land: bool,
    pub only: Vec<usize>,
    pub bow: bool,
    pub birds: usize,
    pub flock: Vec<V>,
}
pub struct Built {
    pub sc: Scene,
    pub isles: Vec<Isle>,
    pub grids: Vec<Grid>,
    pub land: Option<Land>,
    pub count: Vec<(String, f64)>,
    pub links: Vec<Link>,
    pub spots: Vec<Vec<Spot>>,
    pub at: Vec<M>,
    pub rocks_only: bool,
    pub falls: Vec<Fall>,
    pub sway: Vec<(usize, V, f32)>,
    pub put: Vec<(u32, M, V)>,
}
fn mat(kind: u32, refl: V, tran: V, rough: f32) -> Mat {
    Mat {
        kind,
        refl,
        tran,
        rough,
        f0: 0.04,
        vein: 0,
        nv: 7.0,
        tex: 0,
        bump: 0.0,
        moss: 0.0,
        spot: 0.0,
        lichen: 0.0,
    }
}
pub fn times(a: &M, b: &M) -> M {
    mul(a, b)
}
fn mul(a: &M, b: &M) -> M {
    let (a, b) = (&a.0, &b.0);
    let mut o = [0f32; 12];
    for r in 0..3 {
        for c in 0..4 {
            o[4 * r + c] = a[4 * r] * b[c]
                + a[4 * r + 1] * b[4 + c]
                + a[4 * r + 2] * b[8 + c]
                + if c == 3 { a[4 * r + 3] } else { 0.0 };
        }
    }
    M(o)
}
pub fn stand(p: V, z: V, x: V, s: f32) -> M {
    let z = z.unit();
    let mut y = z.cross(x);
    if y.len() < 1e-4 {
        y = basis(z).0;
    }
    let y = y.unit();
    let x = y.cross(z);
    M([x.0 * s, y.0 * s, z.0 * s, p.0, x.1 * s, y.1 * s, z.1 * s, p.1, x.2 * s, y.2 * s, z.2 * s, p.2])
}
pub fn build(pieces: &[Piece], cam: &Cam, set: &Set) -> Result<Built, crate::Fault> {
    let pix = cam.pix();
    let mut count: Vec<(String, f64)> = vec![];
    let mut sc = Scene::empty();
    let names = crate::names();
    let stock: HashMap<String, u32> = {
        sc.mat.push(mat(4, V::all(0.5), V::all(0.0), 0.9));
        let n: Vec<&str> = names.lines().collect();
        let dot = |_| Raw {
            pos: vec![V::all(0.0), V(0.1, 0.0, 0.0), V(0.0, 0.0, 0.1)],
            nrm: vec![V(0.0, 1.0, 0.0); 3],
            uv: vec![[0.0; 2]; 3],
            col: vec![[128; 4]; 3],
            idx: vec![[0, 1, 2]],
            mat: vec![0],
        };
        let f = sc.add_all((0..n.len()).map(dot).collect());
        n.iter()
            .enumerate()
            .map(|(k, n)| (n.to_string(), sc.object(&[(f + k as u32, ONE, V::all(1.0))])))
            .collect()
    };
    let kind = |n: &str| stock.get(n).copied().ok_or(crate::Fault::UnknownDesign);
    let tree = |n: &str, _: f32| kind(n);
    let b = sc.mat.len() as u32;
    let mut put: Vec<(u32, M, V)> = vec![];
    let one = V::all(1.0);
    sc.mat.push(mat(ROOT, one, V::all(0.0), 0.8));
    let mut lm = mat(0, V(0.052, 0.095, 0.026), V(0.060, 0.120, 0.016), 0.38);
    lm.vein = 1;
    lm.spot = 0.22;
    sc.mat.push(lm);
    let mut l2 = mat(0, V(0.115, 0.130, 0.036), V(0.130, 0.150, 0.022), 0.42);
    l2.vein = 1;
    l2.spot = 0.4;
    sc.mat.push(l2);
    sc.mat.push(mat(0, V(0.105, 0.125, 0.036), V(0.090, 0.110, 0.022), 0.8));
    sc.mat.push(mat(4, V(0.085, 0.080, 0.040), V::all(0.0), 0.8));
    sc.mat.push(mat(6, one, V(0.3, 0.06, 0.03), 0.02));
    sc.mat.push(mat(LAND, one, V::all(0.0), 0.95));
    sc.mat.push(mat(SOIL, one, V::all(0.0), 0.95));
    let ms = Mats { root: b, leaf: b + 1, leaf2: b + 2, moss: b + 3, stem: b + 4, drop: b + 5, soil: b + 7 };
    let land_mat = b + 6;
    let mut raws = vec![];
    let mut faces = 0usize;
    for (k, p) in pieces.iter().enumerate() {
        sc.mat.push(Mat { nv: k as f32, ..mat(ROCK, one, V::all(0.0), 0.9) });
        let id = sc.mat.len() as u32 - 1;
        let i = &p.isle;
        let cell = |c: V, h: f32| {
            let w = p.m.pt(c);
            let d = cam.dist(w, h);
            let away = {
                let v = p.inv.dir(cam.look - cam.eye);
                let v = V(v.0, v.1, 0.0).unit();
                let q = V(c.0, c.1, 0.0);
                q.dot(v) / q.len().max(0.3 * i.rec.r) > 0.42 && cam.path.is_empty() && d > 1.2 * h && d > 60.0
            };
            let c = (d * pix * 1.5 * cam.draft).max(0.0045) * if away { 3.0 } else { 1.0 };
            if cam.sees(w, h * 1.3) {
                c
            } else {
                (c * 5.0).max(0.4)
            }
        };
        let s = kept(i, &p.m, cam, &cell);
        faces += s.idx.len();
        raws.push(shapes::raw(s, id));
    }
    let first = sc.add_all(raws);
    for (k, p) in pieces.iter().enumerate() {
        let o = sc.object(&[(first + k as u32, ONE, one)]);
        put.push((o, p.m, one));
    }
    count.push(("rock faces, M".into(), faces as f64 / 1e6));
    let rocks = put.len();
    let air = Wind::new(set.wind.len() as f64, (set.wind.1 as f64).atan2(set.wind.0 as f64), 0.2, 6.0, 11);
    let blow = |p: V, l: f32, soft: f32| -> V {
        let v = plant::hang(
            &air,
            W(p.0 as f64, p.1 as f64, 0.0),
            set.time as f64,
            l as f64,
            G as f64,
            soft as f64,
            1.0,
        );
        V(v.0 as f32, v.1 as f32, 0.0)
    };
    sc.set_out(&put);
    let sr = &sc;
    let spots: Vec<Vec<Spot>> = pieces
        .iter()
        .enumerate()
        .map(|(me, p)| {
            let r = p.isle.rec.r;
            let px = r / (cam.dist(p.at, r) * pix);
            if px < 9.0 || !cam.sees(p.at, r * 2.4) {
                return vec![];
            }
            ledges(sr, p, me, (r / 60.0).clamp(0.7, if cam.dist(p.at, r) > 1700.0 { 4.5 } else { 2.6 }))
        })
        .collect();
    let life = set.life;
    let mut lib: HashMap<(u8, u32, u32), u32> = HashMap::new();
    let mut shared = vec![];
    const LEN: [f32; 7] = [2.0, 4.0, 7.0, 12.0, 20.0, 34.0, 56.0];
    for (q, l) in LEN.iter().enumerate() {
        for v in 0..3u32 {
            shared.push(((0u8, q as u32, v), vine(&ms, *l, 100 * q as u32 + v, 0.17)));
        }
    }
    for (q, l) in [1.2f32, 2.6, 5.0].iter().enumerate() {
        for v in 0..3u32 {
            shared.push(((1, q as u32, v), curtain(&ms, 1.3 + 0.5 * q as f32, *l, 40 + 10 * q as u32 + v)));
            shared.push(((2, q as u32, v), hair(&ms, l * 0.8, 70 + 10 * q as u32 + v)));
        }
    }
    shared.push(((3, 0, 0), ball(ms.drop, 0.0035)));
    let (keys, raw): (Vec<_>, Vec<_>) = shared.into_iter().unzip();
    let f0 = sc.add_all(raw);
    for (k, key) in keys.into_iter().enumerate() {
        let o = sc.object(&[(f0 + k as u32, ONE, one)]);
        lib.insert(key, o);
    }
    let hang = |put: &mut Vec<(u32, M, V)>, k: u8, len: f32, seed: u32, at: V, out: V| {
        let o = V(out.0, out.1, 0.0).unit();
        let (q, l) = if k == 0 {
            let q = (0..LEN.len())
                .min_by(|a, b| (LEN[*a] / len).ln().abs().total_cmp(&(LEN[*b] / len).ln().abs()))
                .expect("the length table is nonempty");
            (q, LEN[q])
        } else {
            let q = if len < 1.8 {
                0
            } else if len < 3.7 {
                1
            } else {
                2
            };
            (q, [1.2, 2.6, 5.0][q])
        };
        let s = (len / l).clamp(0.8, 1.25);
        let w = blow(at, len, if k == 0 { 0.0045 } else { 0.003 }) * (1.0 / l);
        let y = V(-o.1, o.0, 0.0);
        let m = M([o.0 * s, y.0 * s, -w.0, at.0, o.1 * s, y.1 * s, -w.1, at.1, 0.0, 0.0, s, at.2]);
        let t = 0.75 + 0.5 * bit(seed, 21);
        put.push((lib[&(k, q as u32, seed % 3)], m, V(t * (0.92 + 0.2 * bit(seed, 22)), t, t)));
    };
    let mut starts: Vec<Vec<(V, V, f32)>> = vec![vec![]; pieces.len()];
    let (mut nt, mut nv) = (0usize, 0usize);
    for (k, p) in pieces.iter().enumerate() {
        let i = &p.isle;
        let s = i.rec.seed;
        let r = i.rec.r;
        let gap = (r / 60.0).clamp(0.7, 2.6);
        let mut taken: HashMap<(i32, i32, i32), Vec<(V, f32)>> = HashMap::new();
        let free = |t: &HashMap<(i32, i32, i32), Vec<(V, f32)>>, q: V, w: f32| {
            let c = ((q.0 / 12.0).floor() as i32, (q.1 / 12.0).floor() as i32, (q.2 / 40.0).floor() as i32);
            for a in -1..2 {
                for b in -1..2 {
                    if let Some(l) = t.get(&(c.0 + a, c.1 + b, c.2)) {
                        if l.iter().any(|(z, y)| (*z - q).len() < 0.5 * (w + y)) {
                            return false;
                        }
                    }
                }
            }
            true
        };
        for (j, q) in spots[k].iter().enumerate() {
            let h = hash(j as i32, k as i32, 31, s);
            let w = p.m.pt(q.p);
            let d = cam.dist(w, 0.0);
            let seen = cam.sees(w, 45.0);
            if !seen && d > 260.0 {
                continue;
            }
            let open = gn(V(q.p.0 / 55.0, q.p.1 / 55.0, 0.5), s + 90)
                + 0.4 * gn(V(q.p.0 / 19.0, q.p.1 / 19.0, 0.5), s + 91);
            let head = if q.under {
                let mut c = 60.0f32;
                for z in [4.0f32, 8.0, 14.0, 24.0, 40.0] {
                    if i.mass(q.p + V(0.0, 0.0, z)) > 0.0 {
                        c = z;
                        break;
                    }
                }
                c
            } else {
                99.0
            };
            let up = (q.n * 0.35 + V(0.0, 0.0, 1.0) + q.rim.map_or(V::all(0.0), |o| o * (0.35 * bit(h, 12))))
                .unit();
            let spin = V((6.28 * bit(h, 1)).cos(), (6.28 * bit(h, 1)).sin(), 0.0);
            let tone = 0.72 + 0.5 * bit(h, 2);
            let tint = V(tone * (0.86 + 0.34 * bit(h, 3)), tone, tone * (1.06 - 0.24 * bit(h, 4)));
            let wide = if r > 45.0 { 7.6 } else { 4.6 };
            let flat = q.n.2 > 0.62;
            if flat
                && head > 20.0
                && r > 14.0
                && open > -0.30
                && free(&taken, q.p, wide)
                && bit(h, 5) < 0.75
                && cam.lens(w, V(0.0, 0.0, 9.0)) > 7.5
            {
                let small = q.rim.is_some() || r < 45.0 || head < 45.0;
                let age = if small {
                    (bit(h, 6) * 1.6) as u32
                } else {
                    [2u32, 2, 1, 1, 0][(bit(h, 6) * 5.0) as usize]
                };
                let sp = ["holm-1", "holm-3", "holm-4", "holm-2", "fig", "holm-1"][((0.5
                    + 0.8 * gn(V(q.p.0 / 80.0, q.p.1 / 80.0, 3.5), s + 92)
                    + 0.5 * (bit(h, 7) - 0.5))
                    .clamp(0.0, 0.999)
                    * 6.0)
                    as usize];
                let z = (0.82 + 0.4 * bit(h, 8))
                    * if r < 30.0 {
                        0.45
                    } else if small {
                        0.8
                    } else {
                        1.0
                    };
                put.push((
                    tree(&format!("{sp}/{age}/{}/1", (bit(h, 9) * 2.0) as u32), d)?,
                    mul(&p.m, &stand(q.p - V(0.0, 0.0, 0.25), up, spin, z)),
                    tint,
                ));
                nt += 1;
                let c = (
                    (q.p.0 / 12.0).floor() as i32,
                    (q.p.1 / 12.0).floor() as i32,
                    (q.p.2 / 40.0).floor() as i32,
                );
                taken.entry(c).or_default().push((q.p, wide * z));
                if let Some(o) = q.rim {
                    let n = 1 + (3.0 * bit(h, 10) * life) as u32;
                    for e in 0..n {
                        let a = (bit(h, 30 + e) - 0.5) * 1.6;
                        starts[k].push((
                            q.p + V(bit(h, 40 + e) - 0.5, bit(h, 50 + e) - 0.5, 0.0) * 2.0,
                            V(o.0 * a.cos() - o.1 * a.sin(), o.0 * a.sin() + o.1 * a.cos(), 0.0),
                            i.rec.t * (0.16 + 0.75 * bit(h, 60 + e)),
                        ));
                    }
                }
                continue;
            }
            let bushy = bit(h, 11) < if q.under { 0.34 } else { 0.42 } * (gap / 2.6).powi(2).max(0.10) * 1.3;
            if bushy && cam.lens(w, V(0.0, 0.0, 4.0)) > 5.0 && head > 3.5 && d < 2600.0 && q.n.2 > 0.5 {
                let n = if bit(h, 13) < 0.25 && head > 8.0 {
                    format!("tree-fern/{}/{}/1", (bit(h, 14) * 3.0) as u32, (bit(h, 15) * 2.0) as u32)
                } else {
                    format!(
                        "{}/{}",
                        ["laurel-understory", "hazel", "laurel-understory", "rhododendron"]
                            [(bit(h, 14) * 4.0) as usize],
                        (bit(h, 15) * 3.0) as u32
                    )
                };
                put.push((
                    tree(&n, d)?,
                    mul(&p.m, &stand(q.p - V(0.0, 0.0, 0.1), up, spin, 0.6 + 0.6 * bit(h, 16))),
                    tint,
                ));
            }
            if d < 90.0 && head > 1.0 {
                let m = (gap * gap * smooth(90.0, 30.0, d) * 5.0) as u32 + 1;
                for e in 0..m {
                    let g = hash(e as i32, j as i32, 32, s);
                    let mut a = q.p + V(bit(g, 1) - 0.5, bit(g, 2) - 0.5, 0.0) * gap;
                    let (v, gr) = i.grad(a, 0.25);
                    if gr.2 > -0.2 {
                        continue;
                    }
                    a.2 += v / -gr.2;
                    let kinds: &[&str] = if q.under || head < 30.0 {
                        &[
                            "fern",
                            "moss",
                            "nest-fern",
                            "begonia",
                            "feather-moss",
                            "haircap",
                            "fern",
                            "saxifrage",
                            "philodendron",
                        ]
                    } else {
                        &[
                            "fern",
                            "sedge",
                            "moss",
                            "seedling",
                            "tussock",
                            "harebell",
                            "feather-moss",
                            "dusk-fern",
                            "heliconia",
                        ]
                    };
                    let n = kinds[(bit(g, 3) * kinds.len() as f32) as usize];
                    let f = if (p.m.pt(a) - cam.eye).len() < 25.0 { 1 } else { 2 };
                    if cam.lens(p.m.pt(a), V(0.0, 0.0, 1.0)) < 1.1 {
                        continue;
                    }
                    put.push((
                        kind(&format!("{n}/{}/{f}", (bit(g, 4) * 4.0) as u32))?,
                        mul(
                            &p.m,
                            &stand(
                                a,
                                (V(0.0, 0.0, 1.0) - gr.unit() * 0.5).unit(),
                                V(bit(g, 5) - 0.5, bit(g, 6) - 0.5, 0.0),
                                0.6 + 0.7 * bit(g, 7),
                            ),
                        ),
                        tint,
                    ));
                }
            }
            if life > 0.0 {
                if let Some(o) = q.rim {
                    let rich = 0.5
                        + 0.9 * gn(V(q.p.0 / 21.0, q.p.1 / 21.0, q.p.2 / 30.0), s + 93)
                        + 0.35 * gn(V(q.p.0 / 6.0, q.p.1 / 6.0, q.p.2 / 9.0), s + 94)
                        + 0.35 * (i.rec.wet - 0.6);
                    let few = (d / 2600.0).max(1.0);
                    if rich > 0.30 && bit(h, 17) < life * (0.35 + rich) / few {
                        let m = ((1.0 + 3.0 * rich * life) * (gap / 1.6)).max(1.0) as u32;
                        for e in 0..m {
                            let g = hash(e as i32, j as i32, 33, s);
                            let side = V(-o.1, o.0, 0.0) * ((bit(g, 1) - 0.5) * 3.0 * gap);
                            let mut a = q.p + side;
                            let mut lead = 0.0;
                            while lead < 4.2 {
                                if i.solid(a + o * 0.3 - V(0.0, 0.0, 0.5), 0.6) < 0.0 {
                                    break;
                                }
                                a += o * 0.3;
                                lead += 0.3;
                            }
                            let (v, gr) = i.grad(a, 0.5);
                            if gr.len() > 0.2 {
                                a = a - gr * (v / gr.dot(gr)).clamp(-1.0, 1.0);
                            }
                            let mut len = (2.0
                                + (0.13 * i.rec.t + 6.0).min(66.0)
                                    * rich.min(1.2).powf(1.4)
                                    * bit(g, 2).powf(1.1))
                                * (0.35 + 0.65 * life)
                                * few.powf(0.4);
                            let mut z = 1.5;
                            while z < len {
                                if i.solid(a + o * 0.5 - V(0.0, 0.0, z), 0.8) > 0.0 {
                                    len = z;
                                    break;
                                }
                                z += 2.0;
                            }
                            if len > 1.0 && cam.lens(p.m.pt(a), V(0.0, 0.0, -len)) > 1.6 {
                                hang(&mut put, 0, len, g, p.m.pt(a + o * 0.12), o);
                                nv += 1;
                            }
                        }
                    }
                    if d < 900.0 && bit(h, 18) < life * 0.5 * smooth(0.35, 0.8, rich + 0.3 * i.rec.wet) {
                        hang(
                            &mut put,
                            1,
                            1.0 + 4.0 * bit(h, 19) * i.rec.wet,
                            h,
                            p.m.pt(q.p + o * (1.4 * bit(h, 20)) - V(0.0, 0.0, 0.3)),
                            o,
                        );
                    }
                }
            }
        }
    }
    count.push(("trees".into(), nt as f64));
    count.push(("vines".into(), nv as f64));
    let mut nr = 0usize;
    let mut rf = 0usize;
    if life > 0.0 {
        let made = par(pieces.len(), |k| {
            let p = &pieces[k];
            let d = cam.dist(p.at, p.isle.rec.r);
            let st = &starts[k];
            if st.is_empty() || p.isle.rec.r / (d * pix) < 25.0 {
                return vec![];
            }
            let most = ((p.isle.rec.r * 1.6 * life) as usize).clamp(4, 420);
            let step = (st.len() as f32 / most as f32).max(1.0);
            let mut c = vec![];
            let mut x = 0.0;
            while (x as usize) < st.len() {
                c.push(st[x as usize]);
                x += step;
            }
            roots(&p.isle, &c, life, p.isle.rec.seed + 7)
        });
        let mut raws = vec![];
        let mut own = vec![];
        for (k, l) in made.into_iter().enumerate() {
            if l.is_empty() {
                continue;
            }
            let p = &pieces[k];
            let parts = par(l.len(), |q| {
                let t = &l[q];
                let d = t.p.iter().step_by(6).map(|q| cam.dist(p.m.pt(*q), 4.0)).fold(1e9, f32::min);
                if t.r.iter().fold(0.0f32, |a, b| a.max(*b)) < 0.05 * d * pix {
                    return Raw::default();
                }
                let (sides, k) = if d < 25.0 {
                    (18, 4)
                } else if d < 150.0 {
                    (9, 2)
                } else {
                    (5, 1)
                };
                let (a, b) = finer(&t.p, &t.r, k);
                let mut o = Raw::default();
                let c = 0.8 + 0.4 * bit(hash(q as i32, 1, 1, 9), 1);
                tube(&mut o, &a, &b, sides, ms.root, 0.20, q as u32, V::all(c));
                o
            });
            let mut all = Raw::default();
            let mut n = 0;
            for r in parts {
                if r.pos.is_empty() {
                    continue;
                }
                n += 1;
                let b = all.pos.len() as u32;
                all.pos.extend(r.pos);
                all.nrm.extend(r.nrm);
                all.uv.extend(r.uv);
                all.col.extend(r.col);
                all.idx.extend(r.idx.iter().map(|t| [t[0] + b, t[1] + b, t[2] + b]));
                all.mat.extend(r.mat);
                if all.idx.len() > 400_000 {
                    raws.push(std::mem::take(&mut all));
                    own.push(k);
                }
            }
            nr += n;
            if !all.pos.is_empty() {
                raws.push(all);
                own.push(k);
            }
            for t in &l {
                let e = *t.p.last().expect("the growth starts at an anchor");
                let w = p.m.pt(e);
                let d = cam.dist(w, 0.0);
                if *t.free.last().expect("each point has a clearance flag") && d < 700.0 && cam.sees(w, 6.0) {
                    let h = hash((e.0 * 9.0) as i32, (e.1 * 9.0) as i32, (e.2 * 9.0) as i32, 3);
                    hang(&mut put, 2, 1.0 + 3.5 * bit(h, 1), h, w, V(bit(h, 2) - 0.5, bit(h, 3) - 0.5, 0.0));
                    if d < 160.0 {
                        let m = t.p.len();
                        for q in (m / 3..m).step_by(3) {
                            if t.free[q] && bit(h, q as u32 + 40) < 0.35 {
                                let h = hash(q as i32, 5, 5, h);
                                hang(
                                    &mut put,
                                    if bit(h, 1) < 0.7 { 2 } else { 1 },
                                    0.7 + 1.6 * bit(h, 2),
                                    h,
                                    p.m.pt(t.p[q]),
                                    V(bit(h, 3) - 0.5, bit(h, 4) - 0.5, 0.0),
                                );
                            }
                        }
                    }
                }
            }
        }
        rf = raws.iter().map(|r| r.idx.len()).sum();
        let f0 = sc.add_all(raws);
        for (q, k) in own.into_iter().enumerate() {
            let o = sc.object(&[(f0 + q as u32, ONE, one)]);
            put.push((o, pieces[k].m, one));
        }
    }
    count.push(("roots".into(), nr as f64));
    count.push(("root faces, M".into(), rf as f64 / 1e6));
    let links = links(pieces, &holds(pieces), life);
    let near = |p: V| cam.dist(p, 0.0);
    let mut nb = 0;
    for l in &links {
        let (a, b) = (l.pa, l.pb);
        let line: Vec<V> = if l.torn {
            let d = V(b.0 - a.0, b.1 - a.1, 0.0).unit();
            let len = 0.62 * (b - a).len();
            let n = (len / 1.5) as usize + 4;
            let mut p = a;
            let mut o = vec![p];
            for i in 0..n {
                let s = i as f32 * len / n as f32;
                let e = (-s / (3.0 * l.half + 3.0)).exp();
                let w = blow(p, len, 0.002) * (1.0 / len);
                let dir = (d * (0.9 * e)
                    + DOWN * (1.0 - 0.75 * e)
                    + w
                    + V(
                        0.12 * gn(V(s * 0.08, 0.5, 0.5), l.seed),
                        0.12 * gn(V(s * 0.08, 7.5, 0.5), l.seed),
                        0.0,
                    ))
                .unit();
                p += dir * (len / n as f32);
                o.push(p);
            }
            o
        } else {
            rope(a, b, l.slack, ((b - a).len() / 1.5) as usize + 6)
        };
        let (raws, seats, ends) =
            bridge(&ms, &line, l.half, (14.0 + 58.0 * l.half.min(4.0)) as usize, l.seed, l.torn, &near);
        nb += 1;
        let parts: Vec<(u32, M, V)> = {
            let n = raws.len() as u32;
            let f = sc.add_all(raws);
            (0..n).map(|k| (f + k, ONE, one)).collect()
        };
        let o = sc.object(&parts);
        put.push((o, ONE, one));
        for (e, r) in ends {
            let h = hash((e.0 * 7.0) as i32, (e.1 * 7.0) as i32, 1, 3);
            if near(e) < 700.0 {
                hang(&mut put, 2, 1.0 + 30.0 * r, h, e, V(bit(h, 1) - 0.5, bit(h, 2) - 0.5, 0.0));
            }
        }
        for (j, q) in seats.iter().enumerate() {
            let h = hash(j as i32, 3, 34, l.seed);
            let d = near(q.p);
            let spin = V(bit(h, 1) - 0.5, bit(h, 2) - 0.5, 0.0);
            let tone = 0.75 + 0.45 * bit(h, 3);
            let tint = V(tone, tone, tone * 0.95);
            let soil = 0.5 + gn(V(q.p.0 / 9.0, q.p.1 / 9.0, q.p.2 / 9.0), l.seed + 40);
            let u = bit(h, 4);
            let path =
                (q.u + 0.25 * gn(V(j as f32 * 0.004, 0.5, 0.5), l.seed + 41)).abs() < 0.42 && l.half > 1.4;
            if l.half > 1.2
                && !path
                && soil > 0.62
                && u < 0.05 * life
                && !l.torn
                && cam.lens(q.p, V(0.0, 0.0, 3.0)) > 5.0
            {
                put.push((
                    tree(
                        &if bit(h, 5) < 0.4 {
                            format!("tree-fern/{}/{}/1", (bit(h, 6) * 2.0) as u32, (bit(h, 7) * 2.0) as u32)
                        } else {
                            format!(
                                "{}/{}",
                                ["laurel-understory", "hazel", "rhododendron"][(bit(h, 6) * 3.0) as usize],
                                (bit(h, 7) * 3.0) as u32
                            )
                        },
                        d,
                    )?,
                    stand(q.p, V(0.25 * spin.0, 0.25 * spin.1, 1.0), spin, 0.35 + 0.5 * bit(h, 8)),
                    tint,
                ));
            }
            if d < 260.0 && cam.lens(q.p, V(0.0, 0.0, 0.8)) > 1.0 && u > if d < 40.0 { 0.12 } else { 0.35 } {
                let n = if path {
                    ["moss", "feather-moss", "haircap", "moss"][(bit(h, 9) * 4.0) as usize]
                } else if q.edge {
                    ["nest-fern", "fern", "bromeliad", "tree-orchid", "philodendron", "ivy"]
                        [(bit(h, 9) * 6.0) as usize]
                } else {
                    [
                        "fern",
                        "moss",
                        "nest-fern",
                        "feather-moss",
                        "begonia",
                        "bromeliad",
                        "moss",
                        "tree-orchid",
                    ][(bit(h, 9) * 8.0) as usize]
                };
                let f = if d < 22.0 { 1 } else { 2 };
                let out = q.to.cross(q.up) * (q.u.signum() * if q.edge { 0.8 } else { 0.1 });
                put.push((
                    kind(&format!("{n}/{}/{f}", (bit(h, 10) * 4.0) as u32))?,
                    stand(
                        q.p + q.up * 0.04,
                        q.up + out,
                        spin,
                        (0.45 + 0.6 * bit(h, 11)) * if path { 0.8 } else { 1.0 },
                    ),
                    tint,
                ));
            }
            if q.edge && u < 0.62 * life * (0.5 + soil).clamp(0.1, 1.2) && d < 1500.0 {
                let side = q.to.cross(q.up) * q.u.signum();
                let k = if bit(h, 12) < 0.42 {
                    0
                } else if bit(h, 12) < 0.8 {
                    2
                } else {
                    1
                };
                hang(
                    &mut put,
                    k,
                    if k == 0 {
                        1.5 + (4.0 + 5.0 * l.half) * bit(h, 13).powi(2) * soil.max(0.3)
                    } else {
                        0.8 + (2.0 + l.half) * bit(h, 13)
                    },
                    h,
                    q.p - V(0.0, 0.0, 0.1),
                    side,
                );
            }
            if d < 9.0 && q.edge {
                for e in 0..5u32 {
                    let g = hash(e as i32, j as i32, 35, l.seed);
                    put.push((
                        lib[&(3, 0, 0)],
                        stand(
                            q.p + V(bit(g, 1) - 0.5, bit(g, 2) - 0.5, -0.25 - 0.3 * bit(g, 3)) * 0.8,
                            V(0.0, 0.0, 1.0),
                            spin,
                            0.7 + 0.9 * bit(g, 4),
                        ),
                        one,
                    ));
                }
            }
        }
    }
    count.push(("bridges".into(), nb as f64));
    let land = if set.land {
        let l = Land::new(77, 14000.0, 512, 620.0);
        let f = (cam.look - cam.eye).unit();
        let mid = f.1.atan2(f.0);
        let half = (cam.fov.to_radians() * 0.5 * 1.3 + 0.1).min(3.0);
        let low = l.height(cam.eye.0, cam.eye.1);
        let up = (cam.eye.2 - low).max(20.0);
        let far = (2300.0f32).min(5.0 * up + 1500.0);
        let step = (pix * 1.4 * cam.draft).max(half * 2.0 / 2200.0);
        let _ = (mid, step, land_mat);
        let g = 11.0f32;
        let n = (far / g) as i32;
        let (cx, cy) = ((cam.eye.0 / g) as i32, (cam.eye.1 / g) as i32);
        let names: Vec<[u32; 3]> = (0..12)
            .map(|k| {
                let n = format!(
                    "{}/{}/{}/1",
                    ["holm-1", "holm-4", "holm-2", "fig"][k % 4],
                    if k < 8 { 2 } else { 1 },
                    k / 4 % 2
                );
                Ok([kind(&n)?; 3])
            })
            .collect::<Result<_, crate::Fault>>()?;
        let rows = par((2 * n + 1) as usize, |j| {
            let mut o = vec![];
            for i in -n..=n {
                let h = hash(cx + i, cy + j as i32 - n, 41, 77);
                let (x, y) =
                    ((cx + i) as f32 * g + g * bit(h, 1), (cy + j as i32 - n) as f32 * g + g * bit(h, 2));
                let (dx, dy) = (x - cam.eye.0, y - cam.eye.1);
                let d = dx.hypot(dy);
                if d > far {
                    continue;
                }
                if !cam.sees(V(x, y, low), 160.0) && d > 250.0 {
                    continue;
                }
                if l.wood(x, y) < 0.25 + 0.5 * bit(h, 3) {
                    continue;
                }
                let z = l.height(x, y);
                if d < 45.0 && (cam.eye.2 - z) < 60.0 {
                    continue;
                }
                let t = 0.68 + 0.5 * bit(h, 4);
                let e3 = d.hypot(cam.eye.2 - z);
                o.push((
                    names[(bit(h, 5) * 12.0) as usize][if e3 < 90.0 {
                        0
                    } else if e3 < 1000.0 {
                        1
                    } else {
                        2
                    }],
                    stand(
                        V(x, y, z - 0.3),
                        V(0.0, 0.0, 1.0),
                        V(bit(h, 6) - 0.5, bit(h, 7) - 0.5, 0.0),
                        0.7 + 0.45 * bit(h, 8),
                    ),
                    V(t * (0.85 + 0.35 * bit(h, 9)), t, t * 0.95),
                ));
            }
            o
        })
        .concat();
        count.push(("trees on the land".into(), rows.len() as f64));
        put.extend(rows);
        Some(l)
    } else {
        None
    };
    let mut falls = vec![];
    let mut grids = vec![];
    let mut isles: Vec<Isle> = pieces.iter().map(|p| p.isle.clone()).collect();
    if set.falls {
        for (k, p) in pieces.iter().enumerate() {
            let r = p.isle.rec.r;
            if r < 100.0 || spots[k].is_empty() {
                continue;
            }
            let area = 2.0 * r * r;
            let flow = (area * (3.4 * 0.6 / 3.156e7)
                + 0.33 * 7.0 * 2.0 * r * 22.0 * 4e-7
                + set.storm * area * 0.032 / 3600.0)
                * (0.4 + p.isle.rec.wet);
            let mut rim: Vec<&Spot> = spots[k]
                .iter()
                .filter(|s| {
                    s.rim.is_some()
                        && (!s.under || bit(hash((s.p.0 * 3.0) as i32, (s.p.1 * 3.0) as i32, 1, 8), 1) < 0.05)
                })
                .collect();
            rim.sort_by(|a, b| {
                (a.p.2 + 22.0 * gn(V(a.p.0 / 40.0, a.p.1 / 40.0, 0.5), p.isle.rec.seed + 95))
                    .total_cmp(&(b.p.2 + 22.0 * gn(V(b.p.0 / 40.0, b.p.1 / 40.0, 0.5), p.isle.rec.seed + 95)))
            });
            let want = if r > 180.0 { 3 } else { 1 };
            let mut got: Vec<V> = vec![];
            for s in rim {
                if got.len() >= want {
                    break;
                }
                if s.p.2 < -0.45 * p.isle.rec.t || got.iter().any(|g| (*g - s.p).len() < 0.7 * r) {
                    continue;
                }
                let o = s.rim.expect("only rim spots were selected");
                if (0..14).any(|z| {
                    p.isle.solid(s.p + o * (3.5 + 0.12 * z as f32) - V(0.0, 0.0, 3.0 + 9.0 * z as f32), 2.0)
                        > 0.0
                }) {
                    continue;
                }
                let q = flow * [0.62, 0.25, 0.13][got.len()] * if want == 1 { 1.6 } else { 1.0 };
                got.push(s.p);
                let lip = p.m.pt(s.p + o * 1.0 + V(0.0, 0.0, 0.2));
                let ground = land.as_ref().map_or(0.0, |l| l.height(lip.0, lip.1));
                falls.push(Fall {
                    lip,
                    out: V(o.0, o.1, 0.0).unit(),
                    half: (1.7 * q.powf(0.5)).clamp(0.5, 7.0),
                    q,
                    high: (lip.2 - ground).min(760.0),
                    seed: hash(got.len() as i32, k as i32, 2, 60),
                });
                isles[k].seeps.push(Seep {
                    p: s.p,
                    out: V(o.0, o.1, 0.0).unit(),
                    wide: 5.0 + 6.0 * q.sqrt(),
                    long: 0.55 * p.isle.rec.t,
                });
            }
        }
        for s in isles.iter_mut().enumerate().map(|(k, i)| (k, i)).collect::<Vec<_>>() {
            let (k, i) = s;
            for q in spots[k].iter().filter(|q| q.under).step_by(311).take(9) {
                if let Some(o) = q.rim {
                    i.seeps.push(Seep { p: q.p, out: V(o.0, o.1, 0.0).unit(), wide: 3.5, long: 40.0 });
                }
            }
        }
        for f in &falls {
            let mid = f.lip - V(0.0, 0.0, 0.3 * f.high);
            let d = cam.dist(mid, 0.3 * f.high);
            let seen = cam.sees(mid, 0.6 * f.high);
            if !seen {
                continue;
            }
            let c = (d * pix * 1.6 * cam.draft).max(0.22);
            let _ = c;
        }
    }
    count.push(("falls".into(), falls.len() as f64));
    let wall = |p: V, l: &[usize]| -> f32 {
        let mut o = 1e9f32;
        for &k in l {
            let q = &pieces[k];
            let x = q.inv.pt(p);
            o = o.min(-q.isle.mass(x));
        }
        o
    };
    let mut packs: Vec<Vec<usize>> = vec![(0..5.min(pieces.len())).collect()];
    for k in 5..pieces.len() {
        if pieces[k].isle.rec.r > 65.0 {
            packs.push(vec![k]);
        }
    }
    for (n, pk) in packs.iter().enumerate() {
        if set.cloud <= 0.0 {
            break;
        }
        if !pk.iter().any(|k| cam.sees(pieces[*k].at, pieces[*k].isle.rec.r * 2.5)) {
            continue;
        }
        let fs: Vec<Box<dyn Fn(V) -> f32 + Sync>> = pk
            .iter()
            .map(|&k| {
                let w = &wall;
                Box::new(move |p: V| w(p, &[k])) as Box<dyn Fn(V) -> f32 + Sync>
            })
            .collect();
        let bodies: Vec<Body> = pk
            .iter()
            .zip(&fs)
            .map(|(k, f)| Body {
                out: &**f,
                c: pieces[*k].at,
                r: pieces[*k].isle.rec.r,
                t: pieces[*k].isle.rec.t,
                damp: 0.7 + 0.35 * pieces[*k].isle.rec.wet,
            })
            .collect();
        let d = pk.iter().map(|k| cam.dist(pieces[*k].at, pieces[*k].isle.rec.r)).fold(1e9, f32::min);
        if let Some(g) =
            collar(&bodies, set.wind, set.time, set.cloud, 0.045, 30.0 + 0.0 * d * pix, 500 + n as u32)
        {
            if g.top > 0.0 {
                grids.push(g);
            }
        }
    }

    if set.birds > 0 {
        let mut wing = vec![];
        for k in 0..8 {
            wing.push(flyer(&ms, k as f32 / 8.0, false));
        }
        for k in 0..4 {
            wing.push(flyer(&ms, k as f32 / 4.0, true));
        }
        let f = sc.add_all(wing);
        let ob: Vec<u32> = (0..12).map(|k| sc.object(&[(f + k, ONE, one)])).collect();
        for (q, c) in set.flock.iter().enumerate() {
            let r = rosse_motion::group::Rule {
                len: 0.8,
                gap: 3.4,
                speed: 11.0,
                fast: 17.0,
                turn: 1.4,
                flat: 0.5,
                fear: 30.0,
            };
            let mut g = rosse_motion::group::Group::new(
                r,
                set.birds,
                W(c.0 as f64, c.1 as f64, c.2 as f64),
                W(1.0, 0.25, 0.05),
                7 + q as u64,
            );
            for _ in 0..40 {
                g.step(&|_| W(1.0, 0.25, 0.03), &[], &|_| W(0.0, 0.0, 0.0));
            }
            for (i, m) in g.m.iter().enumerate() {
                let p = V(m.p.0 as f32, m.p.1 as f32, m.p.2 as f32) + V(set.time * 0.0, 0.0, 0.0);
                let d = V(m.v.0 as f32, m.v.1 as f32, 0.3 * m.v.2 as f32).unit();
                let ph = ((m.phase + set.time as f64 * 2.6).rem_euclid(1.0) * 8.0) as usize % 8;
                put.push((
                    ob[ph],
                    stand(
                        p,
                        V(0.0, 0.0, 1.0)
                            + V(-d.1, d.0, 0.0) * (0.3 * (bit(hash(i as i32, 2, 2, 9), 1) - 0.5)),
                        d,
                        1.35 * (0.85 + 0.3 * bit(hash(i as i32, 1, 1, 9), 1)),
                    ),
                    one,
                ));
            }
            for i in 0..3u32 {
                let h = hash(i as i32, q as i32, 77, 9);
                let a = 6.28 * bit(h, 1) + set.time * 0.07;
                let rr = 45.0 + 60.0 * bit(h, 2);
                let p = *c
                    + V(
                        120.0 * (bit(h, 3) - 0.5) + rr * a.cos(),
                        120.0 * (bit(h, 4) - 0.5) + rr * a.sin(),
                        90.0 * (bit(h, 5) - 0.2),
                    );
                let d = V(-a.sin(), a.cos(), 0.02);
                let inn = V(-a.cos(), -a.sin(), 0.0);
                put.push((ob[8 + i as usize], stand(p, V(0.0, 0.0, 1.0) + inn * 0.45, d, 6.5), one));
            }
        }
    }
    sc.set_out(&put);
    count.push(("things set out".into(), put.len() as f64));
    Ok(Built {
        sc,
        isles,
        grids,
        land,
        count,
        links,
        spots,
        at: pieces.iter().map(|p| p.m).collect(),
        rocks_only: rocks == 0,
        falls,
        sway: vec![],
        put,
    })
}
fn kept(i: &Isle, _: &M, _: &Cam, cell: &(dyn Fn(V, f32) -> f32 + Sync)) -> Skin {
    shapes::mesh(i, cell)
}

#[path = "islands.rs"]
mod islands;
pub use islands::Piece;
pub use islands::drift;
pub use islands::group;
#[path = "bridges.rs"]
mod bridges;
use bridges::ledges;
pub use bridges::holds;
pub use bridges::links;
#[path = "flyer.rs"]
mod flyer;
use flyer::flyer;
