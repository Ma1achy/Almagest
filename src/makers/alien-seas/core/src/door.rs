use super::*;
thread_local! { static BED: RefCell<Option<floor::Bed>> = const { RefCell::new(None) }; }
fn text(t: String) -> usize {
    answer(
        t.as_bytes()
            .chunks(4)
            .map(|c| {
                let mut w = [0u8; 4];
                w[..c.len()].copy_from_slice(c);
                u32::from_le_bytes(w)
            })
            .collect(),
    );
    t.len()
}
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut u8 {
    IN.with(|b| {
        let mut b = b.borrow_mut();
        b.clear();
        b.resize(n, 0);
        b.as_mut_ptr()
    })
}
fn answer(o: Vec<u32>) -> usize {
    OUT.with(|b| {
        let n = o.len();
        *b.borrow_mut() = o;
        n
    })
}
#[no_mangle]
pub extern "C" fn at() -> *const u32 {
    OUT.with(|b| b.borrow().as_ptr())
}

fn request(n: usize, make: impl FnOnce(String) -> Result<usize, Fault>) -> i32 {
    let input = IN.with(|b| {
        let b = std::mem::take(&mut *b.borrow_mut());
        if n == 0 || b.len() != n {
            return Err(Fault::InvalidRecord);
        }
        String::from_utf8(b).map_err(|_| Fault::InvalidRecord)
    });
    input.and_then(make).map_or_else(|e| e as i32, |size| size as i32)
}
fn resolution(error_px: f32) -> Result<(), Fault> {
    if error_px.is_finite() && error_px > 0.0 {
        Ok(())
    } else {
        Err(Fault::InvalidRecord)
    }
}
fn check_zone(name: &str) -> Result<(), Fault> {
    if porter::zones::NAMES.contains(&name) || planet_ocean::isle::views::NAMES.contains(&name) {
        Ok(())
    } else {
        Err(Fault::UnknownDesign)
    }
}
#[no_mangle]
pub extern "C" fn sea_facts(n: usize) -> i32 {
    request(n, |name| Ok(text(floor::facts(&try_scene(&name)?))))
}
#[no_mangle]
pub extern "C" fn all_sea_facts(n: usize) -> i32 {
    request(n, |name| {
        check_zone(&name)?;
        Ok(text(floor::all_facts(&name)))
    })
}
#[no_mangle]
pub extern "C" fn sea_rock(n: usize) -> i32 {
    request(n, |name| Ok(answer(rock(&name)?)))
}
#[no_mangle]
pub extern "C" fn sea_land(n: usize) -> i32 {
    request(n, |name| {
        let bed = floor::Bed::new(&name, &try_scene(&name)?)?;
        BED.with(|k| *k.borrow_mut() = Some(bed));
        Ok(0)
    })
}
fn ground<T>(read: impl FnOnce(&floor::Bed) -> T) -> Result<T, Fault> {
    BED.with(|b| b.borrow().as_ref().map(read).ok_or(Fault::MissingInput))
}
#[no_mangle]
pub extern "C" fn sea_high(x: f32, y: f32) -> f32 {
    match ground(|b| b.high(x, y)) {
        Ok(height_m) => height_m,
        Err(_) => f32::NAN,
    }
}
#[no_mangle]
pub extern "C" fn sea_tone(x: f32, y: f32, z: f32, gx: f32, gy: f32, fp: f32) -> i32 {
    let l = (1.0 + gx * gx + gy * gy).sqrt();
    match ground(|b| three(&b.bands, &b.tone([x, y, z], [-gx / l, -gy / l, 1.0 / l], fp))) {
        Ok(c) => {
            answer(c.map(f32::to_bits).to_vec());
            0
        }
        Err(e) => e as i32,
    }
}
#[no_mangle]
pub extern "C" fn conditions(n: usize) -> i32 {
    request(n, |name| Ok(text(who(&name)?)))
}
#[no_mangle]
pub extern "C" fn life(n: usize, error_px: f32) -> i32 {
    request(n, |t| {
        resolution(error_px)?;
        let (name, lines) = t.split_once('\n').ok_or(Fault::InvalidRecord)?;
        Ok(answer(place(name, plan::read_lines(lines)?, error_px)?))
    })
}
#[no_mangle]
pub extern "C" fn isle_conditions(n: usize, error_px: f32) -> i32 {
    request(n, |name| {
        resolution(error_px)?;
        let t = isles(&name, error_px, |g| Ok(g.asks()))?.map_or(String::new(), |a| a.json());
        Ok(text(t))
    })
}
#[no_mangle]
pub extern "C" fn isle_life(n: usize, error_px: f32) -> i32 {
    request(n, |t| {
        resolution(error_px)?;
        let (name, p) = t.split_once("\n.\n").ok_or(Fault::InvalidRecord)?;
        let (swim, fly) = p.split_once("\n.\n").ok_or(Fault::InvalidRecord)?;
        Ok(answer(isle(name, error_px, plan::read_lines(swim)?, plan::read_lines(fly)?)?))
    })
}
#[no_mangle]
pub extern "C" fn all_sea_life(n: usize, error_px: f32) -> i32 {
    request(n, |name| {
        resolution(error_px)?;
        if let Some(who) = name.strip_prefix("beast ") {
            if !porter::kit::beasts().iter().any(|b| b.name == who) {
                return Err(Fault::UnknownDesign);
            }
        } else if let Some(who) = name.strip_prefix("hand ") {
            if !porter::body::FAMILY.contains(&who) {
                return Err(Fault::UnknownDesign);
            }
        } else {
            check_zone(&name)?
        }
        Ok(answer(all_sea(&name, error_px)))
    })
}
#[no_mangle]
pub extern "C" fn isle_land(n: usize) -> i32 {
    request(n, |name| {
        let v = give::asked(&name)?;
        let w = world("anadyne");
        LAND.with(|l| {
            *l.borrow_mut() = Some(
                v.isles
                    .iter()
                    .map(|(name, at, yaw)| {
                        let plan = isle_plan(name);
                        let (books, trim, _) = settle(&plan, w.density(), w.g);
                        give::bare(plan, books, trim, *at, *yaw)
                    })
                    .collect(),
            )
        });
        answer([v.eye[0], v.eye[1], v.eye[2], v.az, v.pitch, v.fov].map(f32::to_bits).to_vec());
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn isle_high(x: f32, y: f32) -> f32 {
    LAND.with(|l| {
        let land = l.borrow();
        let Some(land) = land.as_ref() else { return f32::NAN };
        land.iter().fold(-260f32, |h, s| {
            let q = s.pose.home([x, y, 0.0]);
            let r = s.plan.room();
            if q[0].abs() > r[0] + 200.0 || q[1].abs() > r[1] + 200.0 {
                return h;
            }
            let mut c = s.plan.col(q[0], q[1]);
            let mut z = s.pose.out([q[0], q[1], c.top])[2];
            for _ in 0..3 {
                let q = s.pose.home([x, y, z]);
                c = s.plan.col(q[0], q[1]);
                z = s.pose.out([q[0], q[1], c.top])[2];
            }
            h.max(z - if z > -0.5 && s.plan.body == Body::Crust { 0.25 + 1.0 * (1.0 - c.sand) } else { 0.3 })
        })
    })
}
