use ::body::{
    vector::*,
    mesh::{normals, Mesh},
    record::Line,
};
use animals_2::write::{Animal, Mat, Sheet};
pub fn nest(l: &Line) -> Animal {
    let (r, high, n, seed) = (l.or("r", 1.0), l.or("high", 0.35), l.or("eggs", 18.0) as usize, l.or("seed", 1.0));
    let egg = l.list("egg").unwrap_or(vec![0.075, 0.055]);
    let up = |x: f32, y: f32| {
        let d = (x * x + y * y).sqrt() / r;
        let q = V(x / r, y / r, seed);
        let rag = 1.0 + 0.22 * noise(q * 2.3) + 0.10 * noise(q * 7.0);
        let rim = high * rag * (-((d - 1.0) / 0.34).powi(2)).exp();
        rim - 0.05 * r * smooth(0.9, 0.2, d)
            + 0.022 * r * noise(q * 11.0) * smooth(2.2, 1.2, d)
            + 0.010 * r * noise(q * 37.0) * smooth(2.0, 1.1, d)
            - 0.03 * smooth(1.7, 2.2, d)
    };
    let mut a = Animal::default();
    let mut earth = Mat::new(4);
    earth.rough = 0.95;
    earth.f0 = 0.02;
    let mut shell = Mat::new(4);
    shell.rough = 0.55;
    shell.f0 = 0.04;
    a.mats = vec![earth, shell];
    const N: usize = 260;
    let w = 2.3 * r;
    let mut m = Mesh { p: vec![], n: vec![], t: vec![] };
    let mut col = vec![];
    for j in 0..=N {
        for i in 0..=N {
            let (x, y) = ((i as f32 / N as f32 * 2.0 - 1.0) * w, (j as f32 / N as f32 * 2.0 - 1.0) * w);
            m.p.push(V(x, y, up(x, y)));
            let k = 1.0 + 0.35 * noise(V(x, y, 1.0) * (9.0 / r)) + 0.25 * noise(V(x, y, 1.0) * (31.0 / r));
            col.push([0.105, 0.072, 0.046, 1.0].map(|c: f32| (c * k * 128.0).clamp(1.0, 255.0) as u8));
        }
    }
    for c in &mut col {
        c[3] = 128;
    }
    for j in 0..N as u32 {
        for i in 0..N as u32 {
            let q = j * (N as u32 + 1) + i;
            let e = q + N as u32 + 1;
            if (m.p[q as usize].0.hypot(m.p[q as usize].1)) > 2.15 * r {
                continue;
            }
            m.t.push([q, q + 1, e + 1]);
            m.t.push([q, e + 1, e]);
        }
    }
    m.n = normals(&m.p, &m.t);
    let k = m.t.len();
    a.sheets.push(Sheet { uv: vec![[0.0; 2]; m.p.len()], col, mat: vec![0; k], m });
    let mut g = Rng::new(seed as u64, 9);
    for i in 0..n {
        let ring = ((i as f32 + 0.5) / n as f32).sqrt() * 0.62 * r;
        let t = i as f32 * 2.399963 + 0.3 * g.u();
        let (x, y) = (ring * t.cos(), ring * t.sin());
        let ax = V(t.cos() + 0.5 * (g.u() - 0.5), t.sin() + 0.5 * (g.u() - 0.5), 0.25 * (g.u() - 0.3)).unit();
        let (b, c) = basis(ax);
        let o = V(x, y, up(x, y) + 0.55 * egg[1]);
        let mut m = Mesh { p: vec![], n: vec![], t: vec![] };
        let mut col = vec![];
        let (nu, nv) = (40u32, 28u32);
        let tone = 0.85 + 0.3 * g.u();
        for j in 0..=nv {
            let v = j as f32 / nv as f32 * 3.14159265;
            for i in 0..=nu {
                let u = i as f32 / nu as f32 * 6.2831853;
                let d = V(v.cos(), v.sin() * u.cos(), v.sin() * u.sin());
                let q = ax * (d.0 * egg[0]) + b * (d.1 * egg[1]) + c * (d.2 * egg[1]);
                m.p.push(o + q * (1.0 + 0.006 * noise(d * 14.0)));
                let f = noise(d * 6.0 + V::all(t)) + 0.6 * noise(d * 17.0);
                let c = mix(V(0.36, 0.31, 0.22), V(0.13, 0.085, 0.05), smooth(0.35, 0.8, f)) * tone;
                col.push([(c.0 * 128.0) as u8, (c.1 * 128.0) as u8, (c.2 * 128.0) as u8, 128]);
            }
        }
        for j in 0..nv {
            for i in 0..nu {
                let q = j * (nu + 1) + i;
                let e = q + nu + 1;
                m.t.push([q, e, q + 1]);
                m.t.push([q + 1, e, e + 1]);
            }
        }
        m.n = m
            .p
            .iter()
            .map(|p| {
                let q = *p - o;
                (ax * (q.dot(ax) / (egg[0] * egg[0])) + b * (q.dot(b) / (egg[1] * egg[1])) + c * (q.dot(c) / (egg[1] * egg[1])))
                    .unit()
            })
            .collect();
        let k = m.t.len();
        a.sheets.push(Sheet { uv: vec![[0.0; 2]; m.p.len()], col, mat: vec![1; k], m });
    }
    let mut m = Mesh { p: vec![], n: vec![], t: vec![] };
    let mut col = vec![];
    for _ in 0..(l.or("straw", 520.0) as usize) {
        let d = r * (0.25 + 1.15 * g.u().sqrt());
        let t = 6.2831853 * g.u();
        let (x, y) = (d * t.cos(), d * t.sin());
        let h = 6.2831853 * g.u();
        let len = r * (0.10 + 0.30 * g.u());
        let w = 0.0022 + 0.005 * g.u() * r;
        let dry = g.u();
        let c = mix(V(0.17, 0.115, 0.055), V(0.07, 0.085, 0.028), smooth(0.55, 0.9, dry)) * (0.7 + 0.6 * g.u());
        let base = m.p.len() as u32;
        let bow = 0.05 * len * (g.u() + 0.3);
        for s in 0..5 {
            let z = s as f32 / 4.0 - 0.5;
            let p = V(x + h.cos() * len * z, y + h.sin() * len * z, 0.0);
            let e = V(-h.sin(), h.cos(), 0.0) * (w * (1.0 - 1.5 * z.abs()));
            for k in [-1.0, 1.0] {
                let q = p + e * k;
                m.p.push(V(q.0, q.1, up(p.0, p.1) + 0.010 + 0.03 * r * dry * 0.4 + bow * (1.0 - 4.0 * z * z)));
                col.push([(c.0 * 128.0) as u8, (c.1 * 128.0) as u8, (c.2 * 128.0) as u8, 128]);
            }
        }
        for s in 0..4 {
            let j = base + 2 * s;
            m.t.push([j, j + 1, j + 3]);
            m.t.push([j, j + 3, j + 2]);
        }
    }
    m.n = normals(&m.p, &m.t);
    let k = m.t.len();
    a.sheets.push(Sheet { uv: vec![[0.0; 2]; m.p.len()], col, mat: vec![0; k], m });
    a
}
