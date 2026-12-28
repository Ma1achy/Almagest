pub fn spot(pl: &Plan, c: &Coat, p: V, n: V, tag: u8) -> Spot {
    let w = V(noise(p * 9.0 + V::all(c.seed * 3.0)), noise(p * 23.0 + V::all(c.seed)), noise(p * 60.0));
    let j = 0.5 * w.0 + 0.3 * w.1 + 0.2 * w.2;
    let h = {
        let q = pl.to_head(p);
        V(pl.shrink(q.0), q.1, q.2)
    };
    let hs = |a: f32, b: f32, x: f32| smooth(a, b, x);
    let dz = pl.back[0].2 - 0.90;
    let z = p.2 - dz;
    let mut len = 1.0;
    let mut lift = c.lift;
    let mut stuff = Stuff::Fur;
    let top = hs(0.80, 0.97, z + 0.02 * j);
    let mut g = mp(c.flank, c.back, top);
    g = mp(g, Pig { eu: c.back.eu * 1.7, ph: c.back.ph }, hs(0.055, 0.012, p.1.abs()) * hs(0.90, 0.95, z) * 0.7);
    let low = hs(-0.12, -0.46, n.2 + 0.24 * j - 0.6 * (z - 0.62).max(0.0) * 4.0) * hs(0.74, 0.60, z);
    g = mp(g, c.under, low);
    len *= 1.0 + 0.15 * low;
    len *= 1.0
        + 0.55 * hs(0.05, 0.16, p.0) * hs(0.80, 0.66, z) * hs(0.5, 0.62, z)
        + 0.45 * hs(-0.70, -0.84, p.0) * hs(0.5, 0.62, z) * hs(-0.1, -0.5, n.0)
        - 0.20 * hs(0.10, 0.04, (V(p.0 - 0.02, 0.0, z - 0.72)).len())
        + 0.16 * j;
    {
        let m = noise(p * 5.0 + V::all(c.seed * 11.0));
        let q = 1.0 + 0.16 * m;
        g = Pig { eu: g.eu * q, ph: g.ph * (1.0 + 0.10 * noise(p * 4.0 + V::all(c.seed * 5.0 + 9.0))) };
    }
    let onneck = hs(0.10, 0.24, p.0) * hs(0.84, 0.96, z);
    g = mp(g, c.neck, onneck * 0.8);
    let front = hs(0.0, -0.75, -n.0 * 0.86 + n.2 * 0.5) * 0.0 + hs(0.35, 0.95, n.0 * 0.85 - n.2 * 0.5 + 0.12 * j);
    g = mp(g, mp(c.neck, c.under, 0.55), onneck * front * 0.75);
    let throat = hs(0.10, 0.035, (V(h.0 - 0.02, h.1, h.2 + 0.095)).len() + 0.015 * j);
    g = mp(g, c.patch, throat * 0.85);
    if tag == 3 || tag == 4 || z < 0.5 {
        let l = hs(0.62, 0.46, z);
        g = mp(g, c.leg, l);
        g = mp(g, Pig { eu: c.leg.eu * 2.6, ph: c.leg.ph * 0.95 }, hs(0.25, 0.75, n.0) * hs(0.52, 0.40, z) * 0.60);
        let inner = hs(-0.05, -0.7, n.1 * p.1.signum() + 0.15 * j);
        g = mp(g, c.under, inner * 0.8 * hs(0.12, 0.35, z));
        len *= 1.0 - 0.62 * hs(0.60, 0.40, z);
        lift *= 1.0 - 0.45 * hs(0.60, 0.40, z);
        g = mp(g, Pig { eu: c.leg.eu * 1.5, ph: c.leg.ph * 0.9 }, hs(0.13, 0.06, z) * 0.6);
        if z < 0.055 {
            len *= 1.2;
        }
        g = mp(g, Pig { eu: 9.0, ph: 1.0 }, c.socks * hs(0.42, 0.26, z + 0.03 * j));
    }
    let r = V(0.0, p.1 * 0.95, (z - 0.800) * 0.62);
    let d = (r.1 * r.1 + r.2 * r.2).sqrt() + 0.022 * j + 0.010 * w.2;
    let behind = hs(0.15, -0.35, n.0) * hs(pl.tail[0].0 + 0.09, pl.tail[0].0 + 0.03, p.0);
    let behind = behind * c.rump;
    let pt = behind * hs(0.094, 0.074, d);
    g = mp(g, Pig { eu: c.back.eu * 1.4, ph: c.back.ph }, behind * hs(0.120, 0.098, d) * 0.25);
    g = mp(g, c.patch, pt);
    len *= 1.0 + 0.40 * pt;
    {
        let seat = hs(0.0, -0.45, n.0)
            * hs(0.085, 0.055, p.1.abs())
            * hs(0.50, 0.58, z)
            * hs(0.86, 0.78, z)
            * hs(-0.70, -0.76, p.0)
            * c.rump;
        g = mp(g, c.under, 0.9 * seat);
        len *= 1.0 - 0.35 * seat;
    }
    if tag == 7 {
        let up = hs(-0.35, 0.05, -n.0 * 0.8 + n.2 * 0.5);
        g = mp(c.patch, Pig { eu: c.back.eu * 1.8, ph: c.back.ph }, up);
        len = 2.5 * c.plume;
        lift = 0.26;
        if c.plume > 1.0 || c.tip > 0.0 {
            let v = (p - pl.tail[0]).len() / (pl.tail[2] - pl.tail[0]).len();
            g = mp(Pig { eu: c.back.eu * 1.3, ph: c.back.ph }, c.patch, c.tip * hs(0.70, 0.80, v + 0.05 * j));
            lift = 0.42;
            len *= hs(-0.1, 0.35, v) * hs(1.25, 0.8, v).max(0.55);
        }
    }
    if h.0 > -0.03 && (tag == 2 || tag == 1 && h.0 > 0.0 && h.2 > -0.12) {
        let y = h.1.abs();
        let f = hs(-0.03, 0.05, h.0);
        let mut q = c.face;
        let nn = {
            let (s, co) = pl.face.sin_cos();
            V(co * n.0 - s * n.2, n.1.abs(), s * n.0 + co * n.2)
        };
        q = mp(
            q,
            Pig { eu: c.face.eu * 1.6, ph: c.face.ph },
            hs(0.3, 0.9, nn.2) * hs(0.02, 0.07, h.0) * hs(0.215, 0.15, h.0) * 1.0,
        );
        q = mp(
            q,
            Pig { eu: c.face.eu * 2.6, ph: c.face.ph * 0.9 },
            hs(0.022, 0.006, (V(h.0 - 0.128, y - 0.026, h.2 - 0.042)).len()) * 0.7,
        );
        let crown = hs(0.030, 0.012, y - 0.10 * (0.12 - h.0).abs() + 0.004 * j) * hs(0.35, 0.75, nn.2);
        q = mp(
            q,
            Pig { eu: c.face.eu * 7.0, ph: c.face.ph * 0.9 },
            crown * hs(0.02, 0.06, h.0) * hs(0.165, 0.135, h.0) * 0.75 * c.band,
        );
        q = mp(
            q,
            Pig { eu: c.face.eu * 4.5, ph: c.face.ph },
            hs(0.016, 0.006, y) * hs(0.35, 0.75, nn.2) * hs(0.14, 0.17, h.0) * 0.55 * c.band,
        );
        q = mp(q, c.neck, hs(0.02, -0.03, h.2) * hs(0.16, 0.05, h.0) * 0.7);
        let e = V(h.0, y, h.2) - pl.eye;
        let ed = e.len();
        let (o, _, _) = crate::head::eye_axes(pl);
        q = mp(q, c.under, hs(0.0275, 0.0205, (e - o * e.dot(o)).len() * 0.9 + 0.003 * j) * hs(0.03, 0.02, ed) * pl.anatomy.eye_patch);
        {
            let (_, l, u) = crate::head::eye_axes(pl);
            let r = e - l * 0.027 + u * 0.004;
            q = mp(
                q,
                Pig { eu: 3.0, ph: 0.8 },
                hs(0.013, 0.006, V(r.dot(l) * 0.62, 0.0, r.dot(u)).len() + (r - l * r.dot(l) - u * r.dot(u)).len() * 0.3) * 0.9,
            );
        }
        q = mp(q, c.under, hs(-0.010, -0.034, h.2 + 0.010 * j) * hs(0.05, 0.16, h.0) * 0.85);
        q = mp(
            q,
            Pig { eu: 2.6, ph: 0.8 },
            hs(0.200, 0.232, h.0) * hs(0.275, 0.262, h.0 - 0.6 * h.2.max(0.0)) * hs(-0.014, 0.004, h.2) * 0.9 * c.band,
        );
        q = mp(
            q,
            c.patch,
            hs(pl.anatomy.muzzle_patch.0, pl.anatomy.muzzle_patch.1, h.0 + 0.006 * j + 0.20 * (-h.2 - 0.002).max(0.0)) * 0.85 * hs(0.020, 0.006, h.2 + 0.004 * j),
        );
        q = mp(q, Pig { eu: 3.2, ph: 0.6 }, hs(0.010, 0.004, (V(h.0 - 0.262, 0.0, h.2 + 0.020)).len()) * 0.8);
        g = mp(g, q, f);
        len *= 1.0 - (0.50 + 0.30 * hs(0.10, 0.24, h.0)) * f;
        lift *= 1.0 - 0.45 * f;
        let (o, l, u) = crate::head::eye_axes(pl);
        let (a, b, k) = (e.dot(l) / 0.0202 * (0.0182 / pl.eye_r), (e.dot(u) + 0.0008) / 0.0126 * (0.0182 / pl.eye_r), e.dot(o));
        if k > 0.0 && a * a + b * b < 1.42 {
            stuff = Stuff::Rim;
        } else if k > 0.0 && (a * a + b * b) < 2.6 {
            len *= 0.45;
        }
        if pl.b.paw == 0.0 {
            let mx = -0.0150 - 0.0010 * ((0.300 - h.0) / 0.09) + 0.004 * hs(0.225, 0.205, h.0);
            if h.0 > 0.212 && (h.2 - mx).abs() < 0.0024 + 0.0012 * hs(0.27, 0.295, h.0) {
                stuff = Stuff::Rim;
            }
        }
        let pad = V((h.0 - 0.293) / 0.0165, y / 0.0265, (h.2 - 0.0045) / 0.0165);
        if pl.b.paw > 0.0 {
            if V((h.0 - 0.301) / 0.0135, y / 0.0145, (h.2 - 0.010) / 0.0125).len() < 1.0 {
                stuff = Stuff::Nose;
            }
        } else if pad.len() + 0.05 * w.2 < 1.0 && h.2 > -0.0135 {
            stuff = Stuff::Nose;
        }
    }
    if pl.b.paw > 0.0 {
        if tag == 5 {
            len *= 0.9;
            if p.2 < 0.006 {
                stuff = Stuff::Hoof;
            }
        }
    } else if tag == 5 && p.2 < 0.040 || (p.2 < 0.034) {
        stuff = Stuff::Hoof;
    }
    if pl.b.paw == 0.0 && tag == 5 && p.2 > 0.065 {
        stuff = Stuff::Hoof;
    }
    if c.spots > 0.0 && z > 0.70 && tag < 7 && h.0 < -0.1 {
        let q = V(p.0 / 0.062, z / 0.050, 0.0);
        let (i, k) = (q.0.floor(), q.1.floor());
        let mut m = 9.0f32;
        for a in -1..2 {
            for b in -1..2 {
                let (u, v) = (i + a as f32, k + b as f32);
                let s = p.1.signum() * 3.0;
                let c0 = V(
                    u + 0.5 + 0.38 * noise(V(u * 3.7, v * 5.3, 0.5 + s)),
                    v + 0.5 + 0.38 * noise(V(u * 5.1, v * 2.9, 7.5 + s)),
                    0.0,
                );
                let r = 0.21 + 0.09 * noise(V(u * 2.3, v * 7.7, 3.5 + s));
                m = m.min((q - c0).len() - r);
            }
        }
        g = mp(g, c.patch, hs(0.05, -0.05, m) * c.spots * hs(0.70, 0.76, z));
    }
    Spot { pig: g, len: len * c.length, lift, stuff, flow: V::all(0.0) }
}
