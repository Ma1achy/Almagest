pub fn shape(b: &Bird, detail: f32) -> Shape {
    let z = V(0.0, 0.0, 1.0);
    let G = b.girth;
    let n = |x: f32, zz: f32, up: f32, dn: f32, w: f32, bone: u8| Node {
        p: V(x, 0.0, zz),
        up: z,
        b0: bone,
        b1: bone,
        w1: 0.0,
        s: Sec { up: up * G, dn: dn * G, w: w * G, eu: 2.0, ed: 1.9 },
        k: 0.012,
    };
    let trunk = Loft::new(
        10,
        &[
            n(-0.118, 0.012, 0.010, 0.012, 0.017, 0),
            n(-0.085, 0.008, 0.021, 0.026, 0.031, 0),
            n(-0.035, 0.001, 0.033, 0.042, 0.045, 0),
            n(0.025, -0.004, 0.038, 0.050, 0.051, 0),
            n(0.075, -0.003, 0.036, 0.049, 0.048, 0),
            n(0.108, 0.006, 0.029, 0.040, 0.039, 0),
            n(0.128, 0.018, 0.020, 0.026, 0.026, 0),
        ],
        3,
    );
    let nk = V(0.092, 0.0, 0.016);
    let top = nk + V(0.066 * b.neck, 0.0, 0.028 * b.neck);
    let hd = b.head;
    let hn = |u: f32, v: f32, up: f32, dn: f32, w: f32| Node {
        p: top + V(u, 0.0, v) * hd,
        up: z,
        b0: 2,
        b1: 2,
        w1: 0.0,
        s: Sec { up: up * hd, dn: dn * hd, w: w * hd, eu: 2.0, ed: 2.0 },
        k: 0.010,
    };
    let neck = Loft::new(
        11,
        &[
            n(0.062, 0.004, 0.034, 0.040, 0.040, 0),
            n(0.092, 0.012, 0.0300, 0.0370, 0.0350, 1),
            Node { p: mix(nk, top, 0.62), ..n(0.0, 0.0, 0.0215, 0.0285, 0.0225, 1) },
            Node { p: top, b0: 2, b1: 2, ..n(0.0, 0.0, 0.0150, 0.0170, 0.0145, 2) },
        ],
        4,
    );
    let head = Loft::new(
        12,
        &[
            hn(-0.008, 0.001, 0.0145, 0.0145, 0.0135),
            hn(0.004, 0.002, 0.0168, 0.0155, 0.0152),
            hn(0.015, 0.002, 0.0150, 0.0135, 0.0138),
            hn(0.024, 0.000, 0.0098, 0.0092, 0.0092),
            hn(0.030, -0.001, 0.0058, 0.0058, 0.0056),
        ],
        4,
    );
    let mut flesh = vec![trunk, neck, head];
    for sg in [1.0f32, -1.0] {
        let t = |x: f32, y: f32, zz: f32, r: f32| Node {
            p: V(x, y * sg, zz),
            k: 0.014,
            s: Sec::new(r * 1.25, r * 1.25, r),
            ..n(0.0, 0.0, 0.01, 0.01, 0.01, 3)
        };
        flesh.push(Loft::new(
            13,
            &[t(-0.008, 0.022, -0.026, 0.017), t(-0.024, 0.024, -0.044, 0.0125), t(-0.036, 0.025, -0.060, 0.0072)],
            3,
        ));
    }
    let rest = Body::plain(&flesh, vec![ID; 4]);
    let cell = 0.0034 / detail.min(1.0).max(0.4);
    let skin = grow(&rest, cell, 0);
    let eye = top + V(0.0125 * hd, 0.0142 * hd, 0.0045 * hd);
    let mut r = Dice(911 + (b.seed * 1000.0) as u64);
    let mut q: Vec<Quill> = vec![];
    let cs = 0.006f32;
    let mut grid: std::collections::HashMap<(i32, i32, i32), Vec<u32>> = Default::default();
    let key = |p: V| ((p.0 / cs).floor() as i32, (p.1 / cs).floor() as i32, (p.2 / cs).floor() as i32);
    let mut cum = vec![0f32];
    for t in &skin.f {
        let [a, b, c] = t.map(|i| skin.p[i as usize]);
        let ar = (b - a).cross(c - a).len() * 0.5;
        let x = (a + b + c) * (1.0 / 3.0);
        let l = lay_len(x, top, hd);
        cum.push(cum.last().expect("the cumulative area starts at zero") + ar / (l * l));
    }
    let tot = *cum.last().expect("the cumulative area starts at zero");
    for _ in 0..(90000.0 * detail) as usize {
        let k = r.u() * tot;
        let f = cum.partition_point(|c| *c <= k).min(skin.f.len()) - 1;
        let (mut u, mut v) = (r.u(), r.u());
        if u + v > 1.0 {
            u = 1.0 - u;
            v = 1.0 - v;
        }
        let t = skin.f[f].map(|i| i as usize);
        let p = skin.p[t[0]] * (1.0 - u - v) + skin.p[t[1]] * u + skin.p[t[2]] * v;
        let l = lay_len(p, top, hd) * 0.82 / detail.powf(0.5);
        let e = V(p.0, p.1.abs(), p.2) - eye;
        if e.len() < 0.0060 * hd {
            continue;
        }
        if p.0 > top.0 + 0.0305 * hd {
            continue;
        }
        let gap = l * 0.27;
        let c = key(p);
        let m = (gap / cs).ceil() as i32;
        let mut ok = true;
        'o: for i in -m..=m {
            for j in -m..=m {
                for h in -m..=m {
                    if let Some(z) = grid.get(&(c.0 + i, c.1 + j, c.2 + h)) {
                        for y in z {
                            if (q[*y as usize].rest - p).len() < gap {
                                ok = false;
                                break 'o;
                            }
                        }
                    }
                }
            }
        }
        if !ok {
            continue;
        }
        let nn = skin.n[t[0]];
        let back = V(-1.0, 0.0, if p.0 > top.0 - 0.01 { -0.25 } else { -0.10 - 0.35 * nn.1.abs() });
        let fl = (back - nn * back.dot(nn)).unit();
        grid.entry(c).or_default().push(q.len() as u32);
        q.push(Quill { f: f as u32, u, v, flow: fl, len: l, rest: p });
    }
    q.sort_by(|a, b| a.rest.0.total_cmp(&b.rest.0));
    Shape {
        flesh,
        skin,
        quills: q,
        neck: nk,
        crown: top,
        eye,
        eye_r: 0.0047 * hd,
        shoulder: V(0.056, 0.034 * G, 0.020),
        hip: V(-0.018, 0.022, -0.022),
        rump: V(-0.112, 0.0, 0.012),
        cell,
    }
}
