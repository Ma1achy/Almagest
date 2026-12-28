use super::{now, Fault, Now};
use crate::state::{World, WORLDS};
fn request(index: usize, make: impl FnOnce(&mut Now, &World, Vec<f32>) -> Result<(), Fault>) -> i32 {
    let run = || {
        let world = WORLDS.get(index).ok_or(Fault::UnknownDesign)?;
        let s = now();
        let v = std::mem::take(&mut s.input);
        if v.len() < 12 || (v.len() - 12) % 4 != 0 {
            return Err(Fault::InvalidRecord);
        }
        make(s, world, v)
    };
    run().map_or_else(|fault| fault as i32, |()| 0)
}

#[no_mangle]
pub extern "C" fn whole_sky(world: usize, secs: f64) -> i32 {
    request(world, |s, world, v| {
        s.out = crate::tell::sky(world, &crate::tell::site(&v), secs);
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn whole_layers(world: usize, secs: f64) -> i32 {
    request(world, |s, world, v| {
        s.out = crate::tell::layers(world, &crate::tell::site(&v), secs, &v[12..]);
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn whole_roof(world: usize, secs: f64, x: f32, y: f32) -> i32 {
    request(world, |s, world, v| {
        s.out = crate::tell::roof(world, &crate::tell::site(&v), secs, [x, y], &v[12..]);
        Ok(())
    })
}

fn plan_span(q: &crate::kinds::Sheet) -> (f32, f32) {
    let (lo, hi) = q.span();
    let e = 0.35 * (q.top - q.base).max(0.03);
    (lo.min(q.base) - e, hi + e)
}
#[no_mangle]
pub extern "C" fn whole_plans(world: usize, secs: f64) -> i32 {
    request(world, |s, world, v| {
        let (_, k) = crate::ground::say(world, &crate::tell::site(&v), crate::state::ticks(secs));
        s.out = vec![];
        for (g, q) in k.sheets.iter().enumerate() {
            if q.cover < 0.02 || q.hill[0] > 0.0 || q.fibrous() {
                continue;
            }
            let (lo, hi) = plan_span(q);
            s.out.extend([g as f32, lo, hi]);
        }
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn whole_page(
    world: usize,
    secs: f64,
    layer: usize,
    ring: usize,
    j0: usize,
    j1: usize,
) -> i32 {
    request(world, |s, world, v| {
        let w = world;
        if ring >= crate::shapes::PAGES.0.len() || j0 > j1 {
            return Err(Fault::InvalidIndex);
        }
        let (a, k) = crate::ground::say(w, &crate::tell::site(&v), crate::state::ticks(secs));
        s.out = vec![];
        let Some(q) = k.sheets.get(layer) else { return Ok(()) };
        if q.cover < 0.02 || q.hill[0] > 0.0 || q.fibrous() {
            return Ok(());
        }
        let (half_, n) = (crate::shapes::PAGES.0[ring], crate::shapes::PAGES.1);
        let c = 2.0 * half_ / n as f32;
        let (lo, hi) = plan_span(q);
        let bits = |x: f32, lo: f32, hi: f32, most: f32| {
            (((x - lo) / (hi - lo)).clamp(0.0, 1.0) * most).round() as u32
        };
        let mut rest: Vec<u32> = vec![];
        for j in j0..j1.min(n) {
            for i in 0..n {
                let p =
                    q.plan((i as f32 + 0.5) * c - half_, (j as f32 + 0.5) * c - half_, 0.7 * c, a.c.clock);
                let f = bits(p[2], -1.5, 2.5, 4095.0);
                s.out.push(f32::from_bits(
                    bits(p[0], lo, hi, 16383.0)
                        | (f & 3) << 14
                        | bits(p[1], lo, hi, 16383.0) << 16
                        | (f >> 2 & 3) << 30,
                ));
                rest.push(f >> 4 | bits(p[3], 0.0, 1.0, 255.0) << 8);
            }
        }
        s.out.extend(rest.chunks(2).map(|x| f32::from_bits(x[0] | x[1] << 16)));
        Ok(())
    })
}
