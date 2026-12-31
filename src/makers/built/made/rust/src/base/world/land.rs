use super::{math::*, mats::K, mesh::Mesh};
#[allow(clippy::too_many_arguments)]
pub fn net(
    cx: f64,
    cy: f64,
    r0: f64,
    r1: f64,
    nr: usize,
    a0: f64,
    a1: f64,
    na: usize,
    f: &(dyn Fn(f64, f64) -> f64 + Sync),
    k: &(dyn Fn(f64, f64) -> K + Sync),
) -> Mesh {
    let at = |i: usize, j: usize| -> (f64, f64) {
        let r = if i == 0 { 0.0 } else { r0 * (r1 / r0).powf((i - 1) as f64 / (nr - 1) as f64) };
        let a = a0 + (a1 - a0) * j as f64 / na as f64;
        (cx + r * a.cos(), cy + r * a.sin())
    };
    let w = na + 1;
    let spot = |q: usize| at(q / w, q % w);
    let Some(high) = crate::rest::heights((nr + 1) * w, |q| {
        let (x, y) = spot(q);
        f(x, y)
    }) else {
        return Mesh::new();
    };
    let p: Vec<V> = high
        .iter()
        .enumerate()
        .map(|(q, h)| {
            let (x, y) = spot(q);
            v(x, y, *h)
        })
        .collect();
    let g = |i: usize, j: usize| p[i * w + j];
    let closed = (a1 - a0 - TAU).abs() < 1e-6;
    let nn: Vec<V> = (0..p.len())
        .map(|q| {
            let (i, j) = (q / w, q % w);
            if i == 0 {
                return v(0., 0., 1.);
            }
            let a = g((i + 1).min(nr), j) - g(i - 1, j);
            let (l, r) = if closed { ((j + na - 1) % na, (j + 1) % na) } else { (j.max(1) - 1, (j + 1).min(na)) };
            let b = g(i, r) - g(i, l);
            a.cross(b).norm()
        })
        .collect();
    let mut m = Mesh::new();
    for i in 0..nr {
        for j in 0..na {
            let q = [i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1];
            let c = (p[q[0]] + p[q[2]]) * 0.5;
            m.quadn(q.map(|a| p[a]), q.map(|a| nn[a]), q.map(|a| (p[a].0, p[a].1)), k(c.0, c.1))
        }
    }
    m
}
pub fn craters(x: f64, y: f64, big: f64, small: f64, s: u32, much: f64) -> f64 {
    let mut d = big;
    let mut h = 0.0;
    let mut o = 0;
    while d >= small {
        let (px, py) = (x / d / 1.6, y / d / 1.6);
        let (i, j) = (px.floor() as i64, py.floor() as i64);
        for a in -1..=1 {
            for b in -1..=1 {
                let mut r = R::new(hash2((i + a) as u64, (j + b) as u64), (s + o) as u64);
                if r.u() > much {
                    continue;
                }
                let (cx, cy) = ((i + a) as f64 + r.u(), (j + b) as f64 + r.u());
                let rad = 0.16 + 0.22 * r.u();
                let q = ((px - cx).powi(2) + (py - cy).powi(2)).sqrt() / rad;
                if q > 2.2 {
                    continue;
                }
                let old = r.u().powf(0.6);
                let dep = 0.40 * rad * d * 1.6 * (1.0 - 0.88 * old);
                let edge = 1.0 + 0.10 * noise(v(px * 9.0, py * 9.0, 0.5), s);
                let q = q * edge;
                h += dep
                    * if q < 1.0 { (q * q - 1.0) * (1.0 - 0.0) + 0.22 } else { 0.22 * (1.0 - (q - 1.0) / 1.2).max(0.0).powi(3) }
            }
        }
        d *= 0.42;
        o += 1
    }
    h
}
pub fn stone(seed: u64, k: K) -> Mesh {
    let mut r = R::new(seed, 9);
    let cuts: Vec<(V, f64)> = (0..14).map(|_| (r.ball(), r.r(0.30, 0.50))).collect();
    let n = 44;
    let at = |i: usize, j: usize| {
        let (a, b) = (PI * i as f64 / n as f64, TAU * j as f64 / (2 * n) as f64);
        let d = v(a.sin() * b.cos(), a.sin() * b.sin(), a.cos());
        let mut l = 0.52f64;
        for (c, h) in &cuts {
            let q = d.dot(*c);
            if q > 1e-3 {
                l = l.min(h / q)
            }
        }
        d * (l + 0.055 * fbm(d * 3.5, 6, 0.62, 0.0, seed as u32))
    };
    let q: Vec<V> = (0..(n + 1) * (2 * n + 1)).map(|k| at(k / (2 * n + 1), k % (2 * n + 1))).collect();
    let g = |i: usize, j: usize| q[i * (2 * n + 1) + j];
    let nn = |i: usize, j: usize| {
        let a = g((i + 1).min(n), j) - g(i.max(1) - 1, j);
        let b = g(i, (j + 1) % (2 * n)) - g(i, (j + 2 * n - 1) % (2 * n));
        let c = a.cross(b);
        if c.len() < 1e-9 {
            g(i, j).norm()
        } else {
            c.norm()
        }
    };
    let mut m = Mesh::new();
    for i in 0..n {
        for j in 0..2 * n {
            let e = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)];
            m.quadn(e.map(|c| g(c.0, c.1)), e.map(|c| nn(c.0, c.1)), e.map(|c| (c.0 as f64 * 0.06, c.1 as f64 * 0.06)), k)
        }
    }
    m
}
