//! What the store costs by showing one moment everywhere: light and depth with the gas of one moment over those with the gas as each ray met it, for 8 moments.
use hole_disc::{light, model::{Disc, Record}, ray::Eye};
fn main() {
    let d = Disc::new(Record::thin(), true); let t = light::eye();
    for (name, above, r, fov) in [("75 deg, near the hole", 75f64, 75.0, 12f64), ("75 deg", 75.0, 75.0, 44.0), ("30 deg", 30.0, 75.0, 44.0), ("5 deg", 5.0, 60.0, 48.0), ("5 deg, near the hole", 5.0, 60.0, 18.0)] {
        let jobs: Vec<(f64, f64)> = std::thread::scope(|s| { let h: Vec<_> = (0..8).map(|k| { let (d, t) = (&d, &t); s.spawn(move || {
            let (i, w, h) = (above.to_radians(), 80, 45); let eye = [r * i.cos(), 0.0, r * i.sin()]; let up = [-i.sin(), 0.0, i.cos()]; let p = 2.0 * (fov.to_radians() / 2.0).tan() / w as f64; let mut q = [[0.0; 2]; 2];
            for f in 0..2 { let e = Eye { disc: d, table: t, time: 1e5 + 1234.5 * k as f64, frozen: f == 1, pixel: 0.0 }; for y in 0..h { for x in 0..w { let (u, v) = ((x as f64 + 0.5 - w as f64 / 2.0) * p, (h as f64 / 2.0 - y as f64 - 0.5) * p); let m = (1.0 + u * u + v * v).sqrt();
                let o = e.look(eye, [(-i.cos() + v * up[0]) / m, u / m, (-i.sin() + v * up[2]) / m], 0.2, 0.1); q[f][0] += o.light[1]; q[f][1] -= o.through.max(0.05).ln(); } } }
            (q[1][0] / q[0][0], q[1][1] / q[0][1]) }) }).collect(); h.into_iter().map(|h| h.join().unwrap()).collect() });
        let m = |f: fn(&(f64, f64)) -> f64| { let a = jobs.iter().map(f).sum::<f64>() / 8.0; (a, (jobs.iter().map(|j| (f(j) - a).powi(2)).sum::<f64>() / 7.0).sqrt()) }; let (l, z) = (m(|j| j.0), m(|j| j.1));
        println!("{name}: light {:.3} (one moment +-{:.3}, the first {:.3}), depth {:.3} (+-{:.3})", l.0, l.1, jobs[0].0, z.0, z.1);
    }
}
