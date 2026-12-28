use crate::pic::Sheet;
use ::body::{body::Body, bones::Fr, vector::*, record::Line};
fn line(b: &Body, fr: &[Fr], name: &str, side: f32) -> Vec<(V, V)> {
    let mut o = vec![];
    let tag = if side > 0.0 {
        ".l"
    } else if side < 0.0 {
        ".r"
    } else {
        ""
    };
    for i in 0.. {
        let Some(&k) = b.bones.by.get(&format!("{name}{i}{tag}")).or_else(|| b.bones.by.get(&format!("{name}{i}"))) else {
            break;
        };
        if i == 0 {
            o.push((fr[k].p, fr[k].f));
        }
        o.push((fr[k].at(b.bones.b[k].len, 0.0, 0.0), fr[k].f));
    }
    o
}
fn on(l: &[(V, V)], t: f32) -> (V, V) {
    let x = sat(t) * (l.len() - 1) as f32;
    let i = (x as usize).min(l.len() - 2);
    let f = x - i as f32;
    let q = |k: i32| l[(i as i32 + k).clamp(0, l.len() as i32 - 1) as usize].0;
    let (a, b, c, d) = (q(-1), q(0), q(1), q(2));
    let p =
        (b * 2.0 + (c - a) * f + (a * 2.0 - b * 5.0 + c * 4.0 - d) * (f * f) + (b * 3.0 - a - c * 3.0 + d) * (f * f * f)) * 0.5;
    (p, mix(l[i].1, l[i + 1].1, f))
}
fn grid(nu: usize, nv: usize) -> Vec<[u32; 3]> {
    let mut t = vec![];
    for j in 0..nv as u32 {
        for i in 0..nu as u32 {
            let a = j * (nu as u32 + 1) + i;
            let b = a + nu as u32 + 1;
            t.push([a, b, a + 1]);
            t.push([a + 1, b, b + 1]);
        }
    }
    t
}
pub fn sheets(b: &Body, fr: &[Fr], tone: &dyn Fn(f32, f32) -> V, thin: f32) -> Vec<Sheet> {
    let mut o = vec![];
    for l in &b.lines {
        let sides: &[f32] = if l.pair() { &[1.0, -1.0] } else { &[0.0] };
        if l.kind == "web" {
            for &s in sides {
                let c: Vec<Vec<(V, V)>> = std::iter::once(l.words.first())
                    .flatten()
                    .map(|_| ())
                    .flat_map(|_| l.words.iter())
                    .map(|n| line(b, fr, n, s))
                    .filter(|c| c.len() > 1)
                    .collect();
                o.extend(span(l, &c, tone, thin));
            }
        } else if l.kind == "blade" {
            for &s in sides {
                let c = line(b, fr, &l.words[0], s);
                if c.len() > 1 {
                    o.extend(blade(l, &c, tone, thin));
                }
            }
        }
    }
    o
}
fn span(l: &Line, c: &[Vec<(V, V)>], tone: &dyn Fn(f32, f32) -> V, thin: f32) -> Vec<Sheet> {
    let (hollow, sag, f0, f1) = (l.or("hollow", 0.1), l.or("sag", 0.0), l.or("from", 0.0), l.or("to", 1.0));
    let n = c.len();
    (0..n.saturating_sub(1))
        .map(|k| {
            let (a, b) = (&c[k], &c[k + 1]);
            let (nu, nv) = (8, 18);
            let mut p = vec![];
            let mut col = vec![];
            for j in 0..=nv {
                for i in 0..=nu {
                    let (u, v) = (i as f32 / nu as f32, j as f32 / nv as f32);
                    let q = 4.0 * u * (1.0 - u);
                    let t = f0 + (f1 - f0) * v * (1.0 - hollow * q);
                    let (x, y) = (on(a, t).0, on(b, t).0);
                    let e = y - x;
                    let d = mix(x, y, u) - V(0.0, 0.0, sag * q * e.len() * v);
                    p.push(d);
                    col.push(tone((k as f32 + u) / (n - 1) as f32, v));
                }
            }
            let t = grid(nu, nv);
            let n = ::body::mesh::normals(&p, &t);
            Sheet { p, n, t, c: col, gloss: 0.25, thin, ..Default::default() }
        })
        .collect()
}
fn blade(l: &Line, c: &[(V, V)], tone: &dyn Fn(f32, f32) -> V, thin: f32) -> Vec<Sheet> {
    let h = l.list("h").unwrap_or(vec![0.1]);
    let (lean, sweep) = (l.or("lean", 0.0) * 0.017453292, l.or("sweep", 0.0));
    let (f0, f1) = (l.or("from", 0.0), l.or("to", 1.0));
    let sides: &[f32] = if l.or("pair", 0.0) > 0.5 { &[1.0, -1.0] } else { &[1.0] };
    let rag = l.or("rag", 0.0);
    sides
        .iter()
        .map(|&s| {
            let (nu, nv) = (60, 8);
            let mut p = vec![];
            let mut col = vec![];
            for j in 0..=nv {
                for i in 0..=nu {
                    let (u, v) = (i as f32 / nu as f32, j as f32 / nv as f32);
                    let t = f0 + (f1 - f0) * u;
                    let (q, f) = on(c, t);
                    let a = (on(c, t + 0.02).0 - on(c, t - 0.02).0).unit();
                    let f = (f - a * f.dot(a)).unit();
                    let o = a.cross(f);
                    let x = u * (h.len() - 1) as f32;
                    let k = (x as usize).min(h.len().max(2) - 2);
                    let hh = if h.len() == 1 { h[0] } else { h[k] + (h[k + 1] - h[k]) * smooth(0.0, 1.0, x - k as f32) }
                        * (1.0 - rag * (0.5 + 0.5 * (u * 75.0).sin()));
                    let d = f * lean.cos() + o * (s * lean.sin());
                    p.push(q + (d - a * sweep * v) * (hh * v));
                    col.push(tone(u, v));
                }
            }
            let t = grid(nu, nv);
            let n = ::body::mesh::normals(&p, &t);
            Sheet { p, n, t, c: col, gloss: 0.25, thin, ..Default::default() }
        })
        .collect()
}
