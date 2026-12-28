use crate::{bones::*, flesh::*, m::*, mesh::*, par};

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
pub struct Moved {
    pub p: Vec<V>,
    pub n: Vec<V>,
    pub squeeze: Vec<(f32, V)>,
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
pub fn carry(p: V, w: &[(u16, f32); 4], rest: &[Fr], now: &[Fr]) -> V {
    let mut o = V::default();
    for &(b, k) in w {
        if k > 0.0 {
            let (r, n) = (&rest[b as usize], &now[b as usize]);
            o += (n.p + n.dir(r.local(p - r.p))) * k;
        }
    }
    o
}
pub fn carry_dir(d: V, w: &[(u16, f32); 4], rest: &[Fr], now: &[Fr]) -> V {
    let mut o = V::default();
    for &(b, k) in w {
        if k > 0.0 {
            o += now[b as usize].dir(rest[b as usize].local(d)) * k;
        }
    }
    o.unit()
}
pub fn pose(m: &Mesh, b: &Bound, hide: &[Hide], off: &[f32], rest: &[Fr], now: &[Fr], f: &Field, turns: usize) -> Moved {
    let x0: Vec<V> = par(m.p.len(), |i| carry(m.p[i], &b.w[i], rest, now));
    let len: Vec<f32> = {
        let mut l = vec![0f32; b.ring.len()];
        for i in 0..m.p.len() {
            for k in b.start[i]..b.start[i + 1] {
                l[k as usize] = (m.p[b.ring[k as usize] as usize] - m.p[i]).len();
            }
        }
        l
    };
    let mut x = x0.clone();
    let mut n = normals(&x, &m.t);
    for it in 0..turns {
        let last = it + 3 > turns;
        x = par(x.len(), |i| {
            let p = x[i];
            let h = hide[i];
            let (a, z) = (b.start[i] as usize, b.start[i + 1] as usize);
            let mut mv = V::default();
            let mut avg = V::default();
            for k in a..z {
                let q = x[b.ring[k] as usize] - p;
                let l = q.len().max(1e-7);
                let r = len[k];
                let e = if l > r { l - r } else { 0.30 * (l - r * 0.985).min(0.0) };
                mv += q * (e / l);
                avg += q;
            }
            let c = 1.0 / (z - a).max(1) as f32;
            let nn = n[i];
            let avg = avg * c;
            let rough = nn * avg.dot(nn);
            let mut q = p + mv * (c * 0.85) + rough * if last { 0.15 } else { 0.35 };
            let back = x0[i] - q;
            let back = back - nn * back.dot(nn);
            q += back * (0.04 + 0.22 * (1.0 - h.slide));
            let e = f.at(q) - off[i];
            if e < 0.0 {
                let g = f.grad(q, 0.002 * f.unit);
                let g = if g.dot(nn) > 0.2 { g } else { nn * 0.0 };
                q += g * (-e).min(0.008 * f.unit);
            } else {
                let g = h.gap * 0.5 + 0.0004 * f.unit;
                if e > g {
                    let d = f.grad(q, 0.002 * f.unit);
                    if d.dot(d) > 0.5 {
                        q += d * -(e - g).min(0.008 * f.unit) * 0.7;
                    }
                }
            }
            q
        });
        if it % 3 == 2 || last {
            n = normals(&x, &m.t);
        }
    }
    n = normals(&x, &m.t);
    let sq: Vec<(f32, V)> = par(x.len(), |i| {
        let nn = n[i];
        let (u, v) = basis(nn);
        let (mut a, mut c, mut d, mut w) = (0f32, 0f32, 0f32, 0f32);
        for k in b.start[i] as usize..b.start[i + 1] as usize {
            let q = x[b.ring[k] as usize] - x[i];
            let l = q.len().max(1e-7);
            let e = (len[k] - l) / len[k].max(1e-7);
            let (p, r) = (q.dot(u) / l, q.dot(v) / l);
            a += e * p * p;
            c += e * p * r;
            d += e * r * r;
            w += 1.0;
        }
        let k = 2.0 / w.max(1.0);
        let (a, c, d) = (a * k, c * k, d * k);
        let m = 0.5 * (a + d);
        let r = (0.25 * (a - d) * (a - d) + c * c).sqrt();
        let t = 0.5 * (2.0 * c).atan2(a - d);
        (m + r, u * t.cos() + v * t.sin())
    });
    let mut s = sq;
    for _ in 0..30 {
        s = par(s.len(), |i| {
            let (mut e, mut d) = s[i];
            let mut k = 1.0;
            for j in b.start[i] as usize..b.start[i + 1] as usize {
                let o = s[b.ring[j] as usize];
                e += o.0;
                d += o.1 * if o.1.dot(s[i].1) < 0.0 { -1.0 } else { 1.0 };
                k += 1.0;
            }
            (e / k, d.unit())
        });
    }
    Moved { p: x, n, squeeze: s }
}
pub fn wrinkle(mv: &mut Moved, rest: &[V], hide: &[Hide], amount: f32) {
    let n = mv.n.clone();
    let p: Vec<V> = par(mv.p.len(), |i| {
        let (e, d) = mv.squeeze[i];
        let e = (e - 0.09).max(0.0).min(0.35);
        if e <= 0.0 {
            return mv.p[i];
        }
        let l = hide[i].thick * 6.5;
        let q = rest[i];
        let bend = noise(q * (0.35 / l)) * 1.6 + 0.6 * noise(q * (0.9 / l) + V(3.0, 1.0, 7.0));
        let ph = (mv.p[i].dot(d) / l + bend) * 6.2831853;
        let some = smooth(-0.35, 0.35, noise(q * (0.22 / l) + V(9.0, 2.0, 5.0)));
        let a = amount * l * e.sqrt() / 3.14159 * (0.4 + 0.6 * some);
        let w = ph.sin();
        let w = if w > 0.0 { w.powf(0.7) } else { -(-w).powf(1.5) };
        mv.p[i] + n[i] * (a * w)
    });
    mv.p = p;
}
