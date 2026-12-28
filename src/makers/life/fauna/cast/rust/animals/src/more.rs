use crate::{
    body::*,
    cast::four,
    gait::{dot3, hang, turn_x, turn_y, turn_z},
    loft::*,
    vector::*,
    out::*,
    skin::*,
};
const Z: V = V(0.0, 0.0, 1.0);
fn n(x: f32, z: f32, up: f32, dn: f32, w: f32, b: u8) -> Node {
    Node { p: V(x, 0.0, z), up: Z, b0: b, b1: b, w1: 0.0, k: 0.012, s: Sec { up, dn, w, eu: 2.05, ed: 1.95 } }
}
fn put(g: &mut Geo, s: &Skin, p: &[V], n: &[V], mat: u32, col: &(dyn Fn(usize) -> V + Sync)) {
    let c = par(p.len(), |i| col(i));
    let b = g.p.len() as u32;
    for i in 0..p.len() {
        g.vert(p[i], n[i], [0.0; 2], c[i]);
    }
    for t in &s.f {
        g.tri(t[0] + b, t[1] + b, t[2] + b, mat);
    }
}
/// source: ESTIMATE, whale tail-beat ~0.1-0.3 Hz scaling
pub fn whale(phase: f32, cell: f32, skin: u32, seed: f32) -> Geo {
    let w = |x: f32| {
        let t = (0.55 - x).max(0.0);
        0.070 * t * t * (6.2831853 * (phase + x * 0.85)).sin() + 0.004 * (6.2831853 * phase).cos()
    };
    let mut l = vec![Loft::new(
        30,
        &[
            n(0.498, -0.006, 0.006, 0.010, 0.012, 0),
            n(0.46, -0.004, 0.019, 0.034, 0.036, 0),
            n(0.40, 0.0, 0.030, 0.056, 0.054, 0),
            n(0.32, 0.0, 0.044, 0.078, 0.070, 0),
            n(0.22, 0.0, 0.062, 0.090, 0.082, 0),
            n(0.10, 0.0, 0.072, 0.086, 0.086, 0),
            n(-0.03, 0.002, 0.068, 0.068, 0.075, 0),
            n(-0.15, 0.003, 0.055, 0.050, 0.056, 0),
            n(-0.27, 0.003, 0.041, 0.036, 0.034, 0),
            n(-0.38, 0.002, 0.030, 0.026, 0.017, 0),
            n(-0.45, 0.0, 0.019, 0.016, 0.011, 0),
            n(-0.485, 0.0, 0.009, 0.008, 0.010, 0),
        ],
        4,
    )];
    let flat = |p: V, up: V, th: f32, wd: f32| Node { p, up, b0: 0, b1: 0, w1: 0.0, k: 0.010, s: Sec::new(th, th, wd) };
    l.push(Loft::new(
        30,
        &[
            n(-0.105, 0.050, 0.010, 0.02, 0.006, 0),
            n(-0.150, 0.066, 0.008, 0.02, 0.0045, 0),
            n(-0.185, 0.064, 0.004, 0.02, 0.003, 0),
        ],
        3,
    ));
    for s in [1.0f32, -1.0] {
        let up = V(0.10, s * 0.35, 0.93).unit();
        l.push(Loft::new(
            31,
            &[
                flat(V(0.235, s * 0.062, -0.040), up, 0.014, 0.024),
                flat(V(0.195, s * 0.120, -0.062), up, 0.0115, 0.026),
                flat(V(0.130, s * 0.180, -0.082), up, 0.0085, 0.023),
                flat(V(0.065, s * 0.225, -0.094), up, 0.0060, 0.017),
                flat(V(0.020, s * 0.246, -0.100), up, 0.0030, 0.007),
            ],
            4,
        ));
        l.push(Loft::new(
            32,
            &[
                flat(V(-0.455, 0.0, 0.0), Z, 0.0085, 0.020),
                flat(V(-0.468, s * 0.045, 0.0), Z, 0.0065, 0.030),
                flat(V(-0.492, s * 0.095, 0.001), Z, 0.0042, 0.0235),
                flat(V(-0.520, s * 0.135, 0.002), Z, 0.0022, 0.009),
            ],
            4,
        ));
    }
    let b = Body::plain(&l, vec![ID]);
    let mut s = grow(&b, cell, 0);
    let p0 = s.p.clone();
    let n0 = s.n.clone();
    for i in 0..p0.len() {
        let p = p0[i];
        let under =
            smooth(-0.15, -0.55, n0[i].2) * smooth(0.0, 0.06, p.0) * smooth(0.478, 0.44, p.0) * smooth(0.10, 0.07, p.1.abs());
        let a = p.1 / 0.0052;
        let gr = (1.0 - (a * 3.14159).sin().abs()).powi(3);
        let mut d = -0.0036 * gr * under;
        let head = smooth(0.30, 0.36, p.0) * smooth(-0.2, 0.5, n0[i].2);
        let q = V((p.0 / 0.030).round() * 0.030, (p.1 / 0.017).round() * 0.017, 0.0);
        d += 0.0028 * head * smooth(0.0065, 0.002, V(p.0 - q.0, p.1 - q.1, 0.0).len());
        let jaw = (p.2 - (-0.004 - 0.10 * (0.47 - p.0).max(0.0) * 0.35)).abs();
        d -= 0.0022 * smooth(0.0030, 0.0008, jaw) * smooth(0.27, 0.31, p.0) * smooth(0.05, 0.4, n0[i].1.abs());
        d += 0.0010 * noise(p * 60.0) * smooth(0.0, 0.1, p.1.abs());
        s.p[i] = p + n0[i] * d;
    }
    let e = 0.004;
    let p: Vec<V> =
        s.p.iter()
            .map(|q| {
                let d = (w(q.0 + e) - w(q.0 - e)) / (2.0 * e);
                let r = (1.0 + d * d).sqrt();
                V(q.0 - q.2 * d / r, q.1, w(q.0) + q.2 / r)
            })
            .collect();
    let nn = normals(&p, &s.f);
    let mut g = Geo::default();
    let seed3 = V(seed * 3.1, seed * 7.7, 1.0);
    put(&mut g, &s, &p, &nn, skin, &|i| {
        let q = p0[i];
        let no = n0[i];
        let j = noise(q * 22.0 + seed3) * 0.5 + noise(q * 60.0) * 0.3;
        let dark = V(0.030, 0.034, 0.038) * (1.0 + 0.4 * noise(q * 14.0) + 0.25 * noise(q * 90.0));
        let pale = V(0.55, 0.56, 0.54);
        let low = smooth(-0.35, -0.8, no.2 + 0.35 * j) * smooth(-0.35, 0.1, q.0);
        let fin = smooth(0.105, 0.125, q.1.abs()) * smooth(-0.35, -0.2, q.0) * smooth(0.05, -0.2, no.2 + 0.5 * j);
        let tail =
            smooth(-0.43, -0.47, q.0) * smooth(0.0, -0.4, no.2) * smooth(0.012, 0.03, q.1.abs()) * smooth(-0.2, 0.2, j + 0.2);
        let scar = smooth(0.80, 0.88, noise(V(q.0 * 40.0, q.1 * 40.0 + q.2 * 160.0, 3.0) + seed3)) * 0.5;
        let c = mix(dark, pale, (0.85 * low).max(fin).max(tail).max(scar * 0.5));
        let barn = smooth(0.62, 0.75, noise(q * 150.0) + 0.35 * smooth(0.40, 0.48, q.0));
        mix(c, V(0.42, 0.40, 0.34), barn * smooth(0.36, 0.45, q.0) * 0.8)
    });
    g
}
pub fn turtle(phase: f32, cell: f32, skin: u32, shell: u32, seed: f32) -> Geo {
    let a = 6.2831853 * phase;
    let beat = a.sin();
    let lag = (a - 0.9).sin();
    let mut bones = vec![ID; 7];
    let mut l = vec![];
    let nd = |p: V, up: V, th: f32, wd: f32, b: u8| Node { p, up, b0: b, b1: b, w1: 0.0, k: 0.02, s: Sec::new(th, th, wd) };
    l.push(Loft::new(
        40,
        &[
            nd(V(0.40, 0.0, 0.010), Z, 0.060, 0.075, 0),
            nd(V(0.50, 0.0, 0.025), Z, 0.052, 0.055, 1),
            nd(V(0.585, 0.0, 0.040), Z, 0.062, 0.058, 1),
            nd(V(0.650, 0.0, 0.035), Z, 0.056, 0.052, 1),
            nd(V(0.700, 0.0, 0.022), Z, 0.034, 0.030, 1),
            nd(V(0.722, 0.0, 0.010), Z, 0.014, 0.012, 1),
        ],
        4,
    ));
    l.push(Loft::new(
        40,
        &[
            nd(V(0.36, 0.0, -0.01), Z, 0.080, 0.24, 0),
            nd(V(0.0, 0.0, -0.02), Z, 0.085, 0.30, 0),
            nd(V(-0.40, 0.0, -0.005), Z, 0.050, 0.13, 0),
        ],
        5,
    ));
    for (s, k) in [(1.0f32, 2usize), (-1.0, 3)] {
        let sh = V(0.31, s * 0.23, 0.0);
        let el = V(0.36, s * 0.42, 0.0);
        bones[k] = hang(&dot3(&turn_x(s * (0.10 + 0.62 * beat)), &turn_y(-0.38 * (a).cos())), sh, sh);
        let r2 = dot3(&turn_x(s * (0.05 + 0.92 * lag)), &dot3(&turn_z(s * -0.12 * beat), &turn_y(-0.55 * (a - 0.5).cos())));
        bones[k + 2] = hang(&r2, el, bones[k].pt(el));
        l.push(Loft::new(
            41,
            &[
                nd(V(0.29, s * 0.16, 0.0), Z, 0.045, 0.070, 0),
                nd(V(0.335, s * 0.32, 0.0), Z, 0.032, 0.066, k as u8),
                nd(V(0.335, s * 0.46, 0.0), Z, 0.024, 0.078, k as u8 + 2),
                nd(V(0.255, s * 0.62, 0.0), Z, 0.017, 0.066, k as u8 + 2),
                nd(V(0.130, s * 0.76, 0.0), Z, 0.010, 0.043, k as u8 + 2),
                nd(V(0.045, s * 0.825, 0.0), Z, 0.005, 0.014, k as u8 + 2),
            ],
            4,
        ));
        let t = 0.18 * (a + 1.0).sin();
        let hb = 6;
        if s > 0.0 {
            bones[hb] = hang(&turn_y(t), V(-0.36, 0.0, 0.0), V(-0.36, 0.0, 0.0));
        }
        l.push(Loft::new(
            42,
            &[
                nd(V(-0.32, s * 0.13, -0.01), Z, 0.035, 0.05, 0),
                nd(V(-0.44, s * 0.205, -0.015), Z, 0.022, 0.056, hb as u8),
                nd(V(-0.55, s * 0.255, -0.02), Z, 0.012, 0.062, hb as u8),
                nd(V(-0.61, s * 0.27, -0.02), Z, 0.005, 0.030, hb as u8),
            ],
            4,
        ));
    }
    bones[1] = hang(&turn_y(0.10 + 0.05 * (a * 0.5).sin()), V(0.44, 0.0, 0.0), V(0.44, 0.0, 0.0));
    let rest = Body::plain(&l, vec![ID; 7]);
    let s = grow(&rest, cell, 0);
    let b = Body::plain(&l, bones.clone());
    let (p, nn) = s.posed(&b, cell);
    let mut g = Geo::default();
    let sd = V(seed * 5.0, 2.0, seed);
    let plate = |q: V, f: f32| {
        let (i, j, k) = ((q.0 * f).floor(), (q.1 * f).floor(), (q.2 * f).floor());
        let (mut a, mut b) = (9.0f32, 9.0f32);
        let mut id = 0.0;
        for x in -1..2 {
            for y in -1..2 {
                for z in -1..2 {
                    let c = V(i + x as f32, j + y as f32, k + z as f32);
                    let o = V(noise(c * 7.31 + sd), noise(c * 5.17 + sd), noise(c * 9.71 + sd)) * 0.42 + V::all(0.5);
                    let d = (c + o - q * f).len();
                    if d < a {
                        b = a;
                        a = d;
                        id = noise(c * 3.3 + sd);
                    } else if d < b {
                        b = d;
                    }
                }
            }
        }
        (b - a, id)
    };
    let seam = V(0.40, 0.34, 0.20);
    let tone = |id: f32| V(0.085, 0.062, 0.032) * (1.0 + 0.7 * id);
    put(&mut g, &s, &p, &nn, skin, &|i| {
        let q = s.p[i];
        let f = if q.0 > 0.48 { 30.0 } else { 21.0 };
        let (e, id) = plate(q, f);
        let under = smooth(-0.1, -0.7, s.n[i].2);
        let c = mix(seam, tone(id), smooth(0.03, 0.16, e));
        let eye = (V(q.0, q.1.abs(), q.2) - V(0.655, 0.050, 0.050)).len();
        if eye < 0.015 {
            return V::all(0.006);
        }
        let c = if eye < 0.021 { V(0.12, 0.09, 0.05) } else { c };
        let mouth = smooth(0.004, 0.0015, (q.2 - 0.013 - 0.10 * (0.70 - q.0)).abs()) * smooth(0.60, 0.63, q.0);
        mix(mix(c, V(0.60, 0.54, 0.36), under * 0.9), V::all(0.02), mouth * 0.8)
    });
    let (nu, nv) = (180usize, 90usize);
    let base = g.p.len() as u32;
    let cen: Vec<V> = {
        let mut c = vec![];
        for i in 0..5 {
            c.push(V(0.33 - 0.175 * i as f32, 0.0, 0.0));
        }
        for i in 0..4 {
            for s in [1.0f32, -1.0] {
                c.push(V(0.245 - 0.185 * i as f32, s * (0.215 - 0.030 * (i as f32 - 1.0).powi(2) * 0.5), 0.0));
            }
        }
        c
    };
    let edge = |t: f32| {
        let (c, s) = (t.cos(), t.sin());
        let r = 0.5 * (1.0 - 0.045 * (2.0 * t).cos() - 0.055 * (-c).max(0.0).powi(3) * -1.0);
        V(c * r * if c < 0.0 { 1.06 } else { 0.92 }, s * r * 0.80 * (1.0 + 0.09 * c), 0.0)
    };
    let mut pos = vec![];
    let mut col = vec![];
    for v in 0..=nv {
        let r = v as f32 / nv as f32;
        for u in 0..=nu {
            let t = 6.2831853 * u as f32 / nu as f32;
            let e = edge(t);
            let q = e * r;
            let rim = smooth(0.86, 0.90, r);
            let (mut a1, mut b1, mut id) = (9.0f32, 9.0f32, 0usize);
            for (i, c) in cen.iter().enumerate() {
                let mut d = q - *c;
                if i < 5 {
                    d.1 *= 1.25;
                }
                let l = d.len();
                if l < a1 {
                    b1 = a1;
                    a1 = l;
                    id = i;
                } else if l < b1 {
                    b1 = l;
                }
            }
            let ma = (t / 6.2831853 * 25.0).fract();
            let seam = if r > 0.86 {
                smooth(0.10, 0.02, ma.min(1.0 - ma)).max(smooth(0.015, 0.0, (r - 0.88).abs()))
            } else {
                smooth(0.022, 0.004, b1 - a1)
            };
            let h = 0.205 * (1.0 - r.powf(2.3)).max(0.0).powf(0.72) * (1.0 + 0.10 * e.0) - 0.012 * seam * (1.0 - r * 0.5)
                + 0.012 * rim * (1.0 - r) * 8.0
                + 0.008 * smooth(0.03, 0.0, q.1.abs()) * (1.0 - r)
                + 0.0022 * noise(q * 60.0 + sd);
            pos.push(V(q.0 - 0.02, q.1, h + 0.012 - 0.02 * r * r));
            let c = if r > 0.86 { q * 1.2 } else { q - cen[id] + V(0.07, 0.0, 0.0) };
            let an = c.1.atan2(c.0);
            let ray = 0.5
                + 0.5 * (an * 13.0 + 4.0 * noise(q * 14.0 + sd)).sin()
                + 0.35 * noise(V(an * 9.0, c.len() * 9.0, id as f32) + sd);
            let k = mix(V(0.050, 0.030, 0.014), V(0.27, 0.15, 0.052), sat(ray * 0.9 - 0.15));
            let k = mix(k, V(0.012, 0.010, 0.008), 0.75 * seam);
            let alga = smooth(0.15, 0.6, noise(q * 9.0 + sd) + 0.4 * noise(q * 31.0));
            col.push(mix(k, V(0.055, 0.062, 0.028), 0.45 * alga));
        }
    }
    let f: Vec<[u32; 3]> = (0..nv as u32)
        .flat_map(|v| {
            (0..nu as u32).flat_map(move |u| {
                let k = v * (nu as u32 + 1) + u;
                let w = nu as u32 + 1;
                [[k, k + w, k + w + 1], [k, k + w + 1, k + 1]]
            })
        })
        .collect();
    let mut no = normals(&pos, &f);
    for v in 0..=nv {
        let (a, b) = (v * (nu + 1), v * (nu + 1) + nu);
        let m = (no[a] + no[b]).unit();
        no[a] = m;
        no[b] = m;
    }
    for i in 0..pos.len() {
        g.vert(pos[i], no[i], [0.0; 2], col[i]);
    }
    for t in f {
        g.tri(t[0] + base, t[1] + base, t[2] + base, shell);
    }
    g
}

pub fn butterfly(open: f32, wing: u32, body: u32, seed: f32) -> Geo {
    let mut g = Geo::default();
    let u4 = four(seed, 9);
    let ground = [V(0.55, 0.20, 0.035), V(0.62, 0.60, 0.52), V(0.12, 0.20, 0.50), V(0.42, 0.095, 0.022)][(u4[0] * 3.99) as usize];
    let dark = V(0.020, 0.016, 0.014);
    for s in [1.0f32, -1.0] {
        for hind in 0..2 {
            let lift = 1.45 - 1.62 * open - 0.08 * hind as f32;
            let base = g.p.len() as u32;
            let (nu, nv) = (16usize, 12usize);
            for i in 0..=nu {
                let a = i as f32 / nu as f32;
                for j in 0..=nv {
                    let r = j as f32 / nv as f32;
                    let (ang, len) = if hind == 0 {
                        (
                            0.98 - 1.36 * a,
                            0.0295
                                * (1.0 - 0.36 * smooth(0.05, 0.85, a) + 0.05 * smooth(0.8, 1.0, a) + 0.010 * (a * 31.0).sin())
                                * smooth(-0.22, 0.10, a),
                        )
                    } else {
                        (
                            0.12 - 1.62 * a,
                            0.0232
                                * (0.84 + 0.19 * (3.1416 * (a * 0.9 + 0.05)).sin() + 0.018 * (a * 31.0).sin())
                                * (1.0 - 0.18 * smooth(0.75, 1.0, a)),
                        )
                    };
                    let l = len * r;
                    let (x, y) = (ang.sin() * l, ang.cos() * l);
                    let z = 0.0012 * (r * 3.0).sin();
                    let p = V(
                        x + if hind == 0 { 0.002 } else { -0.002 },
                        s * (y * lift.cos() - z * lift.sin() + 0.0012),
                        y * lift.sin() + z * lift.cos(),
                    );
                    let vein = smooth(0.12, 0.03, ((a * 9.0).fract() - 0.5).abs() * 0.5) * 0.5;
                    let edge = smooth(0.80, 0.90, r + 0.04 * (a * 31.0).sin());
                    let dot = if hind == 0 {
                        smooth(0.0024, 0.0015, (V(x, y, 0.0) - V(0.0105, 0.0125, 0.0)).len()).max(smooth(
                            0.0018,
                            0.0011,
                            (V(x, y, 0.0) - V(0.0020, 0.0165, 0.0)).len(),
                        ))
                    } else {
                        smooth(0.15, 0.02, (r - 0.72).abs()) * smooth(0.25, 0.02, ((a * 6.0).fract() - 0.5).abs()) * 0.8
                    };
                    let c = mix(
                        ground * (0.42 + 0.50 * smooth(0.05, 0.6, r) + 0.10 * noise(V(x * 900.0, y * 900.0, seed))),
                        dark,
                        edge.max(dot).max(vein * 0.6),
                    );
                    let c = mix(c, V(0.6, 0.58, 0.5), smooth(0.95, 0.97, r) * 0.5 * ((a * 31.0).sin() > 0.3) as u8 as f32);
                    g.vert(p, V(0.0, -s * lift.sin(), lift.cos()), [a, r], c);
                }
            }
            for i in 0..nu as u32 {
                for j in 0..nv as u32 {
                    let k = base + i * (nv as u32 + 1) + j;
                    let w = nv as u32 + 1;
                    g.tri(k, k + 1, k + w + 1, wing);
                    g.tri(k, k + w + 1, k + w, wing);
                }
            }
        }
    }
    let mut rod = |p: &[V], r: &[f32], c: V| {
        let b = g.p.len() as u32;
        for i in 0..p.len() {
            let d = (p[(i + 1).min(p.len() - 1)] - p[i.max(1) - 1]).unit();
            let (x, y) = basis(d);
            for k in 0..7 {
                let a = 6.2831853 * k as f32 / 7.0;
                let q = x * a.cos() + y * a.sin();
                g.vert(p[i] + q * r[i], q, [0.0; 2], c);
            }
        }
        for i in 0..p.len() as u32 - 1 {
            for k in 0..7u32 {
                let (a, c) = (b + i * 7 + k, b + i * 7 + (k + 1) % 7);
                g.tri(a, c, c + 7, body);
                g.tri(a, c + 7, a + 7, body);
            }
        }
    };
    rod(
        &[V(0.0085, 0.0, 0.0002), V(0.006, 0.0, 0.0003), V(0.002, 0.0, 0.0003), V(-0.004, 0.0, 0.0), V(-0.011, 0.0, -0.001)],
        &[0.0006, 0.0011, 0.0016, 0.0012, 0.0003],
        V(0.06, 0.05, 0.04),
    );
    for s in [1.0f32, -1.0] {
        rod(
            &[
                V(0.0080, s * 0.0004, 0.0006),
                V(0.013, s * 0.004, 0.003),
                V(0.0165, s * 0.0068, 0.0048),
                V(0.0172, s * 0.0074, 0.0050),
            ],
            &[0.00012, 0.00010, 0.00016, 0.00028],
            dark,
        );
    }
    g
}
pub fn flutter(seed: f32, t: f32) -> (V, f32) {
    let r = four(seed, 11);
    let a = t * (0.5 + 0.3 * r[0]) + r[1] * 60.0;
    let p = |a: f32| {
        V(
            1.6 * noise(V(a, r[2] * 50.0, 0.0)) + 0.35 * noise(V(a * 3.1, 7.0, r[2] * 50.0)),
            1.6 * noise(V(a, r[3] * 50.0, 9.0)) + 0.35 * noise(V(a * 3.3, 3.0, r[3] * 50.0)),
            0.28 + 0.22 * noise(V(a * 1.3, 5.0, r[0] * 50.0)) + 0.05 * noise(V(a * 9.0, 5.0, r[0] * 50.0)),
        )
    };
    let d = p(a + 0.05) - p(a - 0.05);
    (p(a), d.1.atan2(d.0))
}
pub fn midges(count: usize, seed: f32, t: f32, mat: u32) -> Geo {
    let mut g = Geo::default();
    for i in 0..count {
        let r = four(seed, 100 + i as i32);
        let q = four(seed + 0.5, 100 + i as i32);
        let gs = |a: f32, b: f32| (-2.0 * (1.0 - a * 0.999).ln()).sqrt() * (6.2831853 * b).cos();
        let home = V(gs(r[0], r[1]) * 0.28, gs(r[2], r[3]) * 0.28, gs(q[0], q[1]) * 0.45);
        let w = 2.2 + 2.0 * q[2];
        let s = V(
            (t * w + r[1] * 40.0).sin() * 0.05 + 0.07 * noise(V(t * 1.7, i as f32, 0.0)),
            (t * w * 1.3 + r[3] * 40.0).sin() * 0.05,
            (t * w * 1.9 + q[1] * 40.0).sin() * 0.09,
        );
        let p = home + s;
        let z = 0.0011 * (0.8 + 0.5 * q[3]);
        let mut id = [0u32; 6];
        for (k, d) in
            [V(2.0, 0.0, 0.0), V(-2.0, 0.0, 0.0), V(0.0, 1.5, 0.3), V(0.0, -1.5, 0.3), V(0.0, 0.0, 0.8), V(0.0, 0.0, -0.8)]
                .iter()
                .enumerate()
        {
            id[k] = g.vert(p + *d * z, d.unit(), [0.0; 2], V::all(1.0));
        }
        for f in [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]] {
            g.tri(id[f[0]], id[f[1]], id[f[2]], mat);
        }
    }
    g
}
