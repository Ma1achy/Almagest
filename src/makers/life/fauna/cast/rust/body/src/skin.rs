use crate::{flesh::*, vector::*, mesh::*, par};

#[derive(Clone, Copy, Debug)]
pub struct Hide {
    pub thick: f32,
    pub gap: f32,
    pub slide: f32,
}
pub fn tighten(m: &mut Mesh, f: &Field, hide: &[Hide], turns: usize) {
    let (s, r) = m.ring();
    let start = m.p.clone();
    let un = f.unit;
    for k in 0..turns {
        m.normals();
        let soft = if k + 6 > turns { 0.25 } else { 0.5 };
        m.p = par(m.p.len(), |i| {
            let q = &r[s[i] as usize..s[i + 1] as usize];
            let p = m.p[i];
            let h = hide[i];
            let mut c = V::default();
            for &j in q {
                c += m.p[j as usize];
            }
            let d = c * (1.0 / q.len().max(1) as f32) - p;
            let n = m.n[i];
            let give = sat(h.gap / (0.004 * un));
            let mut x = p + (d - n * d.dot(n)) * 0.3 + n * (d.dot(n) * soft * give);
            let e = f.at(x) - h.thick;
            if h.gap < 0.0008 * un {
                if e.abs() < 0.02 * un {
                    let g = f.grad(x, 0.0004 * un);
                    x += g * (-e).max(-0.0015 * un).min(0.0015 * un) * 0.8;
                }
            } else if e < 0.0 {
                x += if e < -0.003 * un { f.grad(x, 0.002 * un) } else { n } * (-e).min(0.006 * un);
            } else if e > h.gap {
                let g = if e > h.gap + 0.003 * un { f.grad(x, 0.002 * un) } else { n };
                if g.dot(g) > 0.5 {
                    x += g * -(e - h.gap).min(0.006 * un) * 0.8;
                }
            }
            let go = x - start[i];
            let l = go.len();
            let most = h.gap * 2.0 + 0.008 * un;
            if l > most {
                start[i] + go * (most / l)
            } else {
                x
            }
        });
    }
    m.normals();
}
pub fn mend(m: &mut Mesh, turns: usize) {
    let (s, r) = m.ring();
    for _ in 0..turns {
        m.normals();
        let mut bad = vec![false; m.p.len()];
        for t in &m.t {
            let (a, b, c) = (m.p[t[0] as usize], m.p[t[1] as usize], m.p[t[2] as usize]);
            let n = (b - a).cross(c - a).unit();
            for &k in t {
                if n.dot(m.n[k as usize]) < 0.25 {
                    bad[k as usize] = true;
                }
            }
        }
        if !bad.contains(&true) {
            break;
        }
        m.p = par(m.p.len(), |i| {
            let q = &r[s[i] as usize..s[i + 1] as usize];
            let near = bad[i] || q.iter().any(|&k| bad[k as usize]);
            if !near || q.is_empty() {
                return m.p[i];
            }
            let mut c = V::default();
            for &k in q {
                c += m.p[k as usize];
            }
            mix(m.p[i], c * (1.0 / q.len() as f32), 0.8)
        });
    }
    m.normals();
}
pub struct Bound {
    pub w: Vec<[(u16, f32); 4]>,
    pub start: Vec<u32>,
    pub ring: Vec<u32>,
}
pub fn bind(m: &Mesh, f: &Field, nb: usize) -> Bound {
    let raw: Vec<Vec<(usize, f32)>> = par(m.p.len(), |i| {
        let (mut v, _, _) = f.owners(m.p[i], 0.010 * f.unit);
        let s: f32 = v.iter().map(|x| x.1).sum();
        for x in &mut v {
            x.1 /= s.max(1e-9);
        }
        v
    });
    let (s, r) = m.ring();
    let _ = nb;
    let mut w = raw;
    for _ in 0..14 {
        w = par(w.len(), |i| {
            let mut o: Vec<(usize, f32)> = w[i].iter().map(|x| (x.0, x.1 * 0.4)).collect();
            let q = &r[s[i] as usize..s[i + 1] as usize];
            let k = 0.6 / q.len().max(1) as f32;
            for &j in q {
                for &(b, x) in &w[j as usize] {
                    if let Some(y) = o.iter_mut().find(|y| y.0 == b) {
                        y.1 += x * k;
                    } else {
                        o.push((b, x * k));
                    }
                }
            }
            o.sort_by(|a, b| b.1.total_cmp(&a.1));
            o.truncate(6);
            let t: f32 = o.iter().map(|x| x.1).sum();
            for x in &mut o {
                x.1 /= t.max(1e-9);
            }
            o
        });
    }
    let w = w
        .into_iter()
        .map(|mut v| {
            v.truncate(4);
            let t: f32 = v.iter().map(|x| x.1).sum();
            let mut o = [(0u16, 0f32); 4];
            for (k, x) in v.iter().enumerate() {
                o[k] = (x.0 as u16, x.1 / t.max(1e-9));
            }
            o
        })
        .collect();
    Bound { w, start: s, ring: r }
}
#[cfg(feature = "posed")]
pub use crate::posed::*;
