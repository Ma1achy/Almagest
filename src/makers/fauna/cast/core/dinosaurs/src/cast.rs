//! A cast: lines that say which animals stand where and what they do, and where the eye is. Out come files for the shared tracer (`../living-ground/draw`).
//! `animal NAME kind=RECORD at=x,y yaw=deg seed= size= age= cond= gape= go=SPEED,SECONDS` ; `bend NAME BONES flex side twist` turns joints after the walk has set the feet; `camera eye= look=` or `camera aim=NAME,BONE off=x,y,z shift=x,y,z`, `fov= size=`; `view KEY VALUES` goes to the tracer; `land FILE` is ground written by `../animals-2/place.ts`.
use crate::hide::Hide;
use ::body::{body::{Body, Who}, bones::Fr, m::*, mesh::Mesh, parts::Stuff as Part, record::{matches, parse, Line}};
use animals_2::write::{animal, stage, Animal, Mat, Sheet};
use creature_generator::rig::{middle, Act, Pose, Rig, Way};
use reptiles::{geo::Stuff, kit::{Beast, Posed}, m::V as T, scales, shade};
use std::collections::HashMap;

pub fn read(p: &str) -> String { if let Some(t) = ::body::file(p) { return t; } std::fs::read_to_string(p).unwrap_or_else(|e| panic!("{p}: {e}")) }
fn dir() -> String { format!("{}/records", ".") }
fn u(v: T) -> V { V(v.0, v.1, v.2) }
fn w(v: V) -> T { T(v.0, v.1, v.2) }

/// One grown animal with its coat and its way of moving. Mass is the volume of the skin times water times `air`, the share left by lungs and air sacs (first word of the coat's `air` line).
pub struct One { pub beast: Beast, pub hide: Hide, /** Lines of the coat record. */ pub coat: Vec<Line>, pub rig: Rig, pub mass: f64, pub over: f64, pub kind: String }
impl One {
    /// `kind` is a record's name, or `NAME:STANCE`: then the lines of `NAME.STANCE` take the place of those of the same name, so a body can be grown lying, sitting on a nest or gliding.
    pub fn new(kind: &str, who: Who, fine: f32, g: f64) -> One {
        let (kind, stance) = kind.split_once(':').map_or((kind, None), |(a, b)| (a, Some(b)));
        let path = if kind.contains('/') { kind.to_string() } else { if ::body::file(&format!("{kind}.body")).is_some() || std::path::Path::new(&format!("{}/{kind}.body", dir())).exists() { format!("{}/{kind}", dir()) } else { format!("{}/elsewhere/{kind}", ".") } };
        let beast = Beast::raise(&(read(&format!("{path}.body")) + &stance.map_or(String::new(), |s| read(&format!("{path}.{s}")))), fine, who);
        let mut coat = read(&format!("{path}.coat"));
        if let Some(s) = stance { if let Some(t) = ::body::file(&format!("{path}.{s}.coat")) { coat += &t; } else if let Ok(t) = std::fs::read_to_string(format!("{path}.{s}.coat")) { coat += &t; } }
        let hide = Hide::new(&coat, &beast.body, &beast.skin);
        let air = crate::hide::line_of(&coat, "air").map_or(0.9, |l| l.name.parse::<f64>().unwrap());
        let (c, v) = middle(&beast.skin.m.p, &beast.skin.m.t);
        let mass = v * 1000.0 * air;
        let mut rig = Rig::new(&beast.body, c, mass, g, who.seed);
        // legs of the heaviest stand as columns (`straight` line of the coat): the shared walker bends every leg alike before it steps
        if let Some(l) = crate::hide::line_of(&coat, "straight") { rig.low *= l.name.parse::<f64>().unwrap(); }
        // `gait NAME duty= over=`: share of the found time on the ground, and least height of a passing sole in m, where trails and films say more than the shared law
        let own = crate::hide::line_of(&coat, "gait");
        if let Some(l) = &own { let d = l.or("duty", 1.0) as f64; for k in &mut rig.gaits.all { k.duty = (k.duty * d).max(0.2); } }
        let over = own.map_or(0.1, |l| l.or("over", 0.1) as f64);
        One { beast, hide, rig, mass, over, kind: kind.into(), coat: parse(&coat, &|_| String::new()) }
    }
    pub fn body(&self) -> &Body { &self.beast.body }
    /// Bones at a moment of a walk at `speed`, brought back to where the walk began, over ground as seen from there.
    pub fn walk(&self, speed: f64, t: f64, land: &(dyn Fn(f64, f64) -> f64 + Sync)) -> Vec<Fr> {
        let gone = speed * t;
        let l2 = |x: f64, y: f64| land(x - gone, y);
        let way = self.rig.way(vec![Act { t: -5.0, speed, yaw: 0.0, over: self.over }], 0.0, 0.0, t + 1.0, &l2);
        let x = way.place(t).0 .0 as f32;
        self.stride(&way, t, &l2).fr.into_iter().map(|f| Fr { p: f.p - V(x, 0.0, 0.0), ..f }).collect()
    }
    /// The shared walker's bones at a moment, with the soles laid flat.
    pub fn stride(&self, way: &Way, t: f64, land: &(dyn Fn(f64, f64) -> f64 + Sync)) -> Pose { let mut p = self.rig.pose(&self.beast.body, way, t, land); self.level(&mut p.fr); p }
    /// The walker lays a foot's last bone along the line from ankle to sole mark. Where the mark lies under the bone, as with pads, bone and toes are turned back up about the sole, so that the mark stays where it was put.
    fn level(&self, fr: &mut [Fr]) {
        let b = self.body();
        for m in b.marks.iter().filter(|m| m.name.starts_with("foot")) {
            let (i, was) = (m.at.b, fr[m.at.b]);
            let l = b.bones.b[i].rest.local(m.at.at(&b.bones, &b.bones.rest()) - b.bones.b[i].rest.p);
            let (s, c) = l.1.atan2(l.0).sin_cos();
            let now = Fr { a: was.a * c - was.f * s, f: was.a * s + was.f * c, ..was };
            let mut on = vec![false; fr.len()];
            on[i] = true;
            for k in i..fr.len() {
                if b.bones.b[k].up.is_some_and(|q| on[q]) { on[k] = true; }
                if on[k] { let f = fr[k]; let m = |v: V| now.dir(was.local(v)); fr[k] = Fr { p: now.p + m(f.p - was.p), a: m(f.a), f: m(f.f), o: m(f.o) }; }
            }
        }
    }
}

/// Turns bones that match, and all that hangs on them, about their own axes: flex toward the front of the bone, side outward, twist; degrees, held to the record's ranges.
pub fn bend(b: &Body, fr: &mut [Fr], glob: &str, t: V) {
    let bs = &b.bones.b;
    let mut any = false;
    for i in 0..bs.len() {
        let n = &bs[i].name;
        if !(matches(glob, n) || matches(glob, n.trim_end_matches(".l").trim_end_matches(".r"))) { continue; }
        any = true;
        let c = |k: usize, x: f32| x.clamp(bs[i].range[k][0], bs[i].range[k][1]);
        let was = fr[i];
        let now = was.turned(V(c(0, t.0), c(1, t.1), c(2, t.2)), bs[i].side);
        let mut on = vec![false; bs.len()];
        on[i] = true;
        for k in i..bs.len() {
            if bs[k].up.is_some_and(|q| on[q]) { on[k] = true; }
            if on[k] { let f = fr[k]; let m = |v: V| now.dir(was.local(v)); fr[k] = Fr { p: now.p + m(f.p - was.p), a: m(f.a), f: m(f.f), o: m(f.o) }; }
        }
    }
    assert!(any, "bend: no bone '{glob}'");
}

/// Where the picture is taken from.
#[derive(Clone, Copy, Debug)]
pub struct Eye { pub at: V, pub to: V, pub tan: f32, pub w: f32, pub tall: f32, /** Instead: as wide everywhere, m; 0 when the eye counts. */ pub even: f32 }
impl Eye {
    /// Width of a pixel at a place; wider for what is out of the picture.
    pub fn px(&self, p: V) -> f32 {
        if self.even > 0.0 { return self.even; }
        let f = (self.to - self.at).unit();
        let d = p - self.at;
        let z = d.dot(f);
        let l = d.len().max(0.05);
        let off = (d - f * z).len();
        let out = if z < 0.05 * l || off > 1.35 * z * self.tan + 0.3 { 5.0 } else { 1.0 };
        l * 2.0 * self.tan / self.w * out
    }
}

/// Roughnesses a skin may have: the tracer keeps roughness by material, so each triangle takes the nearest.
const LEVELS: [f32; 5] = [0.34, 0.46, 0.58, 0.72, 0.88];
/// Reflectance that 128 stands for in the eight-bit colours of a skin.
const BRIGHT: f32 = 0.30;
pub fn byte(c: V, k: f32) -> [u8; 4] {
    let g = |x: f32, s: f32| (x.max(0.0) * 128.0 / BRIGHT + (k * s).fract()).min(255.0) as u8;
    [g(c.0, 1.0), g(c.1, 3.7), g(c.2, 7.3), 128]
}

/// The skin cut to the size of a pixel, raised and coloured. `inv` takes a place on the body to the world.
pub fn cover(o: &One, p: &Posed, eye: &Eye, inv: &(dyn Fn(V) -> V + Sync), scale: f32, coarse: f32) -> Sheet {
    let s = &o.beast.skin;
    let tri = &s.m.t;
    let (pos, nrm) = (&p.pos, &p.nrm);
    let near: Vec<f32> = ::body::par(pos.len(), |i| (eye.px(inv(u(pos[i]))) * coarse / scale).max(0.00025));
    let cuts = |t: usize| {
        let q = tri[t].map(|k| k as usize);
        let l = (0..3).map(|k| (pos[q[k]] - pos[q[(k + 1) % 3]]).len()).fold(0.0, f32::max);
        ((l / (1.15 * near[q[0]].min(near[q[1]]).min(near[q[2]]))).ceil() as usize).clamp(1, 44)
    };
    let m = scales::fine(tri, &cuts, &|t, k| {
        let q = tri[t].map(|k| k as usize);
        let mix3 = |l: &dyn Fn(usize) -> V| l(q[0]) * k[0] + l(q[1]) * k[1] + l(q[2]) * k[2];
        let (rp, rn) = (|i: usize| s.m.p[i], |i: usize| s.m.n[i]);
        let (pp, pn) = (|i: usize| u(pos[i]), |i: usize| u(nrm[i]));
        // points of a coarse triangle are lifted onto the round surface its corners' normals tell of
        let lift = |l: &dyn Fn(usize) -> V, n: &dyn Fn(usize) -> V| {
            let x = mix3(l);
            let mut o = V::default();
            for i in 0..3 { let (c, m) = (l(q[i]), n(q[i])); o += (x - m * (x - c).dot(m)) * k[i]; }
            x * 0.4 + o * 0.6
        };
        let (r, r_n) = (lift(&rp, &rn), mix3(&rn).unit());
        let (x, n) = (lift(&pp, &pn), mix3(&pn).unit());
        let (rg, d) = o.hide.mix(q, k);
        let z = near[q[0]] * k[0] + near[q[1]] * k[1] + near[q[2]] * k[2];
        let (e1, e2) = (rp(q[1]) - rp(q[0]), rp(q[2]) - rp(q[0]));
        let l = 0.5 * (e1.len() + e2.len()).max(1e-6);
        let st = (0.55 * z).min(0.3 * l) / l;
        let (h, seam, tone) = o.hide.high(r, r_n, d, &rg, z);
        let g1 = (o.hide.high(r + e1 * st, r_n, d, &rg, z).0 - h) / st;
        let g2 = (o.hide.high(r + e2 * st, r_n, d, &rg, z).0 - h) / st;
        // the slope found at rest, carried by the triangle's own edges
        let (a, b) = (pp(q[1]) - pp(q[0]), pp(q[2]) - pp(q[0]));
        let (aa, ab, bb) = (a.dot(a), a.dot(b), b.dot(b));
        let det = (aa * bb - ab * ab).max(1e-14);
        let g = (a * (bb * g1 - ab * g2) + b * (aa * g2 - ab * g1)) * (1.0 / det);
        let g = g * (1.0f32).min(2.2 / g.len().max(1e-6));
        (w(x + n * h), w((n - g).unit()), o.hide.stuff(r, r_n, q, k, &rg, seam, tone), [0.0, 0.0])
    });
    let col = m.stuff.iter().enumerate().map(|(i, s)| byte(u(shade::skin3(s, &seen())), (i as f32 * 0.618_034).fract())).collect();
    let mat = m.tri.iter().map(|t| { let r = m.stuff[t[0] as usize].rough; (0..5).min_by(|a, b| (LEVELS[*a] - r).abs().total_cmp(&(LEVELS[*b] - r).abs())).unwrap() as u32 }).collect();
    let n = m.pos.len();
    Sheet { m: Mesh { p: m.pos.iter().map(|p| u(*p) * scale).collect(), n: m.nrm.iter().map(|p| u(*p)).collect(), t: m.tri }, uv: vec![[0.0; 2]; n], col, mat }
}

/// Five skins by roughness, then eye, horn, feather and wing skin.
pub fn mats(h: &Hide) -> Vec<Mat> {
    let mut o: Vec<Mat> = LEVELS.iter().map(|r| { let mut m = Mat::new(4); m.refl = V::all(BRIGHT); m.rough = *r; m.f0 = 0.040; m }).collect();
    let mut e = Mat::new(41);
    e.refl = h.iris; e.tran = h.iris2; e.nv = h.pupil;
    let mut k = Mat::new(43);
    k.refl = V::all(BRIGHT); k.rough = 0.40; k.bump = 0.35; k.moss = 0.5;
    let mut q = Mat::new(4);
    q.refl = V::all(BRIGHT); q.rough = 0.44; q.f0 = 0.040;
    let mut t = Mat::new(4);
    t.refl = V::all(BRIGHT); t.tran = V(0.22, 0.12, 0.07); t.rough = 0.5;
    o.push(e); o.push(k); o.push(q); o.push(t);
    o
}

/// The band skins are coloured for: what eyes see, or, with `near=1`, the near infrared at 850 nm.
pub static NEAR: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub fn seen() -> shade::Band { if NEAR.load(std::sync::atomic::Ordering::Relaxed) { shade::Band::NEAR } else { shade::Band::SEEN } }

/// Everything the tracer needs of one animal in a pose.
pub fn dress(o: &One, fr: Vec<Fr>, eye: &Eye, inv: &(dyn Fn(V) -> V + Sync), scale: f32, coarse: f32) -> Animal {
    let b = o.body();
    let p = o.beast.pose(fr);
    let mut a = Animal { mats: mats(&o.hide), ..Default::default() };
    a.sheets.push(cover(o, &p, eye, inv, scale, coarse));
    let rest = b.hard(&b.bones.rest(), 1.0);
    for (h, q) in b.hard(&p.fr, 1.0).into_iter().zip(rest) {
        let n = h.m.t.len();
        let (mi, col): (u32, Vec<[u8; 4]>) = if h.stuff == Part::Eye { (5, vec![[128; 4]; h.m.p.len()]) } else {
            let own = noise(q.m.p[0] * 3.1);
            let paint = |i: usize| {
                let p = q.m.p[i];
                let k = if h.stuff == Part::Plate { noise(p * 5.0) + 0.3 * noise(p * 11.0) } else { noise(p * 9.0) + 0.5 * noise(p * 31.0) };
                let s = o.hide.horn[0].mix(&o.hide.horn[1], smooth(0.15, 0.95, h.uv[i][0] + 0.12 * k));
                byte(u(shade::skin3(&Stuff { mel: s.mel * (1.0 + 0.30 * k + 0.25 * own), ..s }, &seen())), (i as f32 * 0.618).fract())
            };
            (6, (0..h.m.p.len()).map(paint).collect())
        };
        let mut m = h.m;
        for p in &mut m.p { *p = *p * scale; }
        let uv = if h.stuff == Part::Plate { h.uv.iter().map(|q| [q[1], q[0]]).collect() } else { h.uv };
        // plates are smooth: the lines of worn horn, laid along two ways at once, looked like cloth
        let mi = if h.stuff == Part::Plate { 2 } else { mi };
        a.sheets.push(Sheet { uv, col, mat: vec![mi; n], m });
    }
    let far = eye.px(inv(p.fr[0].p)) / 0.0006;
    a.sheets.extend(crate::plume::sheets(o, &o.coat, &p.fr, p.pos.iter().map(|q| u(*q)).collect(), p.nrm.iter().map(|q| u(*q)).collect(), scale, far.max(0.6), 7));
    // wing skins: thin, the light comes through (material 8)
    let web = crate::hide::line_of_list(&o.coat, "web");
    if let Some(l) = web {
        let s = Stuff { mel: l.or("mel", 0.9), yel: l.or("yel", 0.3), red: l.or("red", 0.4), blue: 0.03, ..Default::default() };
        for q in creature_generator::web::sheets(b, &p.fr, &|x, y| u(shade::skin3(&Stuff { mel: s.mel * (0.75 + 0.35 * noise(V(x * 9.0, y * 5.0, 2.0)) + 0.5 * x * (1.0 - y)), ..s }, &seen())), 0.35) {
            let n = q.p.len();
            a.sheets.push(Sheet { uv: vec![[0.0; 2]; n], col: q.c.iter().enumerate().map(|(i, c)| byte(*c, (i as f32 * 0.618).fract())).collect(), mat: vec![8; q.t.len()], m: Mesh { p: q.p.iter().map(|p| *p * scale).collect(), n: q.n, t: q.t } });
        }
    }
    a
}

/// Height of a place's own land: x0, y0, step, count, then rows.
pub fn height(h: &[f32], x: f32, y: f32) -> f32 {
    if h.is_empty() { return 0.0; }
    let n = h[3] as usize;
    let c = |v: f32, o: f32| ((v - o) / h[2]).clamp(0.0, n as f32 - 1.001);
    let (u, v) = (c(x, h[0]), c(y, h[1]));
    let (i, j) = (u as usize, v as usize);
    let (a, b) = (u - i as f32, v - j as f32);
    let g = |i: usize, j: usize| h[4 + j * n + i];
    (g(i, j) * (1.0 - a) + g(i + 1, j) * a) * (1.0 - b) + (g(i, j + 1) * (1.0 - a) + g(i + 1, j + 1) * a) * b
}

struct Set<'a> { l: &'a Line, one: &'a One, fr: Vec<Fr>, at: V, yaw: f32, scale: f32 }
impl Set<'_> { fn out(&self, p: V) -> V { let (c, s) = (self.yaw.cos(), self.yaw.sin()); let p = p * self.scale; self.at + V(c * p.0 - s * p.1, s * p.0 + c * p.1, p.2) } }

/// `dinosaurs CAST OUTDIR [key=value ...]`
pub fn run(a: &[String]) {
    let t0 = std::time::Instant::now();
    let over: HashMap<&str, &str> = a.iter().filter_map(|x| x.split_once('=')).collect();
    let cast = parse(&read(&a[0]), &|_| String::new());
    NEAR.store(over.get("near").is_some_and(|x| *x == "1"), std::sync::atomic::Ordering::Relaxed);
    let out = &a[1];
    std::fs::create_dir_all(out).unwrap();
    let num = |k: &str, d: f32| over.get(k).map_or(d, |x| x.parse().unwrap());
    // `place NAME`: ground, plants, light and viewpoint of a place made by place.sh; `camera` and `view` lines go over its own
    let place = cast.iter().find(|l| l.kind == "place").map(|l| format!("{}/out/place/{}", ".", l.name));
    let own: Vec<(String, String)> = place.as_ref().map_or(vec![], |p| read(&format!("{p}.view")).lines().filter_map(|l| l.split_once(' ')).map(|(a, b)| (a.to_string(), b.to_string())).collect());
    let mine = |k: &str| own.iter().find(|q| q.0 == k).map(|q| q.1.split_whitespace().map(|x| x.parse().unwrap()).collect::<Vec<f32>>());
    let file = place.as_ref().map(|p| format!("{p}.land")).or_else(|| over.get("land").map(|x| x.to_string()).or_else(|| cast.iter().find(|l| l.kind == "land").map(|l| l.name.clone())));
    let land: Vec<f32> = file.map(|p| std::fs::read(p).expect("land file").chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect()).unwrap_or_default();
    let grown: Vec<(&Line, One)> = cast.iter().filter(|l| l.kind == "animal").map(|l| {
        let n = |k: &str, d: f32| l.or(k, d);
        let who = Who { seed: n("seed", 1.0) as u64, male: n("male", 0.0), age: n("age", 1.0), old: n("old", 0.0), cond: n("cond", 0.0), gape: n("gape", 0.0), ..Who::default() };
        let one = One::new(l.text("kind").unwrap_or(&l.name), who, num("fine", 1.0) * n("fine", 1.0), num("g", 9.81) as f64);
        println!("{} {:.4} kg, {} points, {:.0} s", l.name, one.mass * (n("size", 1.0) as f64).powi(3), one.beast.skin.m.p.len(), t0.elapsed().as_secs_f32());
        (l, one)
    }).collect();
    let film: Vec<f32> = over.get("film").map_or(vec![], |f| f.split(',').map(|x| x.parse().unwrap()).collect());
    if film.is_empty() { moment(&cast, &grown, &over, &land, &place, &own, &mine, out, num("t", 0.0), t0); return; }
    // film=SECONDS,FPS[,from,step]: one folder a frame, to be drawn by film.sh
    let n = (film[0] * film[1]).round() as usize;
    let (from, step) = (film.get(2).map_or(0, |x| *x as usize), film.get(3).map_or(1, |x| *x as usize));
    for i in (from..n).step_by(step) { moment(&cast, &grown, &over, &land, &place, &own, &mine, &format!("{out}/{i:04}"), i as f32 / film[1], t0); }
}

/// One animal of a cast at time `t`: its bones, place, bearing (radians) and size.
pub fn stands(cast: &[Line], l: &Line, one: &One, land: &[f32], t: f32) -> (Vec<Fr>, V, f32, f32) {
    let n = |k: &str, d: f32| l.or(k, d);
    let p = l.list("at").unwrap_or(vec![0.0, 0.0]);
    let (yaw, scale) = (n("yaw", 0.0).to_radians(), n("size", 1.0));
    let (c, s) = (yaw.cos(), yaw.sin());
    let go = l.list("go").unwrap_or(vec![0.0, 1.0]);
    let still = n("rest", 0.0) > 0.0;
    // `move=ahead,up` in m/s carries what does not walk
    let mv = l.list("move").unwrap_or(vec![if still { 0.0 } else { go[0] * scale }, 0.0]);
    let (x, y) = (p[0] + c * mv[0] * t, p[1] + s * mv[0] * t);
    let at = V(x, y, height(land, x, y) + p.get(2).copied().unwrap_or(0.0) + mv.get(1).copied().unwrap_or(0.0) * t);
    let g = |x: f64, y: f64| { let (x, y) = (x as f32 * scale, y as f32 * scale); ((height(land, at.0 + c * x - s * y, at.1 + s * x + c * y) - at.2) / scale) as f64 };
    let mut fr = if still { one.body().bones.rest() } else { one.walk(go[0] as f64, (go.get(1).copied().unwrap_or(1.0) + t) as f64, &g) };
    // `bend` holds a turn, `sway` swings it: flex side twist, then seconds of one swing and its phase
    for q in cast.iter().filter(|q| (q.kind == "bend" || q.kind == "sway") && q.name == l.name) {
        let v = |i: usize| q.words.get(i).map_or(0.0, |x| x.parse::<f32>().unwrap());
        let k = if q.kind == "bend" { 1.0 } else { (6.2831853 * (t / v(4).max(0.05) + v(5))).sin() };
        bend(one.body(), &mut fr, &q.words[0], V(v(1), v(2), v(3)) * k);
    }
    (fr, at, yaw, scale)
}

/// Where a camera line that aims at a bone of this animal looks from and to, by the lines of `moment`.
pub fn aimed(cam: &Line, one: &One, fr: &[Fr], at: V, yaw: f32, scale: f32) -> Option<(V, V)> {
    let q = cam.opt.get("aim")?;
    let list = |k: &str, d: &[f32]| cam.list(k).unwrap_or(d.to_vec());
    let v3 = |v: &[f32]| V(v[0], v[1], v[2]);
    let b = one.body();
    let i = b.bones.get(&q[1]);
    let mut t = fr[i].at(b.bones.b[i].len * 0.5, 0.0, 0.0);
    if cam.or("steady", 0.0) > 0.0 { t = b.bones.b[i].rest.at(b.bones.b[i].len * 0.5, 0.0, 0.0); }
    let t = t + v3(&list("shift", &[0.0; 3])) * (1.0 / scale);
    let l = Line::default();
    let s = Set { l: &l, one, fr: vec![], at, yaw, scale };
    Some((s.out(t + v3(&list("off", &[1.0, -1.0, 0.1])) * (1.0 / scale)), s.out(t)))
}

/// The cast at time `t`, written for the tracer. Every moment is asked for by itself; nothing is remembered from the one before.
#[allow(clippy::too_many_arguments)]
fn moment(cast: &[Line], grown: &[(&Line, One)], over: &HashMap<&str, &str>, land: &[f32], place: &Option<String>, own: &[(String, String)], mine: &dyn Fn(&str) -> Option<Vec<f32>>, out: &str, t: f32, t0: std::time::Instant) {
    std::fs::create_dir_all(out).unwrap();
    let num = |k: &str, d: f32| over.get(k).map_or(d, |x| x.parse().unwrap());
    let mut set: Vec<Set> = vec![];
    for (l, one) in grown {
        let (fr, at, yaw, scale) = stands(cast, l, one, land, t);
        set.push(Set { l, one, fr, at, yaw, scale });
    }
    let none = Line::default();
    let cam = cast.iter().find(|l| l.kind == "camera").unwrap_or(&none);
    let list = |k: &str, d: &[f32]| over.get(k).map(|v| v.split(',').map(|x| x.parse().unwrap()).collect()).or_else(|| cam.list(k)).or_else(|| mine(k)).unwrap_or(d.to_vec());
    let v3 = |v: &[f32]| V(v[0], v[1], v[2]);
    let (sz, fov) = (list("size", &[1600.0, 1000.0]), list("fov", &[30.0])[0]);
    let (e, k) = if let Some(q) = cam.opt.get("aim") {
        let s = set.iter().find(|s| s.l.name == q[0]).expect("aim: no such animal");
        let i = s.one.body().bones.get(&q[1]);
        let mut t = s.fr[i].at(s.one.body().bones.b[i].len * 0.5, 0.0, 0.0);
        if cam.or("steady", 0.0) > 0.0 { t = s.one.body().bones.b[i].rest.at(s.one.body().bones.b[i].len * 0.5, 0.0, 0.0); }
        let t = t + v3(&list("shift", &[0.0; 3])) * (1.0 / s.scale);
        (s.out(t + v3(&list("off", &[1.0, -1.0, 0.1])) * (1.0 / s.scale)), s.out(t))
    } else {
        let (e, k) = (v3(&list("eye", &[0.0, -20.0, 2.0])), v3(&list("look", &[0.0; 3])));
        let z = V(0.0, 0.0, if cam.opt.contains_key("eye") && cam.or("over", 1.0) > 0.0 { height(land, e.0, e.1) } else { 0.0 });
        (e + z, k + z)
    };
    let eye = Eye { at: e, to: k, tan: (fov * 0.5).to_radians().tan(), w: sz[0], tall: sz[1] / sz[0], even: 0.0 };
    let mut files = vec![];
    for s in &set {
        // `bones=1`: the skeleton alone, `tone=` its colour
        let a = if s.l.or("bones", 0.0) > 0.0 { let t = s.l.list("tone").unwrap_or(vec![0.42, 0.34, 0.22]); Animal { mats: mats(&s.one.hide), sheets: crate::bones::sheets(s.one.body(), &s.fr, s.scale, 3, V(t[0], t[1], t[2])), ..Default::default() } } else { dress(s.one, s.fr.clone(), &eye, &|p| s.out(p), s.scale, num("coarse", 1.0) * s.l.or("coarse", 1.0)) };
        let f = format!("{out}/{}.ani", s.l.name);
        println!("  {} {:.2} M triangles, {:.0} s", s.l.name, a.sheets.iter().map(|s| s.m.t.len()).sum::<usize>() as f32 / 1e6, t0.elapsed().as_secs_f32());
        animal(&f, &a, s.at, s.yaw);
        files.push(format!("with={f}"));
    }
    for (i, l) in cast.iter().filter(|l| l.kind == "nest").enumerate() { let p = l.list("at").unwrap(); let f = format!("{out}/nest{i}.ani"); animal(&f, &crate::props::nest(l), V(p[0], p[1], height(land, p[0], p[1])), 0.0); files.push(format!("with={f}")); }
    std::fs::write(format!("{out}/scene.txt"), place.as_ref().map_or(format!("{out}/stage.scene"), |p| format!("{p}.scene"))).unwrap();
    stage(&format!("{out}/stage.scene"), V(0.20, 0.165, 0.12), 0.0);
    let mut v = format!("eye {} {} {}\nlook {} {} {}\nfov {fov}\nsize {} {}\n", e.0, e.1, e.2, k.0, k.1, k.2, sz[0], sz[1]);
    for (k, x) in own.iter().filter(|q| !["eye", "look", "fov", "size"].contains(&q.0.as_str())) { v += &format!("{k} {x}\n"); }
    for l in cast.iter().filter(|l| l.kind == "view") { v += &format!("{} {}\n", l.name, l.words.join(" ")); }
    for (k, x) in over { if let Some(k) = k.strip_prefix("v.") { v += &format!("{k} {}\n", x.replace(',', " ")); } }
    v += &format!("time {t}\n");
    std::fs::write(format!("{out}/view.txt"), v).unwrap();
    std::fs::write(format!("{out}/with.txt"), files.join(" ")).unwrap();
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Soles flat and on the ground, planted feet still, over a stride.
    #[test]
    fn soles_lie_flat_and_planted_feet_stay() {
        let o = One::new("tyrannosaurus", Who::default(), 6.0, 9.81);
        let (b, flat) = (o.body(), |_: f64, _: f64| 0.0);
        let way = o.rig.way(vec![Act { t: -5.0, speed: 1.3, yaw: 0.0, over: 0.1 }], 0.0, 0.0, 8.0, &flat);
        let mut last: Option<V> = None;
        let mut held = 0;
        for i in 0..90 {
            let q = o.stride(&way, 3.0 + i as f64 / 30.0, &flat);
            let p = b.mark("foot.l", &q.fr).unwrap().0;
            assert!(p.2 > -0.004, "{p:?}");
            let foot = o.rig.limbs.iter().position(|l| l.name == "foot.l").unwrap();
            let down = q.feet[foot].down;
            if let (true, Some(l)) = (down, last) { held += 1; assert!((p - l).len() < 0.002, "slides {}", (p - l).len()); }
            last = if down { Some(p) } else { None };
        }
        assert!(held > 25, "{held}");
        assert!((o.mass - 7700.0).abs() < 900.0, "{}", o.mass);
    }
}
