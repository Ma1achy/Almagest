fn housed(s: &mut Scene, r: &Rec, at: V, q: &Pose, see: f64, wall: K) {
    let p = plan(r);
    let m = grow(r, &p, q, &Site { see, sun: Z, t: 0.0, ground: &flat });
    s.place(m, T::at(at));
    let g = eyes(r, see);
    let turnat = match p.form {
        Form::DomeLens => p.house * 0.62 + p.f * 0.06,
        Form::DomeMirror => p.house * 0.56,
        _ => p.d * 0.62 + 0.5,
    };
    let w = match p.form {
        Form::DomeLens => p.d + 1.1,
        Form::DomeMirror => p.d * 0.74,
        _ => p.d * 0.60,
    };
    let mut m = Mesh::new();
    dome(&mut m, &g, &T::new(M::rot(Z, PI * 0.5 - q.az), Z * turnat), p.house, w, q.open, wall, K::HULL, p.d > 3.0);
    drum(&mut m, &g, &T::ONE, p.house, turnat - 0.05 * p.house, wall);
    m.turned(&T::at(Z * 0.05), &[(p.house, 0.0), (0.0, 0.0)], 64, 0.0, TAU, 0.2, K::CONC);
    s.place(m, T::at(at));
    s.lamps.push(Lamp { p: at + v(p.house * 0.75, 0.0, turnat * 0.7), r: 0.15, flow: 0.010, kelvin: 1900.0, dir: Z, cone: -1.0 });
    s.lamps.push(Lamp {
        p: at + v(-p.house * 0.6, p.house * 0.4, turnat * 0.7),
        r: 0.15,
        flow: 0.010,
        kelvin: 1900.0,
        dir: Z,
        cone: -1.0,
    })
}
fn meadow(
    s: &mut Scene,
    eye: V,
    look: f64,
    wide: f64,
    reach: f64,
    n: usize,
    high: f64,
    f: &dyn Fn(f64, f64) -> f64,
    bare: &dyn Fn(f64, f64) -> bool,
) {
    let kinds: Vec<usize> = (0..5u64)
        .map(|k| {
            let mut r = R::new(k, 71);
            let mut m = Mesh::new();
            for _ in 0..46 {
                let a = r.r(0., TAU);
                let c = polar(0.20 * r.u().sqrt(), r.r(0., TAU), -0.02);
                let h = high * r.r(0.45, 1.15);
                let bend = polar(h * r.r(0.15, 0.65), a, 0.);
                let sd = polar(1.0, a + PI * 0.5, 0.) * (0.0022 + 0.003 * r.u());
                let k = if r.u() < 0.25 { K::DEAL } else { K::LEAF };
                let e = |u: f64| c + bend * (u * u) + Z * (h * u * (1.0 - 0.25 * u));
                for j in 0..3 {
                    let (u, w) = (j as f64 / 3.0, (j + 1) as f64 / 3.0);
                    let (a0, a1) = (1.0 - u * 0.75, 1.0 - w * 0.75);
                    if j == 2 {
                        m.tri(e(u) - sd * a0, e(u) + sd * a0, e(w), None, k)
                    } else {
                        m.quad(e(u) - sd * a0, e(u) + sd * a0, e(w) + sd * a1, e(w) - sd * a1, k)
                    }
                }
            }
            s.mesh(m)
        })
        .collect();
    let mut r = R::new(5, 72);
    for i in 0..n {
        let a = look + wide * (r.u() - 0.5);
        let d = 1.2 * (reach / 1.2f64).powf(r.u().powf(0.75));
        let (x, y) = (eye.0 + d * a.cos(), eye.1 + d * a.sin());
        if bare(x, y) {
            continue;
        }
        let k = (0.7 + 0.7 * r.u())
            * (1.0 + (d / 60.0).min(1.6))
            * (0.75 + 0.5 * step(-0.3, 0.4, noise(v(x * 0.15, y * 0.15, 0.5), 3)));
        s.put(kinds[r.i(5)], T::new(M::rot(Z, r.r(0., TAU)).scale(k), v(x, y, f(x, y))), i as u64)
    }
}
fn ridges(x: f64, y: f64, big: f64, s: u32, oct: u32, foot: f64) -> f64 {
    let (mut a, mut f, mut h, mut w) = (0.5, 1.0 / big, 0.0, 1.0);
    let q = v(x, y, 0.);
    for o in 0..oct {
        let k = 1.0 - step(0.25, 0.6, foot * f);
        if k <= 0.0 {
            break;
        }
        let warp = noise(q * (f * 0.5) + V::all(7.7), s + 40 + o);
        let n = 1.0 - (noise(q * f + v(warp * 0.4, -warp * 0.3, o as f64 * 3.1), s + o)).abs() * 1.7;
        let n = n * n * w;
        h += a * n * k;
        w = clamp(n * 1.6, 0.0, 1.0);
        a *= 0.5;
        f *= 2.03
    }
    h
}
