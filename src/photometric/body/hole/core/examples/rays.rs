//! Depth and light of single pixels of the 5 degree view, to hold beside the old program's. rays [smooth]
use hole_disc::{light, model::{Disc, Record}, ray::{Eye, DEPTH, STEP}};
fn main() {
    let mut r = Record::thin(); let smooth = std::env::args().any(|a| a == "smooth"); if smooth { r.sig = [0.0, 0.0]; r.sig_t = [0.0, 0.0]; r.hump = 0.0; r.tear = 0.0; }
    let d = Disc::new(r, !smooth); let table = light::eye(); let (w, h, n) = (480usize, 270usize, 4usize); let p = 2.0 * (48f64.to_radians() / 2.0).tan() / w as f64; let i = 5f64.to_radians(); let out = [0.0, i.cos(), i.sin()]; let e = Eye { disc: &d, table: &table, time: 1e5 - 1.0 - 0.25 / 60.0, frozen: false, pixel: p / n as f64 };
    let far = 60.0 + 1.0 + 0.25 / 60.0; let eye = out.map(|x| x * far); let (up, right) = ([0.0, -i.sin(), i.cos()], [-1.0, 0.0, 0.0]);
    for (y, x) in [(195, 20), (195, 80), (200, 140), (195, 420), (165, 60), (60, 240)] { let mut v = [0.0; 2]; for k in 0..n * n {
        let (a, b) = ((x as f64 + ((k % n) as f64 + 0.5) / n as f64 - w as f64 / 2.0) * p, (h as f64 / 2.0 - y as f64 - ((k / n) as f64 + 0.5) / n as f64) * p); let m = (1.0 + a * a + b * b).sqrt();
        let c = e.look(eye, [0, 1, 2].map(|k| (-out[k] + a * right[k] + b * up[k]) / m), STEP, DEPTH); v[0] += c.through; v[1] += c.light[0] * 0.2126 + c.light[1] * 0.7152 + c.light[2] * 0.0722; }
        print!("{:6.3}/{:.3e}  ", -(v[0] / 16.0).ln(), v[1] / 16.0); }
    println!();
}
