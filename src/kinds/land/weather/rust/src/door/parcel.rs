use super::{now, Fault};
use crate::{
    clouds::thermal::{Air, Nursery},
    kinds::{fall_trail, fibres, Sheet, Storm},
    shapes::Stuff,
    weather::{dot, V},
};

enum Parcel {
    Mist { depth: f32, wind: [f32; 2], ext: f32, ice: f32 },
    Layer(Sheet),
    Rising(Air),
}

fn record(words: &[f32], key: u32) -> Result<Parcel, Fault> {
    let &[base, top, width, cover, east, north, u, v, ref parts @ ..] = words else {
        return Err(Fault::InvalidRecord);
    };
    if !words.iter().all(|v| v.is_finite()) || top <= base || width <= 0.0 || cover <= 0.0 || cover > 1.0 {
        return Err(Fault::InvalidRecord);
    }
    if let &[ext, ice] = parts {
        return Ok(Parcel::Mist { depth: top, wind: [east, north], ext, ice });
    }
    if let &[ext, ice, lumpy, rolls, turrets, fray, fall, holes, pits, wave, height, lifted, shear, deep, du, dv] = parts {
        let threads = fibres(ice, lifted, shear);
        let dir = if threads > 0.4 { east.atan2(north).to_degrees() } else { u.atan2(v).to_degrees() + 90.0 };
        return Ok(Parcel::Layer(Sheet {
            base, top, cover, ext, ice, cell: width, lumpy, rolls, dir, turrets, fray, fall, threads,
            trail: fall_trail(ice, [du, dv], fall, deep), holes, breaking: [wave, height], pits,
            key: key & 0xffff, ..Sheet::default()
        }));
    }
    if let &[ext, ice, amp, wavelength, past, half, lack] = parts {
        if wavelength <= 0.0 || amp <= 0.0 { return Err(Fault::InvalidRecord); }
        let dir = east.atan2(north).to_degrees();
        return Ok(Parcel::Layer(Sheet {
            base, top, cover, ext, ice, cell: wavelength, dir, hill: [amp, wavelength, past, half, lack],
            key: key & 0xffff, ..Sheet::default()
        }));
    }
    let &[freeze, frozen, street, world_km, ref tower @ ..] = parts else { return Err(Fault::InvalidRecord) };
    if world_km <= 0.0 { return Err(Fault::InvalidRecord); }
    let radius = width * 0.5;
    let storm = match *tower {
        [] => None,
        [on, roof, reach, rise, shear, turn, wall, funnel, gust, shelf, roll, pouches, cap, rain, hail, flashes] => Some(Storm {
            base, top, on, wide: radius, ice_from: freeze, roof, reach, rise, shear, turn, wall,
            funnel, gust, shelf, roll, pouches, cap, rain, hail, flashes, ..Storm::default()
        }),
        _ => return Err(Fault::InvalidRecord),
    };
    Ok(Parcel::Rising(Air { world_km, base, top, radius, cover, street, drift: [east, north], shear: [u, v], freeze, frozen, storm }))
}

impl Parcel {
    fn sample(self, nursery: &mut Nursery, p: V, z: f32, foot: f32, age: f64, key: u32) -> Stuff {
        match self {
            Self::Mist { depth, wind, ext, ice } => {
                let wet = ext * crate::clouds::wisps::wisps(p, z, foot, age, depth, wind, key);
                [0.0, wet * ice, wet * (1.0 - ice), 0.0]
            }
            Self::Layer(sheet) => {
                if sheet.hill[0] > 0.0 {
                    let r = dot(p, p).sqrt();
                    let cos_lat = (p[0].hypot(p[1]) / r).max(0.05);
                    let x = p[1].atan2(p[0]) * r * cos_lat;
                    let y = p[2].atan2(p[0].hypot(p[1])) * r;
                    return sheet.at([x as f32, y as f32, z], foot, age as f32, None).0;
                }
                sheet.on_sphere(p, z, foot, age as f32)
            }
            Self::Rising(air) => nursery.sample(air, p, z, foot, age, key),
        }
    }
}

#[no_mangle]
pub extern "C" fn parcel(key: u32, x: f64, y: f64, z: f64, height: f32, foot: f32, age: f64) -> i32 {
    let state = now();
    let parcel = match record(&state.input, key) {
        Ok(parcel) => parcel,
        Err(fault) => return fault as i32,
    };
    state.out.clear();
    if foot == 0.0 {
        let (low, high) = match parcel {
            // source: cloud/planet-clouds-4 fog.rs Fog::roof, billowing fog top reaches 1.45 * depth + 4 m.
            Parcel::Mist { depth, .. } => (0.0, 1.45 * depth + 0.004),
            Parcel::Layer(sheet) => sheet.span(),
            // source: shapes.rs, shelf and rain to ground, anvil reaches 1.6 km above the lid at top - 0.5.
            Parcel::Rising(air) if air.storm.is_some() => (0.0, air.top + 1.1),
            Parcel::Rising(air) => (air.base, air.top),
        };
        state.out.extend([low, high]);
    } else {
        let p = [x, y, z];
        if !(dot(p, p) > 0.0 && foot > 0.0 && height.is_finite() && age.is_finite() && p.iter().all(|q| q.is_finite())) {
            return Fault::InvalidRecord as i32;
        }
        let value = parcel.sample(&mut state.nursery, p, height, foot, age, key);
        state.out.extend(value);
    }
    0
}

#[no_mangle]
pub extern "C" fn cloud_puffs(
    key: u32,
    cx: f64,
    cy: f64,
    cz: f64,
    half_km: f32,
    foot_km: f32,
    age: f64,
    max_puffs: u32,
) -> i32 {
    let state = now();
    let parcel = match record(&state.input, key) {
        Ok(parcel) => parcel,
        Err(fault) => return fault as i32,
    };
    state.out.clear();
    let p = [cx, cy, cz];
    if !(dot(p, p) > 0.0 && half_km > 0.0 && foot_km >= 0.0 && age.is_finite() && p.iter().all(|q| q.is_finite())) {
        return Fault::InvalidRecord as i32;
    }
    let Parcel::Rising(air) = parcel else {
        state.out.extend([0.0, 0.0, 0.0, 0.0]);
        return 0;
    };
    let packed = crate::clouds::thermal::collect_puffs(air, p, half_km, foot_km, age, key, max_puffs.min(24576) as usize);
    state.out.extend([packed.clusters.len() as f32, packed.puffs.len() as f32, packed.roofs.len() as f32, 0.0]);
    for c in &packed.clusters {
        state.out.extend([
            c.center[0], c.center[1], c.center[2], c.radius,
            c.puff_first as f32, c.puff_count as f32, c.carve_km, c.flags as f32,
        ]);
    }
    for pf in &packed.puffs {
        state.out.extend([
            pf.pos[0], pf.pos[1], pf.pos[2], pf.radius,
            pf.squash, pf.dry, pf.base, pf.ext_scale,
        ]);
    }
    for rf in &packed.roofs {
        state.out.extend([
            rf.center[0], rf.center[1], rf.base, rf.top,
            rf.wide, rf.reach, rf.roof_share, rf.lean[0],
            rf.lean[1], rf.dir[0], rf.dir[1], rf.rain_mm_h,
            rf.pouches, rf.stop, rf.seed as f32, rf.freeze,
        ]);
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuse_short_or_malformed_parts() {
        assert!(record(&[1.0; 7], 0).is_err());
        assert!(record(&[1.0; 11], 0).is_err());
        assert!(record(&[f32::NAN; 24], 0).is_err());
    }

    #[test]
    fn from_generated_to_sheet() {
        let words = [1.0, 2.0, 3.0, 0.8, 4.0, 5.0, 1.0, 2.0, 6.0, 0.7, 0.2, 0.1, 0.6, 0.8,
            0.3, 0.2, 0.5, 2.0, 0.4, 0.2, 0.003, 1.0, 0.5, -0.7];
        let Ok(Parcel::Layer(sheet)) = record(&words, 77) else { panic!("expected a sheet") };
        assert_eq!(sheet.breaking, [2.0, 0.4]);
        assert!(sheet.fibrous() && sheet.span().0 < 1.0 && sheet.span().1 > 2.4);
        assert_eq!(sheet.key, 77);
    }
}
