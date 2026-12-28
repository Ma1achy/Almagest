fn sheet(o: &mut Geo, pt: &[V], cols: usize, mat: u32, tone: &dyn Fn(f32, f32) -> V) {
    let rows = pt.len() / cols;
    let base = o.p.len() as u32;
    for i in 0..rows {
        for j in 0..cols {
            let a = pt[(i + 1).min(rows - 1) * cols + j] - pt[i.max(1) * cols - cols + j];
            let e = pt[i * cols + (j + 1).min(cols - 1)] - pt[i * cols + j.max(1) - 1];
            o.vert(
                pt[i * cols + j],
                a.cross(e).unit(),
                [0.0; 2],
                tone(i as f32 / (rows - 1) as f32, j as f32 / (cols - 1) as f32),
            );
        }
    }
    let c = cols as u32;
    for i in 0..rows as u32 - 1 {
        for j in 0..c - 1 {
            let k = base + i * c + j;
            o.tri(k, k + 1, k + c + 1, mat);
            o.tri(k, k + c + 1, k + c, mat);
        }
    }
}
fn sail(pl: &Plan, b: &Body, w: &Beast, sk: V, mt: &Kit, o: &mut Geo) {
    let n = &w.n;
    let hi = n.get("sail", 0.0);
    if hi < 0.02 {
        return;
    }
    let (a, z) = (n.get("sail_from", 0.10), n.get("sail_to", -0.80));
    let l = w.b.length * 0.95;
    let lx = |x: f32| if x < -0.05 { -0.05 + (x + 0.05) * l } else { x };
    let tr = &pl.lofts[0].n;
    let sd = w.c.seed;
    let at = |x: f32, up: f32| -> V {
        let mut i = 0;
        while i + 2 < tr.len() && tr[i + 1].p.0 > x {
            i += 1;
        }
        let (p, q) = (&tr[i], &tr[i + 1]);
        let t = sat((x - p.p.0) / (q.p.0 - p.p.0));
        let top = |k: &Node| k.p.2 + k.s.up * 0.86;
        let r = V(x, 0.0, top(p) + (top(q) - top(p)) * t + up);
        let f = |k: &Node| mix(b.bones[k.b0 as usize].pt(r), b.bones[k.b1 as usize].pt(r), k.w1);
        mix(f(p), f(q), t)
    };
    let rays = 15.0;
    let (nu, nv) = (240usize, 28usize);
    let mut pt = vec![];
    for i in 0..=nu {
        let t = i as f32 / nu as f32;
        let ray = (t * rays).fract();
        let dip = 1.0 - 0.10 * (3.14159 * ray).sin();
        let f = (3.14159 * (0.03 + 0.94 * t)).sin().max(0.0).powf(0.75)
            * (1.18 - 0.36 * t)
            * dip
            * (1.0 + 0.05 * noise(V((t * rays).floor() * 1.7, sd, 2.0)));
        for j in 0..=nv {
            let v = j as f32 / nv as f32;
            let up = hi * f * v;
            let mut q = at(lx(a + (z - a) * t) - 0.16 * up, up);
            q.1 += up * (0.05 * noise(V(t * 5.0, v * 1.5, sd)) + 0.02 * (6.2831853 * t * rays).cos() * v);
            pt.push(q);
        }
    }
    let root = tint(w.c.back) * 0.8;
    let spot = n.get("mark", 0.4);
    sheet(o, &pt, nv + 1, mt.film, &|t, v| {
        let ray = ((t * rays).fract() - 0.5).abs() * 2.0;
        let blot = smooth(0.12, 0.30, noise(V(t * 11.0, v * 3.2, sd + 4.0)) + 0.4 * noise(V(t * 29.0, v * 8.0, sd)));
        let c = mix(root, sk, smooth(0.05, 0.55, v + 0.18 * noise(V(t * 9.0, v * 2.0, sd + 8.0))));
        c * (1.0 - 0.35 * smooth(0.80, 1.0, ray))
            * (1.0 - 0.65 * blot * spot * smooth(0.2, 0.5, v))
            * (1.0 - 0.35 * smooth(0.90, 1.0, v))
            * worn(t, v, sd)
    });
}
fn dewlap(pl: &Plan, b: &Body, w: &Beast, sk: V, mt: &Kit, o: &mut Geo) {
    let hi = w.n.get("dewlap", 0.0);
    if hi < 0.02 {
        return;
    }
    let sd = w.c.seed;
    let d = [THO, N1, N1 + 1, N1 + 2, N4];
    let half = [0.150, 0.134, 0.108, 0.084, 0.069];
    let at = |s: f32, out: f32| -> V {
        let i = (s as usize).min(3);
        let t = s - i as f32;
        let one = |i: usize| {
            let nk = pl.neck[i];
            let e = (pl.neck[(i + 1).min(4)] - pl.neck[i.max(1) - 1]).unit();
            b.bones[d[i] as usize].pt(nk + V(e.2, 0.0, -e.0) * (half[i] * w.b.thick_neck * 0.88 + out))
        };
        mix(one(i), one(i + 1), t)
    };
    let (nu, nv) = (120usize, 24usize);
    let mut pt = vec![];
    for i in 0..=nu {
        let t = i as f32 / nu as f32;
        let f = (3.14159 * (0.02 + 0.96 * t)).sin().powf(0.8) * (1.25 - 0.6 * t) * (1.0 + 0.12 * noise(V(t * 7.0, sd, 1.0)));
        for j in 0..=nv {
            let v = j as f32 / nv as f32;
            let mut q = at(0.15 + 3.6 * t, hi * f * v);
            q.2 -= 0.25 * hi * f * v * v;
            q.1 += 0.020 * v * noise(V(t * 8.0, v * 2.0, sd + 3.0)) + 0.010 * v * (t * 40.0).sin();
            pt.push(q);
        }
    }
    let root = tint(w.c.neck) * 0.8;
    sheet(o, &pt, nv + 1, mt.film, &|t, v| {
        mix(root, sk, smooth(0.1, 0.5, v)) * (0.86 + 0.25 * noise(V(t * 30.0, v * 6.0, sd))) * worn(t * 0.4, v, sd)
    });
}
