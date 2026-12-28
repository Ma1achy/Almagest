pub fn grow(s: &mut Scene, rec: &J, pose: &Pose) -> Body {
    let mut mk = Maker { hides: HashMap::new(), rec, pose, body: Body::default() };
    let mut made: HashMap<String, Vec<Limb>> = HashMap::new();
    let mut g = Geo::default();
    let size = rec.n("size", 1.0);
    let place = pose.place.by(&M::size(size));
    let ps = size * pose.place.dir(X).len();
    let mut sd = 0u64;
    for a in rec.l("axes") {
        let id = a.s("id");
        let on = a.s("on");
        let n = a.get("row").n("n", 1.0) as usize;
        let pair = a.is("pair");
        let mut mine = vec![];
        let empty = vec![];
        let parents: &Vec<Limb> = if on.is_empty() { &empty } else { made.get(on).expect("embedded axes follow their parents") };
        let np = if on.is_empty() { 1 } else { parents.len() };
        for pi in 0..np {
            let par = if on.is_empty() { None } else { Some(&parents[pi]) };
            for i in 0..n {
                let sides: Vec<f32> =
                    if pair && par.map_or(true, |p| p.side == 0.0) { vec![1.0, -1.0] } else { vec![par.map_or(0.0, |p| p.side)] };
                for sd_ in sides {
                    sd += 1;
                    let side = sd_;
                    let mir = if side < 0.0 { -1.0 } else { 1.0 };
                    let mut r = Rng::new(pose.seed.wrapping_mul(977).wrapping_add(sd), 5);
                    let t = if n > 1 { i as f32 / (n - 1) as f32 } else { 0.0 };
                    let row = a.get("row");
                    let rl = |k: &str, d: f32| {
                        let l = row.ns(k);
                        if l.is_empty() {
                            d
                        } else {
                            list(&l, t)
                        }
                    };
                    let at = if n > 1 { lerp(a.n("at", 0.0), row.n("to", 1.0), t) } else { a.n("at", 0.0) };
                    let out = {
                        let o = a.ns("out");
                        [*o.first().unwrap_or(&0.0), *o.get(1).unwrap_or(&0.0)]
                    };
                    let key = format!(
                        "{}{}{}",
                        if n > 1 { format!("{id}.{i}") } else { id.into() },
                        if np > 1 && !pair {
                            format!("<{}", par.expect("multiple parent copies require an attachment").key)
                        } else {
                            String::new()
                        },
                        if pair && side != 0.0 {
                            if side > 0.0 {
                                "+"
                            } else {
                                "-"
                            }
                        } else {
                            ""
                        }
                    );
                    let (o, m0) = match par {
                        None => {
                            let q = a.ns("root");
                            (if q.len() == 3 { V(q[0], q[1], q[2]) } else { O }, M::ONE)
                        }
                        Some(p) => {
                            let ln = Line::new(p.line.clone(), p.up);
                            let (o, sv, up) = ln.at(at);
                            let sv = if sv.1.abs() > 0.2 && sv.1 < 0.0 && p.side == 0.0 { -sv } else { sv };
                            let _ = up;
                            (
                                o + sv * (out[0] * mir * list(&p.w, at))
                                    + ln.at(at).2 * (out[1] * if out[1] > 0.0 { list(&p.d, at) } else { list(&p.b, at) }),
                                p.m,
                            )
                        }
                    };
                    let o = {
                        let q = a.ns("off");
                        if q.len() == 3 {
                            o + m0.dir(V(q[0], q[1] * mir, q[2]))
                        } else {
                            o
                        }
                    };
                    let mut tw = [0.0; 3];
                    for k in [id.to_string(), key.clone()] {
                        if let Some(q) = pose.turn.get(&k) {
                            for z in 0..3 {
                                tw[z] += q[z];
                            }
                        }
                    }
                    let t0 = a.ns("turn");
                    if t0.len() == 3 {
                        for z in 0..3 {
                            tw[z] += t0[z];
                        }
                    }
                    let m = m0
                        .by(&M::turn(Z, tw[1].to_radians() * mir))
                        .by(&M::turn(Y, -tw[0].to_radians()))
                        .by(&M::turn(X, tw[2].to_radians() * mir));
                    let o = {
                        let h = a.ns("hinge");
                        if h.len() == 3 {
                            let b = o - m0.dir({
                                let q = a.ns("off");
                                if q.len() == 3 {
                                    V(q[0], q[1] * mir, q[2])
                                } else {
                                    O
                                }
                            });
                            let hp = b + m0.dir(V(h[0], h[1] * mir, h[2]));
                            hp + m.dir(m0.inv().dir(o - hp))
                        } else {
                            o
                        }
                    };
                    let (kl, kw, dp, dy) = (rl("L", 1.0), rl("w", 1.0), rl("pitch", 0.0), rl("yaw", 0.0));
                    let pieces: Vec<[f32; 3]> = a
                        .l("pieces")
                        .iter()
                        .map(|p| {
                            let p = p.nums();
                            [p[0] * kl, p[1] + dp, *p.get(2).unwrap_or(&0.0) + dy]
                        })
                        .collect();
                    let mut p = o;
                    let mut pts = vec![o];
                    for (k, q) in pieces.iter().enumerate() {
                        let wob = a.n("loose", 0.0);
                        let kk = k as f32 + 1.0;
                        let d = m.dir(deg(
                            q[1] + wob * r.g() * (kk / pieces.len() as f32),
                            (q[2] + wob * r.g() * (kk / pieces.len() as f32)) * mir,
                        ));
                        p += d * q[0];
                        pts.push(p);
                    }
                    let mut up = m.dir(if a.has("up") {
                        let u = a.ns("up");
                        V(u[0], u[1] * mir, u[2])
                    } else {
                        Z
                    });
                    let bears = a.s("does") == "bear";
                    let mut pole = up;
                    if bears && pieces.len() >= 3 {
                        let np = pieces.len();
                        let foot0 = pts[np];
                        let world = |v: V| place.pt(v);
                        let inv = place.inv();
                        let aim: Option<(V, V)> = pose
                            .feet
                            .get(&key)
                            .copied()
                            .or_else(|| {
                                pose.ground.and_then(|f| {
                                    let down = place.dir(m.dir(-Z)).unit();
                                    let start = world(foot0) - down * (6.0 * ps * a.n("probe", 1.0));
                                    let reach = (pieces[np - 3][0] + pieces[np - 2][0] + pieces[np - 1][0]) * 0.95 * ps;
                                    let hip = world(pts[np - 3]);
                                    let can = move |h: &(V, V)| (h.0 - hip).len() < reach;
                                    f(start, down).filter(|h| can(h)).or_else(|| {
                                        let c = world(pts[1]);
                                        let mut best: Option<(V, V)> = None;
                                        let want = world(foot0);
                                        for k in 0..500 {
                                            let z = 1.0 - 2.0 * (k as f32 + 0.5) / 500.0;
                                            let q = (1.0 - z * z).sqrt();
                                            let t = k as f32 * 2.3999632;
                                            if let Some(h) = f(c, V(q * t.cos(), q * t.sin(), z)) {
                                                if best.map_or(true, |b| (h.0 - want).len() < (b.0 - want).len()) {
                                                    best = Some(h);
                                                }
                                            }
                                        }
                                        best
                                    })
                                })
                            })
                            .map(|(p, n)| (inv.pt(p), inv.dir(n).unit()));
                        if let Some((f, nn)) = aim {
                            let f = f + nn * (0.9 * list(&a.l("parts").last().map(|q| q.ns("w")).unwrap_or(vec![0.0]), 0.5));
                            let lt = pieces[np - 1][0];
                            let (lf, lb) = (pieces[np - 3][0], pieces[np - 2][0]);
                            let root = pts[np - 3];
                            let away = (f - root).off(nn);
                            let away = if away.len() > 1e-3 { away.unit() } else { m.dir(Y) * mir };
                            let rest = (pts[np] - pts[np - 1]).unit();
                            let lay = a.n("sole", 14.0).to_radians();
                            let along = (rest.off(nn).unit() * 0.6 + away * 0.5).unit();
                            let back = (along * lay.cos() - nn * lay.sin()).unit();
                            let mut ankle = f - back * lt;
                            if let Some(g) = pose.ground {
                                let up = place.dir(nn).unit();
                                let a0 = world(ankle) + up * (0.8 * lt * ps);
                                if let Some((h, _)) = g(a0, -up) {
                                    let over = (world(ankle) - h).dot(up);
                                    let need = 0.10 * lt * ps;
                                    if over < need && over > -0.8 * lt * ps {
                                        ankle += nn * ((need - over) / ps);
                                    }
                                }
                            }
                            pole = {
                                let r0 = pts[np - 2] - (pts[np - 3] + pts[np - 1]) * 0.5;
                                if r0.len() > 0.05 {
                                    r0.unit() * 0.8 + nn * 0.2
                                } else {
                                    nn
                                }
                            };
                            let (kn, an, short) = knee(root, ankle, lf, lb, pole);
                            mk.body.short = mk.body.short.max(short);
                            pts[np - 2] = kn;
                            pts[np - 1] = an;
                            let d = (f - an).unit();
                            pts[np] = an + d * lt;
                            up = nn;
                            let _ = up;
                        }
                    }
                    mk.body.joints.insert(key.clone(), pts.iter().map(|p| place.pt(*p)).collect());
                    let soft = a.n("soft", 0.0);
                    let mut whole = if soft > 0.0 { curve(&pts, 10) } else { pts.clone() };
                    if a.has("coil") {
                        let c = a.ns("coil");
                        let (r0, turns, dir) = (c[0], c[1], c.get(2).copied().unwrap_or(1.0));
                        let x = m.dir(deg(pieces[0][1], pieces[0][2] * mir));
                        let y = m.dir(Y);
                        let zz = x.cross(y).unit() * dir;
                        whole = (0..=70)
                            .map(|k| {
                                let t = k as f32 / 70.0;
                                let rr = r0 * (1.0 - 0.78 * t);
                                let an = t * turns * 6.2831853;
                                o + zz * r0 + (x * an.sin() - zz * an.cos()) * rr
                            })
                            .collect();
                    }
                    let up0 = m.dir(if a.has("up") {
                        let u = a.ns("up");
                        V(u[0], u[1] * mir, u[2])
                    } else {
                        Z
                    });
                    let skin = if a.is("hidden") { 0 } else { mk.hide(s, a.s("hide")) };
                    if a.has("spiral") {
                        let q = a.get("spiral");
                        let (turns, w, drop, r0, far, flat) = (
                            q.n("turns", 5.0),
                            q.n("W", 1.9),
                            q.n("drop", 0.9),
                            q.n("r", 7.0),
                            q.n("far", 0.8),
                            q.n("flat", 1.05),
                        );
                        let ax = m.dir(deg(pieces[0][1], pieces[0][2]));
                        let (e1, e2) = {
                            let f = m.dir(X);
                            let x = f.off(ax).unit();
                            (x, ax.cross(x))
                        };
                        let lip = q.n("lip", 0.6);
                        let c = |i: usize| {
                            let l = q.l("c");
                            let v = l[i.min(l.len() - 1)].nums();
                            V(v[0], v[1], v[2])
                        };
                        let bands = q.l("bands");
                        let seed = pose.seed as f32;
                        let len = r0 * 6.28 * turns * 0.5;
                        g.sheet((turns * 150.0) as usize, 110, true, skin, &|u, v| {
                            let t = (1.0 - u) * turns;
                            let k = w.powf(-t);
                            let phi = -t * 6.2831853 + q.n("open", 0.0).to_radians();
                            let an = v * 6.2831853;
                            let end = 1.0 + 0.05 * lip * smooth(0.985, 1.0, u);
                            let rr = r0 * k * end;
                            let (dx, dz) = (an.cos() * rr, an.sin() * rr * flat);
                            let rad = e1 * phi.cos() + e2 * phi.sin();
                            let wob =
                                1.0 + 0.010 * noise(V(u * 90.0, 0.0, seed)) + 0.012 * noise(V(u * 30.0, an.cos(), an.sin()));
                            let p = o + rad * ((far * r0 * k + dx) * wob) - ax * (drop * r0 * 2.0 * (k - 1.0) - dz);
                            let turnv = v;
                            let mut col = mix(
                                c(0),
                                c(1),
                                smooth(
                                    -0.3,
                                    0.4,
                                    noise(V(u * 60.0, turnv * 1.5, seed)) + 0.5 * noise(V(u * 200.0, turnv * 0.7, seed + 4.0)),
                                ),
                            );
                            for b in bands {
                                let b = b.nums();
                                let d = ((turnv - b[0] + 0.5).rem_euclid(1.0) - 0.5).abs();
                                let z = b[1] * (1.0 + 0.4 * noise(V(u * 40.0, b[0] * 9.0, seed)));
                                col = mix(
                                    col,
                                    V(b[2], b[3], b[4]),
                                    0.92 * smooth(z + 0.012, z - 0.012, d)
                                        * smooth(-1.3, -0.9, noise(V(u * 70.0, b[0] * 5.0, seed + 8.0))),
                                );
                            }
                            if u > 0.99 {
                                col = mix(col, c(2), smooth(0.988, 0.997, u));
                            }
                            Vert { p, n: O, uv: [u, v, u * len * k.max(0.02).sqrt(), an * rr], c: col, k: 0.0 }
                        });
                    } else if a.is("hidden") {
                    } else if a.has("parts") {
                        let parts = a.l("parts");
                        for (k, q) in parts.iter().enumerate() {
                            let q = &J::O(if let J::O(o) = q {
                                let mut o = o.clone();
                                for f in ["w", "d", "b"] {
                                    if let Some(v) = o.get(f) {
                                        let v: Vec<J> = v.nums().iter().map(|x| J::N(x * kw)).collect();
                                        o.insert(f.into(), J::L(v));
                                    }
                                }
                                o
                            } else {
                                unreachable!("the embedded limb sections are objects")
                            });
                            let sk = if q.has("hide") {
                                let h = q.s("hide").to_string();
                                mk.hide(s, &h)
                            } else {
                                skin
                            };
                            let (pa, pb) = (pts[k], pts[k + 1]);
                            let ax = (pb - pa).unit();
                            let upk = if bears {
                                let b = if k + 2 < pts.len() { pts[k + 2] - pb } else { pa - pts[k - 1] };
                                let _ = b;
                                pole
                            } else {
                                up0
                            };
                            let upk = if upk.off(ax).len() < 0.1 { basis(ax).0 } else { upk };
                            if k > 0 && self::soft_there(rec) {
                                let wj = list(&q.ns("w"), 0.06) * 1.02;
                                let sj = mk.hide(s, "soft");
                                g.ball(pa, V::all(wj * 0.8), 12, V::all(1.0), sj);
                            }
                            if q.has("split") {
                                let sp = q.get("split");
                                let n = sp.n("n", 5.0) as usize;
                                let ls = sp.ns("L");
                                let ls: Vec<f32> = (0..n).map(|i| list(&ls, i as f32 / (n - 1).max(1) as f32)).collect();
                                let tot: f32 = ls.iter().sum();
                                let bow = sp.n("bow", 0.06) * (pb - pa).len();
                                let full = |t: f32| {
                                    pa + (pb - pa) * t + (if bears { up } else { upk }).off(ax) * (bow * (4.0 * t * (1.0 - t)))
                                };
                                let line: Vec<V> = if a.n("soft", 0.0) > 0.0 && parts.len() == 1 {
                                    whole.clone()
                                } else {
                                    (0..=24).map(|i| full(i as f32 / 24.0)).collect()
                                };
                                let ln = Line::new(line, upk);
                                let mut c = 0.0;
                                let w = q.ns("w");
                                let fl = sp.n("flare", 0.35);
                                for i in 0..n {
                                    let (a0, a1) = (c / tot, (c + ls[i]) / tot);
                                    c += ls[i];
                                    let gap = sp.n("gap", 0.06) * (a1 - a0);
                                    let sub: Vec<V> = (0..5).map(|k| ln.at(a0 + (a1 - a0 - gap) * k as f32 / 4.0).0).collect();
                                    let sl = Line::new(sub, ln.at(a0).2);
                                    let ww = list(&w, (i as f32 + 0.5) / n as f32);
                                    let mut lo = Loft::read(q, sk);
                                    lo.relief.clear();
                                    lo.seed = i as f32;
                                    lo.w = vec![ww * (1.0 - fl), ww * (1.0 - 0.4 * fl), ww * (1.0 + 0.2 * fl), ww];
                                    let dd = q.n("flat", 1.0);
                                    lo.d = lo.w.iter().map(|x| x * dd).collect();
                                    lo.b = lo.d.clone();
                                    lo.cap = [0.10, 0.07];
                                    let from = g.f.len();
                                    lo.make(&mut g, &sl, pose.error_mm);
                                    if q.has("tint") {
                                        let base = Loft::read(q, sk);
                                        for f in from..g.f.len() {
                                            for z in g.f[f] {
                                                let v = &mut g.v[z as usize];
                                                let u = a0 + (a1 - a0) * v.uv[0];
                                                v.c = base.colour(&ln, u, (v.uv[1] - 0.5) * 360.0);
                                            }
                                        }
                                    }
                                    mk.fur(s, &mut g, &sl, q.l("fur"), from, &mut r);
                                    mk.spines(s, &mut g, &sl, &lo, q.l("spines"), &mut r);
                                }
                            } else {
                                let ln = if parts.len() == 1 && (soft > 0.0 || a.has("coil")) {
                                    Line::new(whole.clone(), upk)
                                } else {
                                    let bow = q.n("bow", 0.0) * (pb - pa).len();
                                    let b = upk.off(ax).unit();
                                    Line::new(
                                        (0..=12)
                                            .map(|i| {
                                                let t = i as f32 / 12.0;
                                                pa + (pb - pa) * t + b * (bow * 4.0 * t * (1.0 - t))
                                            })
                                            .collect(),
                                        upk,
                                    )
                                };
                                mk.shell(s, &mut g, q, &ln, sk, &mut r, k as f32 + sd as f32 * 0.37);
                            }
                            if q.has("claw") {
                                let c = q.get("claw");
                                let (cl, cr, sp) = (c.n("L", 0.4), c.n("r", 0.05), c.n("spread", 0.5));
                                let ns = if bears { up } else { -up0 };
                                let sidev = ax.cross(ns).unit();
                                let sk = if c.has("hide") {
                                    let h = c.s("hide").to_string();
                                    mk.hide(s, &h)
                                } else {
                                    sk
                                };
                                for sg in [-1.0f32, 1.0] {
                                    let p: Vec<V> = (0..9)
                                        .map(|i| {
                                            let t = i as f32 / 8.0;
                                            pb - ax * (0.4 * cr)
                                                + ax * (cl * 0.8 * (t * 1.4).sin())
                                                + sidev * (sg * cl * sp * (t * 1.5).sin())
                                                + ns * (cl * (0.30 * (t * 3.0).sin() - 0.62 * t * t))
                                        })
                                        .collect();
                                    g.tube(&p, &|t| cr * (1.0 - 0.9 * t), 7, V::all(1.0), sk);
                                }
                            }
                        }
                    } else if !pieces.is_empty() {
                        let ln = Line::new(
                            if a.has("coil") || soft > 0.0 {
                                whole.clone()
                            } else {
                                let n = 24;
                                let mut v = vec![];
                                let tot = Line::new(pts.clone(), up0);
                                for i in 0..=n {
                                    v.push(tot.at(i as f32 / n as f32).0);
                                }
                                v
                            },
                            up0,
                        );
                        let q = &if side < 0.0 && a.has("arc") {
                            let ar = a.ns("arc");
                            if let J::O(o) = a {
                                let mut o = o.clone();
                                o.insert("arc".into(), J::L(vec![J::N(-ar[1]), J::N(-ar[0])]));
                                o.insert("mirror".into(), J::N(-1.0));
                                J::O(o)
                            } else {
                                a.clone()
                            }
                        } else {
                            a.clone()
                        };
                        mk.shell(s, &mut g, q, &ln, skin, &mut r, sd as f32 * 0.37);
                    }
                    let w: Vec<f32> = {
                        let w = a.ns("w");
                        if w.is_empty() {
                            vec![0.0]
                        } else {
                            w.iter().map(|x| x * kw).collect()
                        }
                    };
                    let d = {
                        let d = a.ns("d");
                        if d.is_empty() {
                            w.clone()
                        } else {
                            d
                        }
                    };
                    let b = {
                        let b = a.ns("b");
                        if b.is_empty() {
                            d.clone()
                        } else {
                            b
                        }
                    };
                    mine.push(Limb { key, line: whole, m, w, d, b, side, up: up0 });
                }
            }
        }
        made.insert(id.into(), mine);
    }
    for e in rec.l("eyes") {
        let par = &made[e.s("on")];
        let sk = {
            let h = e.s("hide").to_string();
            mk.hide(s, &h)
        };
        for p in par.iter() {
            let ln = Line::new(p.line.clone(), p.up);
            let (o, sv, up) = ln.at(e.n("at", 0.5));
            let sides: &[f32] = if e.is("pair") { &[1.0, -1.0] } else { &[1.0] };
            let ax = (ln.at(1.0).0 - ln.at(0.0).0).unit();
            for sg in sides {
                let sv = if sv.dot(p.m.dir(Y)) < 0.0 { -sv } else { sv };
                let q = e.ns("out");
                let c = o + ax * q[0] + sv * (q[1] * sg) + up * q[2];
                let r = e.ns("r");
                let face = e.ns("face");
                let f = (ax * face[0] + sv * (face[1] * sg) + up * face[2]).unit();
                let long = {
                    let l = e.ns("long");
                    let v = ax * l[0] + sv * (l[1] * sg) + up * l[2];
                    v.off(f).unit()
                };
                let wide = f.cross(long);
                let n = ((r[0] / pose.error_mm / 1.5) as usize).clamp(16, 90);
                let rm = (r[0] * r[1] * r[2]).powf(1.0 / 3.0);
                let pinch = e.n("pinch", 0.0);
                g.sheet(n, n * 3, true, sk, &|u, v| {
                    let (a, b) = (u * 2.05, v * 6.2831853);
                    let (sa, ca) = a.sin_cos();
                    let k = 1.0 - pinch * (-((b.cos() * sg.signum() - 1.0) * 3.0).powi(2)).exp() * sa * sa;
                    let p = c + long * (r[0] * sa * b.cos() * 1.0) + wide * (r[1] * sa * b.sin() * k) + f * (r[2] * ca);
                    Vert { p, n: O, uv: [u, v, a * rm * b.cos(), a * rm * b.sin()], c: V::all(1.0), k: 0.0 }
                });
                if e.has("fur") {
                    let from = g.f.len();
                    let _ = from;
                    let mut r2 = Rng::new(pose.seed, 99);
                    let per = e.get("fur").n("n", 400.0);
                    for _ in 0..per as usize {
                        let (a, b) = (r2.u().sqrt() * 1.4, r2.u() * 6.2831853);
                        let (sa, ca) = a.sin_cos();
                        let q = V(r[0] * sa * b.cos(), r[1] * sa * b.sin(), r[2] * ca);
                        let nn = long * (q.0 / r[0] / r[0]) + wide * (q.1 / r[1] / r[1]) + f * (q.2 / r[2] / r[2]);
                        let p = c + long * q.0 + wide * q.1 + f * q.2;
                        let h = mk.hide(s, "hair");
                        let l = e.get("fur").n("L", 0.1);
                        g.strand(&[p, p + nn.unit() * l], &|t| 0.004 * (1.0 - 0.7 * t), &|_| V(0.06, 0.045, 0.03), h);
                    }
                }
            }
        }
    }
    let mut world = Geo::default();
    world.add(&g, &place);
    mk.body.tris += world.f.len();
    mk.body.rods += world.rod.len();
    let id = s.model(world);
    mk.body.models.push((id, 0.0, 1.0));
    for w in rec.l("wings") {
        let id = w.s("id");
        for p in &made[w.s("on")] {
            let ln = Line::new(p.line.clone(), p.up);
            let at = w.n("at", 0.5);
            let (o, sv, up) = ln.at(at);
            let sv = if sv.dot(p.m.dir(Y)) < 0.0 { -sv } else { sv };
            let ax = up.cross(sv).unit() * -1.0;
            let ax = if ax.dot(p.m.dir(X)) < 0.0 { -ax } else { ax };
            let out = w.ns("out");
            for sg in [1.0f32, -1.0] {
                let hinge = o + sv * (out[0] * sg) + up * out[1];
                let pi = s.wings.len() as u32;
                let mut sk = if w.has("paint") {
                    let mut k = PLAIN;
                    k.pat = Pat::Wing(pi);
                    k.r1 = 0.5;
                    s.skin(k)
                } else {
                    let h = w.s("hide").to_string();
                    mk.hide(s, &h)
                };
                let _ = &mut sk;
                let horn = {
                    let h = if w.has("horn") { w.s("horn") } else { "shell" }.to_string();
                    mk.hide(s, &h)
                };
                let mut wg = wing::grow(w, sk, horn, pose.worn, pose.seed * 2 + (sg > 0.0) as u64 + id.len() as u64 * 7);
                if let Some(p) = wg.paint.take() {
                    s.wings.push(p);
                }
                let mut r = Rng::new(pose.seed, 13 + (sg > 0.0) as u64);
                if w.has("fringe") {
                    let f = w.get("fringe");
                    let l = f.n("L", 0.6);
                    let per = f.n("per", 40.0) / (pose.error_mm / 0.02).max(1.0);
                    let h = mk.hide(s, "hair");
                    let c = f.ns("c");
                    let c2 = f.ns("c2");
                    let c = V(c[0], c[1], c[2]);
                    let c2 = if c2.len() == 3 { V(c2[0], c2[1], c2[2]) } else { c };
                    for (a, b) in &wg.fringe {
                        let sl = (a[0] - b[0]).hypot(a[1] - b[1]);
                        if a[0] > f.n("front", 1e9) - 0.02 * a[1] {
                            continue;
                        }
                        let n = sl * per;
                        let n = n as usize + (r.u() < n.fract()) as usize;
                        for _ in 0..n {
                            let t = r.u();
                            let q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
                            let e = [b[0] - a[0], b[1] - a[1]];
                            let mut d = V(-e[1], e[0], 0.0).unit();
                            if d.0 * q[0] + d.1 * q[1] < 0.0 {
                                d = -d;
                            }
                            let d = (d + V(q[0], q[1], 0.0).unit() * 0.7 + V(r.g(), r.g(), r.g()) * 0.10).unit();
                            let z = {
                                let mut b = (1e9, 0.0);
                                for v in wg.geo.v.iter().step_by(23) {
                                    let k = (v.p.0 - q[0]).hypot(v.p.1 - q[1]);
                                    if k < b.0 {
                                        b = (k, v.p.2);
                                    }
                                }
                                b.1
                            };
                            let chk = noise(V(q[0] * f.n("check", 0.4), q[1] * f.n("check", 0.4), 2.0));
                            let cc = mix(c, c2, smooth(-0.05, 0.10, chk)) * (1.0 + 0.2 * r.g());
                            let p = V(q[0], q[1], z) - d * 0.05;
                            let ll = l * r.r(0.6, 1.1);
                            let rr = f.n("r", 0.012) * (pose.error_mm / 0.02).max(1.0);
                            wg.geo.strand(
                                &[p, p + d * (0.5 * ll), p + d * ll - Z * (0.06 * ll)],
                                &|t| rr * (1.0 - 0.55 * t * t),
                                &|_| cc,
                                h,
                            );
                        }
                    }
                }
                for f in w.l("fur") {
                    let h = mk.hide(s, "hair");
                    let rr = f.n("root", 8.0);
                    let l = f.n("L", 1.5);
                    let c = f.ns("c");
                    let c = V(c[0], c[1], c[2]);
                    let n = (f.n("n", 600.0) / (pose.error_mm / 0.02).max(1.0)) as usize;
                    let nv = wg.geo.v.len();
                    let mut k = 0;
                    let mut tries = 0;
                    while k < n && tries < n * 60 {
                        tries += 1;
                        let v = wg.geo.v[(r.u() * nv as f32) as usize % nv];
                        let d = v.p.0.hypot(v.p.1);
                        let hind = f.n("hind", 0.0);
                        let key = d + hind * v.p.1.max(0.0);
                        if key > rr * r.u().sqrt() * 1.05 || d < 0.2 {
                            continue;
                        }
                        k += 1;
                        let out = (V(v.p.0, v.p.1, 0.0).unit() + V(r.g(), r.g(), 0.0) * 0.16).unit();
                        let up = if f.is("under") { -1.0 } else { 1.0 };
                        let ll = l * r.r(0.6, 1.1);
                        let q = v.p + Z * (0.01 * up);
                        let cc = c * (1.0 + 0.2 * r.g());
                        wg.geo.strand(
                            &[
                                q,
                                q + out * (0.35 * ll) + Z * (0.13 * ll * up),
                                q + out * (0.7 * ll) + Z * (0.17 * ll * up),
                                q + out * ll + Z * (0.12 * ll * up),
                            ],
                            &|t| f.n("r", 0.008) * (1.0 - 0.8 * t),
                            &|_| cc,
                            h,
                        );
                    }
                }
                if sg < 0.0 {
                    for v in &mut wg.geo.v {
                        if v.k > 0.0 && w.has("paint") {
                            v.k = -v.k;
                        }
                    }
                }
                let poses = pose
                    .wings
                    .get(&format!("{id}{}", if sg > 0.0 { "+" } else { "-" }))
                    .or_else(|| pose.wings.get(id))
                    .cloned()
                    .unwrap_or_else(|| {
                        let r = w.ns("rest");
                        vec![if r.len() == 3 { WingPose { up: r[0], sweep: r[1], twist: r[2] } } else { WingPose::default() }]
                    });
                let np = poses.len();
                let frame = M::cols(ax, sv * sg, ax.cross(sv).unit(), hinge);
                let model = {
                    mk.body.tris += wg.geo.f.len();
                    mk.body.rods += wg.geo.rod.len();
                    let mut z = Geo::default();
                    std::mem::swap(&mut z, &mut wg.geo);
                    s.model(z)
                };
                for (k, q) in poses.iter().enumerate() {
                    let mm = place
                        .by(&frame)
                        .by(&M::turn(X, q.up.to_radians()))
                        .by(&M::turn(Z, -q.sweep.to_radians()))
                        .by(&M::turn(Y, q.twist.to_radians()));
                    s.inst.push(crate::trace::Inst {
                        model,
                        inv: mm.inv(),
                        to: mm,
                        a: k as f32 / np as f32,
                        b: (k + 1) as f32 / np as f32,
                        tint: V::all(1.0),
                    });
                }
            }
        }
    }
    let id = mk.body.models[0].0;
    s.put(id, M::ONE);
    mk.body
}
fn soft_there(r: &J) -> bool {
    r.get("hides").has("soft")
}
