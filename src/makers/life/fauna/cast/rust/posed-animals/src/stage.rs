use crate::{
    coat::{grow, key, lock, on_ear, on_skin, Coat, Eye, Paint, State, Strand},
    gait,
    write::*,
};
use ::body::{
    body::{Body, Skin, Who},
    bones::*,
    vector::*,
    mesh::Mesh,
    parts::Stuff,
    record::*,
};
fn text(p: &str) -> String {
    ::body::file(p).expect("the cast checked its records and their bases are bundled")
}
fn byte(v: V) -> [u8; 4] {
    [v.0, v.1, v.2, 1.0].map(|x| (x.max(0.0) * 128.0).min(255.0) as u8)
}
pub struct Made {
    pub b: Body,
    pub s: Skin,
    pub coat: Coat,
    pub paint: Vec<Paint>,
    pub fr: Vec<Fr>,
    pub mv: ::body::skin::Moved,
}
pub fn dress(m: &Made, st: &State, eye: &Eye, seed: u64, budget: usize, thin: f32, fine: f32) -> Animal {
    let (b, s, c) = (&m.b, &m.s, &m.coat);
    let mut a = Animal::default();
    let law = |along: f32, round: f32, pith: f32, wet: f32| {
        let mut q = Mat::new(40);
        q.rough = along;
        q.nv = round;
        q.f0 = pith;
        q.bump = c.murk;
        q.spot = wet;
        q
    };
    let find = |k: &str| c.lines.iter().find(|l| l.kind == k);
    let v3 = |l: Option<&Line>, k: &str, d: V| l.and_then(|l| l.list(k)).map(|v| V(v[0], v[1], v[2])).unwrap_or(d);
    let el = find("eyes");
    let mut skin = Mat::new(4);
    skin.rough = 0.55;
    let mut hide = Mat::new(42);
    hide.rough = 0.34;
    hide.bump = find("nose").map(|l| l.or("grain", 0.0016)).unwrap_or(0.0016);
    hide.spot = find("nose").map(|l| l.or("wet", 0.8)).unwrap_or(0.8).max(st.wet);
    let mut ey = Mat::new(41);
    ey.refl = v3(el, "iris", V(0.05, 0.025, 0.010));
    ey.tran = v3(el, "white", V(0.10, 0.07, 0.055));
    ey.vein = if el.and_then(|l| l.text("pupil")) == Some("level") { 1.0 } else { 0.0 };
    ey.nv = el.map(|l| l.or("open", 1.0)).unwrap_or(1.0);
    let mut hoof = Mat::new(43);
    hoof.refl = v3(find("hoof"), "colour", V(0.055, 0.045, 0.036));
    hoof.rough = 0.42;
    hoof.bump = 0.35;
    hoof.moss = (0.35 + st.mud).min(1.0);
    let mut horn = Mat::new(43);
    horn.refl = v3(find("antler"), "colour", V(0.20, 0.13, 0.075));
    horn.rough = 0.45;
    horn.bump = 0.45;
    horn.moss = 0.30;
    a.mats = vec![
        skin,
        hide,
        ey,
        hoof,
        horn,
        law(c.along, c.round, c.pith, st.wet),
        law(0.5, 0.6, c.pith * 0.4, st.wet),
        law(0.32, 0.45, 0.30, st.wet),
    ];
    let hidec = |p: &Paint| {
        let h = V(p[key("hide-r")], p[key("hide-g")], p[key("hide-b")]);
        let hc = crate::hair::Hair {
            a: crate::hair::absorb(p[key("eu0")], p[key("ph0")]),
            bm: 0.3,
            bn: 0.3,
            pith: c.pith,
            murk: c.murk,
            tilt: 0.04,
            wet: 0.0,
        }
        .colour()
            * 0.55;
        let cover = sat(p[key("dense")] * p[key("len")] * p[key("thick")] * 1e-3 * 0.35) * (1.0 - p[key("bare")]);
        mix(h, hc, cover)
    };
    let mat: Vec<u32> =
        s.m.t.iter().map(|t| (t.iter().map(|&k| m.paint[k as usize][key("bare")]).sum::<f32>() > 1.5) as u32).collect();
    a.sheets.push(Sheet {
        uv: vec![[0.0; 2]; s.m.p.len()],
        col: m.paint.iter().map(|p| byte(hidec(p))).collect(),
        m: Mesh { p: m.mv.p.clone(), t: s.m.t.clone(), n: m.mv.n.clone() },
        mat,
    });
    let hard = b.hard(&m.fr, fine);
    let hrest = b.hard(&b.bones.rest(), fine);
    let mut guard = grow(&on_skin(s, &m.mv, m.paint.clone()), eye, st, seed, budget, thin);
    let mut lng: Vec<Strand> = vec![];
    let area = |n: &str| {
        let mut p = c.base;
        for l in c.lines.iter().filter(|l| l.kind == "ear" && l.name == n) {
            for (k, v) in &l.opt {
                match k.as_str() {
                    "eu" | "ph" => {
                        for i in 0..4 {
                            let x = i as f32 / 3.0 * (v.len() - 1) as f32;
                            let j = (x as usize).min(v.len().max(2) - 2);
                            let g = |i: usize| {
                                v[i.min(v.len() - 1)].parse::<f32>().expect("bundled coat layers specify numeric pigments")
                            };
                            p[key(&format!("{k}{i}"))] = g(j) + (g(j + 1) - g(j)) * (x - j as f32);
                        }
                    }
                    "hide" => {
                        for (i, q) in ["r", "g", "b"].iter().enumerate() {
                            p[key(&format!("hide-{q}"))] = v[i].parse().expect("bundled coat layers specify numeric pigments");
                        }
                    }
                    _ => p[key(k)] = v[0].parse().expect("bundled coat layers specify numeric pigments"),
                }
            }
        }
        p
    };
    let (eo, ei, er) = (area("out"), area("in"), area("rim"));
    for (h, hr) in hard.iter().zip(&hrest) {
        let (mi, col): (u32, Vec<[u8; 4]>) = match h.stuff {
            Stuff::Eye => (2, vec![[128; 4]; h.m.p.len()]),
            Stuff::Ear => {
                let f = on_ear(b, h, hr, &m.fr, &eo, &ei, &er);
                let col = f.paint.iter().map(|p| byte(hidec(p))).collect();
                guard.extend(grow(&f, eye, st, seed ^ 0x55 ^ (h.side as i64 as u64), budget / 8, thin));
                (0, col)
            }
            Stuff::Antler | Stuff::Horn => (
                4,
                h.uv.iter()
                    .map(|q| {
                        let t = if h.stuff == Stuff::Antler { smooth(0.55, 1.0, q[1]) } else { q[0] };
                        byte(mix(V::all(1.0), V(2.0, 2.1, 2.2), t))
                    })
                    .collect(),
            ),
            _ => (3, vec![[128; 4]; h.m.p.len()]),
        };
        let n = h.m.t.len();
        a.sheets.push(Sheet { m: h.m.clone(), uv: h.uv.clone(), col, mat: vec![mi; n] });
    }
    let field = b.field(&m.fr, &[]);
    let mut r = Rng::new(seed, 91);
    let rest = b.bones.rest();
    if let Some(l) = find("lashes") {
        for e in &b.eyes {
            let q = b.eye_at(e, &m.fr);
            let n = l.or("n", 60.0) as usize;
            for i in 0..n {
                let x = (i as f32 + r.u()) / n as f32 * 1.7 - 0.85;
                let up = i % 4 != 0;
                let hh = if up { q.hu } else { -q.hd } * (1.0 - x * x).max(0.0).powf(0.62);
                let y = hh + 0.0012 * if up { 1.0 } else { -1.0 };
                let (px, rr) = (x * q.w, q.r + q.lid * 0.9);
                let z = (rr * rr - px * px - y * y).max(0.0).sqrt();
                let p = q.c + q.side * px + q.up * y + q.look * z;
                let len = l.or("len", 0.012) * (0.6 + 0.6 * r.u()) * if up { 1.0 } else { 0.55 };
                let sg = if up { 1.0 } else { -1.0 };
                let d = q.look * 0.95 + q.side * (x * 0.55 + 0.12 * (r.u() - 0.5)) + q.up * (0.20 * sg);
                lock(
                    p,
                    d,
                    len,
                    55e-6 * l.or("thick", 1.6),
                    -0.9 * sg * 1.0,
                    0.05,
                    2,
                    5.0,
                    0.5,
                    &|p| p,
                    &mut r,
                    V::default(),
                    &mut lng,
                );
            }
        }
    }
    let near = |p: V| {
        let mut best = (f32::MAX, 0);
        for (i, q) in s.m.p.iter().enumerate() {
            let d = (*q - p).dot(*q - p);
            if d < best.0 {
                best = (d, i);
            }
        }
        best.1
    };
    for l in c.lines.iter().filter(|l| l.kind == "whiskers" || l.kind == "mane") {
        let sides: Vec<f32> = if l.pair() { vec![1.0, -1.0] } else { vec![0.0] };
        for sd in sides {
            let t = ::body::flesh::ties(&b.bones, &l.words, sd, l.no);
            let path: Vec<V> = t.iter().map(|t| t.at(&b.bones, &rest)).collect();
            let n = l.or("n", 20.0) as usize;
            let half = l.or("band", 0.01);
            let len = l.list("len").expect("bundled mane and whisker records specify lengths");
            let w = l.or("thick", 100.0) * 0.5e-6;
            let (eu, ph) = (l.list("eu").unwrap_or(vec![4.0]), l.list("ph").unwrap_or(vec![0.5]));
            let keep = l.or("cover", 1.0);
            let whisk = l.kind == "whiskers";
            let parts = l.or("parts", if whisk { 3.0 } else { 6.0 }) as usize;
            let cl = l.or("locks", 40.0).max(1.0);
            let throw = l.or("throw", 0.0);
            let roots: Vec<(usize, f32)> = (0..n)
                .map(|_| {
                    let u = r.u();
                    let x = u * (path.len() - 1) as f32;
                    let k = (x as usize).min(path.len().max(2) - 2);
                    let p = if path.len() == 1 { path[0] } else { mix(path[k], path[k + 1], x - k as f32) };
                    let q = p + V(r.u() - 0.5, r.u() - 0.5, r.u() - 0.5) * (2.0 * half);
                    (near(q), u)
                })
                .collect();
            for (i, u) in roots {
                let (p, nn) = (m.mv.p[i], m.mv.n[i]);
                let j = V(r.u() - 0.5, r.u() - 0.5, r.u() - 0.5) * 0.006;
                let j = j - nn * j.dot(nn);
                let fl = ::body::skin::carry_dir(s.flow[i], &s.b.w[i], &rest, &m.fr);
                let tuft = noise(V(u * cl, sd * 3.0 + 1.5, seed as f32));
                let x = u * (len.len() - 1) as f32;
                let k = (x as usize).min(len.len().max(2) - 2);
                let ln = if len.len() == 1 { len[0] } else { len[k] + (len[k + 1] - len[k]) * (x - k as f32) }
                    * (0.45 + 0.62 * r.u().sqrt() + 0.22 * tuft);
                let up = nn * l.or("rise", 0.6)
                    + fl * l.or("back", 0.5)
                    + V(0.0, throw + 0.35 * tuft * l.or("part", 0.0), 0.0)
                    + V(r.u() - 0.5, r.u() - 0.5, r.u() - 0.5) * l.or("wild", 0.25);
                let ek = eu[((u * eu.len() as f32) as usize).min(eu.len() - 1)] * (1.0 + 0.35 * tuft + 0.25 * (r.u() - 0.5));
                let pk = ph[((u * ph.len() as f32) as usize).min(ph.len() - 1)];
                let stay = |q: V| {
                    if whisk {
                        q
                    } else {
                        let d = field.at(q);
                        let min = 0.004 + 0.010 * (0.5 + 0.5 * tuft) * b.unit;
                        if d < min {
                            q + field.grad(q, 0.003) * (min - d)
                        } else {
                            q
                        }
                    }
                };
                lock(
                    p + j - nn * 0.002,
                    up,
                    ln,
                    w * keep,
                    l.or("sag", 1.0),
                    l.or("curl", 0.10),
                    parts,
                    ek,
                    pk,
                    &stay,
                    &mut r,
                    st.wind,
                    &mut lng,
                );
            }
        }
    }
    a.hair = vec![(5, guard), (7, lng)];
    for mk in b.marks.iter().filter(|m| m.name.starts_with("foot")) {
        let p = mk.at.at(&b.bones, &m.fr);
        if p.2 < 0.05 {
            a.feet.push(V(p.0 - 0.02, p.1, 0.055 * (b.unit).max(0.5)));
        }
    }
    a
}

pub fn stands(l: &Line, heights: &[f32], fine: f32) -> (Made, State, u64, V, f32, f32) {
    let kind = l.text("kind").expect("the cast checked the body name before posing").to_string();
    let n = |k: &str, d: f32| l.or(k, d);
    let who = Who {
        seed: n("seed", 1.0) as u64,
        male: n("male", 0.0),
        age: n("age", 1.0),
        old: n("old", 0.0),
        cond: n("cond", 0.0),
        winter: n("winter", 0.0),
        rut: n("rut", 0.0),
        gape: n("gape", 0.0),
    };
    let rec = |q: &str| text(&format!("{q}.body"));
    let mut b = Body::grow(&rec(&kind), &rec, who);
    let blink = n("blink", 0.0);
    for e in &mut b.eyes {
        e.hu *= 1.0 - blink;
        e.hd *= 1.0 - 0.6 * blink;
    }
    let coat = Coat::read(&text(&format!("{}.coat", l.text("coat").unwrap_or(&kind))), &who);
    let s = b.skin(fine * n("fine", 1.0) / fine);
    let mut paint = coat.paint(&b, &s);
    rims(&b, &s, &mut paint);
    let (at, yaw) = {
        let a = l.list("at").unwrap_or(vec![0.0, 0.0]);
        (V(a[0], a[1], a.get(2).copied().unwrap_or(0.0)), n("yaw", 0.0) * 0.017453292)
    };
    let mut st =
        State { wet: n("wet", 0.0), mud: n("mud", 0.0), dust: n("dust", 0.0), fluff: n("fluff", 0.0), wind: V::default() };
    if let Some(w) = l.list("wind") {
        let (c, si) = (yaw.cos(), yaw.sin());
        st.wind = V(c * w[0] + si * w[1], -si * w[0] + c * w[1], 0.0);
    }
    let sink = n("sink", 0.0);
    let land = |x: f32, y: f32| landh(heights, x, y) - sink;
    let at = V(at.0, at.1, at.2 + land(at.0, at.1));
    let go = l.list("go");
    let pose = l.text("pose").map(|x| x.to_string());
    let (fr, tone) = if let Some(g) = &go {
        moving(&b, g, who.seed, l, heights, at, yaw)
    } else {
        match pose {
            Some(p) if p != "rest" => {
                let (c, si) = (yaw.cos(), yaw.sin());
                gait::plant_on(&b, &text(&format!("{p}.pose")), &|x, y| land(at.0 + c * x - si * y, at.1 + si * x + c * y) - at.2)
            }
            _ => (b.bones.rest(), vec![]),
        }
    };
    let mv = b.posed(&s, &fr, &tone);
    let budget = n("budget", 1.6);
    (Made { b, s, coat, paint, fr, mv }, st, who.seed, at, yaw, budget)
}
pub fn aimed(cam: &Line, m: &Made, at: V, yaw: f32) -> Option<(V, V)> {
    let a = cam.opt.get("aim")?;
    let list = |k: &str, d: Vec<f32>| cam.list(k).unwrap_or(d);
    let b = &m.b;
    let p = b
        .mark(&a[1], &m.fr)
        .map(|x| x.0)
        .or_else(|| b.eyes.iter().find(|e| e.name == a[1]).map(|e| b.eye_at(e, &m.fr).c))
        .unwrap_or_else(|| {
            let i = b.bones.get(&a[1]);
            m.fr[i].at(b.bones.b[i].len * 0.5, 0.0, 0.0)
        });
    let (c, si) = (yaw.cos(), yaw.sin());
    let w = |p: V| at + V(c * p.0 - si * p.1, si * p.0 + c * p.1, p.2);
    let o = list("off", vec![1.0, -1.0, 0.1]);
    let sh = list("shift", vec![0.0, 0.0, 0.0]);
    let t = p + V(sh[0], sh[1], sh[2]);
    Some((w(t + V(o[0], o[1], o[2])), w(t)))
}
fn landh(h: &[f32], x: f32, y: f32) -> f32 {
    if h.is_empty() {
        return 0.0;
    }
    let n = h[3] as usize;
    let (u, v) = (((x - h[0]) / h[2]).max(0.0).min(n as f32 - 1.001), ((y - h[1]) / h[2]).max(0.0).min(n as f32 - 1.001));
    let (i, j) = (u as usize, v as usize);
    let (a, b) = (u - i as f32, v - j as f32);
    let g = |i: usize, j: usize| h[4 + j * n + i];
    (g(i, j) * (1.0 - a) + g(i + 1, j) * a) * (1.0 - b) + (g(i, j + 1) * (1.0 - a) + g(i + 1, j + 1) * a) * b
}
fn moving(b: &Body, g: &[f32], seed: u64, l: &Line, h: &[f32], at: V, yaw: f32) -> (Vec<Fr>, Vec<f32>) {
    let (c, s) = (yaw.cos(), yaw.sin());
    let t = g.get(1).copied().unwrap_or(4.0) as f64;
    let back = g[0] * t as f32;
    let land = |x: f64, y: f64| {
        let (x, y) = (x as f32 - back, y as f32);
        (landh(h, at.0 + c * x - s * y, at.1 + s * x + c * y) - at.2) as f64
    };
    let mut d = gait::Drive::new(b, l.or("mass", 120.0) as f64, seed, (0.0, 0.0, 0.0), &land);
    let o = motion::walk::Order {
        speed: g[0] as f64,
        graze: l.or("graze", 0.0) as f64,
        alert: l.or("alert", 0.0) as f64,
        lie: l.or("lie", 0.0) > 0.0,
        ..Default::default()
    };
    d.walker.run(t, &land, &|_| o);
    let (fr, f) = d.bones(b, t);
    let m = V(f.trunk.0 as f32 - if g[0] > 0.0 { 0.0 } else { 0.0 }, 0.0, 0.0);
    let mut tone = b.bones.still().tone;
    for (k, side) in ["femur.l", "femur.r", "humerus.l", "humerus.r"].iter().zip(0..) {
        let i = b.bones.get(k);
        let w = f.feet[side].load as f32;
        for q in 0..tone.len() {
            let mut u = Some(q);
            while let Some(x) = u {
                if x == i {
                    tone[q] = (0.6 * w).min(1.0);
                    break;
                }
                u = b.bones.b[x].up;
            }
        }
    }
    (fr.into_iter().map(|r| Fr { p: r.p - m, ..r }).collect(), tone)
}
fn rims(b: &Body, s: &Skin, paint: &mut [Paint]) {
    let rest = b.bones.rest();
    for e in &b.eyes {
        let q = b.eye_at(e, &rest);
        for (i, p) in s.m.p.iter().enumerate() {
            let d = *p - q.c;
            if d.len() > 1.9 * q.r || d.dot(q.look) < -0.2 * q.r {
                continue;
            }
            let (x, y) = (d.dot(q.side) / q.w, d.dot(q.up));
            let hh = if y > 0.0 { q.hu } else { q.hd } * (1.0 - x * x).max(0.0).powf(0.62);
            let open = if x.abs() < 1.0 { y.abs() - hh } else { ((x.abs() - 1.0) * q.w).hypot(y) };
            let w = smooth(0.20 * q.r, 0.09 * q.r, open + 0.012 * q.r * noise(*p * (4.0 / q.r)));
            let o = &mut paint[i];
            o[key("bare")] += (1.0 - o[key("bare")]) * w;
            for (k, v) in [("hide-r", 0.016), ("hide-g", 0.012), ("hide-b", 0.010)] {
                o[key(k)] += (v - o[key(k)]) * w;
            }
            let nr = smooth(0.9 * q.r, 0.2 * q.r, open);
            o[key("len")] *= 1.0 - 0.55 * nr;
            o[key("lift")] *= 1.0 - 0.3 * nr;
        }
    }
}
