use super::*;

#[no_mangle]
pub extern "C" fn coast(
    kind: usize,
    hs: f32,
    period: f32,
    dir: f32,
    half: f32,
    n: usize,
    cx: f32,
    cy: f32,
    seed: u32,
) -> i32 {
    request(|| {
        square(n, 8)?;
        let s = now();
        let k = shore(Spec {
            kind: *KINDS.get(kind).ok_or(Fault::UnknownDesign)?,
            hs,
            period,
            dir,
            half,
            n,
            cx,
            cy,
            seed,
            tide: 0.0,
            at: [0.0; 2],
            linger: 1.0,
        });
        s.out = vec![k.steps as f32];
        s.shore = Some(k);
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn land(name: usize, n: usize) -> i32 {
    request(|| {
        if n > 0 {
            square(n, crate::coast::map::N)?;
        }
        use crate::coast::{map::Map, sea::Coast, shots::*, site::Site};
        let s = now();
        let mut v = shot(PLACES.get(name).ok_or(Fault::UnknownDesign)?).ok_or(Fault::UnknownDesign)?;
        if n > 0 {
            v.n = n;
        }
        let mut site = Site::new(v.site, v.seed);
        let mut m = Map::hollow(&v);
        let q = solve(&v, &site);
        m.steps = q.steps;
        m.p.d = q.p.d;
        site.top = None;
        s.out = vec![
            v.n as f32,
            v.cx,
            v.cy,
            v.half,
            v.hs,
            v.period,
            v.way.to_radians(),
            v.tide,
            v.at[0],
            v.at[1],
            m.steps as f32,
        ];
        s.land = Some(Coast::new(site, m, v.at, v.seed, v.tide));
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn land_map() -> i32 {
    request(|| {
        let s = now();
        s.out = s.land.as_ref().ok_or(Fault::MissingInput)?.map.p.d.iter().flatten().copied().collect();
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn land_surf(x: f32, y: f32, dx: f32, dy: f32, count: usize, t: f64, fp: f32) -> i32 {
    request(|| {
        dimensions(count, 14)?;
        let s = now();
        let c = s.land.as_ref().ok_or(Fault::MissingInput)?;
        s.out = (0..count)
            .flat_map(|i| {
                let (a, b) = (x + dx * i as f32, y + dy * i as f32);
                let l = c.loc(a, b);
                let u = c.surf(&l, a, b, t, fp, true);
                [
                    u.h, u.run, u.dx, u.dy, u.bed, u.life, u.fresh, u.plume, u.old, u.shine, u.wet, u.n[0],
                    u.n[1], u.n[2],
                ]
            })
            .collect();
        Ok(())
    })
}
pub const PLACES: [&str; 8] = ["strand", "stack", "storm", "shingle", "pass", "cove", "pool", "isle"];
fn shore(s: Spec) -> Shore {
    Shore::solve(s)
}
#[no_mangle]
pub extern "C" fn surf(x: f32, y: f32, dx: f32, dy: f32, count: usize, t: f64) -> i32 {
    request(|| {
        dimensions(count, 7)?;
        let s = now();
        let k = s.shore.as_ref().ok_or(Fault::MissingInput)?;
        let mut o = Vec::with_capacity(7 * count);
        for i in 0..count {
            let (a, b) = (x + dx * i as f32, y + dy * i as f32);
            let q = k.at(a, b, t);
            o.extend_from_slice(&[q.h, q.run, q.dx, q.dy, q.life, q.fresh, k.s.ground(a, b, 0.05).z]);
        }
        s.out = o;
        Ok(())
    })
}
const KINDS: &[Kind] = &[Kind::Beach, Kind::Cove, Kind::Islands, Kind::Rocks, Kind::Lagoon];
