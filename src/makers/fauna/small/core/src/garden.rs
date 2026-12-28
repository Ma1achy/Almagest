fn moss(g: &mut Geo, k: &host::Skins, b: usize, r: &mut Rng) {
    let mut n = vec![O; g.v.len() - b];
    let from = g.f.iter().position(|t| t[0] as usize >= b).expect("the grid just appended has at least one triangle");
    for t in &g.f[from..] {
        let q = |i: u32| g.v[i as usize].p;
        let e = (q(t[1]) - q(t[0])).cross(q(t[2]) - q(t[0]));
        for i in t {
            n[*i as usize - b] += e;
        }
    }
    for (i, x) in n.iter().enumerate() {
        let s = if x.2 < 0.0 && g.v[b + i].p.2 > -25.0 { -1.0 } else { 1.0 };
        g.v[b + i].n = x.unit() * s;
    }
    let tri: Vec<[u32; 3]> = g.f[from..].to_vec();
    for t in tri {
        let v = [g.v[t[0] as usize], g.v[t[1] as usize], g.v[t[2] as usize]];
        let p = v[0].p;
        if p.2 < -22.0 || (p.1.abs() < 7.5 && p.0.abs() < 27.0) {
            continue;
        }
        let w = noise(p * 0.07 + V(3.0, 0.0, 0.0)) + 0.5 * noise(p * 0.25);
        if w < -0.02 {
            continue;
        }
        let a = (v[1].p - p).cross(v[2].p - p).len() * 0.5;
        let m = a * 5.0;
        let m = m as usize + (r.u() < m.fract()) as usize;
        for _ in 0..m {
            let up = (v[0].n + V(r.g(), r.g(), r.g()) * 0.22 + Z * 0.5).unit();
            let h = r.r(1.0, 2.8) * smooth(-0.02, 0.35, w).max(0.3);
            let (e, f) = basis(up);
            let c = V(r.r(0.13, 0.24), r.r(0.21, 0.30), 0.045);
            let q = p + (v[1].p - p) * r.u() * 0.5;
            g.strand(&[q - up * 0.2, q + up * h], &|_| 0.05, &|_| c * 0.7, k.hair);
            for j in 0..11 {
                let t = (j as f32 + 1.0) / 11.0;
                let an = j as f32 * 2.4;
                let d = (e * an.cos() + f * an.sin()) * 0.8 + up * 0.7;
                let l = 0.62 * (1.1 - 0.5 * t);
                let o = q + up * (h * t);
                g.strand(
                    &[o, o + d * (0.55 * l), o + d * l + up * (0.18 * l)],
                    &|t| 0.085 * (1.0 - t * t) + 0.004,
                    &|_| c * (0.7 + 0.6 * t),
                    k.hair,
                );
            }
        }
    }
}

fn spar(g: &mut Geo, o: V, d: V, l: f32, rad: f32, m: u32, seed: f32) {
    let (x, y) = basis(d);
    let ring = |s: f32, k: f32, tip: f32| -> Vec<V> {
        (0..6)
            .map(|i| {
                let a = i as f32 * 1.0471976 + 0.25 * noise(V(seed, i as f32, 1.0));
                let q = rad * k * (1.0 + 0.3 * noise(V(seed, i as f32 * 1.7, 3.0)));
                o + d * (s + tip * a.cos()) + (x * a.cos() + y * a.sin()) * q
            })
            .collect()
    };
    let r = [ring(0.0, 1.12, 0.0), ring(l * 0.5, 1.0, 0.0), ring(l * 0.9, 0.92, rad * 0.5), ring(l, 0.30, rad * 0.15)];
    for w in r.windows(2) {
        for i in 0..6 {
            let j = (i + 1) % 6;
            let q = [w[0][i], w[0][j], w[1][j], w[1][i]];
            let n = (q[1] - q[0]).cross(q[3] - q[0]).unit();
            let b = g.v.len() as u32;
            for (h, p) in q.iter().enumerate() {
                g.v.push(Vert { p: *p, n, uv: [0.0, 0.0, h as f32, 0.0], c: V::all(1.0), k: 1.0 });
            }
            g.tri(b, b + 1, b + 2, m);
            g.tri(b, b + 2, b + 3, m);
        }
    }
    let b = g.v.len() as u32;
    for p in &r[3] {
        g.v.push(Vert { p: *p, n: d, uv: [0.0; 4], c: V::all(1.0), k: 1.0 });
    }
    for i in 2..6 {
        g.tri(b, b + i - 1, b + i, m);
    }
}
fn garden(s: &mut Scene, model: u32, k: &host::Skins, place: &M, r: &mut Rng) {
    let mut g = Geo::default();
    let m = &s.models[model as usize];
    let inv = place.inv();
    for t in &m.f {
        let v = [m.v[t[0] as usize], m.v[t[1] as usize], m.v[t[2] as usize]];
        let q = inv.pt(v[0].p);
        if q.2 < 130.0 || q.0 > 400.0 || v[0].k <= 0.0 {
            continue;
        }
        let e = (v[1].p - v[0].p).cross(v[2].p - v[0].p);
        let a = e.len() * 0.5;
        let n = {
            let n = v[0].n;
            if n.2 < 0.0 {
                -n
            } else {
                n
            }
        };
        if n.2 < 0.25 {
            continue;
        }
        let w = noise(q * 0.011 + V(3.0, 1.0, 0.0)) + 0.5 * noise(q * 0.035) + 0.5 * (n.2 - 0.6);
        if w < 0.05 {
            continue;
        }
        let c = a * 0.075 * smooth(0.05, 0.4, w);
        let c = c as usize + (r.u() < c.fract()) as usize;
        for _ in 0..c {
            let o = v[0].p + (v[1].p - v[0].p) * r.u() * 0.6 + (v[2].p - v[0].p) * r.u() * 0.4;
            let up = (n + Z * 0.6 + V(0.35, 0.05, 0.0) + V(r.g(), r.g(), r.g()) * 0.3).unit();
            let h = r.r(6.0, 17.0) * smooth(0.0, 0.5, w).max(0.35);
            let hue = r.u();
            let col = mix(V(0.17, 0.22, 0.05), V(0.36, 0.25, 0.07), hue * hue) * r.r(0.7, 1.2);
            g.strand(
                &[o - n * 1.0, o + up * (0.5 * h), o + up * h + V(0.25 * h, 0.0, -0.1 * h)],
                &|t| 0.75 * (1.0 - 0.8 * t),
                &|t| col * (0.6 + 0.6 * t),
                k.hair,
            );
        }
        if r.u() < a * 0.00055 && w > 0.2 {
            let up = (Z + V(0.4, 0.0, 0.0) + V(r.g(), r.g(), 0.0) * 0.12).unit();
            let h = r.r(35.0, 95.0);
            let tip = v[0].p + up * h + V(0.2 * h, 0.0, 0.0);
            g.strand(&[v[0].p, v[0].p + up * (0.5 * h), tip], &|_| 0.8, &|_| V(0.22, 0.20, 0.07), k.hair);
            for _ in 0..7 {
                g.ball(tip + V(r.g(), r.g(), r.g()) * 4.0, V::all(r.r(1.6, 3.2)), 7, V(1.3, 1.0, 1.2), k.pollen);
            }
        }
    }
    let id = s.model(g);
    s.put(id, M::ONE);
}

fn g_hair(g: &mut Geo, k: &host::Skins, p: V, d: V, l: f32) {
    g.strand(&[p, p + d * l], &|t| 0.028 * (1.0 - 0.9 * t), &|_| V(0.85, 0.88, 0.78), k.hair);
}
type Doll = Vec<(u32, M, f32, f32)>;
pub fn doll(s: &mut Scene, name: &str, seed: u64, e: f32, wings: &[(&str, Vec<WingPose>)], turns: &[(&str, [f32; 3])]) -> Doll {
    let rec = build::read(name);
    let mut p = Pose::new(M::ONE, seed);
    p.error_mm = e;
    for (k, v) in wings {
        p.wings.insert(k.to_string(), v.clone());
    }
    for (k, v) in turns {
        p.turn.insert(k.to_string(), *v);
    }
    let from = s.inst.len();
    build::grow(s, &rec, &p);
    s.inst.drain(from..).map(|i| (i.model, i.to, i.a, i.b)).collect()
}
fn seat(s: &mut Scene, d: &Doll, m: &M, j: f32) {
    for (id, t, a, b) in d {
        s.put_part(*id, m.by(t), *a, *b, V::all(j));
    }
}
