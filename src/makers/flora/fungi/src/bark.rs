pub fn bark(x: f32, z: f32, sd: f32, deep: f32) -> (f32, f32) {
    let q = V(x, z, sd);
    let wob = V(noise(q * 0.02), noise(q * 0.02 + V(7.0, 3.0, 1.0)), 0.0) * 16.0;
    let (_, w, id) = cells((x + wob.0) / 19.0, (z + wob.1) / 62.0, sd as u32, 0.95);
    let (_, w2, _) = cells((x + wob.1) / 8.0, (z + wob.0) / 21.0, sd as u32 + 1, 0.95);
    let plate = smooth(0.0, 0.26, w);
    let h = deep
        * (plate * (0.62 + 0.38 * (id & 255) as f32 / 255.0)
            + 0.16 * smooth(0.0, 0.2, w2)
            + 0.20 * fbm(q * 0.07, 5)
            + 0.13 * ridge(V(x * 0.10, z * 0.26, sd), 2)
            + 0.17 * noise(V(x * 0.55, z * 0.28, sd))
            + 0.12 * noise(V(x * 1.4, z * 0.7, sd))
            + 0.06 * noise(q * 2.4)
            + 0.22 * {
                let l = 3.2 * fbm(V(x * 0.040, z * 0.016, sd + 9.0), 2) + 0.10 * noise(V(x * 0.12, z * 0.05, sd));
                let f = l - l.floor();
                smooth(0.0, 0.30, f) * (1.0 - smooth(0.45, 1.0, f))
            });
    (h, plate)
}
pub fn lichen_skin(c: &(f32, u32, f32, f32)) -> [f32; 4] {
    let (_, s, rim, dots) = *c;
    [
        match s {
            0 => 0.18,
            1 => 0.02,
            _ => 0.10,
        } * (1.0 - 0.6 * rim)
            + 1.5 * dots,
        0.35 * smooth(0.10, -0.1, c.0 - 0.2),
        match s {
            2 => 0.42,
            0 => 0.08,
            _ => 0.0,
        } * (1.0 - 0.4 * rim),
        0.0,
    ]
}

pub fn crust(x: f32, y: f32, sd: f32, cover: f32) -> Option<(f32, u32, f32, f32)> {
    let k = 1.0 / 46.0;
    let (d, w, id) = cells(x * k, y * k, sd as u32 + 31, 1.0);
    let u = (id & 1023) as f32 / 1023.0;
    if u > cover {
        return None;
    }
    let q = V(x, y, sd);
    let r = (0.16 + 0.42 * ((id >> 10) & 255) as f32 / 255.0)
        * (1.0 + 0.35 * noise(q * 0.06) + 0.30 * noise(q * 0.21) + 0.12 * noise(q * 0.7));
    let e = ((r - d) / k).min(w / k - 0.4);
    if e < 0.0 {
        return None;
    }
    let sort = id >> 20 & 3;
    let (c, cw, cid) = cells(x * 1.1, y * 1.1, sd as u32 + 3, 0.9);
    let dots = if sort != 1 && (cid & 7) < 3 && e > 4.0 { smooth(0.42, 0.30, c) } else { 0.0 };
    Some((
        0.10 + 0.28 * smooth(0.0, 1.2, e) * (0.6 + 0.4 * noise(q * 0.4)) - 0.26 * smooth(0.14, 0.0, cw) + 0.18 * dots,
        sort.min(2),
        smooth(4.0, 0.0, e),
        dots,
    ))
}

pub fn coat(
    me: &mut Mesh,
    r: f32,
    fine: f32,
    mat: u16,
    at: impl Fn(f32, f32) -> (V, V) + Sync,
    high: impl Fn(f32, f32) -> f32 + Sync,
    skin: impl Fn(f32, f32, f32) -> [f32; 4] + Sync,
) {
    let nr = ((r / fine) as usize).clamp(20, 900);
    let np = ((TAU * r / fine) as usize).clamp(40, 2600);
    let t0 = me.t.len();
    me.wide(nr + 6, np, false, true, mat, |i, j| {
        let a = TAU * j as f32 / np as f32;
        let q = if i < nr { i as f32 / (nr - 1) as f32 } else { 1.0 - (i - nr + 1) as f32 / 6.0 };
        let (x, y) = (q * r * a.cos(), q * r * a.sin());
        let (p, n) = at(x, y);
        if i < nr {
            let h = high(x, y).max(-0.5);
            (p + n * h, skin(x, y, h))
        } else {
            (p - n * 1.2, [0.0; 4])
        }
    });
    me.outward(t0)
}

pub fn veins(x: f32, y: f32, r: f32, sd: f32) -> f32 {
    let q = V(x, y, sd);
    let warp = V(noise(q * 0.07), noise(q * 0.07 + V(9.0, 2.0, 4.0)), 0.0) * 5.0
        + V(noise(q * 0.3), noise(q * 0.3 + V(9.0, 2.0, 4.0)), 0.0) * 0.8;
    let d = (x * x + y * y).sqrt() / r
        * (1.0 + 0.30 * noise(V(x / r * 1.8, y / r * 1.8, sd)) + 0.10 * noise(V(x / r * 6.0, y / r * 6.0, sd)));
    let (u, v) = (x + warp.0, y + warp.1);
    let wall = |s: f32, k: u32, w: f32, h: f32| {
        let (_, e, id) = cells(u / s, v / s, sd as u32 + k, 0.95);
        let w = w * (0.55 + 0.9 * (id & 255) as f32 / 255.0);
        let t = e * s / w;
        if t < 1.0 {
            h * (1.0 - t * t).sqrt()
        } else {
            -0.4
        }
    };
    let front = smooth(0.62, 0.90, d) * smooth(1.0, 0.955, d);
    let mut h =
        wall(17.0, 1, 0.95, 1.05).max(wall(6.5, 2, 0.42, 0.48)).max(wall(2.6, 3, 0.20, 0.22 * smooth(0.3, 0.6, d) + 0.02));
    if front > 0.0 {
        let (_, w, _) = cells(u / 1.7, v / 1.7, sd as u32 + 5, 0.9);
        let sheet = 0.75 * front * (0.55 + 0.45 * smooth(0.0, 0.25, w)) * (1.0 + 0.5 * noise(q * 0.9));
        h = h.max(sheet - 0.12)
    }
    if d > 1.0 {
        -0.5
    } else {
        h * smooth(1.0, 0.985, d)
    }
}
