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
pub extern "C" fn field_row(nr: usize, nt: usize, nf: usize, ns: usize, i: usize) -> i32 {
    request(|h| {
        field_ready(&h.field)?;
        volume(&[nr, nt, nf, ns, ns, 2])?;
        if i >= nr {
            return Err(Fault::Index);
        }
        let (r, th) = h.field.walls(nr, nt);
        let a = h.field.fill(&r, &th, nf, ns, i);
        long(h, &a);
        Ok(0)
    })
}

#[no_mangle]
pub extern "C" fn field_columns(n: usize, m: usize, nf: usize, seg: usize, j: usize) -> i32 {
    request(|h| {
        field_ready(&h.field)?;
        volume(&[n, m, nf, seg, 2])?;
        if j > m {
            return Err(Fault::Index);
        }
        let a = h.field.columns(n, m, nf, seg, j);
        give(h, &a);
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn field_cells(nr: usize, nt: usize, nf: usize) -> i32 {
    request(|h| {
        field_ready(&h.field)?;
        require(h.room.len() == volume(&[nr, nt, nf, 2])?)?;
        let v = std::mem::take(&mut h.room);
        h.coarse = Some(field::cells(&h.field, nr, nt, nf, v));
        Ok(0)
    })
}

#[no_mangle]
pub extern "C" fn field_light(packets: usize) -> i32 {
    request(|h| {
        let c = h.coarse.as_ref().ok_or(Fault::Missing)?;
        require(packets > 0 && h.room.len() == volume(&[c.nr, c.nt, c.nf, 4])?)?;
        let v = std::mem::take(&mut h.room);
        let a = field::light(c, &v, packets);
        give(h, &a);
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn field_heat(n: usize) -> i32 {
    request(|h| {
        require(n >= 2 && n == h.room.len().saturating_sub(2) / 7 && h.room.len() == n * 7 + 2)?;
        let v = std::mem::take(&mut h.room);
        let q = field::Heat::new(
            h.coarse.take().ok_or(Fault::Missing)?,
            &v[..n],
            &v[n..7 * n],
            v[7 * n],
            v[7 * n + 1],
        );
        let a = q.start();
        h.heat = Some(q);
        long(h, &a);
        Ok(0)
    })
}

#[no_mangle]
pub extern "C" fn field_warm(packets: usize, seed: u32) -> i32 {
    request(|h| {
        let heat = h.heat.as_ref().ok_or(Fault::Missing)?;
        require(packets > 0 && h.room.len() == heat.cells())?;
        let v = std::mem::take(&mut h.room);
        let a = heat.fly(&v, packets, seed);
        long(h, &a);
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn field_warmed(packets: usize, least: f64) -> i32 {
    request(|h| {
        let heat = h.heat.as_ref().ok_or(Fault::Missing)?;
        require(packets > 0 && h.room.len() == 2 * heat.cells())?;
        let v = std::mem::take(&mut h.room);
        let a = heat.end(&v, packets, least);
        long(h, &a);
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn field_soft(nr: usize, nt: usize) -> i32 {
    request(|h| {
        require(h.room.len() == volume(&[nr, nt])?)?;
        let v = std::mem::take(&mut h.room);
        let a = field::soft(&v, nr, nt);
        give(h, &a);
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
