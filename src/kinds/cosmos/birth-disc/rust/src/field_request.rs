use super::*;

fn long(h: &mut Held, v: &[f64]) {
    h.out.clear();
    for x in v {
        h.out.extend_from_slice(&x.to_le_bytes());
    }
}
#[no_mangle]
pub extern "C" fn field() -> i32 {
    request(|h| {
        field_record(&h.room)?;
        let v = std::mem::take(&mut h.room);
        let n = field::NP;
        h.field = field::Field {
            p: v[..n].to_vec(),
            gaps: v[n + 1..n + 1 + 4 * v[n] as usize].chunks(4).map(|g| [g[0], g[1], g[2], g[3]]).collect(),
        };
        Ok(0)
    })
}

#[no_mangle]
pub extern "C" fn field_at() -> i32 {
    request(|h| {
        field_ready(&h.field)?;
        require(h.room.len() % 3 == 0)?;
        let v = std::mem::take(&mut h.room);
        let a: Vec<f64> = v
            .chunks(3)
            .flat_map(|p| {
                let (s, l) = h.field.dens(p[0], p[1], p[2]);
                [s, l]
            })
            .collect();
        long(h, &a);
        Ok(0)
    })
}
