//! The disc on the processor. picture ABOVE DISTANCE FOV AROUND WIDTH RAYS OUT.f32 [law b c]: above and around in degrees; RAYS a side for each pixel. Light (cd/m2) and share let through, four floats a pixel.
use hole_disc::{light, model::{Disc, Record}, ray::Eye};
use std::io::Write;
fn main() {
    let a: Vec<String> = std::env::args().collect(); let f = |i: usize| a[i].parse::<f64>().unwrap(); let (w, n) = (f(5) as usize, f(6) as usize); let h = w * 9 / 16; let d = if a.len() > 9 { Disc::exact(Record::thin(), [f(8), f(9)]) } else { { let mut r = match std::env::var("DISC").as_deref() { Ok("opaque") => Record::opaque(), Ok("thick") => Record::thick(), _ => Record::thin() }; let even = std::env::var("EVEN").is_ok(); if even { r.sig = [1e-9, 1e-9]; r.sig_t = [0.0, 0.0]; r.hump = 0.0; r.tear = 0.0; r.wisps = 0.0; } Disc::new(r, !even) } }; // EVEN: no lumps, the soft rim kept
    let step = std::env::var("STEP").ok().and_then(|x| x.parse().ok()).unwrap_or(d.record.stride); // length of a step in heights of the disc
    let table = light::eye(); let e = Eye { disc: &d, table: &table, time: 1e5 - 1.0 - 0.25 / f(2), frozen: std::env::var("FROZEN").is_ok(), /* one moment for all gas, as the shader shows it */ pixel: 2.0 * (f(3).to_radians() / 2.0).tan() / (w * n) as f64 };
    let (i, z) = (f(1).to_radians(), f(4).to_radians()); let out = [i.cos() * z.cos(), i.cos() * z.sin(), i.sin()]; let r = f(2) + 1.0 + 0.25 / f(2); let eye = out.map(|x| x * r); /* the Python's distances are isotropic ones, also in its time */ let up = [-i.sin() * z.cos(), -i.sin() * z.sin(), i.cos()]; let right = [-z.sin(), z.cos(), 0.0]; let p = 2.0 * (f(3).to_radians() / 2.0).tan() / w as f64;
    let mut o = vec![0f32; w * h * 4]; let rows = std::sync::Mutex::new(o.chunks_mut(w * 4).enumerate());
    std::thread::scope(|s| { for _ in 0..3 { s.spawn(|| loop { let Some((y, row)) = rows.lock().unwrap().next() else { break }; for x in 0..w { let mut v = [0f64; 4]; for k in 0..n * n {
        let (q, r) = ((x as f64 + ((k % n) as f64 + 0.5) / n as f64 - w as f64 / 2.0) * p, (h as f64 / 2.0 - y as f64 - ((k / n) as f64 + 0.5) / n as f64) * p); let m = (1.0 + q * q + r * r).sqrt();
        let c = e.look(eye, [0, 1, 2].map(|k| (-out[k] + q * right[k] + r * up[k]) / m), step, d.record.most); for j in 0..3 { v[j] += c.light[j]; } v[3] += c.through; }
        for j in 0..4 { row[4 * x + j] = (v[j] / (n * n) as f64) as f32; } } }); } });
    let b: Vec<u8> = o.iter().flat_map(|x| x.to_le_bytes()).collect(); std::fs::File::create(&a[7]).unwrap().write_all(&b).unwrap();
}
