pub fn grow(j: &J, skin: u32, horn: u32, worn: f32, seed: u64) -> Wing {
    let out0 = pts(j.l("outline"));
    let k = j.n("scale", 1.0);
    let out: Vec<P> = smooth_line(&out0, true, 8).iter().map(|p| [p[0] * k, p[1] * k]).collect();
    let hi0 = boxed(&out).1[1];
    let mut rng = Rng::new(seed, 31);
    let lines: Vec<(Vec<P>, f32, f32)> = j
        .l("veins")
        .iter()
        .map(|v| {
            let l = pts(v.l("p"));
            let l: Vec<P> = smooth_line(&l, false, 6)
                .iter()
                .map(|p| {
                    let (x, y) = (p[0] * k, p[1] * k);
                    let a = 0.006 * hi0;
                    [x + a * noise(V(x * 0.6 / hi0 * 30.0, y * 0.6 / hi0 * 30.0, 1.0)), y]
                })
                .collect();
            (l, v.n("w", 0.1) * k, v.n("tip", 0.05) * k)
        })
        .collect();
    let scallop = j.n("scallop", 0.0);
    let (lo, hi) = boxed(&out);
    let main: Vec<Vec<P>> = lines.iter().map(|l| l.0.clone()).collect();
    let mut thin: Vec<(P, P)> = vec![];
    if j.has("net") {
        let n = j.get("net");
        let (s0, s1) = (n.n("root", 1.5), n.n("rim", 0.6));
        let span = hi[1];
        thin = nets(
            &out,
            &main,
            &|p| {
                let t = sat(p[1] / span);
                let hind = sat((0.0 - p[0]) / (0.0 - lo[0]).max(0.1));
                lerp(s0, s1, sat(0.55 * t + 0.6 * hind))
            },
            seed,
        );
    }
    let mut tears: Vec<Vec<P>> = vec![];
    let count = (worn * j.n("tears", 5.0) + rng.u() * 0.99) as usize;
    let clean = j.n("clean", 0.0);
    for _ in 0..count {
        let i = (rng.u() * out.len() as f32) as usize;
        let a = out[i % out.len()];
        if a[0].hypot(a[1]) < 0.55 * hi[1] || a[0] > clean {
            continue;
        }
        let l = rng.r(0.6, 3.2) * worn.sqrt() * hi[1] / 30.0;
        let w = l * rng.r(0.25, 0.7);
        let d = {
            let q = a[0].hypot(a[1]);
            [-a[0] / q, -a[1] / q]
        };
        let e = [-d[1], d[0]];
        let at = |s: f32, t: f32| [a[0] + d[0] * s + e[0] * t, a[1] + d[1] * s + e[1] * t];
        tears.push(vec![
            at(-l * 0.4, -w),
            at(l * 0.35, -w * rng.r(0.5, 1.0)),
            at(l * 0.6, -w * 0.3),
            at(l, w * rng.r(-0.2, 0.2)),
            at(l * 0.55, w * 0.45),
            at(l * 0.2, w * rng.r(0.5, 1.1)),
            at(-l * 0.4, w),
        ]);
    }
    let vein_d = |p: P| {
        let mut b = 1e9f32;
        for l in &main {
            for s in l.windows(2) {
                b = b.min(seg(p, s[0], s[1]).0);
            }
        }
        b
    };
    let rim_d = |p: P| {
        let mut b = 1e9f32;
        for i in 0..out.len() {
            b = b.min(seg(p, out[i], out[(i + 1) % out.len()]).0);
        }
        if within(&out, p) {
            b
        } else {
            -b
        }
    };
    let h = j.n("cell", 0.2) * k;
    let pad = 0.5;
    let (o, e) = ([lo[0] - pad, lo[1] - pad], [hi[0] + pad, hi[1] + pad]);
    let rim = Net::new(o, e, h * 0.7, &rim_d);
    let vein = Net::new(o, e, h * 0.5, &vein_d);
    let ok = |p: P| -> f32 {
        let mut d = rim.at(p);
        if scallop > 0.0 && p[1] > 0.45 * hi[1] || scallop > 0.0 && p[0] < 0.6 * lo[0] {
            d -= scallop * smooth(1.4, 0.0, vein.at(p)) * -1.0 + scallop * 0.5;
        }
        for t in &tears {
            let mut m = 1e9f32;
            for i in 0..t.len() {
                m = m.min(seg(p, t[i], t[(i + 1) % t.len()]).0);
            }
            if within(t, p) {
                m = -m;
            }
            d = d.min(m + 0.05 * noise(V(p[0] * 5.0, p[1] * 5.0, 9.0)));
        }
        if worn > 0.0 && p[0] < clean {
            d -= worn
                * 0.22
                * (0.4 + noise(V(p[0] * 2.7, p[1] * 2.7, seed as f32))).max(0.0)
                * smooth(0.3 * hi[1], 0.7 * hi[1], p[0].hypot(p[1]));
        }
        d
    };
    let camber = j.n("camber", 0.0);
    let ridge = j.n("ridge", 0.0);
    let wave = j.n("wave", 0.0);
    let pleat = j.n("pleat", 0.0);
    let span = hi[1];
    let chord = hi[0] - lo[0];
    let droop = j.n("droop", 0.0);
    let z = |p: P| {
        let u = (p[0] - lo[0]) / chord;
        let t = p[1] / span;
        let v = vein.at(p);
        camber * chord * 4.0 * u * (1.0 - u) * smooth(0.0, 0.4, t) - droop * span * t * t
            + ridge * (-(v / (0.16 * k)).powi(2)).exp()
            - ridge * 0.7 * smooth(0.2, 1.4, v)
            + wave
                * (noise(V(p[0] * 0.22 / k, p[1] * 0.22 / k, seed as f32 * 0.37))
                    + 0.16 * noise(V(p[0] * 0.7 / k, p[1] * 0.7 / k, 3.0 + seed as f32)))
                * smooth(0.0, 0.5, t)
            + pleat * (p[0] / chord * j.n("pleats", 9.0) * 6.2831853).sin() * smooth(0.0, 0.1, t) * smooth(1.05, 0.55, t)
    };
    let mut g = Geo::default();
    let n = [((e[0] - o[0]) / h) as usize + 1, ((e[1] - o[1]) / h) as usize + 1];
    let at = |i: usize, j: usize| [o[0] + i as f32 * h, o[1] + j as f32 * h];
    let val: Vec<f32> = (0..n[0] * n[1]).map(|q| ok(at(q % n[0], q / n[0]))).collect();
    let mut ids: std::collections::HashMap<(u32, u32), u32> = Default::default();
    let normal = |p: P| {
        let e = 0.04 * k;
        V(-(z([p[0] + e, p[1]]) - z([p[0] - e, p[1]])) / (2.0 * e), -(z([p[0], p[1] + e]) - z([p[0], p[1] - e])) / (2.0 * e), 1.0)
            .unit()
    };
    let mut corner = |g: &mut Geo, a: usize, b: usize| -> u32 {
        *ids.entry((a.min(b) as u32, a.max(b) as u32)).or_insert_with(|| {
            let pa = at(a % n[0], a / n[0]);
            let p = if a == b {
                pa
            } else {
                let pb = at(b % n[0], b / n[0]);
                let (mut s, mut t) = (0.0f32, 1.0f32);
                let up = val[a] > 0.0;
                for _ in 0..7 {
                    let m = 0.5 * (s + t);
                    let q = [pa[0] + (pb[0] - pa[0]) * m, pa[1] + (pb[1] - pa[1]) * m];
                    if (ok(q) > 0.0) == up {
                        s = m
                    } else {
                        t = m
                    }
                }
                let m = 0.5 * (s + t);
                [pa[0] + (pb[0] - pa[0]) * m, pa[1] + (pb[1] - pa[1]) * m]
            };
            let i = g.vert(V(p[0], p[1], z(p)), [p[0] / chord, p[1] / span, p[0], p[1]], V::all(1.0), 1.0);
            g.v[i as usize].n = normal(p);
            i
        })
    };
    let clear = !j.has("paint");
    let mut rimline: Vec<(P, P)> = vec![];
    for y in 0..n[1] - 1 {
        for x in 0..n[0] - 1 {
            let c = [y * n[0] + x, y * n[0] + x + 1, (y + 1) * n[0] + x + 1, (y + 1) * n[0] + x];
            let mut poly: Vec<u32> = vec![];
            let mut edge = vec![];
            for q in 0..4 {
                let (a, b) = (c[q], c[(q + 1) % 4]);
                if val[a] > 0.0 {
                    poly.push(corner(&mut g, a, a));
                }
                if (val[a] > 0.0) != (val[b] > 0.0) {
                    let v = corner(&mut g, a, b);
                    poly.push(v);
                    edge.push(v);
                }
            }
            for q in 2..poly.len() {
                g.tri(poly[0], poly[q - 1], poly[q], skin);
            }
            if edge.len() == 2 {
                let f = |i: u32| [g.v[i as usize].p.0, g.v[i as usize].p.1];
                rimline.push((f(edge[0]), f(edge[1])));
            }
        }
    }
    if clear {
        for v in &mut g.v {
            v.k = sat(v.uv[1]);
        }
    } else {
        for v in &mut g.v {
            v.k = 1.0;
        }
    }
    let lift = |p: P| V(p[0], p[1], z(p));
    let dark = V::all(1.0);
    for (i, (l, w, t)) in lines.iter().enumerate() {
        if clear || i == 0 || *w > 0.25 * k {
            let l: Vec<P> = l.iter().copied().take_while(|p| ok(*p) > -0.02 || p[0].hypot(p[1]) < 0.3 * hi[1]).collect();
            if l.len() < 2 {
                continue;
            }
            let p: Vec<V> = l.iter().map(|p| lift(*p)).collect();
            g.tube(&p, &|u| 0.5 * lerp(*w, *t, u.powf(0.7)) * smooth(1.02, 0.90, u).max(0.12), 8, dark, horn);
        }
    }
    let w = j.get("net").n("w", 0.03) * k;
    for (a, b) in &thin {
        if ok(*a) < 0.0 && ok(*b) < 0.0 {
            continue;
        }
        let m = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
        g.tube(&[lift(*a), lift(m), lift(*b)], &|u| 0.5 * w * (1.0 + 0.5 * (2.0 * u - 1.0).powi(4)), 5, dark, horn);
    }
    if clear {
        let w = j.n("rimw", 0.05) * k;
        for (a, b) in &rimline {
            g.rod.push(Rod {
                a: lift(*a),
                ra: w * 0.5,
                b: lift(*b),
                rb: w * 0.5,
                ca: V(0.05, 0.03, 0.02),
                cb: V(0.05, 0.03, 0.02),
                m: horn,
            });
        }
    }
    for s in j.l("stigma") {
        let l: Vec<P> = pts(s.l("p")).iter().map(|p| [p[0] * k, p[1] * k]).collect();
        let b = g.v.len() as u32;
        let c = c4(&s.ns("c"));
        let col = V(c.0, c.1, c.2);
        for sgn in [1.0f32, -1.0] {
            let b0 = g.v.len() as u32;
            for p in &l {
                let i = g.vert(lift(*p) + Z * (0.03 * k * sgn), [0.5, 0.5, p[0], p[1]], col, 0.0);
                g.v[i as usize].n = Z * sgn;
            }
            for q in 2..l.len() as u32 {
                g.tri(b0, b0 + q - 1, b0 + q, horn);
            }
        }
        let _ = b;
    }
    let paint = if j.has("paint") {
        let q = j.get("paint");
        let marks = q
            .l("marks")
            .iter()
            .map(|m| {
                let sc = |v: Vec<P>| -> Vec<P> { v.iter().map(|p| [p[0] * k, p[1] * k]).collect() };
                let s = m.ns("size");
                let g = |i: usize, d: f32| s.get(i).copied().unwrap_or(d) * k;
                let p = sc(if let Some(J::L(_)) = m.l("p").first() {
                    pts(m.l("p"))
                } else {
                    vec![[m.ns("p").first().copied().unwrap_or(0.0), m.ns("p").get(1).copied().unwrap_or(0.0)]]
                });
                let shape = match m.s("shape") {
                    "" | "all" => Shape::All,
                    "spot" => {
                        Shape::Spot(p[0], [g(0, 1.0), g(1, s.first().copied().unwrap_or(1.0))], m.n("turn", 0.0).to_radians())
                    }
                    "rim" => {
                        Shape::Rim(if s.len() > 1 { g(0, 0.0) } else { 0.0 }, if s.len() > 1 { g(1, 1.0) } else { g(0, 1.0) })
                    }
                    "line" => Shape::Line(smooth_line(&p, false, 5), g(0, 0.5), g(1, s.first().copied().unwrap_or(0.5))),
                    "veins" => Shape::Veins(g(0, 0.1)),
                    "waves" => Shape::Waves(g(0, 1.0)),
                    "root" => Shape::Root(g(0, 3.0)),
                    "dots" => Shape::Dots(p, g(0, 0.4)),
                    "patch" => Shape::Patch(smooth_line(&p, true, 5)),
                    _ => unreachable!("the embedded wing marks use the shapes above"),
                };
                let bx = {
                    let pad = 0.8 + 3.0 * m.n("soft", 0.25) * k;
                    let of = |l: &[P], r: f32| {
                        let (a, b) = boxed(l);
                        [a[0] - r - pad, b[0] + r + pad, a[1] - r - pad, b[1] + r + pad]
                    };
                    match &shape {
                        Shape::Spot(o, r, _) => of(&[*o], r[0].max(r[1])),
                        Shape::Line(l, a, b) => of(l, a.max(*b)),
                        Shape::Dots(l, r) => of(l, *r),
                        Shape::Patch(l) => of(l, 0.0),
                        Shape::Root(r) => of(&[[0.0, 0.0]], *r),
                        _ => [-1e9, 1e9, -1e9, 1e9],
                    }
                };
                Mark {
                    bx,
                    shape,
                    c: c4(&m.ns("c")),
                    soft: m.n("soft", 0.25) * k,
                    much: m.n("much", 1.0),
                    rag: m.n("rag", 1.0),
                    side: match m.s("side") {
                        "up" => 1,
                        "under" => -1,
                        _ => 0,
                    },
                    film: m.n("film", 0.0),
                    blot: m.n("blot", 0.0),
                }
            })
            .collect();
        Some(Paint {
            marks,
            rim,
            vein,
            rows: q.n("rows", 0.085),
            wide: q.n("wide", 0.055),
            long: q.n("long", 0.15),
            thru: c4(&q.ns("thru")),
            worn: worn * q.n("rub", 1.0),
            root: [0.0, -1.5 * k],
            gloss: q.n("gloss", 0.5),
            seed: seed as f32 % 97.0,
            ragged: q.n("ragged", 1.0),
            fray: q.n("fray", 1.3),
        })
    } else {
        None
    };
    Wing { geo: g, fringe: rimline, paint }
}
