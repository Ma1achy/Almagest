fn paint(w: &Beast, pl: &Plan, s: &Skin, sp: &mut [Spot]) {
    let n = &w.n;
    let (kind, amt, size) = (n.get("mark_kind", 0.0) as i32, n.get("mark", 0.0), n.get("mark_size", 1.0));
    let mk = Pig { eu: n.get("mark_eu", 6.0), ph: n.get("mark_ph", 1.0) };
    let mane = n.get("mane", 0.0);
    let shag = n.get("shag", 0.0);
    let dz = pl.back[0].2 - 0.90;
    let blend = |a: Pig, b: Pig, t: f32| Pig { eu: a.eu + (b.eu - a.eu) * t, ph: a.ph + (b.ph - a.ph) * t };
    for i in 0..sp.len() {
        let (p, nn, tag) = (s.p[i], s.n[i], s.tag[i]);
        let z = p.2 - dz;
        let x = &mut sp[i];
        let body = smooth(0.12, 0.02, pl.to_head(p).0 + if tag == 2 { 1.0 } else { 0.0 });
        if tag == SPIKE {
            continue;
        }
        if amt > 0.0 && tag != 2 && tag != 5 {
            let low = if kind == 1 { smooth(0.10, 0.24, z) } else { smooth(0.42, 0.62, z) };
            let k = mark(kind, p, nn, z, size, w.c.seed) * amt * body * low;
            x.pig = blend(x.pig, mk, k);
        }
        if mane > 0.0 {
            let ridge = smooth(0.055, 0.012, p.1.abs())
                * smooth(-0.25, 0.05, p.0)
                * smooth(0.1, 0.6, nn.2 - nn.0 * 0.4)
                * (tag <= 1) as u8 as f32;
            let ruff = smooth(0.12, 0.26, p.0) * smooth(1.12, 0.98, z) * (tag <= 1) as u8 as f32 * smooth(-0.2, 0.5, nn.0);
            x.len *= 1.0 + mane * (2.6 * ridge + 1.5 * ruff);
            x.lift += 0.25 * mane.min(1.0) * ridge;
            x.pig = blend(x.pig, Pig { eu: x.pig.eu * 1.7 + 0.6, ph: x.pig.ph }, 0.7 * mane.min(1.0) * ridge);
        }
        if shag > 0.0 && tag != 2 && tag != 5 {
            let skirt = smooth(0.78, 0.60, z) * smooth(0.28, 0.46, z);
            x.len *= 1.0 + shag * (0.35 + 1.5 * skirt + 0.5 * smooth(0.30, 0.12, z));
        }
    }
}
fn apron(pl: &Plan, b: &Body, web: f32, sk: V, w: &Beast, mt: &Kit, o: &mut Geo) {
    for side in 0..2 {
        let f = |v: V| flip(v, side);
        let at = |bone: u8, v: V| b.bones[bone as usize].pt(f(v));
        let (fb, hb) = (FORE + 6 * side as u8, HIND + 5 * side as u8);
        let fore = [
            at(fb + 1, pl.elbow + V(-0.03, 0.02, 0.05)),
            at(fb + 2, mix(pl.elbow, pl.carpus, 0.45)),
            at(fb + 2, pl.carpus + V(-0.005, 0.0, 0.03)),
        ];
        let hind = [
            at(hb, pl.stifle + V(0.04, 0.03, 0.03)),
            at(hb + 1, mix(pl.stifle, pl.hock, 0.5)),
            at(hb + 1, pl.hock + V(0.01, 0.0, 0.02)),
        ];
        let line = |l: &[V; 3], u: f32| if u < 0.5 { mix(l[0], l[1], u * 2.0) } else { mix(l[1], l[2], u * 2.0 - 1.0) };
        let (nu, nv) = (88usize, 24usize);
        let sg = if side == 0 { 1.0 } else { -1.0 };
        let mut pt = vec![];
        for i in 0..=nu {
            let u = i as f32 / nu as f32;
            for j in 0..=nv {
                let v = j as f32 / nv as f32;
                let mid = (3.14159 * u).sin();
                let reach = web * (1.0 - 0.72 * mid * v);
                let vv = v * reach;
                let c = mix(line(&fore, vv), line(&hind, vv), u);
                let belly = V(0.0, sg * (0.035 * mid * (1.0 - v)), 0.0);
                let fold = 0.016 * mid * v * (u * 34.0 + 3.0 * noise(V(u * 4.0, v * 2.0, w.c.seed))).sin();
                pt.push(c + belly + V(0.0, sg * fold, -0.03 * mid * v));
            }
        }
        let base = o.p.len() as u32;
        let c = nv + 1;
        for i in 0..=nu {
            for j in 0..=nv {
                let a = pt[(i + 1).min(nu) * c + j] - pt[i.max(1) * c - c + j];
                let e = pt[i * c + (j + 1).min(nv)] - pt[i * c + j.max(1) - 1];
                let n = a.cross(e).unit();
                let v = j as f32 / nv as f32;
                let col = mix(tint(w.c.flank) * 0.75, sk, smooth(0.15, 0.75, v))
                    * (0.85 + 0.25 * noise(pt[i * c + j] * 14.0))
                    * worn(i as f32 / nu as f32, v, w.c.seed);
                o.vert(pt[i * c + j], n, [0.0; 2], col);
            }
        }
        for i in 0..nu {
            for j in 0..nv {
                let k = base + (i * c + j) as u32;
                let c = c as u32;
                o.tri(k, k + 1, k + c + 1, mt.film);
                o.tri(k, k + c + 1, k + c, mt.film);
            }
        }
    }
}
