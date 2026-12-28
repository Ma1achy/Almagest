use super::*;

#[no_mangle]
pub extern "C" fn foam(
    t: f64,
    u: f32,
    gust: f32,
    dir: f32,
    half0: f32,
    half1: f32,
    half2: f32,
    half3: f32,
    ahead_x: f32,
    ahead_y: f32,
    n: usize,
    fine: f32,
) -> i32 {
    request(|| {
        square(n, 4)?;
        if !valid_step(fine) || ![half0, half1, half2, half3].iter().any(|&h| h > 0.0) {
            return Err(Fault::InvalidRecord);
        }
        let s = now();
        let q = s.sea.as_ref().ok_or(Fault::MissingInput)?;
        let mut long = q.long((0.05 * std::f32::consts::TAU / q.kp).clamp(0.6, 8.0));
        let w = if gust == u { Winds::even(u, dir) } else { Winds::gusty(u, gust, dir) };
        let mut f = Foam::new(
            u,
            dir,
            &[half0, half1, half2, half3].into_iter().filter(|h| *h > 0.0).collect::<Vec<_>>(),
            [ahead_x, ahead_y],
            n,
        );
        let a = ages(fine);
        for (i, g) in a.iter().enumerate() {
            long.fill(t - *g as f64);
            f.step(&long, &w, if i > 0 { a[i - 1] - g } else { 0.0 }, i == 0);
        }
        f.rank();
        f.t = t as f32;
        let (level, far) = f.made_of();
        let mut o = vec![f.sg, f.rows, far.len() as f32];
        for l in level {
            o.extend_from_slice(l);
        }
        o.extend_from_slice(far);
        s.out = o;
        s.foam = Some(f);
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn foam_page(k: usize) -> i32 {
    request(|| {
        let s = now();
        s.out = s
            .foam
            .as_ref()
            .ok_or(Fault::MissingInput)?
            .lv
            .get(k)
            .ok_or(Fault::InvalidIndex)?
            .d
            .iter()
            .flatten()
            .copied()
            .collect();
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn froth(x: f32, y: f32, dx: f32, dy: f32, count: usize, fp: f32) -> i32 {
    request(|| {
        dimensions(count, 4)?;
        let s = now();
        let f = s.foam.as_ref().ok_or(Fault::MissingInput)?;
        s.out = (0..count)
            .flat_map(|i| {
                let q = f.read(x + dx * i as f32, y + dy * i as f32, f.u, fp);
                [q.life, q.fresh, q.plume, q.drawn]
            })
            .collect();
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn lace() {
    let s = now();
    let (m, l) = s.lace.get_or_insert_with(|| Lace::new(3)).made_of();
    let mut o = l.to_vec();
    o.extend(m.iter().flatten());
    s.out = o;
}
#[no_mangle]
pub extern "C" fn cover(x: f32, y: f32, dx: f32, dy: f32, count: usize, life: f32, fp: f32) -> i32 {
    request(|| {
        dimensions(count, 2)?;
        let s = now();
        let l = s.lace.get_or_insert_with(|| Lace::new(3));
        s.out = (0..count)
            .flat_map(|i| {
                let q = l.cover(x + dx * i as f32, y + dy * i as f32, life, fp);
                [q.0, q.1]
            })
            .collect();
        Ok(())
    })
}
