fn ear(
    pl: &Plan,
    c: &Coat,
    hm: &M,
    side: usize,
    turn: (f32, f32),
    mt: &Mats,
    g: &mut Geo,
    hair: &mut Vec<Hair>,
    wide: f32,
    cover: f32,
    r: &mut Dice,
) {
    let sg = if side == 0 { 1.0 } else { -1.0 };
    let L = pl.ear_len;
    let W = L * 0.34 * pl.b.ear_w;
    let (ax, face) = {
        let a = V(-0.30 - 0.55 * turn.0, 0.80 + 0.35 * turn.1, 0.62 - 0.95 * turn.1).unit();
        let y = -0.55 + 1.9 * turn.0;
        let f0 = V(y.cos(), y.sin().abs().max(0.35) * if y < 0.0 { 0.75 } else { 1.0 }, 0.0);
        let f = (f0 - a * f0.dot(a)).unit();
        (a, f)
    };
    let sx = ax.cross(face);
    let root = pl.ear_root;
    let sf = |s: f32, f: f32, out: f32| -> V {
        let leaf = ((s * 3.0 + 0.36).min(1.0) * (1.0 - ((s - 0.42).max(0.0) / 0.58).powf(2.1))).max(0.0).powf(0.80);
        let tri = ((s * 5.0 + 0.75).min(1.0) * (1.0 - s.powf(1.25))).max(0.0);
        let w = W * (leaf + (tri - leaf) * pl.b.ear_tri);
        let half = 2.35 + (0.95 - 2.35) * smooth(0.0, 0.62, s);
        let R = (w / half).max(0.0004);
        let a = f * half;
        let bend = 0.16 * L * s * s;
        let p = ax * (L * s) + sx * ((R + out) * a.sin())
            - face * ((R + out) * (a.cos() - half.cos() * 0.35) - R * 0.6)
            - face * (bend * 0.35);
        V(p.0 / pl.head + root.0, (p.1 / pl.head + root.1) * sg, p.2 / pl.head + root.2)
    };
    let (ns, nf) = (46, 26);
    let pos = |s: f32, f: f32, o: f32| {
        let q = sf(s, f, o);
        hm.pt(pl.head_at(q.0, q.1, q.2))
    };
    let e = 0.004;
    let nrm = |s: f32, f: f32, o: f32| {
        let a = pos((s + e).min(1.0), f, o) - pos((s - e).max(0.0), f, o);
        let b = pos(s, f + e, o) - pos(s, f - e, o);
        let n = b.cross(a).unit();
        let c = pos(s, f, 0.004) - pos(s, f, 0.0);
        if n.dot(c) < 0.0 {
            -n
        } else {
            n
        }
    };
    let oc = mp(Pig { eu: c.face.eu * 1.25, ph: c.face.ph * 0.8 }, Pig { eu: 7.0, ph: 1.0 }, c.ears);
    for inner in 0..2 {
        let o = if inner == 1 { -0.0030 * (1.0 - 0.0) } else { 0.0 };
        let base = g.p.len() as u32;
        for i in 0..=ns {
            let s = i as f32 / ns as f32;
            for j in 0..=nf {
                let f = j as f32 / nf as f32 * 2.0 - 1.0;
                let n = nrm(s.min(0.995), f, o);
                let col = if inner == 1 {
                    V(0.30, 0.19, 0.145)
                        * (0.22 + 0.78 * smooth(0.05, 0.42, s))
                        * (1.0 - 0.35 * smooth(0.6, 0.0, f.abs()) * smooth(0.7, 0.2, s))
                } else {
                    tint(oc) * 0.8
                };
                g.vert(pos(s, f, o), if inner == 1 { -n } else { n }, [0.0; 2], col);
            }
        }
        for i in 0..ns as u32 {
            for j in 0..nf as u32 {
                let w = nf as u32 + 1;
                let k = base + i * w + j;
                g.tri(k, k + 1, k + w + 1, mt.ear);
                g.tri(k, k + w + 1, k + w, mt.ear);
            }
        }
    }
    let area = L * W * 1.7;
    let len = c.length * 0.34;
    let n1 = (cover * 1.1 * area / (len * wide)) as usize;
    let along = |s: f32, f: f32| (pos((s + 0.02).min(1.0), f, 0.0) - pos((s - 0.02).max(0.0), f, 0.0)).unit();
    for _ in 0..n1 {
        let (s, f) = (r.u().powf(0.9) * 0.99, r.u() * 2.0 - 1.0);
        let n = nrm(s, f, 0.0);
        let edge = smooth(0.84, 1.0, f.abs().max(s) + 0.05 * noise(V(s * 20.0, f * 3.0, c.seed)));
        let pg = mp(oc, Pig { eu: 2.2, ph: 0.9 }, 0.45 * edge);
        let k = 0.75 + 0.5 * r.u();
        hair.push(Hair {
            p: strand(
                pos(s, f, 0.0),
                (along(s, f) + n.cross(along(s, f)) * (0.25 * (r.u() - 0.5))).unit(),
                n,
                len * (0.7 + 0.6 * r.u()),
                0.22,
                V::all(0.0),
            ),
            r: wide * 0.5,
            a: code(tint(Pig { eu: pg.eu * 0.6, ph: pg.ph * 0.6 })),
            b: code(tint(Pig { eu: pg.eu * k, ph: pg.ph * k })),
        });
    }
    let n2 = (cover * 0.80 * area / (c.length * 0.8 * wide)) as usize;
    for _ in 0..n2 {
        let s = 0.02 + 0.9 * r.u().powf(1.5);
        let e = if r.u() < 0.72 { 1.0 - 0.45 * r.u() * r.u() } else { 0.7 * r.u() };
        let f = if r.u() < 0.5 { e } else { -e };
        let n = -nrm(s, f, 0.0);
        let a = along(s, f);
        let across = (pos(s, 0.0, 0.0) - pos(s, f, 0.0)).unit();
        let d = (a * 0.75 + across * (0.75 * e)).unit();
        let k = 0.5 + 0.5 * noise(V(f * 6.0, s * 14.0, c.seed));
        let lg = c.length * (0.30 + 1.0 * r.u() * k) * (1.25 - 0.75 * s);
        let d = (d + n.cross(d) * (0.5 * noise(V(f * 9.0, s * 22.0, c.seed + 5.0)) + 0.5 * (r.u() - 0.5))).unit();
        let pg = mp(c.patch, c.under, r.u());
        hair.push(Hair {
            p: strand(pos(s, f, -0.0030), d, n, lg, 0.30 + 0.25 * r.u(), V::all(0.0)),
            r: wide * 0.45,
            a: code(tint(pg)),
            b: code(tint(pg)),
        });
    }
}
fn _u() {
    let _ = (dot3, hang, turn_y, turn_z);
}
