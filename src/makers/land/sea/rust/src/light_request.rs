use super::*;

#[no_mangle]
pub extern "C" fn glint(el: f32, az: f32) -> i32 {
    request(|| {
        let s = now();
        let given = std::mem::take(&mut s.input);
        if given.len() % 8 != 0 {
            return Err(Fault::InvalidRecord);
        }
        let q = bench(el, az, 5.0, None);
        let light = q.sky.e;
        s.out = given
            .chunks(8)
            .flat_map(|c| {
                let f = Surface { vxx: c[2], vyy: c[3], vxy: c[4], ..Default::default() };
                let v = [c[5], c[6], c[7]];
                let l = v[0].hypot(v[1]).max(1e-9);
                let e = [-v[0] / l, -v[1] / l];
                let (a, fr) = q.level_mirror(c[0], c[1], &f, v, e, 1.0);
                let (b, _) = q.level_mirror(c[0], c[1], &f, v, e, 0.0);
                [fr, (a[1] - b[1]) / light[1]]
            })
            .collect();
        Ok(())
    })
}

fn bench(el: f32, az: f32, u: f32, sea: Option<Sea>) -> crate::render::Scene {
    use crate::{air::EARTH, render::*, sky::*};
    let sky = Sky::new(&SkySpec {
        air: EARTH,
        el: el.to_degrees(),
        az: az.to_degrees(),
        bearing: 0.0,
        base: 1000.0,
        range: 1e5,
        lid: 0.0,
        gain: 1.0,
        mirror: false,
    });
    let sea = sea.unwrap_or_else(|| {
        Sea::new(
            State { liquid: SEA, gas: AIR, g: 9.81, u: 5.0, fetch: 1e5, hours: 9.0, depth: 1e9 },
            0.0,
            1,
            vec![],
            &Plan { n: 16, bands: 1, finest: 1.0 },
        )
    });
    Scene {
        water: SEA.optics(5778.0),
        lace: Lace::new(3),
        foam: Foam::new(u, 0.0, &[], [0.0; 2], 16),
        sea,
        sky,
    }
}
#[no_mangle]
pub extern "C" fn lit(el: f32, az: f32, u: f32) -> i32 {
    request(|| {
        let s = now();
        let given = std::mem::take(&mut s.input);
        if given.len() % 14 != 0 {
            return Err(Fault::InvalidRecord);
        }
        let sea = Sea::new(
            State { liquid: SEA, gas: AIR, g: 9.81, u, fetch: 3e5, hours: 24.0, depth: 1e9 },
            0.0,
            1,
            vec![],
            &Plan { n: 64, bands: 3, finest: 1.0 },
        );
        let q = bench(el, az, u, Some(sea));
        let mut o = vec![];
        o.extend(q.sky.e);
        o.extend(q.sky.amb);
        o.push(q.sea.hs);
        let sp = Surface { vxx: 0.01, vyy: 0.008, vxy: 0.001, ..Default::default() };
        for c in given.chunks(14) {
            let v = [c[2], c[3], c[4]];
            let l = v[0].hypot(v[1]).max(1e-9);
            let e = [-v[0] / l, -v[1] / l];
            let (r, f) = q.level_mirror(c[0], c[1], &sp, v, e, 1.0);
            let fr = Froth { life: c[8], fresh: c[9], plume: c[10], drawn: 0.0, ..Default::default() };
            o.extend(r);
            o.push(f);
            o.extend(q.lit([c[5], c[6], c[7]], [c[0], c[1]], &sp, v, e, &fr, c[11], c[12]));
        }
        s.out = o;
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn water(chl: f32, silt: f32, chalk: f32, cdom: f32, screen: usize) -> i32 {
    request(|| {
        use planet_water::{eye, Record, BANDS};
        let s = now();
        let mut w = [[0f32; BANDS]; 3];
        if screen > 1 || screen == 0 && s.input.len() != 3 * BANDS {
            return Err(Fault::InvalidRecord);
        }
        if screen == 1 {
            w = eye(5778.0);
        } else {
            for q in 0..3 {
                w[q].copy_from_slice(&s.input[q * BANDS..(q + 1) * BANDS]);
            }
        }
        let o = Record { chl, silt, chalk, cdom, ..SEA }.optics_by(&w, screen == 1);
        let mut r = vec![];
        r.extend(o.scatter);
        r.extend(o.deep);
        for p in o.plumes() {
            r.extend(p);
        }
        for k in 0..32 {
            let u = k as f32 / 32.0;
            r.extend(o.through(4.0 * u / (1.0 - u)));
        }
        s.out = r;
        Ok(())
    })
}
