pub fn told(l: &dyn Land, o: &Out) -> (Vec<u8>, String) {
    let mut b: Vec<u8> = vec![];
    let f = |b: &mut Vec<u8>, v: &[f32]| {
        for x in v {
            b.extend_from_slice(&x.to_le_bytes())
        }
    };
    b.extend_from_slice(&(o.lv.len() as u32).to_le_bytes());
    let seed = l.seed();
    for (q, v) in o.lv.iter().enumerate() {
        let h = &v.shape.h;
        b.extend_from_slice(&(h.n as u32).to_le_bytes());
        f(&mut b, &[h.dx, h.x0 as f32, h.y0 as f32]);
        f(&mut b, &h.v);
        let mut c = Vec::with_capacity(4 * h.v.len());
        for k in 0..h.v.len() {
            let (x, y) = h.xy(k);
            let z = noise([x / 3.1, y / 3.1, 1.5], seed + 8) * 0.8 + 0.7 * noise([x / 0.7, y / 0.7, 4.5], seed + 9);
            let far = [1.0, 0.85, 0.60][(q + 3 - o.lv.len()).min(2)];
            let wood = o.shade[q].v[k];
            let t = tint::cover(&v.cells[k], wood, z, far);
            c.extend_from_slice(&t)
        }
        f(&mut b, &c);
        f(&mut b, &o.water[q]);
        f(&mut b, &v.cells.iter().map(|c| c.cov.tree).collect::<Vec<_>>());
        f(&mut b, &v.cells.iter().map(|c| c.p.heat).collect::<Vec<_>>());
        f(&mut b, &v.cells.iter().enumerate().flat_map(|(k, c)| tint::grainy(c, o.shade[q].v[k])).collect::<Vec<_>>())
    }
    {
        let h = &o.lv.last().expect("each built-in land supplies at least one level").shape.h;
        f(
            &mut b,
            &(0..h.v.len())
                .map(|k| {
                    let (x, y) = h.xy(k);
                    l.ceiling(x, y).map_or(f32::NAN, |z| z as f32)
                })
                .collect::<Vec<_>>(),
        )
    }
    b.extend_from_slice(&(o.plants.len() as u32).to_le_bytes());
    for p in &o.plants {
        f(&mut b, p)
    }
    let ks = all();
    let v = l.view();
    let k: Vec<String> = ks
        .iter()
        .map(|k| {
            format!(
                "{{\"name\":\"{}\",\"layer\":\"{:?}\",\"shape\":\"{}\",\"scale\":{},\"rad\":{},\"h\":{}}}",
                k.name, k.layer, k.shape, k.scale, k.rad, k.h
            )
        })
        .collect();
    (
        b,
        format!(
            "{{\"view\":[{}],\"star\":{},\"kinds\":[{}]}}",
            v.map(|x| x.to_string()).join(","),
            o.site.world.star,
            k.join(",")
        ),
    )
}
