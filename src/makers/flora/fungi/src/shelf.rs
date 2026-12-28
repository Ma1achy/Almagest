pub fn tiers(
    sc: &mut Scene,
    rec: &Rec,
    m: Mats,
    g: &mut Rng,
    at: impl Fn(f32, f32) -> (V, V),
    see: f32,
    span: f32,
    z0: f32,
    z1: f32,
    n: usize,
    fine: f32,
) -> Vec<(u32, M)> {
    let mut o: Vec<(f32, f32, f32)> = vec![];
    let mut out = vec![];
    let r0 = at(see, (z0 + z1) * 0.5).0;
    let rr = V(r0.0, r0.1, 0.0).len();
    let mut tries = 0;
    let rows: Vec<(f32, f32, f32)> = (0..((z1 - z0) / (rec.r * 0.42)) as usize)
        .map(|i| (z0 + (i as f32 + 0.5 + g.r(-0.3, 0.3)) * rec.r * 0.42, see + g.g() * span * 0.35, g.r(-0.25, 0.25)))
        .collect();
    while o.len() < n && tries < n * 60 {
        tries += 1;
        let (rz, rp, sl) = rows[(g.n() as usize) % rows.len()];
        let phi = rp + g.g() * span * 0.5;
        let z = rz + (phi - rp) * rr * sl + g.g() * 3.0;
        let edge = smooth(1.3, 0.2, ((phi - see) / span).abs());
        let s = (0.22 + 0.95 * edge * g.u()).max(0.22);
        if o.iter().any(|(p, y, t)| {
            let dx = ((p - phi) * rr).abs() / rec.r;
            let dz = (y - z).abs() / rec.r;
            dx < 0.55 * (s + t) && dz < 0.10 + 0.10 * (s + t) && !(dx > 0.30 * (s + t) && dz > 0.05)
        }) {
            continue;
        }
        o.push((phi, z, s))
    }
    let jobs: Vec<_> = o
        .iter()
        .enumerate()
        .map(|(i, (phi, z, s))| {
            let (p, out_) = at(*phi, *z);
            (
                One {
                    seed: g.n() >> 20 | i as u64,
                    age: g.r(0.45, 0.75),
                    size: *s,
                    fine,
                    out: (out_ + V(-out_.1, out_.0, 0.0) * (0.25 * g.g())).unit(),
                    ..One::default()
                },
                M::at(p - out_ * (3.0 + 0.16 * s * rec.r)),
            )
        })
        .collect();
    for (b, at) in par(jobs, |(one, at)| (build(rec, m, one).0, at)) {
        out.push((sc.once(b, at), at))
    }
    out
}
fn shelf(o: &Opt) -> View {
    let mut sc = Scene::default();
    let p = Pal::new(&mut sc, 0.6);
    let f = Floor {
        seed: 5,
        leaf: Leaf::Beech,
        moss: 0.45,
        leaves: 260.0,
        needles: 100.0,
        grass: 6.0,
        trees: 55,
        autumn: 0.45,
        white: false,
        near: 300.0,
        crumbs: 3000.0,
        ..Floor::default()
    };
    let r = 165.0;
    let sky = {
        let mut s = Sky::new(o.f("sunel", 33.0), o.f("sunaz", -122.0), 0.14, 0.0, 1.0);
        s.mist = o.f("mist", 0.9e-5);
        s
    };
    let mut bed = Bed::new(9.1, 700.0, 2.0, 1.0, f.hill, Box::new(|_, _| 0.0));
    let mut g = Rng::new(o.f("seed", 2.0) as u64, 4);
    let see = -PI * 0.5;
    let (t, at) = trunk(&p, &mut g, r, 1900.0, 0.55, see, 6.5, o.f("bare", 0.40), true);
    let base = M::at(V(0.0, 0.0, bed.soil(0.0, 0.0)));
    let zf = o.f("z", 520.0);
    let rec = earth::kind(o.s("kind", "turkey-tail"));
    let m = mats(&mut sc, &rec);
    let list = tiers(
        &mut sc,
        &rec,
        m,
        &mut g,
        &at,
        see + 0.12,
        o.f("span", 0.62),
        zf - o.f("low", 170.0),
        zf + o.f("high", 130.0),
        o.f("n", 95.0) as usize,
        o.f("fine", 0.2),
    );
    let mut gg = Rng::new(5, 5);
    for (k, a) in &list {
        let me = std::mem::take(&mut sc.mesh[*k as usize]);
        let a = a.then(&base);
        guests(&mut sc, &p, &me, &a, &mut gg, 14, 10, 0, 0.35);
        sc.mesh[*k as usize] = me
    }
    for i in &mut sc.inst {
        if list.iter().any(|l| l.0 == i.mesh) {
            i.m = i.m.then(&base);
            i.inv = i.m.inv()
        }
    }
    let sh: Vec<u32> = (0..30)
        .map(|i| {
            let l = moss(&mut g, i % 5 == 0, p.moss);
            sc.add(l)
        })
        .collect();
    for _ in 0..70_000 {
        let phi = see + g.r(-1.9, 1.9);
        let z = g.r(-10.0, 1100.0);
        let w = smooth(
            0.10,
            0.28,
            fbm(V(phi.cos() * r, phi.sin() * r, z * 0.7) * 0.011 + V::all(3.0), 4) + 0.55 * (-z / 160.0).exp() - 0.10
                + 0.16 * (phi - see).signum() * smooth(0.3, 1.2, (phi - see).abs()),
        );
        if g.u() > w {
            continue;
        }
        let (q, n) = at(phi, z);
        let up = (n + UP * 0.45 + V(g.g(), g.g(), g.g()) * 0.25).unit();
        sc.put(sh[(g.n() % 30) as usize], M::stand(base.p(q - n * 1.5), up, g.r(0.0, TAU), g.r(0.35, 0.75)), g.r(0.6, 1.5))
    }
    sc.once(t, base);
    let to = base.p(V(o.f("tx", 8.0), -r, zf + o.f("tz", -10.0)));
    let d = o.f("dist", 420.0);
    let el = o.f("up", 27.0).to_radians();
    let eye = to + V(o.f("ex", -60.0), -d * el.cos(), d * el.sin());
    let sharp = to + V(0.0, -o.f("front", 22.0), 0.0);
    floor(&mut sc, &p, &mut bed, &f, &[(0.0, 0.0, r + 25.0)], eye, V(0.0, 0.0, 0.0));
    wood(&mut sc, &p, &bed, &f, &sky, eye, to, o.f("gap", 420.0));
    View { sc, sky, cam: Cam { eye, to, lens_mm: o.f("lens", 60.0), stop: o.f("stop", 11.0), sharp, roll: 0.0 }, cloud: None }
}
