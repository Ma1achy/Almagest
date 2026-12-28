use crate::{
    body::{body::*, bones::*, vector::*, parts::Stuff},
    coat::{key, Coat},
};

pub const WORDS: usize = 8;
pub fn stuff_no(s: Stuff) -> u32 {
    match s {
        Stuff::Ear => 1,
        Stuff::Eye => 2,
        Stuff::Antler => 4,
        _ => 3,
    }
}
pub struct Form {
    pub words: Vec<u32>,
    pub index: Vec<u32>,
    pub hair: Vec<u32>,
}

pub fn way(n: V) -> u32 {
    let l = (n.0.abs() + n.1.abs() + n.2.abs()).max(1e-9);
    let (x, y) = (n.0 / l, n.1 / l);
    let s = |v: f32| if v >= 0.0 { 1.0 } else { -1.0 };
    let (a, b) = if n.2 < 0.0 { ((1.0 - y.abs()) * s(x), (1.0 - x.abs()) * s(y)) } else { (x, y) };
    pair(a, b)
}
fn pair(a: f32, b: f32) -> u32 {
    let w = |v: f32| (v.max(-1.0).min(1.0) * 32767.0).round() as i32 as u32 & 0xffff;
    w(b) << 16 | w(a)
}
fn byte(x: f32) -> u32 {
    (sat(x) * 255.0).round() as u32
}

fn cover(eu: f32, ph: f32, bare: f32, mm: f32) -> u32 {
    byte((eu / 8.0).max(0.0).sqrt()) | byte((ph / 8.0).max(0.0).sqrt()) << 8 | byte(bare) << 16 | byte(mm / 127.5) << 24
}
fn corner(o: &mut Vec<u32>, p: V, n: V, w: &[(u16, f32); 4], stuff: u32, coat: u32, last: u32) {
    let a = byte(w[0].1);
    let b = byte(w[1].1).min(255 - a);
    let c = byte(w[2].1).min(255 - a - b);
    o.extend([
        p.0.to_bits(),
        p.1.to_bits(),
        p.2.to_bits(),
        way(n),
        w[0].0 as u32 | (w[1].0 as u32) << 8 | (w[2].0 as u32) << 16 | (w[3].0 as u32) << 24,
        a | b << 8 | c << 16 | stuff << 24,
        coat,
        last,
    ]);
}
pub fn form(b: &Body, coat: &str, fine: f32, splits: usize, tufts: usize) -> Form {
    covered(b, b.skin_split(fine, splits), coat, fine, splits, tufts)
}
pub fn covered(b: &Body, s: Skin, coat: &str, fine: f32, splits: usize, tufts: usize) -> Form {
    assert!(b.bones.b.len() < 256);
    let coat = Coat::read(coat, &b.who);
    let mut paint = coat.paint(b, &s);
    rims(b, &s, &mut paint);
    let mut words = Vec::with_capacity(s.m.p.len() * WORDS);
    let dose = |p: &[f32; 24], k: &str| {
        let i = key(k);
        (p[i + 1] + p[i + 2] + p[i + 3]) / 3.0
    };
    let look = |p: &[f32; 24]| cover(dose(p, "eu0"), dose(p, "ph0"), p[key("bare")], p[key("len")]);
    for i in 0..s.m.p.len() {
        corner(&mut words, s.m.p[i] + s.m.n[i] * s.vein[i], s.m.n[i], &s.b.w[i], 0, look(&paint[i]), way(s.flow[i]));
    }
    let mut index: Vec<u32> = s.m.t.iter().flatten().copied().collect();
    let rest = b.bones.rest();
    let ear = |n: &str| {
        let mut p = coat.base;
        for l in coat.lines.iter().filter(|l| l.kind == "ear" && l.name == n) {
            crate::coat::lay(l, &mut p);
        }
        look(&p)
    };
    let (out, inn) = (ear("out"), ear("in"));
    let edge = fine / (1 << splits) as f32;
    for mut t in b.hard_with_eyes(&rest, edge, edge) {
        if edge > 2.0 {
            simpler(&mut t, 0.0022 * edge * b.unit);
        }
        let base = (words.len() / WORDS) as u32;
        let w = [(t.bone as u16, 1.0), (0, 0.0), (0, 0.0), (0, 0.0)];
        for i in 0..t.m.p.len() {
            let uv = t.uv[i];
            let (c, l) = match t.stuff {
                Stuff::Ear => (if uv[0] > 5.0 { inn } else { out }, way(rest[t.bone].a)),
                Stuff::Eye => (0, pair(uv[0] / 4.0, uv[1] / 4.0)),
                _ => (0, pair(uv[0] / 4.0, uv[1] / 4.0)),
            };
            corner(&mut words, t.m.p[i], t.m.n[i], &w, stuff_no(t.stuff), c, l);
        }
        index.extend(t.m.t.iter().flatten().map(|k| k + base));
    }
    let mut hair = hair(&s, &paint, b.who.seed, tufts, b.size);
    for w in [&mut words, &mut hair] {
        for c in w.chunks_mut(WORDS) {
            for x in &mut c[..3] {
                *x = (f32::from_bits(*x) * b.size).to_bits();
            }
        }
    }
    Form { words, index, hair }
}
fn simpler(t: &mut crate::body::parts::Thing, cell: f32) {
    let mut id = std::collections::BTreeMap::new();
    let mut to = vec![0u32; t.m.p.len()];
    let (mut p, mut uv, mut n) = (vec![], vec![], vec![]);
    for (i, q) in t.m.p.iter().enumerate() {
        let k =
            ((q.0 / cell).floor() as i32, (q.1 / cell).floor() as i32, (q.2 / cell).floor() as i32, (t.uv[i][0] > 5.0) as i32);
        let j = *id.entry(k).or_insert_with(|| {
            p.push(V::default());
            uv.push(t.uv[i]);
            n.push(0.0f32);
            p.len() - 1
        });
        p[j] += *q;
        n[j] += 1.0;
        to[i] = j as u32;
    }
    for (q, k) in p.iter_mut().zip(&n) {
        *q = *q * (1.0 / k);
    }
    for t in &mut t.m.t {
        for k in t {
            *k = to[*k as usize];
        }
    }
    t.m.t.retain(|t| t[0] != t[1] && t[1] != t[2] && t[2] != t[0]);
    t.m.p = p;
    t.uv = uv;
    t.m.normals();
}
fn hair(s: &Skin, paint: &[crate::coat::Paint], seed: u64, count: usize, size: f32) -> Vec<u32> {
    if count == 0 {
        return vec![];
    }
    let (len, lift, bare, clump) = (key("len"), key("lift"), key("bare"), key("clump"));
    let dose = |p: &crate::coat::Paint, k: &str| {
        let i = key(k);
        (p[i + 1] + p[i + 2] + p[i + 3]) / 3.0
    };
    let want: Vec<f32> =
        s.m.t
            .iter()
            .map(|t| {
                let g = |k: usize| s.m.p[t[k] as usize];
                let a = (g(1) - g(0)).cross(g(2) - g(0)).len() * 0.5;
                let p = &paint[t[0] as usize];
                if p[bare] > 0.5 {
                    0.0
                } else {
                    a / (p[len] * 1e-3).max(0.004)
                }
            })
            .collect();
    let each = want.iter().map(|x| *x as f64).sum::<f64>() / count as f64;
    let mut o = Vec::with_capacity(count * 3 * WORDS);
    let mut r = Rng::new(crate::seed::stream(seed, "animal.tufts", 0) as u64, 0);
    let mut owed = 0.0f64;
    let broad = (40000.0 / count as f32).sqrt().min(1.6);
    for (t, w) in s.m.t.iter().zip(&want) {
        owed += *w as f64 / each;
        while owed >= 1.0 {
            owed -= 1.0;
            let (mut u, mut v) = (r.u(), r.u());
            if u + v > 1.0 {
                u = 1.0 - u;
                v = 1.0 - v;
            }
            let k = [1.0 - u - v, u, v];
            let near = t[if k[0] >= k[1] && k[0] >= k[2] {
                0
            } else if k[1] >= k[2] {
                1
            } else {
                2
            }] as usize;
            let m = |z: &Vec<V>| z[t[0] as usize] * k[0] + z[t[1] as usize] * k[1] + z[t[2] as usize] * k[2];
            let p = &paint[near];
            let (root, n, f) = (m(&s.m.p), m(&s.m.n).unit(), m(&s.flow));
            let f = (f - n * f.dot(n)).unit();
            let side = n.cross(f);
            let g = |r: &mut Rng| r.u() + r.u() + r.u() - 1.5;
            let (sn, cs) = (0.35 * g(&mut r)).sin_cos();
            let f = f * cs + side * sn;
            let side = n.cross(f);
            let long = p[len] * 1e-3 / size * (1.0 + 0.35 * g(&mut r));
            let up = (p[lift] * 0.6 * (1.0 + 0.4 * g(&mut r))).to_radians();
            let wide = long * broad * (0.10 + 0.14 * p[clump]) * (0.7 + 0.6 * r.u());
            let tone = 1.0 + 0.45 * g(&mut r);
            let c = cover(dose(p, "eu0") * tone.max(0.3), dose(p, "ph0") * (0.5 + 0.5 * tone).max(0.3), 0.0, p[len]);
            let lean = (n * 0.8 + f * 0.25 * g(&mut r) + side * 0.35 * g(&mut r)).unit();
            let base = root - n * 0.0006;
            for q in [base - side * wide, base + side * wide, base + (f * up.cos() + n * up.sin()) * long] {
                corner(&mut o, q, lean, &s.b.w[near], 5, c, way(f));
            }
        }
    }
    o
}
fn rims(b: &Body, s: &Skin, paint: &mut [crate::coat::Paint]) {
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
            let w = smooth(0.20 * q.r, 0.09 * q.r, open);
            let o = &mut paint[i];
            o[key("bare")] += (1.0 - o[key("bare")]) * w;
            o[key("len")] *= 1.0 - 0.55 * smooth(0.9 * q.r, 0.2 * q.r, open);
        }
    }
}
pub fn middle(p: &[V], t: &[[u32; 3]]) -> (V, f64) {
    let (mut c, mut v) = ((0f64, 0f64, 0f64), 0f64);
    for t in t {
        let (a, b, d) = (p[t[0] as usize], p[t[1] as usize], p[t[2] as usize]);
        let k = a.dot(b.cross(d)) as f64 / 6.0;
        let m = a + b + d;
        c.0 += k * m.0 as f64 / 4.0;
        c.1 += k * m.1 as f64 / 4.0;
        c.2 += k * m.2 as f64 / 4.0;
        v += k;
    }
    (V((c.0 / v) as f32, (c.1 / v) as f32, (c.2 / v) as f32), v)
}
pub fn joint(rest: &Fr, now: &Fr) -> ([f32; 4], V) {
    let col = |e: V| now.dir(rest.local(e));
    let (x, y, z) = (col(V(1.0, 0.0, 0.0)), col(V(0.0, 1.0, 0.0)), col(V(0.0, 0.0, 1.0)));
    let t = x.0 + y.1 + z.2;
    let q = if t > 0.0 {
        let s = (t + 1.0).sqrt() * 2.0;
        [(y.2 - z.1) / s, (z.0 - x.2) / s, (x.1 - y.0) / s, 0.25 * s]
    } else if x.0 > y.1 && x.0 > z.2 {
        let s = (1.0 + x.0 - y.1 - z.2).max(1e-12).sqrt() * 2.0;
        [0.25 * s, (y.0 + x.1) / s, (z.0 + x.2) / s, (y.2 - z.1) / s]
    } else if y.1 > z.2 {
        let s = (1.0 + y.1 - x.0 - z.2).max(1e-12).sqrt() * 2.0;
        [(y.0 + x.1) / s, 0.25 * s, (z.1 + y.2) / s, (z.0 - x.2) / s]
    } else {
        let s = (1.0 + z.2 - x.0 - y.1).max(1e-12).sqrt() * 2.0;
        [(z.0 + x.2) / s, (z.1 + y.2) / s, 0.25 * s, (x.1 - y.0) / s]
    };
    let l = (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]).sqrt();
    (q.map(|v| v / l), now.p - x * rest.p.0 - y * rest.p.1 - z * rest.p.2)
}
